/* language: JavaScript — krunker/menu.js
 *
 * In-game menu. Two-column panel grid, tab strip on top, everything writes to
 * KR.store so the bridge sees it immediately.
 */

(function () {
  'use strict';

  const ACCENT = '#b39dff';
  const ACCENT_DIM = 'rgba(179,157,255,.35)';
  const BG = '#0a0a0c';
  const PANEL = '#101013';
  const LINE = 'rgba(255,255,255,.075)';
  const TEXT = '#d9d9e0';
  const DIM = '#8a8a96';

  const CSS = `
  .kr-root{position:fixed;inset:0;z-index:2147483001;pointer-events:none;
    font-family:Ubuntu,"Segoe UI",system-ui,sans-serif !important;font-size:12px;
    color:${TEXT};-webkit-font-smoothing:antialiased}
  .kr-root,.kr-root *{font-family:Ubuntu,"Segoe UI",system-ui,sans-serif !important}
  .kr-win{pointer-events:auto;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
    width:min(1120px,calc(100vw - 24px));max-height:calc(100vh - 24px);
    background:${BG};border:1px solid ${LINE};border-radius:4px;overflow:hidden;
    display:flex;flex-direction:column;box-shadow:0 30px 90px rgba(0,0,0,.8)}
  .kr-head{display:flex;align-items:center;height:34px;flex:0 0 auto;
    background:#0d0d10;border-bottom:1px solid ${LINE};padding:0 12px;gap:14px}
  .kr-brand{font-weight:600;font-size:12px;color:#cfcfd8;letter-spacing:.2px}
  .kr-brand b{color:${ACCENT}}
  .kr-tabs{display:flex;gap:2px;margin-left:6px;flex:1 1 auto;overflow:hidden}
  .kr-tab{padding:0 14px;height:34px;display:flex;align-items:center;font-size:12px;
    color:${DIM};cursor:pointer;user-select:none;border-bottom:2px solid transparent;transition:.12s}
  .kr-tab:hover{color:#e6e6ee}
  .kr-tab.on{color:#fff;border-bottom-color:${ACCENT}}
  .kr-user{color:${ACCENT};font-size:11.5px;white-space:nowrap}

  .kr-body{flex:1 1 auto;min-height:0;overflow:auto;padding:10px;
    display:grid;grid-template-columns:1fr 1fr;gap:10px;align-content:start}
  .kr-body::-webkit-scrollbar{width:6px}
  .kr-body::-webkit-scrollbar-thumb{background:#26262e;border-radius:3px}

  .kr-panel{border:1px solid ${LINE};border-radius:3px;background:${PANEL};padding:8px 10px 10px}
  .kr-panel.wide{grid-column:1 / -1}
  .kr-title{font-size:11px;color:#c9c9d4;margin:0 0 8px;padding-bottom:5px;
    border-bottom:1px solid ${LINE};letter-spacing:.3px}

  .kr-row{display:flex;align-items:center;justify-content:space-between;gap:10px;
    min-height:24px;padding:1px 0}
  .kr-row .k{color:#b9b9c4;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kr-row .v{color:${ACCENT};font-size:11px;font-variant-numeric:tabular-nums}

  .kr-chk{display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none;
    min-height:22px;color:#c2c2cd;font-size:11.5px;width:100%}
  .kr-box{width:10px;height:10px;border:1px solid #3a3a46;background:#0b0b0e;flex:0 0 auto;
    position:relative;transition:.1s;border-radius:1px}
  .kr-chk.on .kr-box{background:${ACCENT};border-color:${ACCENT};box-shadow:0 0 8px ${ACCENT_DIM}}
  .kr-chk.off{opacity:.45;cursor:not-allowed}
  .kr-chk.on .kr-box:after{content:"";position:absolute;left:2px;top:-1px;width:4px;height:7px;
    border:solid #0a0a0c;border-width:0 2px 2px 0;transform:rotate(40deg)}

  .kr-range{display:flex;align-items:center;gap:8px;width:100%;margin-top:4px}
  .kr-range input{-webkit-appearance:none;appearance:none;flex:1 1 auto;height:3px;
    background:#24242c;border-radius:2px;outline:none;cursor:ew-resize}
  .kr-range input::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:9px;
    border-radius:1px;background:${ACCENT};box-shadow:0 0 6px ${ACCENT_DIM};cursor:ew-resize}
  .kr-range .pm{color:#5c5c68;font-size:11px;cursor:pointer;user-select:none;width:10px;text-align:center}
  .kr-range .pm:hover{color:${ACCENT}}

  .kr-sel{width:100%;height:22px;background:#0b0b0e;border:1px solid #26262e;color:#c9c9d4;
    font-size:11.5px;border-radius:2px;padding:0 6px;outline:none;margin-top:4px;cursor:pointer}
  .kr-btn{width:100%;height:24px;display:flex;align-items:center;justify-content:center;
    border:1px solid #2a2a33;border-radius:2px;color:#c9c9d4;background:#121216;
    font-size:11.5px;cursor:pointer;margin:4px 0;user-select:none;transition:.1s}
  .kr-btn:hover{background:#1b1b22;color:#fff;border-color:${ACCENT_DIM}}
  .kr-btn.dead{opacity:.4;cursor:not-allowed}
  .kr-inp{width:100%;height:22px;background:#0b0b0e;border:1px solid #26262e;color:#d5d5de;
    font:inherit;font-size:11.5px;padding:0 7px;outline:none;border-radius:2px;margin-top:4px}
  .kr-inp:focus{border-color:${ACCENT_DIM}}
  .kr-list{border:1px solid #26262e;border-radius:2px;background:#0b0b0e;max-height:96px;
    overflow:auto;margin:5px 0}
  .kr-item{height:21px;display:flex;align-items:center;padding:0 7px;font-size:11px;
    color:#9a9aa8;cursor:pointer;border-bottom:1px solid rgba(255,255,255,.04)}
  .kr-item:hover{background:#15151a;color:#e4e4ee}
  .kr-item.on{background:rgba(179,157,255,.1);color:${ACCENT};box-shadow:inset 2px 0 0 ${ACCENT}}

  .kr-color{display:flex;align-items:center;justify-content:space-between;min-height:22px;gap:8px}
  .kr-color span{font-size:11.5px;color:#c2c2cd}
  .kr-color input{width:34px;height:14px;border:1px solid #2a2a33;border-radius:2px;
    background:none;padding:0;cursor:pointer}
  .kr-color input::-webkit-color-swatch-wrapper{padding:0}
  .kr-color input::-webkit-color-swatch{border:0;border-radius:1px}

  .kr-foot{flex:0 0 auto;height:20px;display:flex;align-items:center;padding:0 12px;
    border-top:1px solid ${LINE};color:#5c5c68;font-size:10px;letter-spacing:.6px;background:#0d0d10}
  .kr-foot .d{width:5px;height:5px;border-radius:50%;background:#39d98a;margin-right:6px;
    box-shadow:0 0 6px #39d98a}
  .kr-foot .r{margin-left:auto;color:#4a4a55}
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function build(kr) {
    // idempotent: a retry after a partial failure must not leave a second
    // invisible menu on top of the game, eating every click
    const existing = document.querySelector('.kr-root');
    if (existing) {
      return {
        root: existing,
        win: existing.querySelector('.kr-win'),
        show: (v) => { existing.style.display = v ? '' : 'none'; },
        select: () => {},
      };
    }
    const S = kr.store.current();
    const save = () => kr.store.write(S);

    /* ---------------------------------------------------------- components */
    function panel(title, wide) {
      const p = el('div', 'kr-panel' + (wide ? ' wide' : ''));
      if (title) p.appendChild(el('div', 'kr-title', title));
      return p;
    }

    function check(label, key, dead) {
      const row = el('div', 'kr-chk' + (S[key] ? ' on' : '') + (dead ? ' off' : ''));
      row.appendChild(el('div', 'kr-box'));
      row.appendChild(el('span', null, label));
      if (!dead) {
        row.onclick = () => {
          S[key] = !S[key];
          row.classList.toggle('on', !!S[key]);
          save();
        };
      }
      return row;
    }

    function slider(label, key, min, max, step, fmt) {
      const wrap = el('div');
      const row = el('div', 'kr-row');
      row.appendChild(el('span', 'k', label));
      const val = el('span', 'v');
      row.appendChild(val);
      wrap.appendChild(row);

      const rng = el('div', 'kr-range');
      const minus = el('span', 'pm', '−');
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step; input.value = S[key];
      const plus = el('span', 'pm', '+');
      rng.appendChild(minus); rng.appendChild(input); rng.appendChild(plus);
      wrap.appendChild(rng);

      const paint = () => {
        const v = parseFloat(input.value);
        S[key] = v;
        val.textContent = fmt ? fmt(v) : v;
        save();
      };
      input.oninput = paint;
      minus.onclick = () => { input.value = Math.max(min, parseFloat(input.value) - step); paint(); };
      plus.onclick = () => { input.value = Math.min(max, parseFloat(input.value) + step); paint(); };
      paint();
      return wrap;
    }

    function select(label, key, options) {
      const wrap = el('div');
      wrap.appendChild(el('div', 'k', label));
      const sel = document.createElement('select');
      sel.className = 'kr-sel';
      for (const o of options) {
        const opt = document.createElement('option');
        opt.value = o; opt.textContent = o;
        sel.appendChild(opt);
      }
      sel.value = S[key];
      sel.onchange = () => { S[key] = sel.value; save(); };
      wrap.appendChild(sel);
      return wrap;
    }

    function colorRow(label, key) {
      const row = el('div', 'kr-color');
      row.appendChild(el('span', null, label));
      const input = document.createElement('input');
      input.type = 'color';
      input.value = /^#[0-9a-f]{6}$/i.test(S[key]) ? S[key] : '#ffffff';
      input.oninput = () => { S[key] = input.value; save(); };
      row.appendChild(input);
      return row;
    }

    function button(label, fn, dead) {
      const b = el('div', 'kr-btn' + (dead ? ' dead' : ''), label);
      if (!dead) b.onclick = fn;
      return b;
    }

    function keybindRow() {
      const row = el('div', 'kr-row');
      row.appendChild(el('span', 'k', 'Keybind'));
      const v = el('span', 'v', S.keybind || 'ShiftRight');
      row.appendChild(v);
      row.style.cursor = 'pointer';
      row.onclick = () => {
        v.textContent = '…';
        const once = e => {
          e.preventDefault(); e.stopPropagation();
          S.keybind = e.code; v.textContent = e.code; save();
          window.removeEventListener('keydown', once, true);
        };
        window.addEventListener('keydown', once, true);
      };
      return row;
    }

    /* --------------------------------------------------------------- shell */
    const win = el('div', 'kr-win');
    const head = el('div', 'kr-head');
    const brand = el('div', 'kr-brand');
    brand.innerHTML = '<b>KRUNKER LAB</b> v2.0';
    head.appendChild(brand);
    const tabs = el('div', 'kr-tabs');
    head.appendChild(tabs);
    const user = el('div', 'kr-user', 'guest');
    head.appendChild(user);

    const body = el('div', 'kr-body');
    const foot = el('div', 'kr-foot');
    foot.appendChild(el('div', 'd'));
    const status = el('span', null, 'CONNECTED');
    foot.appendChild(status);
    foot.appendChild(el('span', 'r', 'Enter'));
    setInterval(() => {
      const sc = window.__krScene, lab = window.__krlab, inp = window.__krInput;
      const t = lab && lab.esp ? lab.esp.targets.length : 0;
      const sk = window.__krSkin && window.__krSkin.state;
      status.textContent = (sc && sc.scene ? 'SCENE' : 'NO SCENE') + ' · T' + t +
        ' · H' + (inp ? inp.count() : 0) +
        ' · skin:' + (sk ? (sk.ready ? 'ok' : (sk.err || 'wait')) : 'off') +
        ' · players:' + (window.__krPlayers ? window.__krPlayers.seen : 0) +
        (window.__krPlayers && window.__krPlayers.withTeam ? ' team' : '') +
        ' · self:' + (window.__krSelfInfo ? window.__krSelfInfo.keys : 0) +
        (window.__krSelfInfo && window.__krSelfInfo.team ? ' team' : '') +
        (window.__krSelfInfo && window.__krSelfInfo.third ? ' 3rd' : '') +
        (window.__krSelfInfo && window.__krSelfInfo.recoil ? ' recoil' : '');
    }, 500);

    win.appendChild(head); win.appendChild(body); win.appendChild(foot);

    /* ---------------------------------------------------------------- tabs */
    const TABS = ['Legit', 'Rage', 'Render', 'Cosmetics', 'World', 'Misc', 'Interface', 'Configs'];
    const tabEls = {};
    for (const name of TABS) {
      const t = el('div', 'kr-tab', name);
      t.onclick = () => show(name);
      tabs.appendChild(t);
      tabEls[name] = t;
    }

    let current = 'Render';

    function show(name) {
      current = name;
      for (const k in tabEls) tabEls[k].classList.toggle('on', k === name);
      body.innerHTML = '';
      (PAGES[name] || (() => {}))(body);
    }

    /* --------------------------------------------------------------- pages */
    const PAGES = {};

    PAGES.Legit = (root) => {
      const aim = panel('Aim Assist');
      aim.appendChild(check('Enabled', 'aimbot'));
      aim.appendChild(keybindRow());
      aim.appendChild(slider('Speed', 'aimSpeed', 1, 100, 1, v => v + '%'));
      aim.appendChild(slider('Smoothing', 'aimSmooth', 0.02, 1, 0.01, v => v.toFixed(2)));
      aim.appendChild(slider('Randomness', 'aimRandom', 0, 1, 0.01, v => v.toFixed(2)));
      aim.appendChild(slider('Field of View', 'fov', 1, 100, 1, v => v + '°'));
      aim.appendChild(slider('Reaction Time', 'aimReaction', 0, 400, 5, v => v + 'ms'));
      aim.appendChild(select('Target Part', 'aimBone', ['head', 'chest', 'feet']));
      aim.appendChild(check('Draw FOV Circle', 'aimFovCircle'));
      aim.appendChild(check('Third person', 'thirdPerson'));
      aim.appendChild(check('Sticky Target', 'stickyTarget'));
      aim.appendChild(slider('Aim height', 'aimHeightPct', 30, 95, 1, v => v + '%'));
      aim.appendChild(slider('Vertical offset', 'aimYOffset', -4, 4, 0.1, v => v.toFixed(1)));
      aim.appendChild(slider('Prediction', 'aimLead', 0, 300, 5, v => v + 'ms'));
      root.appendChild(aim);

      const silent = panel('Silent Aim');
      silent.appendChild(check('Enabled', 'silentAim'));
      silent.appendChild(slider('Hit Chance', 'hitChance', 0, 100, 1, v => v + '%'));
      silent.appendChild(select('Target Part', 'aimBone', ['head', 'chest', 'feet']));
      silent.appendChild(slider('FOV', 'fov', 1, 100, 1, v => v + '°'));
      root.appendChild(silent);

      const trig = panel('Triggerbot');
      trig.appendChild(check('Enabled', 'trigger'));
      trig.appendChild(slider('Reaction Time', 'triggerDelay', 0, 400, 5, v => v + 'ms'));
      trig.appendChild(slider('Release Time', 'triggerRelease', 0, 300, 5, v => v + 'ms'));
      trig.appendChild(slider('Miss Chance', 'missChance', 0, 100, 1, v => v + '%'));
      trig.appendChild(slider('Radius', 'triggerPx', 2, 40, 1, v => v + 'px'));
      root.appendChild(trig);

      const checks = panel('Checks');
      checks.appendChild(check('Team Check', 'teamCheck'));
      checks.appendChild(check('Humanizer', 'aimHumanize'));
      root.appendChild(checks);
    };

    PAGES.Rage = (root) => {
      const p = panel('Ragebot');
      p.appendChild(check('Enabled', 'silentAim'));
      p.appendChild(slider('FOV', 'fov', 1, 100, 1, v => v + '°'));
      p.appendChild(slider('Hit Chance', 'hitChance', 0, 100, 1, v => v + '%'));
      p.appendChild(slider('Prediction', 'aimLead', 0, 300, 5, v => v + 'ms'));
      root.appendChild(p);

      const c = panel('Checks');
      c.appendChild(check('Team Check', 'teamCheck'));
      c.appendChild(check('Humanizer', 'aimHumanize'));
      root.appendChild(c);
    };

    PAGES.Render = (root) => {
      const esp = panel('Player ESP');
      esp.appendChild(check('Enabled', 'esp'));
      esp.appendChild(check('Bounding Boxes', 'boxes'));
      esp.appendChild(select('Box Type', 'boxType', ['2D', 'Corner']));
      esp.appendChild(slider('Box Thickness', 'thickness', 0.5, 5, 0.1, v => v.toFixed(1)));
      esp.appendChild(check('Dynamic Box', 'dynamicBox'));
      esp.appendChild(check('Box Glow', 'glow'));
      esp.appendChild(slider('Glow Strength', 'glowBlur', 0, 40, 1, v => v + ''));
      esp.appendChild(check('Box Fill', 'boxFill'));
      esp.appendChild(slider('Fill Transparency', 'fillAlpha', 0, 1, 0.01, v => Math.round(v * 100) + '%'));
      esp.appendChild(check('Animated Gradients', 'gradientAnim'));
      esp.appendChild(slider('Animation Speed', 'animSpeed', 1, 100, 1, v => v + ''));
      esp.appendChild(check('Gradient (two colours)', 'gradient'));
      root.appendChild(esp);

      const theme = panel('Theming');
      for (const [label, key] of [
        ['Box Color', 'boxColor1'], ['Box Color 2', 'boxColor2'],
        ['Glow Color', 'glowColor1'], ['Glow Color 2', 'glowColor2'],
        ['Fill Color', 'fillColor1'], ['Fill Color 2', 'fillColor2'],
        ['Text Color', 'textColor'],
        ['Health Color 1', 'healthColorGood'], ['Health Color 2', 'healthColorMid'],
        ['Health Color 3', 'healthColorLow'],
      ]) theme.appendChild(colorRow(label, key));
      root.appendChild(theme);

      const chams = panel('Chams');
      chams.appendChild(check('Enable Chams', 'chams'));
      chams.appendChild(check('Wireframe', 'chamWire'));
      chams.appendChild(check('Glow', 'chamGlow'));
      chams.appendChild(check('Occlusion Chams', 'chamOcclusion'));
      chams.appendChild(colorRow('Cham Colour', 'chamColor'));
      root.appendChild(chams);

      const bars = panel('Health / Ammo Bars');
      bars.appendChild(check('Health Bar', 'health'));
      root.appendChild(bars);

      const info = panel('Information');
      info.appendChild(check('Name', 'names'));
      info.appendChild(check('Distance', 'distance'));
      info.appendChild(check('Tracer', 'tracer'));
      info.appendChild(select('Tracer Origin', 'tracerOrigin', ['bottom', 'mouse']));
      info.appendChild(slider('Max Distance', 'maxDist', 20, 1000, 10, v => v + 'm'));
      root.appendChild(info);
    };

    PAGES.Cosmetics = (root) => {
      const skin = panel('Player Model');
      skin.appendChild(check('Sahur Player Skin', 'skin'));
      skin.appendChild(slider('Model Height', 'playerHeight', 5, 30, 1, v => v + 'u'));
      skin.appendChild(check('First-person Viewmodel', 'viewmodel'));
      skin.appendChild(el('div', 'k', 'needs the extension build, not the userscript'));
      root.appendChild(skin);
    };

    PAGES.World = (root) => {
      const cam = panel('Camera');
      cam.appendChild(slider('Custom FOV', 'worldFov', 0, 140, 1, v => v ? v + '°' : 'game'));
      cam.appendChild(slider('Custom Aspect', 'worldAspect', 0, 3, 0.01, v => v ? v.toFixed(2) : 'game'));
      root.appendChild(cam);

      const light = panel('Lighting');
      light.appendChild(check('Custom Lighting', 'customLight'));
      light.appendChild(slider('Intensity', 'lightIntensity', 0, 3, 0.05, v => v.toFixed(2)));
      root.appendChild(light);

      const sky = panel('Skybox');
      sky.appendChild(check('Custom Skybox', 'customSky'));
      sky.appendChild(colorRow('Sky Colour', 'skyColor'));
      root.appendChild(sky);

      const fx = panel('Visual Effects');
      fx.appendChild(el('div', 'k', 'bloom / dof / motion blur need the engine, not three.js'));
      root.appendChild(fx);
    };

    PAGES.Misc = (root) => {
      const p = panel('Movement');
      p.appendChild(check('Auto Bhop', 'bhop'));
      root.appendChild(p);

      const d = panel('Diagnostics');
      const dbg = el('div', 'kr-row');
      dbg.appendChild(el('span', 'k', 'state'));
      const dv = el('span', 'v', '—');
      dbg.appendChild(dv);
      d.appendChild(dbg);
      setInterval(() => {
        const lab = window.__krlab;
        const sc = window.__krScene;
        const inp = window.__krInput;
        const esp = lab && lab.esp;
        dv.textContent =
          (sc && sc.scene ? 'scene ' : 'no scene ') +
          '· h' + (inp ? inp.count() : 0) +
          ' · t' + (esp ? esp.targets.length : 0) +
          ' · ' + (esp && esp.lock ? Math.round(esp.lock.d) + 'px' : '—');
      }, 400);
      root.appendChild(d);

      const m = panel('Menu');
      m.appendChild(button('Unload', () => {
        if (kr.unload) kr.unload();
      }));
      root.appendChild(m);
    };

    PAGES.Interface = (root) => {
      const p = panel('Menu');
      p.appendChild(keybindRow());
      p.appendChild(slider('Text Size', 'textSize', 9, 20, 1, v => v + 'px'));
      root.appendChild(p);

      const a = panel('Accent');
      a.appendChild(colorRow('Accent Colour', 'accentColor'));
      root.appendChild(a);
    };

    PAGES.Configs = (root) => {
      const savePanel = panel('Create Configuration');
      const nameInput = document.createElement('input');
      nameInput.className = 'kr-inp';
      nameInput.placeholder = 'Enter config name…';
      savePanel.appendChild(nameInput);
      savePanel.appendChild(button('Create & Save Config', () => {
        const n = (nameInput.value || '').trim().replace(/[^\w.-]/g, '');
        if (!n) return;
        const name = n.endsWith('.json') ? n : n + '.json';
        const cfgs = loadConfigs();
        cfgs[name] = Object.assign({}, S);
        writeConfigs(cfgs);
        active = name;
        renderList();
      }));
      root.appendChild(savePanel);

      const sharePanel = panel('Share & Transfer');
      const paste = document.createElement('input');
      paste.className = 'kr-inp';
      paste.placeholder = 'Paste config JSON here…';
      sharePanel.appendChild(paste);
      sharePanel.appendChild(button('Import from Text', () => {
        try { Object.assign(S, JSON.parse(paste.value)); save(); show('Configs'); } catch (e) {}
      }));
      sharePanel.appendChild(button('Export Current to Clipboard', () => {
        const txt = JSON.stringify(S, null, 2);
        try { navigator.clipboard.writeText(txt); } catch (e) { console.log(txt); }
      }));
      root.appendChild(sharePanel);

      const manage = panel('Manage Configurations');
      const list = el('div', 'kr-list');
      manage.appendChild(list);

      let active = localStorage.getItem('kr.activeConfig') || null;

      function renderList() {
        list.innerHTML = '';
        const names = Object.keys(loadConfigs());
        if (!names.length) {
          const e = el('div', 'kr-item', '(none)');
          e.style.cursor = 'default';
          list.appendChild(e);
          return;
        }
        for (const n of names) {
          const it = el('div', 'kr-item' + (n === active ? ' on' : ''), n);
          it.onclick = () => { active = n; localStorage.setItem('kr.activeConfig', n); renderList(); };
          list.appendChild(it);
        }
      }
      renderList();

      manage.appendChild(button('Load Selected Config', () => {
        const c = loadConfigs()[active];
        if (!c) return;
        Object.assign(S, c); save(); show('Configs');
      }));
      manage.appendChild(button('Reset to Defaults', () => {
        Object.assign(S, kr.DEFAULTS); save(); show('Configs');
      }));
      manage.appendChild(button('Overwrite Selected Config', () => {
        if (!active) return;
        const c = loadConfigs(); c[active] = Object.assign({}, S); writeConfigs(c);
      }));
      manage.appendChild(button('Export Selected to Clipboard', () => {
        const c = loadConfigs()[active];
        if (c) { try { navigator.clipboard.writeText(JSON.stringify(c, null, 2)); } catch (e) {} }
      }));
      manage.appendChild(button('Delete Selected Config', () => {
        if (!active) return;
        const c = loadConfigs(); delete c[active]; writeConfigs(c);
        active = null; localStorage.removeItem('kr.activeConfig'); renderList();
      }));
      manage.appendChild(button('Refresh Configurations', renderList));
      root.appendChild(manage);
    };

    function loadConfigs() {
      try { return JSON.parse(localStorage.getItem('kr.configs') || '{}'); } catch (e) { return {}; }
    }
    function writeConfigs(c) {
      try { localStorage.setItem('kr.configs', JSON.stringify(c)); } catch (e) {}
    }

    /* --------------------------------------------------------------- mount */
    const styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    const mountStyle = () => (document.head || document.documentElement).appendChild(styleEl);
    if (document.head || document.documentElement) mountStyle();
    else document.addEventListener('readystatechange', mountStyle, { once: true });

    const root = el('div', 'kr-root');
    root.appendChild(win);
    // during a document.write parse the parser can discard nodes appended to
    // <html> mid-stream, so wait for the tree to settle
    const mountRoot = () => {
      if (root.isConnected) return;
      const parent = document.body || document.documentElement;
      if (parent) parent.appendChild(root);
    };
    mountRoot();
    document.addEventListener('DOMContentLoaded', mountRoot, { once: true });
    // a document.write re-parse or a late mount can drop the node; keep checking
    setInterval(mountRoot, 700);

    try { show(current); } catch (e) { console.warn('[krlab] menu page failed', e); }

    // drag by header
    let dx = 0, dy = 0, dragging = false;
    head.addEventListener('mousedown', e => {
      if (e.target.closest('.kr-tab')) return;
      dragging = true;
      const r = win.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      win.style.transform = 'none';
      win.style.left = r.left + 'px';
      win.style.top = r.top + 'px';
      e.preventDefault();
    });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      win.style.left = Math.max(0, Math.min(innerWidth - win.offsetWidth, e.clientX - dx)) + 'px';
      win.style.top = Math.max(0, Math.min(innerHeight - win.offsetHeight, e.clientY - dy)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });

    // starts closed: a menu that covers the game on load eats the click that
    // enters the match, and the game then never gets pointer lock
    let visible = false;
    let armed = false;
    setTimeout(() => { armed = true; }, 1500);
    window.addEventListener('keydown', e => {
      if (!armed || !e.isTrusted) return;
      // Enter opens it; typing in chat must not toggle, so skip editable fields
      const a = document.activeElement;
      const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
      if (typing) return;
      if (e.code === 'Enter' || e.code === 'F2' || e.code === S.keybind) {
        visible = !visible;
        root.style.display = visible ? '' : 'none';
      }
    }, true);
    root.style.display = 'none';

    return {
      root, win,
      show: v => { visible = v; root.style.display = v ? '' : 'none'; },
      select: show,
    };
  }

  window.KRMenu = { build };
})();
