/* language: JavaScript — krunker/bridge.js
 *
 * Krunker-side runtime. Loaded in the MAIN world at document_start.
 *
 * Two independent layers:
 *   1. matrix tap   — reads projection/view matrices from the driver (cheat.js)
 *   2. pixel scanner — reads the rendered canvas, finds silhouettes by hue
 *
 * Neither layer touches game state. The scanner only looks at pixels the
 * browser has already drawn, so there is nothing for server-side validation
 * to compare against: no packets written, no memory patched, no scene hook.
 * The trade is calibration: the hue bands below must match the current player
 * models, and a streamer/invisible skin breaks the match.
 */

(function () {
  'use strict';
  if (window.__krlab) return;

  const KR = window.KR;
  if (!KR) return;

  const settings = KR.store.current();

  // one-time: an earlier build left chams on and repainted the whole map
  try {
    if (!localStorage.getItem('kr.chamsSafe')) {
      settings.chams = false;
      KR.store.write(settings);
      localStorage.setItem('kr.chamsSafe', '1');
    }
  } catch (e) {}
  // the scene gives us the camera matrices, so the GL taps are dead weight and
  // they patch hot WebGL paths the game also uses
  const tap = { proj: null, view: null, frame: 0 };

  const state = {
    canvas: null,       // the game's WebGL canvas
    overlay: null,
    esp: null,
    running: false,
    fps: 0,
    blobs: [],
    scan: {
      enabled: true,
      step: 2,          // sample every Nth pixel
      minPixels: 26,    // ignore specks
      enemyHue: [330, 20], // wraps through 0
      allyHue: [130, 190],
      satMin: 0.45,
      valMin: 0.22,
    },
  };

  // ------------------------------------------------------------ overlay
  function ensureOverlay() {
    if (state.overlay && state.overlay.isConnected) return state.overlay;
    if (!document.body && document.readyState === 'loading') {
      setTimeout(ensureOverlay, 100);
      return null;
    }
    const c = document.createElement('canvas');
    c.id = 'krlab-overlay';
    Object.assign(c.style, {
      position: 'fixed', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', zIndex: '2147483000',
    });
    (document.body || document.documentElement).appendChild(c);
    state.overlay = c;
    state.esp = new KR.Esp(c);
    state.esp.settings = settings;
    resize();
    return c;
  }

  function resize() {
    if (!state.esp) return;
    state.esp.resize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  // ------------------------------------------------------------ game canvas
  function findGameCanvas() {
    if (state.canvas && state.canvas.isConnected) return state.canvas;
    const all = [...document.querySelectorAll('canvas')];
    const c = all
      .filter(x => x.id !== 'krlab-overlay' && x.width > 400 && x.height > 300)
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (c) state.canvas = c;
    return c;
  }

  // ------------------------------------------------------------ pixel scan
  let scanCanvas = null, scanCtx = null;

  function scanFrame() {
    const src = findGameCanvas();
    if (!src) return [];
    const step = state.scan.step;
    const w = Math.floor(src.width / step);
    const h = Math.floor(src.height / step);
    if (!scanCanvas) {
      scanCanvas = document.createElement('canvas');
      scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (scanCanvas.width !== w || scanCanvas.height !== h) {
      scanCanvas.width = w; scanCanvas.height = h;
    }
    try {
      scanCtx.drawImage(src, 0, 0, w, h);
    } catch (e) {
      return []; // tainted or lost context
    }
    const data = scanCtx.getImageData(0, 0, w, h).data;

    // bucket scan into a grid, then merge neighbouring hits into blobs
    const cell = 6; // blob grid, in scan pixels
    const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
    const grid = new Uint16Array(gw * gh);

    const inBand = (hue, band) =>
      band[0] <= band[1] ? (hue >= band[0] && hue <= band[1])
                         : (hue >= band[0] || hue <= band[1]);

    let hits = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max < 40) continue;
        const sat = max === 0 ? 0 : (max - min) / max;
        if (sat < state.scan.satMin) continue;
        if (max / 255 < state.scan.valMin) continue;
        let hue;
        const d = max - min;
        if (d === 0) hue = 0;
        else if (max === r) hue = 60 * (((g - b) / d) % 6);
        else if (max === g) hue = 60 * ((b - r) / d + 2);
        else hue = 60 * ((r - g) / d + 4);
        if (hue < 0) hue += 360;

        if (!inBand(hue, state.scan.enemyHue)) continue;
        hits++;
        grid[Math.floor(y / cell) * gw + Math.floor(x / cell)]++;
      }
    }
    if (hits < state.scan.minPixels) return [];

    // connected components over the coarse grid (4-neighbour, one pass + merge)
    const seen = new Uint8Array(grid.length);
    const blobs = [];
    const stack = [];
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i] || seen[i]) continue;
      stack.length = 0;
      stack.push(i);
      seen[i] = 1;
      let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, count = 0;
      while (stack.length) {
        const j = stack.pop();
        const gx = j % gw, gy = (j / gw) | 0;
        count += grid[j];
        if (gx < minX) minX = gx;
        if (gy < minY) minY = gy;
        if (gx > maxX) maxX = gx;
        if (gy > maxY) maxY = gy;
        const nbs = [j - 1, j + 1, j - gw, j + gw];
        for (const n of nbs) {
          if (n < 0 || n >= grid.length || seen[n] || !grid[n]) continue;
          const nx = n % gw;
          if (Math.abs(nx - gx) > 1) continue;
          seen[n] = 1;
          stack.push(n);
        }
      }
      if (count < state.scan.minPixels * 0.5) continue;
      const box = {
        x: minX * cell * step,
        y: minY * cell * step,
        w: (maxX - minX + 1) * cell * step,
        h: (maxY - minY + 1) * cell * step,
        count,
      };
      // shape filter: a standing player is tall, not a wide bar or a dot
      if (box.h < 18 || box.w < 6) continue;
      if (box.h / box.w < 0.9) continue;
      blobs.push(box);
    }
    return blobs;
  }

  // ------------------------------------------------------------ team lookup
  // The engine player objects carry _team, the scene objects do not. Match them
  // on x/z and compare with our own team.
  function teamInfo(x, z) {
    const P = window.__krPlayers;
    if (!P || !P.list || !P.list.length) return null;
    let self = null;
    for (const o of P.list) if (o && o.isYou) { self = o; break; }
    if (!self || self._team == null) return null;
    let best = null, bestD = 4;   // 4 world units is plenty for an exact match
    for (const o of P.list) {
      if (!o || o.isYou || typeof o.x !== 'number') continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (!best) return null;
    return { ally: best._team === self._team, selfTeam: self._team };
  }

  // ------------------------------------------------------------ scene reader
  // three.js scene graph, caught at creation by scene.js. Player root objects
  // are the Object3D children that are not the one holding the camera.
  function sceneFrame() {
    const st = window.__krScene;
    if (!st || !st.scene || !st.scene.children) return null;
    const children = st.scene.children;
    let self = null;
    const players = [];
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (!ch || ch.isObject3D !== true || !ch.children || !ch.children[0]) continue;
      let cam = null;
      try { cam = ch.children[0].children && ch.children[0].children[0]; } catch (e) { continue; }
      if (!cam) continue;
      if (cam.type === 'PerspectiveCamera') { self = ch; continue; }
      if (ch.children.length < 2) continue;
      const p = ch.position;
      if (!p || !isFinite(p.x)) continue;

      // try to read name and health from the Three.js object or its children
      let name = null, health = null;
      try {
        for (const k of ['name', 'uName', 'playerName', 'username', 'playerID']) {
          const v = ch[k];
          if (v && typeof v === 'string' && v.length > 0 && v.length < 32 && !/^[0-9a-f-]{30,}$/i.test(v)) {
            name = v; break;
          }
        }
        for (const k of ['hp', 'health', 'HP', '_hp', 'currentHP']) {
          if (typeof ch[k] === 'number') { health = ch[k]; break; }
        }
        if (health === null) {
          for (const c of ch.children) {
            for (const k of ['hp', 'health', 'HP', '_hp']) {
              if (typeof c[k] === 'number') { health = c[k]; break; }
            }
            if (health !== null) break;
          }
        }
      } catch (e) {}

      // bone positions from matrixWorld — no THREE.Vector3 needed
      const bones = [];
      try {
        ch.traverse(c => {
          if (!c.isBone) return;
          const m = c.matrixWorld && c.matrixWorld.elements;
          if (m) bones.push({ name: c.name, x: m[12], y: m[13], z: m[14] });
        });
      } catch (e) {}

      players.push({ x: p.x, y: p.y, z: p.z, uuid: ch.uuid, obj: ch, name, health, bones });
    }
    if (!self) return null;
    const cam = self.children[0].children[0];
    if (!cam.projectionMatrix || !cam.matrixWorldInverse) return null;
    return {
      proj: cam.projectionMatrix.elements,
      view: cam.matrixWorldInverse.elements,
      camPos: { x: self.position.x, y: self.position.y, z: self.position.z },
      cam,
      self,
      players,
    };
  }

  // aim writes real mouse deltas; the engine reads movementX/Y, not the camera
  const track = new Map();   // uuid -> { x, y, z, vx, vy, vz, t }

  function velocity(p, now) {
    const prev = track.get(p.uuid);
    if (!prev) {
      track.set(p.uuid, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, t: now });
      return { vx: 0, vy: 0, vz: 0 };
    }
    const dt = Math.max(0.016, (now - prev.t) / 1000);
    const vx = (p.x - prev.x) / dt, vy = (p.y - prev.y) / dt, vz = (p.z - prev.z) / dt;
    // smooth so a single bad frame does not throw the lead off
    prev.vx = prev.vx * 0.75 + vx * 0.25;
    prev.vy = prev.vy * 0.75 + vy * 0.25;
    prev.vz = prev.vz * 0.75 + vz * 0.25;
    prev.x = p.x; prev.y = p.y; prev.z = p.z; prev.t = now;
    return prev;
  }

  function aimStep(esp, settings, sf) {
    if (!sf) return null;
    const now = performance.now();
    const proj = KR.makeProjector(sf.proj, sf.view, esp.w, esp.h);
    const cx = esp.w / 2, cy = esp.h / 2;
    const fovPx = (settings.fov / 100) * Math.max(esp.w, esp.h) * 0.5;
    const boneY = (settings.aimBone === 'head' ? settings.playerHeight * 0.88
                 : settings.aimBone === 'chest' ? settings.playerHeight * 0.62
                 : settings.playerHeight * 0.12);
    const lead = (settings.aimLead || 0) / 1000;

    let best = null, bestD = Infinity;
    for (const p of sf.players) {
      const v = velocity(p, now);
      const px = p.x + v.vx * lead;
      const py = p.y + v.vy * lead + boneY;
      const pz = p.z + v.vz * lead;
      const s = proj({ x: px, y: py, z: pz });
      if (!s) continue;
      const d = Math.hypot(s.x - cx, s.y - cy);
      if (d < fovPx && d < bestD) { bestD = d; best = { s, d }; }
    }
    if (!best) { esp.lock = null; return null; }
    esp.lock = { x: best.s.x, y: best.s.y, d: bestD };

    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const gain = ((settings.aimSpeed ?? 50) / 100) * 0.34 + 0.02;
    let dx = clamp((best.s.x - cx) * gain, 40);
    let dy = clamp((cy - best.s.y) * gain, 40);
    if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) return { locked: true, d: bestD };
    const rand = (settings.aimRandom || 0) * 6;
    if (settings.aimHumanize || rand > 0) {
      dx += (Math.random() - 0.5) * (1.2 + rand);
      dy += (Math.random() - 0.5) * (1.2 + rand);
    }
    if (settings.silentAim && Math.random() * 100 > (settings.hitChance ?? 100)) return { locked: true, d: bestD };
    // the engine ignores synthetic events; drive its own listener instead
    if (window.__krInput && window.__krInput.count && window.__krInput.count() > 0) {
      window.__krInput.fire(dx, dy);
      return { locked: true, d: bestD };
    }
    const ev = new MouseEvent('mousemove', { bubbles: true, view: window });
    Object.defineProperty(ev, 'movementX', { value: dx });
    Object.defineProperty(ev, 'movementY', { value: dy });
    document.dispatchEvent(ev);
    return { locked: true, d: bestD };
  }

  function triggerStep(settings, aim) {
    if (!settings.trigger || !aim || !aim.locked) return;
    if (aim.d > (settings.triggerPx || 8)) return;
    const now = performance.now();
    if (now - (state.lastShot || 0) < (settings.triggerDelay || 120)) return;
    state.lastShot = now;
    if (settings.missChance && Math.random() * 100 < settings.missChance) return;
    const opts = { bubbles: true, view: window, button: 0, buttons: 1 };
    document.dispatchEvent(new MouseEvent('mousedown', opts));
    setTimeout(() => document.dispatchEvent(new MouseEvent('mouseup', opts)),
      settings.triggerRelease ?? 60);
  }

  // chams: repaint the player models instead of drawing over them
  // chamOrig stores the ORIGINAL material state (before any cham was applied).
  // chamLast tracks the cham settings at last apply. When settings change the
  // materials are updated in-place without first restoring originals so the
  // color/wireframe switch is instant and frame-accurate.
  const chamOrig = new WeakMap();  // obj -> [{mesh, color, emissive, wireframe}]
  const chamObjs = new Set();      // tracks all patched objects so we can clear all
  let _chamKey = '';

  function restoreChams(obj) {
    const saved = chamOrig.get(obj);
    if (!saved) return;
    for (const { mesh, color, emissive, wireframe } of saved) {
      if (!mesh.material) continue;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat.color) mat.color.setHex(color);
        if (mat.emissive) mat.emissive.setHex(emissive);
        mat.wireframe = wireframe;
        mat.needsUpdate = true;
      }
    }
    chamOrig.delete(obj);
    chamObjs.delete(obj);
  }

  function applyChams(sf, settings) {
    if (!sf) return;
    const newKey = `${settings.chams}|${settings.chamColor}|${!!settings.chamWire}`;
    const keyChanged = newKey !== _chamKey;
    _chamKey = newKey;

    if (!settings.chams) {
      if (keyChanged) {
        for (const obj of chamObjs) restoreChams(obj);
      }
      return;
    }

    for (const p of sf.players) {
      const obj = p.obj;
      if (!obj) continue;
      if (!obj || !obj.traverse) continue;
      let meshes = 0;
      obj.traverse(() => { meshes++; });
      if (meshes > 120) continue;

      if (!chamOrig.has(obj)) {
        // first time: save originals
        const saved = [];
        obj.traverse(m => {
          if (!m.isMesh || !m.material) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            saved.push({
              mesh: m,
              color: mat.color ? mat.color.getHex() : 0xffffff,
              emissive: mat.emissive ? mat.emissive.getHex() : 0x000000,
              wireframe: !!mat.wireframe,
            });
          }
        });
        chamOrig.set(obj, saved);
        chamObjs.add(obj);
      }

      if (keyChanged || !chamObjs.has(obj)) {
        // apply current settings
        obj.traverse(m => {
          if (!m.isMesh || !m.material) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat.color) mat.color.set(settings.chamColor);
            if (mat.emissive) mat.emissive.set(settings.chamColor);
            mat.wireframe = !!settings.chamWire;
            mat.needsUpdate = true;
          }
        });
        chamObjs.add(obj);
      }
    }
  }

  function applyWorld(sf, settings) {
    if (!sf || !sf.cam) return;
    const cam = sf.cam;
    if (settings.worldFov > 0 && Math.abs(cam.fov - settings.worldFov) > 0.01) {
      cam.fov = settings.worldFov;
      cam.updateProjectionMatrix();
    }
    if (settings.worldAspect > 0 && Math.abs(cam.aspect - settings.worldAspect) > 0.001) {
      cam.aspect = settings.worldAspect;
      cam.updateProjectionMatrix();
    }
    const st = window.__krScene;
    const scene = st && st.scene;
    if (!scene) return;
    if (settings.customSky && typeof scene.background === 'object' && scene.background) {
      if (scene.background.isColor && scene.background.getHexString() !== settings.skyColor.replace('#', '')) {
        scene.background.set(settings.skyColor);
      }
    }
    if (settings.customLight) {
      scene.traverse(o => {
        if (o.isAmbientLight) o.intensity = 0.6 + settings.lightIntensity * 2;
        else if (o.isDirectionalLight) o.intensity = settings.lightIntensity * 2.4;
      });
    }
  }

  // ---------------------------------------------------------------- spinbot
  let _spinAngle = 0;
  function spinbotStep(sf) {
    if (!settings.spinbot || !sf || !sf.self) return;
    _spinAngle += (settings.spinSpeed || 28) / 400;
    // Only rotate the visual body children; never touch player.rotation.y (that drives the camera)
    for (const child of sf.self.children) {
      let hasCam = false;
      try { child.traverse(o => { if (o.type === 'PerspectiveCamera' || o.isCamera) hasCam = true; }); } catch (e) {}
      if (hasCam) continue;
      child.rotation.y = _spinAngle;
    }
  }

  let noRecoilFiring = false;
  window.addEventListener('mousedown', e => { if (e.button === 0) noRecoilFiring = true; }, true);
  window.addEventListener('mouseup', e => { if (e.button === 0) noRecoilFiring = false; }, true);

  function noRecoilStep(sf, settings) {
    if (!settings.noRecoil || !noRecoilFiring) return;
    if (window.__krInput && window.__krInput.count && window.__krInput.count() > 0) {
      window.__krInput.fire(0, -(settings.recoilStr ?? 2.4));
      return;
    }
    if (!sf || !sf.self) return;
    const holder = sf.self.children && sf.self.children[0];
    if (!holder) return;
    holder.rotation.x -= (settings.recoilStr ?? 2.4) * 0.003;
    if (holder.rotation.x < -1.4) holder.rotation.x = -1.4;
  }

  let bhopT = 0;
  function bhopStep(settings) {
    if (!settings.bhop) return;
    if (!document.pointerLockElement) return;
    const now = performance.now();
    if (now - bhopT < 50) return;
    bhopT = now;
    if (window.__krInput && window.__krInput.key) { window.__krInput.key('Space', ' '); return; }
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
    setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true })), 25);
  }

  let _trigLastFire = 0;
  function triggerStep() {
    if (!settings.trigger) return;
    if (!aim.on || aim.err == null || aim.err > (settings.triggerPx || 8)) return;
    const now = performance.now();
    if (now - _trigLastFire < (settings.triggerDelay || 120)) return;
    _trigLastFire = now;
    if (settings.missChance && Math.random() * 100 < settings.missChance) return;
    const tgt = state.canvas || document;
    tgt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
    setTimeout(() => tgt.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 })),
      settings.triggerRelease ?? 60);
  }

  let _saLastFire = 0;
  function silentAimStep(sf) {
    if (!settings.silentAim || !sf || !sf.self) return;
    const now = performance.now();
    if (now - _saLastFire < (settings.triggerDelay || 120)) return;
    const picked = pickTarget(sf);
    if (!picked) return;
    const t = picked.t;
    const pct = (settings.aimHeightPct ?? 55) / 100;
    const h = settings.playerHeight || 15;
    const tx = t.world.x, ty = t.world.y + h * pct + (settings.aimYOffset || 0), tz = t.world.z;
    const self = sf.self;
    const ddx = tx - self.position.x, ddy = ty - self.position.y, ddz = tz - self.position.z;
    const flat = Math.hypot(ddx, ddz);
    if (!flat) return;
    const origYaw = self.rotation.y;
    const holder = self.children && self.children[0];
    const origPitch = holder ? holder.rotation.x : null;
    self.rotation.y = Math.atan2(ddx, ddz) + Math.PI;
    if (holder) holder.rotation.x = Math.atan2(ddy, flat);
    if (Math.random() * 100 < (settings.hitChance ?? 100)) {
      const tgt = state.canvas || document;
      tgt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      setTimeout(() => tgt.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 })), 50);
    }
    _saLastFire = now;
    requestAnimationFrame(() => {
      try {
        self.rotation.y = origYaw;
        if (holder && origPitch !== null) holder.rotation.x = origPitch;
      } catch (e) {}
    });
  }

  // ---------------------------------------------------------- wall check
  let _wallMeshes = [], _wallMeshTs = 0;

  function refreshWallMeshes() {
    const now = performance.now();
    if (now - _wallMeshTs < 2000) return;
    _wallMeshTs = now;
    const st = window.__krScene;
    if (!st || !st.scene) return;
    const list = [];
    st.scene.traverse(obj => {
      if (list.length > 400) return;
      if (!obj.isMesh || !obj.geometry || !obj.matrixWorld) return;
      if (!obj.geometry.boundingBox) { try { obj.geometry.computeBoundingBox(); } catch (e) { return; } }
      const bb = obj.geometry.boundingBox;
      if (!bb) return;
      const me = obj.matrixWorld.elements;
      const sx = Math.abs(me[0]) + Math.abs(me[4]) + Math.abs(me[8]);
      const sy = Math.abs(me[1]) + Math.abs(me[5]) + Math.abs(me[9]);
      const sz = Math.abs(me[2]) + Math.abs(me[6]) + Math.abs(me[10]);
      const ex = (bb.max.x - bb.min.x) * 0.5 * sx;
      const ey = (bb.max.y - bb.min.y) * 0.5 * sy;
      const ez = (bb.max.z - bb.min.z) * 0.5 * sz;
      if (Math.min(ex, ey, ez) < 0.4) return;
      list.push({ wx: me[12], wy: me[13], wz: me[14], ex, ey, ez });
    });
    _wallMeshes = list;
  }

  function wallCheck(camPos, targetPos) {
    if (!settings.wallCheck) return true;
    refreshWallMeshes();
    const dx = targetPos.x - camPos.x, dy = targetPos.y - camPos.y, dz = targetPos.z - camPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (!dist) return true;
    const nx = dx / dist, ny = dy / dist, nz = dz / dist;
    for (const m of _wallMeshes) {
      const cx = camPos.x - m.wx, cy = camPos.y - m.wy, cz = camPos.z - m.wz;
      let tmin = -Infinity, tmax = Infinity;
      for (const [o, d, e] of [[cx, nx, m.ex], [cy, ny, m.ey], [cz, nz, m.ez]]) {
        if (Math.abs(d) < 1e-8) { if (Math.abs(o) > e) { tmin = Infinity; break; } continue; }
        const t1 = (-e - o) / d, t2 = (e - o) / d;
        tmin = Math.max(tmin, Math.min(t1, t2));
        tmax = Math.min(tmax, Math.max(t1, t2));
      }
      if (tmax >= tmin && tmin > 0.3 && tmin < dist * 0.9) return false;
    }
    return true;
  }

  // ------------------------------------------------------------ frame loop
  function frame() {
    if (!state.running) return;
    const overlay = ensureOverlay();
    const esp = state.esp;

    const sf = sceneFrame();
    applyChams(sf, settings);
    applyWorld(sf, settings);

    if (settings.esp || settings.crosshair) {
      overlay.style.display = 'block';
      if (sf) {
        esp.render({
          proj: sf.proj,
          view: sf.view,
          camPos: sf.camPos,
          players: sf.players.map(p => ({
            pos: { x: p.x, y: p.y, z: p.z },
            height: settings.playerHeight || 15,
            name: p.name || 'player',
            health: typeof p.health === 'number' ? p.health : null,
            maxHealth: 100,
            bones: p.bones || [],
            ally: (() => {
              if (!settings.teamCheck) return false;
              const ti = teamInfo(p.x, p.z);
              return !!(ti && ti.ally);
            })(),
            visible: wallCheck(sf.camPos, { x: p.x, y: p.y, z: p.z }),
            isSelf: false,
          })),
        });
        state.blobs = sf.players;
      } else {
        const blobs = state.scan.enabled ? scanFrame() : [];
        state.blobs = blobs;
        const ctx = esp.ctx;
        ctx.clearRect(0, 0, esp.w, esp.h);
        ctx.save();
        for (const b of blobs) {
          const hue = settings.enemyHue;
          const col = `hsl(${hue} 100% 58%)`;
          ctx.strokeStyle = col;
          ctx.lineWidth = settings.thickness;
          if (settings.glow) { ctx.shadowColor = col; ctx.shadowBlur = settings.glowBlur; }
          ctx.beginPath();
          ctx.rect(b.x / (window.devicePixelRatio || 1), b.y / (window.devicePixelRatio || 1),
                   b.w / (window.devicePixelRatio || 1), b.h / (window.devicePixelRatio || 1));
          ctx.stroke();
        }
        ctx.restore();
      }
      drawAimHud(esp, settings);
    } else {
      // still need to draw crosshair even when ESP is off
      if (settings.crosshair && esp) {
        const ctx = esp.ctx;
        ctx.clearRect(0, 0, esp.w, esp.h);
        esp.drawCrosshair();
        overlay.style.display = 'block';
      } else {
        overlay.style.display = 'none';
      }
    }

    window.__krTP = { on: !!settings.thirdPerson, dist: settings.tpDist || 4, height: settings.tpHeight || 1.5 };
    if (sf && sf.self && !sf.self._krTpHooked) {
      try {
        let _tpVal = !!sf.self.thirdPerson;
        Object.defineProperty(sf.self, 'thirdPerson', {
          get() { return window.__krTP && window.__krTP.on ? true : _tpVal; },
          set(v) { _tpVal = v; },
          configurable: true,
        });
        sf.self._krTpHooked = true;
      } catch (e) {}
    }

    aimStep(sf);
    triggerStep();
    silentAimStep(sf);
    spinbotStep(sf);
    noRecoilStep(sf, settings);
    bhopStep(settings);

    state.frames = (state.frames || 0) + 1;
    requestAnimationFrame(frame);
  }

  function drawAimHud(esp, settings) {
    if (!settings.aimbot || !settings.aimFovCircle) return;
    const ctx = esp.ctx;
    const cx = esp.w / 2, cy = esp.h / 2;
    const fovPx = (settings.fov / 100) * Math.max(esp.w, esp.h) * 0.5;
    const col = settings.fovCircleColor || '#5ef0ff';
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, fovPx, 0, Math.PI * 2);
    if (settings.fovCircleFilled) {
      ctx.fillStyle = col.replace('#', '') && 'rgba(94,240,255,0.06)';
      ctx.fill();
    }
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = settings.fovCircleThickness || 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (esp.lock) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(esp.lock.x, esp.lock.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ------------------------------------------------------------ public API
  const api = {
    get settings() { return settings; },
    get tap() { return tap; },
    get blobs() { return state.blobs; },
    get esp() { return state.esp; },
    get running() { return state.running; },
    get canvas() { return state.canvas; },
    start() {
      if (state.running) return;
      try {
        if (!document.documentElement) { setTimeout(() => api.start(), 100); return; }
        ensureOverlay();
        state.running = true;
        requestAnimationFrame(frame);
      } catch (e) {
        state.startError = String(e && e.message || e);
        setTimeout(() => api.start(), 200);
      }
    },
    stop() { state.running = false; },
    scan: state.scan,
    calibrate() {
      // report the dominant hues currently on screen, so the bands can be set
      const src = findGameCanvas();
      if (!src) return null;
      const c = document.createElement('canvas');
      c.width = 160; c.height = 90;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, 0, 0, 160, 90);
      const d = g.getImageData(0, 0, 160, 90).data;
      const buckets = new Array(36).fill(0);
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
        if (max < 40) continue;
        const sat = (max - min) / max;
        if (sat < 0.4) continue;
        const dd = max - min;
        let hue = max === r ? 60 * (((gg - b) / dd) % 6)
          : max === gg ? 60 * ((b - r) / dd + 2)
          : 60 * ((r - gg) / dd + 4);
        if (hue < 0) hue += 360;
        buckets[Math.floor(hue / 10)]++;
      }
      return buckets.map((n, i) => ({ hue: i * 10, n })).filter(x => x.n > 8).sort((a, b) => b.n - a.n);
    },
  };

  window.__krlab = api;

  // what fields does our own player object actually carry? The engine objects
  // used by public scripts expose team/thirdPerson/recoilAnimY; this records
  // whether ours do, so the menu can show it without opening DevTools.
  window.__krSelfInfo = { keys: 0, team: false, third: false, recoil: false, sample: '' };
  setInterval(() => {
    const st = window.__krScene;
    if (!st || !st.scene) return;
    for (const ch of st.scene.children) {
      if (!ch || ch.isObject3D !== true || !ch.children || !ch.children[0]) continue;
      let cam = null;
      try { cam = ch.children[0].children && ch.children[0].children[0]; } catch (e) {}
      if (!cam || cam.type !== 'PerspectiveCamera') continue;
      const k = Object.keys(ch);
      window.__krSelfInfo = {
        keys: k.length,
        team: 'team' in ch,
        third: 'thirdPerson' in ch,
        recoil: 'recoilAnimY' in ch,
        sample: k.slice(0, 6).join(','),
      };
      return;
    }
  }, 1000);

  // vivid colours: a CSS filter on the game canvas. Cheap, reversible, and it
  // does not touch the engine's own rendering.
  try {
    const paint = () => {
      const g = [...document.querySelectorAll('canvas')]
        .filter(c => c.id !== 'krlab-overlay' && c.width > 600)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (g) g.style.filter = 'saturate(2) contrast(1.08) brightness(1.05)';
    };
    paint();
    setInterval(paint, 2000);
  } catch (e) {}

  // ---------------------------------------------------------- lock feedback
  // Chrome refuses pointer lock when the window is not focused and normal,
  // and Krunker reacts by silently returning to "CLICK TO PLAY". Say why.
  function toast(msg) {
    try {
      let el = document.getElementById('krlab-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'krlab-toast';
        el.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);' +
          'z-index:2147483200;padding:10px 16px;border-radius:4px;' +
          'background:rgba(10,10,14,.92);border:1px solid rgba(255,80,110,.5);' +
          'color:#ffd7de;font:12px/1.4 ui-monospace,monospace;letter-spacing:.4px;' +
          'pointer-events:none;max-width:70vw;text-align:center';
        (document.body || document.documentElement).appendChild(el);
      }
      el.textContent = msg;
      el.style.opacity = '1';
      clearTimeout(el._t);
      el._t = setTimeout(() => { el.style.opacity = '0'; }, 4000);
    } catch (e) {}
  }

  // Do NOT take the pointer lock ourselves. Krunker enters its playing state in
  // its own click handler; if the lock is already held by the time that handler
  // runs, it skips the transition and the camera stays frozen. We only report
  // the failure case.
  document.addEventListener('pointerlockerror', () => {
    toast('Chrome weigerde muislock. Zet het venster naar voren en klik opnieuw.');
  }, true);

  // ---- viewmodel relay: page world -> isolated -> iframe
  let vmx = 0, vmy = 0, vmFire = false;
  const vmKeys = Object.create(null);
  window.addEventListener('mousemove', e => { vmx += e.movementX || 0; vmy += e.movementY || 0; }, true);
  window.addEventListener('mousedown', e => { if (e.button === 0) vmFire = true; }, true);
  window.addEventListener('keydown', e => { vmKeys[e.code] = true; }, true);
  window.addEventListener('keyup', e => { vmKeys[e.code] = false; }, true);

  let vmRelay = null;
  function startVmRelay() {
    if (vmRelay) return;
    vmRelay = setInterval(() => {
    document.dispatchEvent(new CustomEvent('kr-vm', {
      detail: {
        dx: vmx, dy: vmy, fire: vmFire,
        ads: !!vmKeys.KeyF,
        strafe: (vmKeys.KeyD ? 1 : 0) - (vmKeys.KeyA ? 1 : 0),
      },
    }));
    vmx = 0; vmy = 0; vmFire = false;
    }, 16);
  }

  document.dispatchEvent(new CustomEvent('kr-vm-toggle', { detail: { on: !!settings.viewmodel } }));
  let housekeeping = null;
  function startHousekeeping() {
    if (housekeeping) return;
    housekeeping = setInterval(() => {
    // re-assert: the iframe can be created after the first toggle
    document.dispatchEvent(new CustomEvent('kr-vm-toggle', { detail: { on: !!settings.viewmodel } }));
    // self-heal: a document.write re-parse can drop nodes appended mid-stream
    if (!state.running) api.start();
    const m = api.menu;
    if (m && m.root && !m.root.isConnected && (document.body || document.documentElement)) {
      (document.body || document.documentElement).appendChild(m.root);
    }
    if (state.overlay && !state.overlay.isConnected) { state.overlay = null; state.esp = null; }
    // player skin lives in the page realm, driven straight from settings
    const sk = window.__krSkin;
    if (sk && sk.on !== !!settings.skin) sk.on = !!settings.skin;
    if (sk && sk.state && settings.playerHeight !== sk.state.height) {
      sk.height = settings.playerHeight;
    }
    }, 400);
  }

  // the menu is built on demand: an empty page before the lock is what keeps
  // Krunker's own click handler happy
  function ensureMenu() {
    if (api.menu) return api.menu;
    if (!window.KRMenu) return null;
    try { api.menu = window.KRMenu.build(KR); } catch (e) { return null; }
    return api.menu;
  }
  api.ensureMenu = ensureMenu;

  // ---------------------------------------------------------------- aim
  // Krunker keeps the aim vector on the player object, not on the camera:
  // player.rotation.y is the yaw and player.children[0].rotation.x is the
  // pitch. Writing those is what actually moves where a bullet goes. This is
  // the same mechanism public scripts use.
  const aim = { on: false, err: null, target: null, baseFov: null };

  function pickTarget(sf) {
    if (!sf || !sf.players || !sf.players.length) return null;
    const cx = state.esp.w / 2, cy = state.esp.h / 2;
    const fovPx = (settings.fov / 100) * Math.max(state.esp.w, state.esp.h) * 0.5;
    let best = null, bestD = Infinity;
    for (const t of state.esp.targets) {
      if (settings.teamCheck && t.e && t.e.ally) continue;   // never aim at a teammate
      const p = settings.aimBone === 'head' ? t.head : t.feet;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < fovPx && d < bestD) { bestD = d; best = t; }
    }
    return best ? { t: best, err: bestD } : null;
  }

  function aimStep(sf) {
    const cam = sf && sf.cam;
    if (cam) {
      if (aim.baseFov == null) aim.baseFov = cam.fov;
      if (cam.fov > aim.baseFov + 0.5) aim.baseFov = cam.fov;
    }
    const scoped = cam && aim.baseFov != null && cam.fov < aim.baseFov - 0.5;
    const want = settings.aimbot && (scoped || aimStateKey());
    if (!want || !sf || !sf.self) { aim.on = false; return; }

    const picked = pickTarget(sf);
    if (!picked) { aim.on = false; aim.err = null; return; }

    const t = picked.t;
    // aim height as a fraction of the model: 55% is chest, higher is head.
    // 86% put the crosshair above the head, which is why shots went high.
    const pct = (settings.aimHeightPct != null ? settings.aimHeightPct : 55) / 100;
    const h = settings.playerHeight || 15;
    const tx = t.world.x;
    const ty = t.world.y + h * pct + (settings.aimYOffset || 0);
    const tz = t.world.z;
    const self = sf.self;
    const dx = tx - self.position.x, dy = ty - self.position.y, dz = tz - self.position.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 0.001) return;

    const targetYaw = Math.atan2(dx, dz) + Math.PI;
    const targetPitch = Math.atan2(dy, flat);

    const k = Math.max(0.05, Math.min(1, (settings.aimSpeed || 60) / 100));
    let dyaw = targetYaw - self.rotation.y;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    if (settings.aimHumanize) dyaw += (Math.random() - 0.5) * 0.002 * (settings.aimRandom || 0.1);

    self.rotation.y += dyaw * k;
    const holder = self.children && self.children[0];
    if (holder) {
      const dp = targetPitch - holder.rotation.x;
      holder.rotation.x += dp * k;
    }
    aim.on = true;
    aim.err = Math.round(picked.err);
    aim.target = t.e ? t.e.id : null;
  }

  function aimStateKey() {
    // only the right mouse button holds the assist; no always-on path
    return !!window.__krAimKey;
  }

  window.addEventListener('mousedown', (e) => { if (e.button === 2) window.__krAimKey = true; }, true);
  window.addEventListener('mouseup', (e) => { if (e.button === 2) window.__krAimKey = false; }, true);
  window.addEventListener('blur', () => { window.__krAimKey = false; }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) window.__krAimKey = false; }, true);
  window.__krAimProbe = aim;

  // third person: the engine player object we catch through defineProperty has
  // the same thirdPerson flag the public scripts flip
  setInterval(() => {
    try {
      // try __krPlayers (works with Tampermonkey doc-start)
      const P = window.__krPlayers;
      if (P && P.list) {
        for (const o of P.list) {
          if (o && o.isYou) {
            o.thirdPerson = !!settings.thirdPerson;
            if ('thirdPersonDist' in o) o.thirdPersonDist = settings.tpDist || 4;
            return;
          }
        }
      }
      // fallback: scene self object (works with console injection)
      const st = window.__krScene;
      if (!st || !st.scene) return;
      for (const ch of st.scene.children) {
        if (!ch || ch.isObject3D !== true || !ch.children) continue;
        let cam = null;
        try { cam = ch.children[0] && ch.children[0].children && ch.children[0].children[0]; } catch (e) {}
        if (!cam || cam.type !== 'PerspectiveCamera') continue;
        if ('thirdPerson' in ch) ch.thirdPerson = !!settings.thirdPerson;
        if ('thirdPersonDist' in ch) ch.thirdPersonDist = settings.tpDist || 4;
        return;
      }
    } catch (e) {}
  }, 100);

  KR.unload = () => {
    if (api.menu) api.menu.show(false);
    api.stop();
    const o = document.getElementById('krlab-overlay');
    if (o) o.remove();
  };

  // Dormant until the player is actually in the game. Krunker refuses pointer
  // lock if anything of ours is already active when it asks for it, so nothing
  // starts before document.pointerLockElement exists.
  let canvasWatch = null;
  function startAll() {
    if (state.running) return;
    ensureMenu();          // build it once we are in the game, still hidden
    if (!settings.fov || settings.fov > 60) settings.fov = 60;
    if (!settings.aimSpeed) settings.aimSpeed = 70;
    api.start();
    startVmRelay();
    startHousekeeping();
    if (!canvasWatch) {
      canvasWatch = setInterval(() => {
        if (!state.canvas || !state.canvas.isConnected) findGameCanvas();
      }, 1000);
    }
  }
  function gate() {
    if (!document.pointerLockElement) return;
    startAll();
  }
  document.addEventListener('pointerlockchange', gate, true);
  setInterval(gate, 500);
  gate();
})();
