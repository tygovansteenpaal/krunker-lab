/* language: JavaScript (ES module) — krunker/viewmodel.js
 *
 * Loads the Tung Tung Tung Sahur GLB and drives it as a first-person viewmodel.
 *
 * The motion rig is the point. A raw fixed mesh pinned to the camera reads as
 * plastic. What sells it as a held object:
 *   - breathing at 0.23 Hz, two channels out of phase
 *   - walk bob whose amplitude and phase follow actual movement
 *   - a damped spring that trails mouse movement, so the model arrives after
 *     the crosshair instead of with it
 *   - recoil as an impulse with asymmetric recovery
 *   - strafe roll and a settle impulse when you stop
 *   - two incommensurate sine pairs so the idle never loops visibly
 */

import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

export const TUNE = {
  basePos: new THREE.Vector3(0.46, -0.62, -1.72),
  baseRot: new THREE.Euler(0.05, -0.34, 0.07),
  scale: 0.60,
  adsPos: new THREE.Vector3(0.0, -0.52, -1.20),
  adsRot: new THREE.Euler(0.02, -0.06, 0.02),
};

function spring(current, target, velocity, stiffness, damping, dt) {
  const force = (target - current) * stiffness - velocity * damping;
  velocity += force * dt;
  return { value: current + velocity * dt, velocity };
}

