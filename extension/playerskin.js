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
    // already loaded (e.g. via Tampermonkey @require)
    if (window.THREE && window.THREE.GLTFLoader) {
      window.__GLTFLoader = window.THREE.GLTFLoader;
      callback(window.__GLTFLoader);
      return;
    }
    // load from CORS server vendor files (works for console injection)
    const base = 'http://127.0.0.1:7799/extension/vendor';
    const loadGLTFLoader = () => {
      loadScript(base + '/GLTFLoader147.js', () => {
        const L = window.THREE && window.THREE.GLTFLoader;
        if (L) { window.__GLTFLoader = L; callback(L); }
        else { S.err = 'GLTFLoader147 missing on window.THREE'; }
      }, () => { S.err = 'GLTFLoader147 load failed'; });
    };
    if (!window.THREE) {
      loadScript(base + '/three147.min.js', loadGLTFLoader,
        () => { S.err = 'three147 load failed'; });
    } else {
      loadGLTFLoader();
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
