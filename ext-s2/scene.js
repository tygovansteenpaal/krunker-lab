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

  // Patch push only once the pointer is locked: Krunker takes the lock inside a
  // click handler, and a global push wrapper present at that moment makes it
  // bail out. Arming after the lock is held cannot interfere with it.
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

  // ---------------------------------------------------------------- input tap
  const moveHandlers = [];
  const keyHandlers = [];
  const origAdd = EventTarget.prototype.addEventListener;

  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    try {
      if (typeof fn === 'function') {
        if (type === 'mousemove' && moveHandlers.length < 12) moveHandlers.push(fn);
        else if ((type === 'keydown' || type === 'keypress') && keyHandlers.length < 12) keyHandlers.push(fn);
      }
    } catch (e) {}
    return origAdd.apply(this, arguments);
  };

  window.__krInput = {
    // the console can hand us handlers that were registered before we loaded
    _add(type, fn) {
      if (typeof fn !== 'function') return;
      if (type === 'mousemove' && !moveHandlers.includes(fn)) moveHandlers.push(fn);
      if ((type === 'keydown' || type === 'keypress') && !keyHandlers.includes(fn)) keyHandlers.push(fn);
    },
    count: () => moveHandlers.length,
    keyCount: () => keyHandlers.length,
    fire(dx, dy) {
      let n = 0;
      for (let i = 0; i < moveHandlers.length; i++) {
        try {
          const e = new MouseEvent('mousemove', { bubbles: true, view: window });
          Object.defineProperty(e, 'movementX', { value: dx });
          Object.defineProperty(e, 'movementY', { value: dy });
          e.pointerLockElement = document.pointerLockElement;
          moveHandlers[i].call(document, e);
          n++;
        } catch (err) {}
      }
      return n;
    },
    key(code, key) {
      let n = 0;
      for (let i = 0; i < keyHandlers.length; i++) {
        try {
          const e = new KeyboardEvent('keydown', { bubbles: true, code, key: key || code });
          keyHandlers[i].call(document, e);
          n++;
        } catch (err) {}
      }
      return n;
    },
  };

  window.__krScene = state;
})();
