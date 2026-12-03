(() => {
  if (window.__krHook) return;
  const state = { scene: null, found: 0 };
  const origPush = Array.prototype.push;
  let hooked = false;
  function adopt(o) {
    let p = null;
    try { p = o.isScene ? o : o.parent; } catch (e) { return; }
    if (!p || !p.isScene) return;
    if (state.scene === p) return;
    state.scene = p; state.found++;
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
      if (state.scene) { Array.prototype.push = origPush; hooked = false; }
      return r;
    };
  }
  arm();
  setInterval(() => { if (!state.scene) arm(); }, 2000);
  window.__krHook = state;
})();