export async function createViewmodel(opts) {
  const canvas = opts.canvas;
  const url = opts.url || './assets/sahur.glb';

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.01, 40);

  // studio environment so the wood picks up real reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;

  const key = new THREE.DirectionalLight(0xfff1de, 3.1);
  key.position.set(-1.4, 2.2, 1.6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x88b8ff, 1.5);
  fill.position.set(2.2, -0.4, 1.2);
  scene.add(fill);
  const rim = new THREE.PointLight(0x39ffb0, 6, 6, 2);
  rim.position.set(1.4, 0.6, -1.2);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0x304050, 0.9));

  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;

  // normalise to a unit cube around the origin
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const norm = new THREE.Group();
  model.position.sub(centre);
  norm.add(model);
  norm.scale.setScalar(TUNE.scale / maxDim);

  // material pass: the export ships one PNG, make it behave like varnished wood
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material;
    if (!m) return;
    m.envMapIntensity = 1.15;
    m.roughness = 0.58;
    m.metalness = 0.06;
    if (m.map) {
      m.map.colorSpace = THREE.SRGBColorSpace;
      m.map.anisotropy = 8;
      m.map.needsUpdate = true;
    }
    m.needsUpdate = true;
  });

  const rig = new THREE.Group();       // everything the motion touches
  rig.add(norm);
  scene.add(rig);

  // ------------------------------------------------------------ motion state
  const st = {
    t: 0,
    swayX: 0, swayXV: 0,
    swayY: 0, swayYV: 0,
    rotY: 0, rotYV: 0,
    rotX: 0, rotXV: 0,
    walkPhase: 0,
    walkAmt: 0,
    roll: 0,
    recoilP: 0, recoilPV: 0,
    recoilZ: 0, recoilZV: 0,
    ads: 0,
    lastSpeed: 0,
    settle: 0,
  };

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /**
   * @param dt seconds
   * @param s {moveX, moveZ, mouseDX, mouseDY, fire, ads, speed}
   */
  function update(dt, s) {
    dt = Math.min(dt, 0.05);
    st.t += dt;
    const speed = s.speed || 0;

    // walk amplitude eases in and out so starting/stopping is not a snap
    st.walkAmt += (Math.min(speed / 5, 1) - st.walkAmt) * Math.min(1, dt * 7);
    st.walkPhase += dt * (6.4 + speed * 0.55) * Math.max(st.walkAmt, 0.06);

    // mouse trail: critically damped, so the model lags then settles
    const mx = THREE.MathUtils.clamp((s.mouseDX || 0) * 0.00035, -0.05, 0.05);
    const my = THREE.MathUtils.clamp((s.mouseDY || 0) * 0.00035, -0.05, 0.05);
    let r = spring(st.swayX, -mx, st.swayXV, 130, 15, dt); st.swayX = r.value; st.swayXV = r.velocity;
    r = spring(st.swayY, my, st.swayYV, 130, 15, dt); st.swayY = r.value; st.swayYV = r.velocity;
    r = spring(st.rotY, -mx * 2.6, st.rotYV, 110, 13, dt); st.rotY = r.value; st.rotYV = r.velocity;
    r = spring(st.rotX, my * 2.2, st.rotXV, 110, 13, dt); st.rotX = r.value; st.rotXV = r.velocity;

    // recoil impulse, then asymmetric recovery
    if (s.fire) {
      st.recoilPV += 1.55;
      st.recoilZV += 0.85;
    }
    r = spring(st.recoilP, 0, st.recoilPV, 190, 12, dt); st.recoilP = r.value; st.recoilPV = r.velocity;
    r = spring(st.recoilZ, 0, st.recoilZV, 170, 14, dt); st.recoilZ = r.value; st.recoilZV = r.velocity;

    // strafe roll, and a settle kick when movement stops
    const strafe = (s.moveX || 0);
    st.roll += (-strafe * 0.055 - st.roll) * Math.min(1, dt * 6);
    const decel = st.lastSpeed - speed;
    if (decel > 0.9) st.settle += decel * 0.012;
    st.settle *= Math.pow(0.0025, dt);
    st.lastSpeed = speed;

    st.ads += ((s.ads ? 1 : 0) - st.ads) * Math.min(1, dt * 9);
  }

  function render() {
    const t = st.t;
    const bob = st.walkAmt;

    // incommensurate pair: idle never repeats on a visible period
    const idleX = Math.sin(t * 0.61) * 0.0042 + Math.sin(t * 1.13) * 0.0016;
    const idleY = Math.sin(t * 0.83 + 1.7) * 0.0038 + Math.sin(t * 1.71 + 0.4) * 0.0013;
    const breath = Math.sin(t * 2 * Math.PI * 0.23) * 0.0055;
    const breathR = Math.sin(t * 2 * Math.PI * 0.23 + 0.6) * 0.0085;

    const walkX = Math.sin(st.walkPhase) * 0.016 * bob;
    const walkY = -Math.abs(Math.cos(st.walkPhase)) * 0.013 * bob;
    const walkR = Math.sin(st.walkPhase) * 0.021 * bob;
    const walkP = Math.cos(st.walkPhase * 2) * 0.009 * bob;

    const ads = st.ads;

    const basePos = TUNE.basePos.clone().lerp(TUNE.adsPos, ads);
    const baseRot = new THREE.Euler(
      THREE.MathUtils.lerp(TUNE.baseRot.x, TUNE.adsRot.x, ads),
      THREE.MathUtils.lerp(TUNE.baseRot.y, TUNE.adsRot.y, ads),
      THREE.MathUtils.lerp(TUNE.baseRot.z, TUNE.adsRot.z, ads)
    );

    rig.position.set(
      basePos.x + st.swayX + idleX + walkX + st.roll * 0.6,
      basePos.y + st.swayY + idleY + walkY + breath - st.settle,
      basePos.z + st.recoilZ * 0.22
    );
    rig.rotation.set(
      baseRot.x + st.rotX + walkP + breathR * 0.5 + st.recoilP * 0.26,
      baseRot.y + st.rotY,
      baseRot.z + walkR + st.roll + st.recoilP * 0.08
    );

    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);

  return {
    update,
    render,
    resize,
    scene,
    camera,
    rig,
    model,
    tune: TUNE,
    setEnvIntensity(v) {
      model.traverse(o => { if (o.isMesh && o.material) o.material.envMapIntensity = v; });
    },
  };
}
