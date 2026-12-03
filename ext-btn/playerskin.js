/* language: JavaScript — krunker/playerskin.js
 *
 * Puts the Sahur model on your own player object in the three.js scene instead
 * of drawing a viewmodel in front of the camera.
 *
 * Classic script on purpose: ES module imports from chrome-extension:// are
 * blocked by CORS in a web page, so three.js and GLTFLoader are loaded as
 * globals first (r147 UMD), then this runs.
 */

(() => {
  if (window.__krSkin) return;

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

  function build() {
    const box = new THREE.Box3().setFromObject(src);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const norm = new THREE.Group();
    src.position.sub(centre);
    norm.add(src);
    norm.scale.setScalar(S.height / Math.max(size.y, 0.001));
    norm.position.y = S.height / 2;
    src.traverse(o => {
      if (o.isMesh && o.material) {
        o.frustumCulled = false;
        if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
      }
    });
    return norm;
  }

  function hideOriginal(self) {
    // the body is not always a direct child: hide every mesh in the subtree,
    // but never the node that carries the camera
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
    const self = findSelf();
    if (!self) { S.err = 'no player object yet'; setTimeout(attach, 600); return; }
    if (S.model) S.model.removeFromParent();
    S.self = self;
    // measure the model we are replacing and match it exactly, instead of a
    // fixed 15 units
    try {
      const b = new THREE.Box3().setFromObject(self);
      const h = b.max.y - b.min.y;
      if (isFinite(h) && h > 0.5) S.height = h;
    } catch (e) {}
    S.model = build();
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

  try {
    new THREE.GLTFLoader().load(
      (document.documentElement.getAttribute('data-kr-base') || '') + 'assets/sahur.glb',
      gltf => { src = gltf.scene; attach(); },
      undefined,
      e => { S.err = 'glb: ' + (e && e.message || e); }
    );
  } catch (e) {
    S.err = String(e && e.message || e);
  }

  setInterval(() => {
    if (!S.on) return;
    const self = findSelf();
    if (!self) return;
    if (self !== S.self || !S.model || !S.model.parent) attach();
  }, 800);
})();
