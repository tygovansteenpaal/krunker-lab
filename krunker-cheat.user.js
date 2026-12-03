// ==UserScript==
// @name         Krunker Lab
// @namespace    krlab
// @version      2.3.0
// @description  ESP, aimbot, spinbot, skin en menu voor krunker.io
// @match        https://krunker.io/*
// @match        https://*.krunker.io/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getResourceURL
// @connect      127.0.0.1
// @resource     tungtung https://github.com/tygovansteenpaal/krunker-lab/releases/download/v1.0.0/tung_tung_tung_sahur.glb
// @require      https://cdn.jsdelivr.net/npm/three@0.134.0/build/three.min.js
// @require      https://cdn.jsdelivr.net/npm/three@0.134.0/examples/js/loaders/GLTFLoader.js
// ==/UserScript==
/* boot badge: proves the script loaded even if the menu fails */
(function () {
  window.__krBoot = window.__krBoot || [];
  window.__krBoot.push('start ' + Date.now());
  var paint = function () {
    if (!document.body) return setTimeout(paint, 200);
    if (document.getElementById('kr-badge')) return;
    var d = document.createElement('div');
    d.id = 'kr-badge';
    d.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483600;' +
      'font:11px ui-monospace,monospace;padding:3px 7px;border-radius:3px;' +
      'background:rgba(10,10,14,.85);color:#b39dff;border:1px solid rgba(179,157,255,.35);' +
      'pointer-events:none;letter-spacing:.5px';
    d.textContent = 'KRUNKER LAB';
    document.body.appendChild(d);
    setInterval(function () {
      var sc = window.__krScene, lab = window.__krlab, inp = window.__krInput;
      var fail = (window.__krBoot || []).filter(function (x) { return x.indexOf('fail') === 0; })[0];
      d.textContent = 'KRUNKER LAB ' +
        (sc && sc.scene ? 'S1' : 'S0') + ' ' +
        (lab && lab.running ? 'R1' : 'R0') + ' ' +
        'H' + (inp ? inp.count() : 0) + ' ' +
        'T' + (lab && lab.esp ? lab.esp.targets.length : 0) +
        (fail ? '  ' + fail.slice(0, 40) : '');
    }, 500);
  };
  paint();
  window.addEventListener('error', function (e) {
    window.__krBoot.push('error ' + (e.message || ''));
  });
})();
/* ---- scene.js ---- */
try {
/* language: JavaScript — krunker/scene.js
 *
 * Krunker simulates in WASM but renders with three.js, and the scene is never
 * put on window. It is reachable because every object is appended to its
 * parent's children array through Array.prototype.push.
 *
 * Two rules that matter:
 *   1. `arguments`, never rest args. A rest array per push is enough overhead to
 *      leave the game on its loading screen.
 *   2. stay armed. The menu, the match and every new game build a fresh Scene,
 *      and the engine captures Array.prototype.push itself, so a hook that
 *      restores itself only ever sees the first scene.
 *
 * The wrapper is therefore permanent and deliberately tiny: one length check,
 * one `isObject3D` read, and a `parent.isScene` read only for real 3d objects.
 */

(() => {
  if (window.__krScene) return;

  const state = { scene: null, found: 0, err: null, swaps: 0 };
  const origPush = Array.prototype.push;
  let hooked = false;

  function adopt(o) {
    let parent = null;
    try {
      if (o.isScene) parent = o;
      else parent = o.parent;
    } catch (e) { return; }
    if (!parent || !parent.isScene) return;
    if (state.scene === parent) return;
    state.scene = parent;
    state.found++;
    window.dispatchEvent(new CustomEvent('kr-scene'));
  }

  function arm() {
    if (hooked) return;
    hooked = true;
    Array.prototype.push = function () {
      const r = origPush.apply(this, arguments);
      if (arguments.length === 1) {
        const o = arguments[0];
        let isObj = false;
        try { isObj = !!o && o.isObject3D === true; } catch (e) { isObj = false; }
        if (isObj) { try { adopt(o); } catch (e) {} }
      }
      // handing the hot path back to the native function is the whole point:
      // a permanent wrapper on every push starves the client's own loading and
      // spawn flow
      if (state.scene) { Array.prototype.push = origPush; hooked = false; }
      return r;
    };
  }

  let armed = false;
  function armWhenPlaying() {
    if (!document.pointerLockElement) return;
    armed = true;
    arm();
  }
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { armed = false; armWhenPlaying(); }
  }, true);
  setInterval(armWhenPlaying, 1000);

  function hasCamera(scene) {
    if (!scene || !scene.children) return false;
    for (let i = 0; i < scene.children.length; i++) {
      const ch = scene.children[i];
      if (!ch || ch.isObject3D !== true || !ch.children || !ch.children[0]) continue;
      try {
        const cam = ch.children[0].children && ch.children[0].children[0];
        if (cam && cam.type === 'PerspectiveCamera') return true;
      } catch (e) {}
    }
    return false;
  }

  // the menu keeps a small scene with lights only; the match builds a new one,
  // so listen again while what we hold has no player camera in it
  setInterval(() => {
    if (!armed) return;
    if (!state.scene || !state.scene.children || !hasCamera(state.scene)) {
      state.scene = null;
      arm();
    }
  }, 2000);

  // No addEventListener patch: Krunker sanity-checks that prototype at click
  // time and refuses pointer lock when it has been replaced. Aim through
  // synthetic events is dead too, so the input tap is gone entirely.

  // The engine marks its player objects with isPlayer/_team when they are
  // created. Hooking defineProperty catches them at that moment, which is how
  // the public scripts get team and the per-player instance data.
  window.__krPlayers = { seen: 0, withTeam: 0, self: null, sample: [], list: [] };
  const origDefine = Object.defineProperty;
  Object.defineProperty = function (obj, prop, desc) {
    try {
      if (obj && obj.isPlayer && obj.id !== -1 && !obj.__krTagged) {
        obj.__krTagged = true;
        window.__krPlayers.seen++;
        window.__krPlayers.list.push(obj);
        if (window.__krPlayers.list.length > 60) window.__krPlayers.list.shift();
      }
    } catch (e) {}
    return origDefine.call(Object, obj, prop, desc);
  };

  setInterval(() => {
    try {
      const P = window.__krPlayers;
      let withTeam = 0, self = null;
      for (const o of P.list) {
        if (o._team != null) withTeam++;
        if (o.isYou) self = { id: o.id, team: o._team, name: o.name };
      }
      P.withTeam = withTeam;
      P.self = self;
    } catch (e) {}
  }, 1000);

  window.__krScene = state;
})();
} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail scene.js ' + (e && e.message)); }
/* ---- cheat.js ---- */
try {
/* language: JavaScript — krunker/cheat.js — core engine, no dependencies
 *
 * Everything here is build-independent: projection math, the overlay renderer,
 * the WebGL matrix tap, the aim humanizer and the skin generator.
 * The only per-build piece is the bridge that hands over { scene, camera, players }.
 */

(function (root) {
  'use strict';

  // ---------------------------------------------------------------- settings
  const DEFAULTS = {
    // master
    esp: true,
    aimbot: false,
    trigger: false,
    skin: true,
    viewmodel: false,

    // esp geometry
    boxes: true,
    boxType: '2D',
    thickness: 1.6,
    boxFill: false,
    fillAlpha: 0.18,
    dynamicBox: true,
    gradient: false,
    gradientAngle: 90,
    gradientAnim: false,
    animSpeed: 30,
    glow: true,
    glowBlur: 14,

    // esp data
    names: true,
    distance: true,
    health: true,
    healthMode: 'reactive',
    ammoBar: false,
    tracer: false,
    tracerOrigin: 'bottom',
    showTeammates: false,
    maxDist: 500,
    skeleton: false,
    offscreenArrows: false,
    offscreenRadius: 200,
    arrowSize: 14,

    // colours (hsl hues kept for the sliders, hex for the new palette)
    enemyHue: 348,
    allyHue: 152,
    boxColor1: '#ff2d55',
    boxColor2: '#ff8ab4',
    glowColor1: '#ff2d55',
    glowColor2: '#7a1030',
    fillColor1: '#ff2d55',
    fillColor2: '#2a0a14',
    textColor: '#ffffff',
    healthColorGood: '#38ef7d',
    healthColorMid: '#f7b733',
    healthColorLow: '#ff2d55',

    // weapon
    noRecoil: false,
    noSpread: false,
    recoilStr: 2.4,

    // third person
    thirdPerson: false,
    tpDist: 4,
    tpHeight: 1.5,

    // spinbot
    spinbot: false,
    spinSpeed: 28,

    // crosshair
    crosshair: true,
    crosshairStyle: 'cross',
    crosshairSize: 6,
    crosshairGap: 4,
    crosshairThickness: 1.5,
    crosshairDot: true,
    crosshairOutline: true,
    crosshairRainbow: true,
    crosshairRainbowSpeed: 60,
    crosshairColor: '#ffffff',

    // aim
    fov: 26,
    aimSmooth: 0.22,
    aimRandom: 0.15,
    aimBone: 'head',
    aimHeightPct: 55,
    aimYOffset: 0,
    aimLead: 60,
    aimReaction: 0,
    aimHumanize: true,
    aimSpeed: 50,
    aimFovCircle: true,
    fovCircleFilled: false,
    fovCircleColor: '#5ef0ff',
    fovCircleThickness: 1,
    stickyTarget: true,
    teamCheck: true,
    silentAim: false,
    hitChance: 100,

    // trigger
    triggerDelay: 120,
    triggerPx: 8,
    thirdPerson: false,
    noRecoil: true,
    recoilPct: 100,
    triggerRelease: 60,
    missChance: 0,

    // player model
    playerHeight: 15,
    chams: false,
    chamColor: '#7a5cff',
    chamWire: false,
    chamGlow: false,
    chamOcclusion: false,

    // world
    worldFov: 0,
    worldAspect: 0,
    customSky: false,
    skyColor: '#0a0a12',
    customLight: false,
    lightIntensity: 1,
    bhop: false,
    wallCheck: false,
    unitScale: 0.2,

    // menu
    keybind: 'Enter',
    textSize: 12,
  };

  const store = {
    key: 'kr.settings.v1',
    _current: null,
    current() {
      if (!this._current) this._current = this.read();
      return this._current;
    },
    read() {
      try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(this.key) || '{}')); }
      catch (e) { return Object.assign({}, DEFAULTS); }
    },
    write(s) {
      try { localStorage.setItem(this.key, JSON.stringify(s)); } catch (e) { /* private mode */ }
    },
  };

  // ------------------------------------------------------------- matrix math
  // column-major, same layout three.js uses for uniforms
  function mul4(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function invert4(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
    inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
    inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
    inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
    inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
    const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (!det) return null;
    const d = 1 / det;
    for (let i = 0; i < 16; i++) inv[i] *= d;
    return inv;
  }

  function xform4(m, x, y, z) {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return {
      x: m[0] * x + m[4] * y + m[8] * z + m[12],
      y: m[1] * x + m[5] * y + m[9] * z + m[13],
      z: m[2] * x + m[6] * y + m[10] * z + m[14],
      w: w,
    };
  }

  // Build a world -> screen projector from raw projection + view matrices.
  function makeProjector(proj, view, width, height) {
    const vp = mul4(proj, view);
    return function project(p) {
      const c = xform4(vp, p.x, p.y, p.z);
      if (c.w <= 0.0001) return null;
      const nx = c.x / c.w;
      const ny = c.y / c.w;
      const nz = c.z / c.w;
      if (nx < -1.6 || nx > 1.6 || ny < -1.6 || ny > 1.6) return null;
      return {
        x: (nx * 0.5 + 0.5) * width,
        y: (-ny * 0.5 + 0.5) * height,
        z: nz,
      };
    };
  }

  // Camera position straight out of the inverse view matrix.
  function cameraPos(view) {
    const inv = invert4(view);
    if (!inv) return null;
    return { x: inv[12], y: inv[13], z: inv[14] };
  }

  // ------------------------------------------------------- WebGL matrix tap
  // three.js (and any WebGL renderer) hands the shader literal uniform names:
  // "projectionMatrix", "viewMatrix", "modelViewMatrix". Minification renames
  // variables, never uniform strings. That is the whole trick: read the matrix
  // the driver receives, not the scene graph the game hides.
  function installGLTap() {
    if (root.__krGLTap) return root.__krGLTap;
    const state = { proj: null, view: null, frame: 0, ts: 0 };
    const locNames = new WeakMap();

    const patch = (protoName) => {
      const proto = root[protoName] && root[protoName].prototype;
      if (!proto || proto.__krPatched) return;
      proto.__krPatched = true;

      const _getLoc = proto.getUniformLocation;
      proto.getUniformLocation = function (program, name) {
        const loc = _getLoc.call(this, program, name);
        if (loc && typeof name === 'string') locNames.set(loc, name);
        return loc;
      };

      const _um4 = proto.uniformMatrix4fv;
      proto.uniformMatrix4fv = function (loc, transpose, value) {
        const n = loc && locNames.get(loc);
        if (n && value && value.length >= 16) {
          if (n === 'projectionMatrix') { state.proj = new Float32Array(value); state.frame++; state.ts = performance.now(); }
          else if (n === 'viewMatrix') { state.view = new Float32Array(value); }
          else if (n === 'cameraPosition') { /* vec3 path handled below */ }
        }
        return _um4.call(this, loc, transpose, value);
      };

      const _u3 = proto.uniform3fv;
      proto.uniform3fv = function (loc, value) {
        const n = loc && locNames.get(loc);
        if (n === 'cameraPosition' && value && value.length >= 3) {
          state.pos = { x: value[0], y: value[1], z: value[2] };
        }
        return _u3.call(this, loc, value);
      };
    };

    patch('WebGL2RenderingContext');
    patch('WebGLRenderingContext');

    root.__krGLTap = state;
    return state;
  }

  // ---------------------------------------------------- WebGL UBO matrix tap
  // Krunker's engine does not push matrices through uniformMatrix4fv. It packs
  // them into uniform buffers. The camera block starts with the projection
  // matrix (m[11] === -1) followed by the view matrix; per-object blocks carry
  // their translation at float offset 12. Hook the upload, not the variable.
  function installUBOTap() {
    if (root.__krUBO) return root.__krUBO;
    const g2 = root.WebGL2RenderingContext;
    if (!g2) return null;
    const P = g2.prototype;
    const st = {
      proj: null, view: null, camPos: null,
      last: null, objects: [], frame: 0, ts: 0,
    };
    const UNIFORM_BUFFER = 0x8A11;

    const _sub = P.bufferSubData;
    P.bufferSubData = function (target, offset, data) {
      if (target === UNIFORM_BUFFER && data && data.length) {
        const f = data instanceof Float32Array ? data : new Float32Array(data.buffer || data);
        // camera block: projection matrix with the -1 in the w row
        if (f.length >= 32 && Math.abs(f[11] + 1) < 1e-3 && Math.abs(f[15]) < 1e-3) {
          st.proj = Array.from(f.subarray(0, 16));
          st.view = Array.from(f.subarray(16, 32));
          st.ts = performance.now();
          st.frame++;
          // third-person: modify view matrix right before GPU upload
          // view is at f[16..31], column-major. f[29]=view[13] (Y trans), f[30]=view[14] (Z trans)
          // f[30] += dist  → camera pulled back (increases Z translation = moves origin backward)
          // f[29] -= height → camera lifted up (decreases Y translation = origin moves higher)
          const tp = root.__krTP;
          if (tp && tp.on) {
            const mod = new Float32Array(f.length);
            mod.set(f);
            mod[30] += (tp.dist || 4);
            mod[29] -= (tp.height || 1.5);
            return _sub.call(this, target, offset, mod);
          }
        } else if (f.length >= 16 && f.length <= 24) {
          // per-object block: translation lands on floats 12..14
          const x = f[12], y = f[13], z = f[14];
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            st.last = { x, y, z };
          }
        }
      }
      return _sub.apply(this, arguments);
    };

    const _draw = P.drawElements;
    P.drawElements = function (mode, count, type, offset) {
      if (st.last && count > 240) {
        st.objects.push({ x: st.last.x, y: st.last.y, z: st.last.z, n: count });
      }
      return _draw.apply(this, arguments);
    };

    root.__krUBO = st;
    return st;
  }

  // ------------------------------------------------------------- sahur skin
  // Procedural fallback texture. The shipped skin uses the real GLB instead.
  // two burnt eye sockets and a carved grin. Returned as a canvas so the
  // bridge can wrap it in a THREE.CanvasTexture (or a WebGL texture).
  function makeSahurCanvas(size) {
    const S = size || 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');

    // base wood
    const base = g.createLinearGradient(0, 0, S, S);
    base.addColorStop(0, '#6b3d1d');
    base.addColorStop(0.45, '#8a5527');
    base.addColorStop(0.7, '#5c3216');
    base.addColorStop(1, '#3d2010');
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);

    // grain
    for (let i = 0; i < 220; i++) {
      const x = Math.random() * S;
      const w = 1 + Math.random() * 3;
      const a = 0.04 + Math.random() * 0.16;
      g.strokeStyle = Math.random() > 0.5 ? `rgba(30,14,6,${a})` : `rgba(190,140,90,${a * 0.6})`;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, 0);
      for (let y = 0; y <= S; y += 24) {
        g.lineTo(x + Math.sin((y / S) * Math.PI * 4 + i) * (6 + Math.random() * 10), y);
      }
      g.stroke();
    }

    // knots
    for (let k = 0; k < 4; k++) {
      const kx = Math.random() * S, ky = Math.random() * S, kr = 18 + Math.random() * 34;
      const rg = g.createRadialGradient(kx, ky, 2, kx, ky, kr);
      rg.addColorStop(0, 'rgba(24,10,4,0.85)');
      rg.addColorStop(0.55, 'rgba(60,30,12,0.5)');
      rg.addColorStop(1, 'rgba(60,30,12,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(kx, ky, kr, 0, Math.PI * 2); g.fill();
    }

    // eye sockets
    const eyeY = S * 0.40, eyeR = S * 0.105;
    for (const ex of [S * 0.35, S * 0.65]) {
      const rg = g.createRadialGradient(ex, eyeY, 2, ex, eyeY, eyeR);
      rg.addColorStop(0, 'rgba(0,0,0,0.95)');
      rg.addColorStop(0.75, 'rgba(12,6,3,0.9)');
      rg.addColorStop(1, 'rgba(12,6,3,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(ex, eyeY, eyeR, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff6d8';
      g.shadowColor = '#ffe08a'; g.shadowBlur = 22;
      g.beginPath(); g.arc(ex, eyeY, eyeR * 0.42, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#120a04';
      g.beginPath(); g.arc(ex, eyeY, eyeR * 0.18, 0, Math.PI * 2); g.fill();
    }

    // carved grin
    g.beginPath();
    g.moveTo(S * 0.24, S * 0.66);
    g.quadraticCurveTo(S * 0.5, S * 0.92, S * 0.76, S * 0.66);
    g.quadraticCurveTo(S * 0.5, S * 0.80, S * 0.24, S * 0.66);
    g.closePath();
    g.fillStyle = 'rgba(8,4,2,0.92)';
    g.fill();
    g.strokeStyle = 'rgba(230,200,150,0.55)';
    g.lineWidth = 2;
    for (let t = 0; t < 9; t++) {
      const px = S * (0.28 + t * 0.06);
      g.beginPath();
      g.moveTo(px, S * 0.685);
      g.lineTo(px + S * 0.012, S * 0.755);
      g.stroke();
    }

    // cracks
    g.strokeStyle = 'rgba(16,8,3,0.7)';
    for (let i = 0; i < 7; i++) {
      let px = Math.random() * S, py = Math.random() * S;
      g.lineWidth = 1 + Math.random() * 1.5;
      g.beginPath(); g.moveTo(px, py);
      for (let s = 0; s < 6; s++) {
        px += (Math.random() - 0.5) * 60;
        py += (Math.random() - 0.5) * 60;
        g.lineTo(px, py);
      }
      g.stroke();
    }

    // brand text
    g.save();
    g.translate(S / 2, S * 0.94);
    g.rotate(-Math.PI / 2);
    g.font = `700 ${Math.round(S * 0.052)}px ui-monospace, monospace`;
    g.fillStyle = 'rgba(255,220,160,0.55)';
    g.textAlign = 'center';
    g.fillText('TUNG TUNG TUNG SAHUR', 0, 0);
    g.restore();

    // gloss
    const gloss = g.createLinearGradient(0, 0, 0, S);
    gloss.addColorStop(0, 'rgba(255,240,210,0.16)');
    gloss.addColorStop(0.5, 'rgba(255,240,210,0)');
    gloss.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = gloss;
    g.fillRect(0, 0, S, S);

    return c;
  }

  // ------------------------------------------------------------- colour util
  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
    if (!m) return { r: 255, g: 45, b: 85 };
    return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
  }

  function withAlpha(hex, a) {
    const c = hexToRgb(hex);
    return `rgba(${c.r},${c.g},${c.b},${a})`;
  }

  function shiftHue(hex, deg) {
    if (!deg) return hex;
    const c = hexToRgb(hex);
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s, l = (max + min) / 2;
    const d = max - min;
    s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    h = (h + deg) % 360;
    const cc = (1 - Math.abs(2 * l - 1)) * s;
    const x = cc * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - cc / 2;
    let rr = 0, gg = 0, bb = 0;
    if (h < 60) { rr = cc; gg = x; }
    else if (h < 120) { rr = x; gg = cc; }
    else if (h < 180) { gg = cc; bb = x; }
    else if (h < 240) { gg = x; bb = cc; }
    else if (h < 300) { rr = x; bb = cc; }
    else { rr = cc; bb = x; }
    const to = v => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return `#${to(rr)}${to(gg)}${to(bb)}`;
  }

  // ------------------------------------------------------------------- ESP
  class Esp {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(root.devicePixelRatio || 1, 2);
      this.settings = store.read();
      this.targets = [];
      this.placed = [];
      this.lock = null;
    }

    resize(w, h) {
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.w = w;
      this.h = h;
    }

    render(frame) {
      const s = this.settings;
      const ctx = this.ctx;
      const W = this.w, H = this.h;
      ctx.clearRect(0, 0, W, H);
      this.targets = [];
      this.placed = [];
      if (!s.esp || !frame || !frame.view) return;

      const proj = makeProjector(frame.proj, frame.view, W, H);
      const cam = cameraPos(frame.view) || frame.camPos;
      const cx = W / 2;
      const t = performance.now() / 1000;
      const shift = s.gradientAnim ? (t * (s.animSpeed / 30) * 40) % 360 : 0;
      const c1 = s.gradient ? shiftHue(s.boxColor1, shift) : s.boxColor1;
      const c2 = s.gradient ? shiftHue(s.boxColor2, shift) : s.boxColor2;

      for (const e of frame.players) {
        if (e.isSelf || !e.pos) continue;
        if (s.wallCheck && e.visible === false) continue;
        const feet = { x: e.pos.x, y: e.pos.y, z: e.pos.z };
        const head = { x: e.pos.x, y: e.pos.y + (e.height || 1.8), z: e.pos.z };
        const dist = cam ? Math.hypot(e.pos.x - cam.x, e.pos.y - cam.y, e.pos.z - cam.z) : 0;
        if (s.maxDist && dist * (s.unitScale || 1) > s.maxDist) continue;

        const f = proj(feet), tp = proj(head);
        if (!f || !tp) continue;

        const hgt = Math.abs(f.y - tp.y);
        const wid = hgt * 0.45;
        const bx = tp.x - wid / 2, by = tp.y;
        const distM = dist * (s.unitScale || 1);

        this.targets.push({
          e, dist,
          head: { x: tp.x, y: tp.y },
          feet: { x: f.x, y: f.y },
          world: feet,
        });

        ctx.save();
        ctx.lineJoin = 'round';

        if (s.boxFill) {
          const g = ctx.createLinearGradient(bx, by, bx + wid, by + hgt);
          g.addColorStop(0, withAlpha(c1, s.fillAlpha));
          g.addColorStop(1, withAlpha(c2, s.fillAlpha));
          ctx.fillStyle = g;
          ctx.fillRect(bx, by, wid, hgt);
        }

        if (s.glow) { ctx.shadowColor = c1; ctx.shadowBlur = s.glowBlur; }
        ctx.strokeStyle = c1;
        ctx.lineWidth = s.thickness;

        if (s.boxes) {
          if (s.boxType === 'Corner') {
            const cl = Math.max(6, Math.min(wid, hgt) * 0.25);
            ctx.beginPath();
            for (const c of [
              [bx, by, bx + cl, by], [bx, by, bx, by + cl],
              [bx + wid, by, bx + wid - cl, by], [bx + wid, by, bx + wid, by + cl],
              [bx, by + hgt, bx + cl, by + hgt], [bx, by + hgt, bx, by + hgt - cl],
              [bx + wid, by + hgt, bx + wid - cl, by + hgt], [bx + wid, by + hgt, bx + wid, by + hgt - cl],
            ]) { ctx.moveTo(c[0], c[1]); ctx.lineTo(c[2], c[3]); }
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.rect(bx, by, wid, hgt);
            ctx.stroke();
          }
        }

        if (s.tracer) {
          const ox = cx, oy = s.tracerOrigin === 'mouse' ? this.h / 2 : H;
          ctx.shadowBlur = 0;
          ctx.strokeStyle = withAlpha(c1, 0.35);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(f.x, f.y);
          ctx.stroke();
        }

        if (s.health && typeof e.health === 'number') {
          const hp = Math.max(0, Math.min(1, e.health / (e.maxHealth || 100)));
          const barX = bx - 6;
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(barX, by, 3, hgt);
          ctx.fillStyle = hp > 0.55 ? s.healthColorGood : hp > 0.28 ? s.healthColorMid : s.healthColorLow;
          ctx.fillRect(barX, by + hgt * (1 - hp), 3, hgt * hp);
        }

        if (s.names || s.distance) {
          ctx.shadowBlur = s.glow ? 8 : 0;
          ctx.font = '600 12px ui-monospace, "SF Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = s.textColor;
          const label = [s.names ? (e.name || 'player') : '', s.distance ? Math.round(distM) + 'm' : '']
            .filter(Boolean).join('  ');
          const lw = ctx.measureText(label).width;
          let ly = by - 7;
          for (let guard = 0; guard < 8; guard++) {
            const hit = this.placed.some(r => Math.abs(r.x - tp.x) < (r.w + lw) / 2 && Math.abs(r.y - ly) < 13);
            if (!hit) break;
            ly -= 13;
          }
          this.placed.push({ x: tp.x, y: ly, w: lw });
          ctx.fillText(label, tp.x, ly);
        }

        // skeleton
        if (s.skeleton && e.bones && e.bones.length) {
          const LINKS = [
            ['head', 'spine'], ['spine', 'hip'],
            ['spine', 'leftShoulder'], ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftHand'],
            ['spine', 'rightShoulder'], ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightHand'],
            ['hip', 'leftKnee'], ['leftKnee', 'leftFoot'],
            ['hip', 'rightKnee'], ['rightKnee', 'rightFoot'],
          ];
          const bmap = {};
          for (const b of e.bones) {
            const p = proj({ x: b.x, y: b.y, z: b.z });
            if (p) bmap[b.name.toLowerCase().replace(/[^a-z]/g, '')] = p;
          }
          ctx.save();
          ctx.strokeStyle = withAlpha(c1, 0.75);
          ctx.lineWidth = 1.2;
          ctx.shadowBlur = 0;
          ctx.beginPath();
          for (const [a, b] of LINKS) {
            const pa = bmap[a], pb = bmap[b];
            if (!pa || !pb) continue;
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
          }
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      }

      this.drawCrosshair();

      // offscreen arrows — drawn after the main loop so they sit on top
      if (s.offscreenArrows) {
        const ar = s.offscreenRadius || 200;
        const as = s.arrowSize || 14;
        for (const t of this.targets) {
          const sx = t.head.x, sy = t.head.y;
          const inView = sx >= 0 && sx <= W && sy >= 0 && sy <= H;
          if (inView) continue;
          const angle = Math.atan2(sy - H / 2, sx - W / 2);
          const ax = W / 2 + Math.cos(angle) * ar;
          const ay = H / 2 + Math.sin(angle) * ar;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(angle + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -as / 2);
          ctx.lineTo(as * 0.4, as / 2);
          ctx.lineTo(-as * 0.4, as / 2);
          ctx.closePath();
          ctx.fillStyle = c1;
          if (s.glow) { ctx.shadowColor = c1; ctx.shadowBlur = 8; }
          ctx.fill();
          ctx.restore();
        }
      }
    }

    drawCrosshair() {
      const s = this.settings;
      if (!s.crosshair) return;
      const ctx = this.ctx;
      const cx = this.w / 2, cy = this.h / 2;
      const t = performance.now() / 1000;
      const size = s.crosshairSize || 6;
      const gap = s.crosshairGap || 4;
      const thick = s.crosshairThickness || 1.5;

      let col = s.crosshairColor || '#ffffff';
      if (s.crosshairRainbow) {
        const hue = (t * (s.crosshairRainbowSpeed || 60)) % 360;
        col = `hsl(${hue.toFixed(0)},100%,65%)`;
      }

      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = thick;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;

      if (s.crosshairOutline) {
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 3;
      }

      const style = s.crosshairStyle || 'cross';
      if (style === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (style === 'dot') {
        ctx.beginPath();
        ctx.arc(cx, cy, thick * 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // cross
        ctx.beginPath();
        ctx.moveTo(cx - gap - size, cy); ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);        ctx.lineTo(cx + gap + size, cy);
        ctx.moveTo(cx, cy - gap - size); ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);        ctx.lineTo(cx, cy + gap + size);
        ctx.stroke();
        if (s.crosshairDot) {
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.arc(cx, cy, thick, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    bestTarget(fovPx, bone) {
      const cx = this.w / 2, cy = this.h / 2;
      let best = null, bestScore = Infinity;
      for (const t of this.targets) {
        const p = bone === 'head' ? t.head : t.feet;
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (d > fovPx) continue;
        if (t.dist < bestScore) { bestScore = t.dist; best = t; }
      }
      return best;
    }
  }

  // ---------------------------------------------------------------- aimbot
  class Aimbot {
    constructor() {
      this.locked = null;
      this.jitter = 0;
    }

    // returns a delta in screen pixels per frame, humanised
    step(esp, settings) {
      const fovPx = (settings.fov / 100) * Math.max(esp.w, esp.h) * 0.5;
      const t = esp.bestTarget(fovPx, settings.aimBone);
      if (!t) { this.locked = null; return null; }
      this.locked = t;
      const cx = esp.w / 2, cy = esp.h / 2;
      const p = settings.aimBone === 'head' ? t.head : t.feet;
      let dx = p.x - cx, dy = p.y - cy;
      const k = settings.aimSmooth;
      dx *= k; dy *= k;
      if (settings.aimHumanize) {
        this.jitter += 0.35;
        dx += Math.sin(this.jitter * 2.7) * 0.9;
        dy += Math.cos(this.jitter * 3.9) * 0.9;
      }
      return { dx, dy, target: t };
    }
  }

  root.KR = {
    DEFAULTS,
    store,
    makeProjector,
    cameraPos,
    installGLTap,
    installUBOTap,
    makeSahurCanvas,
    Esp,
    Aimbot,
    mul4,
    invert4,
  };
})(window);
} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail cheat.js ' + (e && e.message)); }
/* ---- menu.js ---- */
try {
/* language: JavaScript — krunker/menu.js */

(function () {
  'use strict';

  /* ── design tokens ─────────────────────────────────────────────── */
  const C = {
    bg:      '#0b0b0d',
    surf:    '#111114',
    surf2:   '#161619',
    border:  'rgba(255,255,255,.065)',
    acc:     '#ff4b8a',
    accDim:  'rgba(255,75,138,.22)',
    accGlow: 'rgba(255,75,138,.10)',
    text:    '#d0d0d8',
    dim:     '#6b6b7a',
    good:    '#4ade80',
    warn:    '#facc15',
    bad:     '#f87171',
  };

  const CSS = `
  .kr2-root{position:fixed;inset:0;z-index:2147483001;pointer-events:none;
    font-family:ui-monospace,"JetBrains Mono","Cascadia Code",monospace;
    font-size:11px;color:${C.text};-webkit-font-smoothing:antialiased}
  .kr2-root *{font-family:inherit;box-sizing:border-box}

  /* window */
  .kr2-win{pointer-events:auto;position:absolute;left:50%;top:50%;
    transform:translate(-50%,-50%);
    width:min(900px,calc(100vw - 16px));max-height:calc(100vh - 16px);
    background:${C.bg};border:1px solid ${C.border};border-radius:7px;
    overflow:hidden;display:flex;flex-direction:column;
    box-shadow:0 0 0 1px ${C.accDim},0 40px 100px rgba(0,0,0,.9)}

  /* header */
  .kr2-head{display:flex;align-items:center;height:38px;flex:0 0 auto;
    background:#09090b;border-bottom:1px solid ${C.border};padding:0 14px;gap:14px}
  .kr2-brand{font-size:12px;font-weight:700;color:#fff;letter-spacing:.6px;
    display:flex;align-items:center;gap:8px;white-space:nowrap}
  .kr2-brand-dot{width:8px;height:8px;border-radius:50%;background:${C.acc};
    box-shadow:0 0 10px ${C.acc}}
  .kr2-tabs-main{display:flex;gap:0;flex:1}
  .kr2-tab{padding:0 15px;height:38px;display:flex;align-items:center;
    font-size:11px;font-weight:500;color:${C.dim};cursor:pointer;user-select:none;
    border-bottom:2px solid transparent;transition:.12s;letter-spacing:.3px}
  .kr2-tab:hover{color:${C.text}}
  .kr2-tab.on{color:#fff;border-bottom-color:${C.acc};background:${C.accGlow}}
  .kr2-status{font-size:10px;color:${C.dim};white-space:nowrap;
    display:flex;align-items:center;gap:5px}
  .kr2-led{width:6px;height:6px;border-radius:50%;background:${C.bad};flex:0 0 auto}
  .kr2-led.live{background:${C.good};box-shadow:0 0 6px ${C.good}}

  /* sub-tabs */
  .kr2-subs{display:flex;gap:1px;background:${C.surf};
    border-bottom:1px solid ${C.border};flex:0 0 auto;padding:0 14px}
  .kr2-sub{padding:0 12px;height:27px;display:flex;align-items:center;
    font-size:10.5px;color:${C.dim};cursor:pointer;user-select:none;
    border-bottom:1px solid transparent;transition:.1s;margin-bottom:-1px;
    letter-spacing:.2px}
  .kr2-sub:hover{color:${C.text}}
  .kr2-sub.on{color:${C.acc};border-bottom-color:${C.acc}}

  /* body */
  .kr2-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:11px;
    display:grid;grid-template-columns:1fr 1fr;gap:9px;align-content:start}
  .kr2-body::-webkit-scrollbar{width:4px}
  .kr2-body::-webkit-scrollbar-thumb{background:#222229;border-radius:2px}

  /* panel */
  .kr2-panel{border:1px solid ${C.border};border-radius:4px;background:${C.surf};
    padding:8px 10px 10px;display:flex;flex-direction:column;gap:1px}
  .kr2-panel.wide{grid-column:1/-1}
  .kr2-ptitle{font-size:9.5px;font-weight:700;color:#666;text-transform:uppercase;
    letter-spacing:.9px;margin-bottom:7px;padding-bottom:5px;
    border-bottom:1px solid ${C.border}}

  /* checkbox */
  .kr2-chk{display:flex;align-items:center;gap:7px;cursor:pointer;
    user-select:none;min-height:22px;color:#a0a0ad;font-size:11px;width:100%;
    transition:.08s}
  .kr2-chk:hover{color:${C.text}}
  .kr2-box{width:11px;height:11px;border:1px solid #2e2e38;background:#0d0d10;
    flex:0 0 auto;position:relative;border-radius:2px;transition:.1s}
  .kr2-chk.on .kr2-box{background:${C.acc};border-color:${C.acc};
    box-shadow:0 0 8px ${C.accDim}}
  .kr2-chk.on .kr2-box::after{content:'';position:absolute;left:2px;top:-1px;
    width:5px;height:8px;border:solid #000;border-width:0 2px 2px 0;
    transform:rotate(40deg)}
  .kr2-chk.on{color:#e4e4ee}

  /* row */
  .kr2-row{display:flex;align-items:center;justify-content:space-between;
    min-height:21px;gap:8px}
  .kr2-row .k{color:#8e8e9e;font-size:11px;white-space:nowrap;flex:1}
  .kr2-row .v{color:${C.acc};font-size:10.5px;font-variant-numeric:tabular-nums;
    white-space:nowrap}

  /* slider */
  .kr2-sl{margin:2px 0 4px}
  .kr2-sl-head{display:flex;align-items:center;justify-content:space-between;
    margin-bottom:3px}
  .kr2-sl-head .k{color:#8e8e9e;font-size:11px}
  .kr2-sl-head .v{color:${C.acc};font-size:10.5px;font-variant-numeric:tabular-nums}
  .kr2-sl input[type=range]{-webkit-appearance:none;appearance:none;
    width:100%;height:2px;border-radius:1px;outline:none;cursor:ew-resize;
    background:linear-gradient(to right,${C.acc} var(--p,50%),#1d1d24 var(--p,50%))}
  .kr2-sl input::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:9px;
    border-radius:2px;background:${C.acc};cursor:ew-resize;
    box-shadow:0 0 5px ${C.accDim}}

  /* select */
  .kr2-sel{width:100%;height:22px;background:#0d0d10;border:1px solid #24242c;
    color:#c0c0cc;font-size:11px;border-radius:3px;padding:0 6px;
    outline:none;cursor:pointer;font-family:inherit;margin-top:3px}
  .kr2-sel:focus{border-color:${C.accDim}}

  /* color */
  .kr2-color{display:flex;align-items:center;justify-content:space-between;
    min-height:22px;gap:8px}
  .kr2-color span{color:#8e8e9e;font-size:11px;flex:1}
  .kr2-color input{width:30px;height:16px;border:1px solid #24242c;border-radius:2px;
    background:none;padding:0;cursor:pointer}
  .kr2-color input::-webkit-color-swatch-wrapper{padding:1px}
  .kr2-color input::-webkit-color-swatch{border:0;border-radius:1px}

  /* button */
  .kr2-btn{width:100%;height:24px;display:flex;align-items:center;
    justify-content:center;border:1px solid #202028;border-radius:3px;
    color:#a0a0ae;background:#0d0d10;font-size:11px;font-family:inherit;
    cursor:pointer;user-select:none;transition:.1s;letter-spacing:.2px;margin:2px 0}
  .kr2-btn:hover{background:#181820;color:#fff;border-color:${C.accDim}}
  .kr2-btn.acc{background:${C.acc};color:#000;border:none;font-weight:700}
  .kr2-btn.acc:hover{filter:brightness(1.12)}

  /* input */
  .kr2-inp{width:100%;height:22px;background:#0d0d10;border:1px solid #202028;
    color:#d0d0da;font:inherit;font-size:11px;padding:0 7px;outline:none;
    border-radius:3px;margin:3px 0}
  .kr2-inp:focus{border-color:${C.accDim}}

  /* config list */
  .kr2-list{border:1px solid #202028;border-radius:3px;background:#0d0d10;
    max-height:88px;overflow:auto;margin:4px 0}
  .kr2-item{height:21px;display:flex;align-items:center;padding:0 8px;
    font-size:11px;color:#77778a;cursor:pointer;
    border-bottom:1px solid rgba(255,255,255,.03)}
  .kr2-item:hover{background:#14141c;color:#e0e0e8}
  .kr2-item.on{background:${C.accGlow};color:${C.acc};box-shadow:inset 2px 0 0 ${C.acc}}

  /* footer */
  .kr2-foot{flex:0 0 auto;height:19px;display:flex;align-items:center;
    padding:0 14px;border-top:1px solid ${C.border};background:#09090b;
    color:#333340;font-size:9.5px;letter-spacing:.5px}
  .kr2-foot .r{margin-left:auto;color:#22222c}
  `;

  /* ── element helpers ─────────────────────────────────────────────── */
  function h(tag, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  function panel(title, wide) {
    const p = h('div', 'kr2-panel' + (wide ? ' wide' : ''));
    const t = h('div', 'kr2-ptitle');
    t.textContent = title;
    p.appendChild(t);
    return p;
  }

  function chk(label, key, KR) {
    const s = KR.store.current();
    const w = h('div', 'kr2-chk ' + (s[key] ? 'on' : ''));
    const b = h('div', 'kr2-box');
    const l = h('span');
    l.textContent = label;
    w.appendChild(b); w.appendChild(l);
    w.addEventListener('click', () => {
      const st = KR.store.current();
      st[key] = !st[key];
      KR.store.write(st);
      w.className = 'kr2-chk ' + (st[key] ? 'on' : '');
    });
    return w;
  }

  function sl(label, key, min, max, step, fmt, KR) {
    const s = KR.store.current();
    const f = fmt || (v => v);
    const pct = v => ((v - min) / (max - min) * 100).toFixed(1) + '%';
    const wrap = h('div', 'kr2-sl');
    const head = h('div', 'kr2-sl-head');
    const kk = h('span', 'k'); kk.textContent = label;
    const vv = h('span', 'v'); vv.textContent = f(s[key] ?? min);
    head.appendChild(kk); head.appendChild(vv);
    wrap.appendChild(head);
    const inp = h('input');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
    inp.value = s[key] ?? min;
    inp.style.setProperty('--p', pct(+inp.value));
    inp.addEventListener('input', () => {
      const st = KR.store.current();
      st[key] = +inp.value;
      KR.store.write(st);
      vv.textContent = f(+inp.value);
      inp.style.setProperty('--p', pct(+inp.value));
    });
    wrap.appendChild(inp);
    return wrap;
  }

  function sel(label, key, opts, KR) {
    const s = KR.store.current();
    const wrap = h('div', '');
    const row = h('div', 'kr2-row');
    const kk = h('span', 'k'); kk.textContent = label;
    row.appendChild(kk); wrap.appendChild(row);
    const el = h('select', 'kr2-sel');
    opts.forEach(o => {
      const opt = h('option');
      opt.value = o; opt.textContent = o;
      if ((s[key] || opts[0]) === o) opt.selected = true;
      el.appendChild(opt);
    });
    el.addEventListener('change', () => {
      const st = KR.store.current();
      st[key] = el.value;
      KR.store.write(st);
    });
    wrap.appendChild(el);
    return wrap;
  }

  function color(label, key, KR) {
    const s = KR.store.current();
    const row = h('div', 'kr2-color');
    const sp = h('span'); sp.textContent = label;
    const inp = h('input');
    inp.type = 'color'; inp.value = s[key] || '#ffffff';
    inp.addEventListener('input', () => {
      const st = KR.store.current();
      st[key] = inp.value;
      KR.store.write(st);
    });
    row.appendChild(sp); row.appendChild(inp);
    return row;
  }

  function btn(label, fn, acc) {
    const b = h('button', 'kr2-btn' + (acc ? ' acc' : ''));
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  /* ── tab content ─────────────────────────────────────────────────── */
  function tabLegit(body, KR) {
    const aim = panel('Aimbot');
    aim.appendChild(chk('Enabled  [hold MB2]', 'aimbot', KR));
    aim.appendChild(sl('Speed', 'aimSpeed', 5, 100, 1, v => v + '%', KR));
    aim.appendChild(sl('FOV', 'fov', 1, 180, 1, v => v + '°', KR));
    aim.appendChild(sl('Smoothing', 'aimSmooth', 0, 1, 0.01, v => (v * 100).toFixed(0) + '%', KR));
    aim.appendChild(sl('Randomness', 'aimRandom', 0, 1, 0.01, v => (v * 100).toFixed(0) + '%', KR));
    aim.appendChild(sl('Y Offset', 'aimYOffset', -5, 5, 0.1, v => v.toFixed(1), KR));
    aim.appendChild(sl('Aim Height %', 'aimHeightPct', 0, 100, 1, v => v + '%', KR));
    aim.appendChild(sel('Target Bone', 'aimBone', ['head', 'chest', 'feet'], KR));
    aim.appendChild(chk('Team Check', 'teamCheck', KR));
    aim.appendChild(chk('Humanize', 'aimHumanize', KR));
    aim.appendChild(chk('Sticky Target', 'stickyTarget', KR));
    aim.appendChild(chk('Draw FOV Circle', 'aimFovCircle', KR));
    body.appendChild(aim);

    const col = h('div', '');
    col.style.cssText = 'display:flex;flex-direction:column;gap:9px';

    const sa = panel('Silent Aim');
    sa.appendChild(chk('Enabled', 'silentAim', KR));
    sa.appendChild(sl('Hit Chance', 'hitChance', 0, 100, 1, v => v + '%', KR));
    col.appendChild(sa);

    const tb = panel('Triggerbot');
    tb.appendChild(chk('Enabled', 'trigger', KR));
    tb.appendChild(sl('Delay', 'triggerDelay', 0, 500, 5, v => v + 'ms', KR));
    tb.appendChild(sl('Release', 'triggerRelease', 0, 200, 5, v => v + 'ms', KR));
    tb.appendChild(sl('Miss Chance', 'missChance', 0, 100, 1, v => v + '%', KR));
    col.appendChild(tb);

    body.appendChild(col);
  }

  function tabRage(body, KR) {
    const sp = panel('Spinbot');
    sp.appendChild(chk('Enabled', 'spinbot', KR));
    sp.appendChild(sl('Speed', 'spinSpeed', 5, 80, 1, v => v + '', KR));
    body.appendChild(sp);

    const wm = panel('Weapon Mods');
    wm.appendChild(chk('No Recoil', 'noRecoil', KR));
    wm.appendChild(sl('Recoil Strength', 'recoilStr', 0, 8, 0.1, v => v.toFixed(1), KR));
    wm.appendChild(chk('No Spread', 'noSpread', KR));
    body.appendChild(wm);

    const mv = panel('Movement');
    mv.appendChild(chk('Auto Bhop', 'bhop', KR));
    body.appendChild(mv);

    const tp = panel('Third Person');
    tp.appendChild(chk('Enabled', 'thirdPerson', KR));
    tp.appendChild(sl('Distance', 'tpDist', 1, 12, 0.5, v => v.toFixed(1), KR));
    tp.appendChild(sl('Height', 'tpHeight', 0, 5, 0.25, v => v.toFixed(2), KR));
    body.appendChild(tp);
  }

  function tabVisuals(body, sub, KR) {
    if (sub === 'Players') {
      const esp = panel('Player ESP');
      esp.appendChild(chk('Enabled', 'esp', KR));
      esp.appendChild(chk('Bounding Boxes', 'boxes', KR));
      esp.appendChild(sel('Box Type', 'boxType', ['2D', 'Corner'], KR));
      esp.appendChild(sl('Thickness', 'thickness', 0.5, 4, 0.1, v => v.toFixed(1) + 'px', KR));
      esp.appendChild(chk('Dynamic Box', 'dynamicBox', KR));
      esp.appendChild(chk('Box Fill', 'boxFill', KR));
      esp.appendChild(sl('Fill Alpha', 'fillAlpha', 0, 0.6, 0.01, v => (v * 100).toFixed(0) + '%', KR));
      esp.appendChild(chk('Box Glow', 'glow', KR));
      esp.appendChild(sl('Glow Strength', 'glowBlur', 0, 30, 1, v => v + 'px', KR));
      esp.appendChild(chk('Health Bar', 'health', KR));
      esp.appendChild(chk('Names', 'names', KR));
      esp.appendChild(chk('Distance', 'distance', KR));
      esp.appendChild(chk('Tracer', 'tracer', KR));
      esp.appendChild(chk('Skeleton', 'skeleton', KR));
      esp.appendChild(chk('Offscreen Arrows', 'offscreenArrows', KR));
      esp.appendChild(chk('Wall Check (visible only)', 'wallCheck', KR));
      esp.appendChild(sl('Max Distance', 'maxDist', 20, 1000, 10, v => v + 'm', KR));
      body.appendChild(esp);

      const th = panel('Colors');
      th.appendChild(color('Box Color', 'boxColor1', KR));
      th.appendChild(color('Box Color 2', 'boxColor2', KR));
      th.appendChild(color('Glow Color', 'glowColor1', KR));
      th.appendChild(color('Text Color', 'textColor', KR));
      th.appendChild(color('HP Good', 'healthColorGood', KR));
      th.appendChild(color('HP Mid', 'healthColorMid', KR));
      th.appendChild(color('HP Low', 'healthColorLow', KR));
      body.appendChild(th);
    }

    if (sub === 'Chams') {
      const ch = panel('Chams');
      ch.appendChild(chk('Enable Chams', 'chams', KR));
      ch.appendChild(chk('Wireframe', 'chamWire', KR));
      ch.appendChild(color('Cham Color', 'chamColor', KR));
      body.appendChild(ch);
    }

    if (sub === 'World') {
      const wc = panel('Camera');
      wc.appendChild(sl('Custom FOV', 'worldFov', 0, 140, 1, v => v === 0 ? 'off' : v + '°', KR));
      body.appendChild(wc);

      const sc = panel('Scene');
      sc.appendChild(chk('Custom Sky', 'customSky', KR));
      sc.appendChild(color('Sky Color', 'skyColor', KR));
      sc.appendChild(chk('Custom Lighting', 'customLight', KR));
      sc.appendChild(sl('Light Intensity', 'lightIntensity', 0.1, 3, 0.1, v => v.toFixed(1) + 'x', KR));
      body.appendChild(sc);
    }
  }

  function tabMisc(body, KR) {
    const xh = panel('Custom Crosshair');
    xh.appendChild(chk('Enabled', 'crosshair', KR));
    xh.appendChild(chk('Rainbow', 'crosshairRainbow', KR));
    xh.appendChild(chk('Center Dot', 'crosshairDot', KR));
    xh.appendChild(chk('Outline', 'crosshairOutline', KR));
    xh.appendChild(sel('Style', 'crosshairStyle', ['cross', 'circle', 'dot'], KR));
    xh.appendChild(sl('Size', 'crosshairSize', 1, 20, 1, v => v + 'px', KR));
    xh.appendChild(sl('Gap', 'crosshairGap', 0, 15, 1, v => v + 'px', KR));
    xh.appendChild(sl('Thickness', 'crosshairThickness', 1, 5, 0.5, v => v.toFixed(1) + 'px', KR));
    xh.appendChild(sl('Rainbow Speed', 'crosshairRainbowSpeed', 10, 200, 5, v => v + '', KR));
    xh.appendChild(color('Color', 'crosshairColor', KR));
    body.appendChild(xh);

    const iface = panel('Interface');
    iface.appendChild(sl('Text Size', 'textSize', 8, 16, 1, v => v + 'px', KR));
    iface.appendChild(color('FOV Circle Color', 'fovCircleColor', KR));
    body.appendChild(iface);
  }

  function tabConfig(body, KR) {
    const store = KR.store;
    let selectedCfg = null;

    const cr = panel('Create Config', true);
    const nameInp = h('input', 'kr2-inp');
    nameInp.placeholder = 'Config name...';
    cr.appendChild(nameInp);
    cr.appendChild(btn('Save Current Config', () => {
      const name = nameInp.value.trim();
      if (!name) return;
      try {
        const cfgs = JSON.parse(localStorage.getItem('kr.configs') || '{}');
        cfgs[name] = store.current();
        localStorage.setItem('kr.configs', JSON.stringify(cfgs));
        nameInp.value = '';
        rebuild();
      } catch (e) {}
    }, true));
    body.appendChild(cr);

    const mg = panel('Manage');
    const list = h('div', 'kr2-list');

    function rebuild() {
      list.innerHTML = '';
      try {
        const cfgs = JSON.parse(localStorage.getItem('kr.configs') || '{}');
        for (const name of Object.keys(cfgs)) {
          const item = h('div', 'kr2-item' + (name === selectedCfg ? ' on' : ''));
          item.textContent = name;
          item.addEventListener('click', () => {
            selectedCfg = name;
            [...list.children].forEach(c => c.classList.remove('on'));
            item.classList.add('on');
          });
          list.appendChild(item);
        }
      } catch (e) {}
    }
    rebuild();
    mg.appendChild(list);
    mg.appendChild(btn('Load', () => {
      if (!selectedCfg) return;
      try {
        const cfgs = JSON.parse(localStorage.getItem('kr.configs') || '{}');
        if (cfgs[selectedCfg]) { Object.assign(store.current(), cfgs[selectedCfg]); store.write(store.current()); }
      } catch (e) {}
    }));
    mg.appendChild(btn('Delete', () => {
      if (!selectedCfg) return;
      try {
        const cfgs = JSON.parse(localStorage.getItem('kr.configs') || '{}');
        delete cfgs[selectedCfg];
        localStorage.setItem('kr.configs', JSON.stringify(cfgs));
        selectedCfg = null;
        rebuild();
      } catch (e) {}
    }));
    mg.appendChild(btn('Reset Defaults', () => { store.write({}); location.reload(); }));
    body.appendChild(mg);

    const ex = panel('Export / Import');
    const ta = h('textarea', 'kr2-inp');
    ta.style.height = '58px';
    ta.style.resize = 'vertical';
    ta.placeholder = 'Paste config JSON here...';
    ex.appendChild(ta);
    ex.appendChild(btn('Export Current', () => { ta.value = JSON.stringify(store.current(), null, 2); ta.select(); }));
    ex.appendChild(btn('Import from Text', () => {
      try { const c = JSON.parse(ta.value); Object.assign(store.current(), c); store.write(store.current()); ta.value = ''; }
      catch (e) { ta.value = 'Invalid JSON!'; }
    }));
    body.appendChild(ex);
  }

  /* ── main builder ────────────────────────────────────────────────── */
  const TABS = [
    { id: 'legit',   label: 'Legit' },
    { id: 'rage',    label: 'Rage' },
    { id: 'visuals', label: 'Visuals', subs: ['Players', 'Chams', 'World'] },
    { id: 'misc',    label: 'Misc' },
    { id: 'config',  label: 'Config' },
  ];

  function build(KR) {
    if (!document.getElementById('kr2-css')) {
      const s = document.createElement('style');
      s.id = 'kr2-css';
      s.textContent = CSS;
      document.head.appendChild(s);
    }

    const root = h('div', 'kr2-root');
    root.style.display = 'none';

    const win = h('div', 'kr2-win');
    root.appendChild(win);

    /* header */
    const head = h('div', 'kr2-head');
    const brand = h('div', 'kr2-brand');
    const dot = h('div', 'kr2-brand-dot');
    brand.appendChild(dot);
    brand.appendChild(document.createTextNode('KRUNKER LAB'));
    head.appendChild(brand);

    const tabsEl = h('div', 'kr2-tabs-main');
    head.appendChild(tabsEl);

    const status = h('div', 'kr2-status');
    const led = h('div', 'kr2-led');
    const statusTxt = h('span');
    statusTxt.textContent = 'lobby';
    status.appendChild(led);
    status.appendChild(statusTxt);
    head.appendChild(status);
    win.appendChild(head);

    /* sub-tabs bar */
    const subsBar = h('div', 'kr2-subs');
    subsBar.style.display = 'none';
    win.appendChild(subsBar);

    /* body */
    const body = h('div', 'kr2-body');
    win.appendChild(body);

    /* footer */
    const foot = h('div', 'kr2-foot');
    foot.innerHTML = '<span>ENTER to toggle menu</span><span class="r">v2.2.0</span>';
    win.appendChild(foot);

    let activeTab = 'legit';
    const activeSub = {};

    function render() {
      body.innerHTML = '';
      subsBar.innerHTML = '';
      subsBar.style.display = 'none';
      const tab = TABS.find(t => t.id === activeTab);
      if (!tab) return;

      if (tab.subs) {
        subsBar.style.display = 'flex';
        if (!activeSub[activeTab]) activeSub[activeTab] = tab.subs[0];
        tab.subs.forEach(s => {
          const e = h('div', 'kr2-sub ' + (activeSub[activeTab] === s ? 'on' : ''));
          e.textContent = s;
          e.addEventListener('click', () => { activeSub[activeTab] = s; render(); });
          subsBar.appendChild(e);
        });
      }

      if (activeTab === 'legit')   tabLegit(body, KR);
      if (activeTab === 'rage')    tabRage(body, KR);
      if (activeTab === 'visuals') tabVisuals(body, activeSub[activeTab] || 'Players', KR);
      if (activeTab === 'misc')    tabMisc(body, KR);
      if (activeTab === 'config')  tabConfig(body, KR);
    }

    TABS.forEach(tab => {
      const e = h('div', 'kr2-tab ' + (tab.id === activeTab ? 'on' : ''));
      e.textContent = tab.label;
      e.addEventListener('click', () => {
        activeTab = tab.id;
        [...tabsEl.children].forEach(c => c.classList.remove('on'));
        e.classList.add('on');
        render();
      });
      tabsEl.appendChild(e);
    });

    render();

    /* status poller */
    setInterval(() => {
      const sc = window.__krScene, lab = window.__krlab;
      const live = !!(sc && sc.scene && lab && lab.running);
      led.className = 'kr2-led' + (live ? ' live' : '');
      statusTxt.textContent = live
        ? `in-game  T${lab.esp ? lab.esp.targets.length : 0}`
        : 'lobby';
    }, 500);

    const api = {
      root,
      show(v) { root.style.display = v ? '' : 'none'; },
      toggle() { api.show(root.style.display === 'none'); },
    };

    document.addEventListener('keydown', e => {
      if (e.code === 'Enter' || e.key === 'Enter') {
        api.toggle();
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    document.documentElement.appendChild(root);
    return api;
  }

  window.KRMenu = { build };
})();
} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail menu.js ' + (e && e.message)); }
/* ---- bridge.js ---- */
try {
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
} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail bridge.js ' + (e && e.message)); }
/* ---- playerskin.js ---- */
try {
/* language: JavaScript — krunker/playerskin.js
 *
 * Loads the Tung Tung Tung Sahur GLB onto the local player in the Three.js scene.
 *
 * THREE is not a global in Krunker (bundled), so we extract it from the scene
 * objects that the game already created. GLTFLoader is loaded from jsdelivr CDN
 * when needed.
 */

(() => {
  if (window.__krSkin) return;

  // Extract THREE constructors from Krunker's existing scene objects.
  // This avoids loading a second copy of THREE and ensures the game's renderer
  // recognises our objects (same constructor identity = same WeakMap keys).
  function getThree() {
    const st = window.__krScene;
    if (!st || !st.scene) return null;
    const scene = st.scene;
    const T = {};
    try {
      scene.traverse(o => {
        if (o.position && o.position.isVector3 && !T.Vector3) T.Vector3 = o.position.constructor;
        if (o.isGroup && !T.Group) T.Group = o.constructor;
        if (o.isMesh && !T.Mesh) T.Mesh = o.constructor;
        if (o.isMesh && o.geometry && !T.BufferGeometry) T.BufferGeometry = o.geometry.constructor;
        if (o.isMesh && o.geometry && o.geometry.attributes.position && !T.BufferAttribute) {
          T.BufferAttribute = o.geometry.attributes.position.constructor;
        }
        if (o.isMesh && o.material && !T.MeshStandardMaterial) {
          if (o.material.isMeshStandardMaterial) T.MeshStandardMaterial = o.material.constructor;
          else if (o.material.isMeshBasicMaterial && !T.MeshBasicMaterial) T.MeshBasicMaterial = o.material.constructor;
        }
        if (o.isMesh && o.material && o.material.map && o.material.map.isTexture && !T.CanvasTexture) {
          T.CanvasTexture = o.material.map.constructor;
        }
        if (o.geometry && o.geometry.boundingBox && !T.Box3) {
          T.Box3 = o.geometry.boundingBox.constructor;
        }
      });
      // Box3 fallback via geometry compute
      if (!T.Box3) {
        scene.traverse(o => {
          if (T.Box3) return;
          try {
            if (o.geometry) {
              o.geometry.computeBoundingBox();
              if (o.geometry.boundingBox) T.Box3 = o.geometry.boundingBox.constructor;
            }
          } catch (e) {}
        });
      }
      // Fallbacks: MeshStandardMaterial → MeshBasicMaterial, Group → Object3D
      if (!T.MeshStandardMaterial && T.MeshBasicMaterial) T.MeshStandardMaterial = T.MeshBasicMaterial;
      if (!T.Group && scene.children[0]) T.Group = scene.children[0].constructor;
      T.SRGBColorSpace = 'srgb';
    } catch (e) {}
    return T;
  }

  const S = {
    on: true,
    self: null,
    model: null,
    hidden: [],
    height: 15,
    yaw: Math.PI,
    ready: false,
    err: null,
  };

  function findSelf() {
    const st = window.__krScene;
    if (!st || !st.scene || !st.scene.children) return null;
    for (const ch of st.scene.children) {
      if (ch.type !== 'Object3D' || !ch.children || !ch.children[0]) continue;
      let cam = null;
      try { cam = ch.children[0].children && ch.children[0].children[0]; } catch (e) { continue; }
      if (cam && cam.type === 'PerspectiveCamera') return ch;
    }
    return null;
  }

  let src = null;

  function build(T) {
    if (!T.Box3 || !T.Vector3 || !T.Group) return null;
    try {
      const box = new T.Box3().setFromObject(src);
      const size = box.getSize(new T.Vector3());
      const centre = box.getCenter(new T.Vector3());
      const norm = new T.Group();
      src.position.sub(centre);
      norm.add(src);
      norm.scale.setScalar(S.height / Math.max(size.y, 0.001));
      norm.position.y = S.height / 2;
      src.traverse(o => {
        if (o.isMesh && o.material) {
          o.frustumCulled = false;
          if (o.material.map) o.material.map.colorSpace = T.SRGBColorSpace || 'srgb';
        }
      });
      return norm;
    } catch (e) { S.err = 'build: ' + e.message; return null; }
  }

  function hideOriginal(self) {
    const keep = new Set();
    self.traverse((o) => {
      try {
        if (o.children && o.children[0] && o.children[0].type === 'PerspectiveCamera') keep.add(o);
        if (o.type === 'PerspectiveCamera') keep.add(o);
      } catch (e) {}
    });
    self.traverse((o) => {
      if (!o.isMesh || keep.has(o)) return;
      if (o.visible) { o.visible = false; S.hidden.push(o); }
    });
  }

  function showOriginal() {
    for (const ch of S.hidden) ch.visible = true;
    S.hidden = [];
  }

  function attach() {
    if (!src) return;
    const T = getThree();
    if (!T || !T.Box3 || !T.Vector3 || !T.Group) {
      S.err = 'THREE constructors not available yet';
      setTimeout(attach, 800);
      return;
    }
    const self = findSelf();
    if (!self) { S.err = 'no player object yet'; setTimeout(attach, 600); return; }
    if (S.model) S.model.removeFromParent();
    S.self = self;
    try {
      const b = new T.Box3().setFromObject(self);
      const h = b.max.y - b.min.y;
      if (isFinite(h) && h > 0.5) S.height = h;
    } catch (e) {}
    const norm = build(T);
    if (!norm) { setTimeout(attach, 600); return; }
    S.model = norm;
    S.model.rotation.y = S.yaw;
    self.add(S.model);
    hideOriginal(self);
    S.ready = true;
    S.err = null;
    S.debug = {
      children: self.children.map((c) => c.type + (c.isMesh ? ':mesh' : '')),
      hidden: S.hidden.length,
      height: S.height,
      scale: S.model.scale.x,
    };
  }

  function detach() {
    if (S.model) S.model.removeFromParent();
    S.model = null;
    showOriginal();
    S.ready = false;
  }

  window.__krSkin = {
    state: S,
    set on(v) { S.on = v; v ? attach() : detach(); },
    get on() { return S.on; },
    set height(v) { S.height = v; if (S.on) attach(); },
    set yaw(v) { S.yaw = v; if (S.model) S.model.rotation.y = v; },
    refresh: attach,
    detach,
  };

  // Load THREE then GLTFLoader from CDN, then the GLB.
  // THREE must be loaded before GLTFLoader because GLTFLoader extends THREE.Loader.
  function loadScript(url, cb, errCb) {
    const s = document.createElement('script');
    s.src = url;
    s.onload = cb;
    s.onerror = errCb || (() => { S.err = 'script load failed: ' + url; });
    document.head.appendChild(s);
  }

  function ensureThreeAndGLTF(callback) {
    if (window.__GLTFLoader) { callback(window.__GLTFLoader); return; }
    if (window.THREE && window.THREE.GLTFLoader) { window.__GLTFLoader = window.THREE.GLTFLoader; callback(window.__GLTFLoader); return; }

    const v = '0.165.0';
    const base = 'https://cdn.jsdelivr.net/npm/three@' + v;

    if (!window.THREE) {
      loadScript(base + '/build/three.min.js', () => {
        loadScript(base + '/examples/js/loaders/GLTFLoader.js', () => {
          const L = window.THREE && window.THREE.GLTFLoader;
          if (L) { window.__GLTFLoader = L; callback(L); }
          else { S.err = 'GLTFLoader missing after CDN load'; }
        });
      });
    } else {
      loadScript(base + '/examples/js/loaders/GLTFLoader.js', () => {
        const L = window.THREE && window.THREE.GLTFLoader;
        if (L) { window.__GLTFLoader = L; callback(L); }
        else { S.err = 'GLTFLoader missing'; }
      });
    }
  }

  function fetchWithGM(url, onBlob, onErr) {
    if (typeof GM_xmlhttpRequest === 'undefined') { onErr('no GM'); return; }
    GM_xmlhttpRequest({
      method: 'GET',
      url: url,
      responseType: 'arraybuffer',
      onload(res) {
        if (res.status === 200) {
          const blob = new Blob([res.response], { type: 'model/gltf-binary' });
          onBlob(URL.createObjectURL(blob));
        } else { onErr('status ' + res.status); }
      },
      onerror() { onErr('gm fetch error'); },
    });
  }

  function loadGLB(GLTFLoader, url, onGltf, onErr) {
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      // already a local resource, load directly
      try { new GLTFLoader().load(url, onGltf, undefined, e => onErr(String(e))); } catch (e) { onErr(e.message); }
      return;
    }
    // Try GM_xmlhttpRequest (bypasses CSP in Tampermonkey)
    fetchWithGM(url, blobUrl => {
      try { new GLTFLoader().load(blobUrl, onGltf, undefined, e => onErr(String(e))); } catch (e) { onErr(e.message); }
    }, () => {
      // Fallback: direct URL (works for console injection via CORS server)
      try { new GLTFLoader().load(url, onGltf, undefined, e => onErr(String(e))); } catch (e) { onErr(e.message); }
    });
  }

  function tryLoad(GLTFLoader, urls) {
    if (!urls.length) { S.err = 'glb: all urls failed'; return; }
    const url = urls[0];
    loadGLB(GLTFLoader, url,
      gltf => { src = convertToGameTHREE(gltf.scene); attach(); },
      err => { S.err = 'url failed (' + url.slice(0, 40) + '): ' + err; tryLoad(GLTFLoader, urls.slice(1)); }
    );
  }

  // Rebuild the loaded mesh tree using the game's THREE constructors.
  // This avoids mixing two THREE instances in the same scene which can cause
  // silent render failures when the WebGLRenderer's internal Maps don't
  // recognise objects from a different THREE build.
  function convertToGameTHREE(extRoot) {
    const T = getThree();
    if (!T || !T.Group) return extRoot; // fallback: use as-is and hope for the best

    function convert(node) {
      let dst;
      if (node.isMesh && T.Mesh && T.BufferGeometry && T.BufferAttribute) {
        try {
          const geo = new T.BufferGeometry();
          const sg = node.geometry;
          for (const name of Object.keys(sg.attributes)) {
            const a = sg.attributes[name];
            geo.setAttribute(name, new T.BufferAttribute(a.array.slice(), a.itemSize, !!a.normalized));
          }
          if (sg.index) geo.setIndex(new T.BufferAttribute(sg.index.array.slice(), 1));
          sg.groups.forEach(g => geo.addGroup(g.start, g.count, g.materialIndex));

          const srcMat = Array.isArray(node.material) ? node.material[0] : node.material;
          let mat;
          if (T.MeshStandardMaterial && srcMat) {
            mat = new T.MeshStandardMaterial();
            mat.roughness = srcMat.roughness ?? 0.8;
            mat.metalness = srcMat.metalness ?? 0.0;
            if (srcMat.color) mat.color.set(srcMat.color.r, srcMat.color.g, srcMat.color.b);
            if (srcMat.map && srcMat.map.image && T.CanvasTexture) {
              mat.map = new T.CanvasTexture(srcMat.map.image);
              mat.map.flipY = false;
              mat.map.needsUpdate = true;
            }
            mat.needsUpdate = true;
          }
          dst = new T.Mesh(geo, mat);
        } catch (e) { dst = new T.Group(); }
      } else {
        dst = new T.Group();
      }

      dst.position.set(node.position.x, node.position.y, node.position.z);
      dst.quaternion.set(node.quaternion.x, node.quaternion.y, node.quaternion.z, node.quaternion.w);
      dst.scale.set(node.scale.x, node.scale.y, node.scale.z);

      for (const child of node.children) dst.add(convert(child));
      return dst;
    }

    return convert(extRoot);
  }

  // GLB URLs: Tampermonkey @resource first (cached, no server needed), then CORS server fallback
  const glbUrls = (() => {
    const urls = [];
    try { if (typeof GM_getResourceURL !== 'undefined') urls.push(GM_getResourceURL('tungtung')); } catch (e) {}
    urls.push('http://127.0.0.1:7799/assets/tung_tung_tung_sahur.glb');
    urls.push('http://127.0.0.1:7799/assets/sahur.glb');
    return urls;
  })();

  function start() {
    ensureThreeAndGLTF(Loader => tryLoad(Loader, glbUrls));
  }

  // Wait for game scene before starting
  const initTimer = setInterval(() => {
    if (window.__krScene && window.__krScene.scene) {
      clearInterval(initTimer);
      start();
    }
  }, 500);

  setInterval(() => {
    if (!S.on) return;
    const self = findSelf();
    if (!self) return;
    if (self !== S.self || !S.model || !S.model.parent) attach();
  }, 800);
})();
} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail playerskin.js ' + (e && e.message)); }
