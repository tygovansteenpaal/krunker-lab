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
