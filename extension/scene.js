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
