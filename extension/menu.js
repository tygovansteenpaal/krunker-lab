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
