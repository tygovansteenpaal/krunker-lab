import { createViewmodel } from './viewmodel.js';

const canvas = document.getElementById('vm');
const v = await createViewmodel({ canvas, url: './assets/sahur.glb' });
v.resize(innerWidth, innerHeight);
window.__vm = v;

addEventListener('resize', () => v.resize(innerWidth, innerHeight));

const st = { mx: 0, my: 0, fire: false, ads: false, strafe: 0 };

addEventListener('message', e => {
  const d = e.data;
  if (!d || d.t !== 'kr-vm') return;
  st.mx += d.dx || 0;
  st.my += d.dy || 0;
  st.fire = !!d.fire;
  st.ads = !!d.ads;
  st.strafe = d.strafe || 0;
});

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  v.update(dt, {
    moveX: st.strafe, moveZ: 0,
    mouseDX: st.mx, mouseDY: st.my,
    fire: st.fire, ads: st.ads, speed: st.strafe ? 5 : 0,
  });
  v.render();
  st.mx = 0; st.my = 0; st.fire = false;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
