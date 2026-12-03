/* language: JavaScript — krunker/extension/isolated.js
 *
 * Runs in the ISOLATED world, the only place chrome.runtime exists.
 *
 * Everything heavy here is lazy on purpose: the viewmodel iframe pulls three.js
 * and a 3 MB GLB, and the player skin pulls another three.js build. Loading
 * either at document-start delays or hangs Krunker's own boot, which shows up
 * as a permanent loading screen. Both now wait for the page to be usable.
 */

(() => {
  if (window.top !== window) return;

  const BASE = chrome.runtime.getURL('');
  let frame = null;
  let vmOn = false;

  function mount() {
    if (frame && frame.isConnected) return frame;
    frame = document.createElement('iframe');
    frame.src = BASE + 'overlay.html';
    Object.assign(frame.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      border: '0',
      background: 'transparent',
      pointerEvents: 'none',
      zIndex: '2147482998',
      display: vmOn ? 'block' : 'none',
    });
    document.documentElement.appendChild(frame);
    return frame;
  }

  document.addEventListener('kr-vm', e => {
    if (!vmOn) return;
    const f = mount();
    if (!f.contentWindow) return;
    f.contentWindow.postMessage(Object.assign({ t: 'kr-vm' }, e.detail || {}), '*');
  });

  document.addEventListener('kr-vm-toggle', e => {
    vmOn = !!(e.detail && e.detail.on);
    if (!vmOn && !frame) return;      // never build it just to hide it
    const f = mount();
    f.style.display = vmOn ? 'block' : 'none';
  });

  // ------------------------------------------------------------ player skin
  let skinMounted = false;

  function chain(list, done) {
    let i = 0;
    const next = () => {
      if (i >= list.length) return done && done();
      const s = document.createElement('script');
      s.src = BASE + list[i++];
      s.setAttribute('data-kr-skin', '1');
      s.onload = next;
      s.onerror = next;
      (document.head || document.documentElement).appendChild(s);
    };
    next();
  }

  function mountSkin() {
    if (skinMounted || window.__krSkin) return;
    skinMounted = true;
    document.documentElement.setAttribute('data-kr-base', BASE);
    chain(['vendor/three147.min.js', 'vendor/GLTFLoader147.js', 'playerskin.js']);
  }

  // wait until the game is actually on screen, then wait a little longer
  function whenIdle(fn) {
    const go = () => setTimeout(fn, 4000);
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  }
  whenIdle(mountSkin);
})();
