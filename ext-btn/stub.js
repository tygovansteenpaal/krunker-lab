// One small button. Nothing touches the page until it is pressed; then the
// payload and, if wanted, the Sahur player model are loaded.
(() => {
  if (window.__krBtn) return;
  window.__krBtn = true;

  function script(file) {
    const s = document.createElement('script');
    s.src = chrome.runtime.getURL(file) + '?v=' + Date.now();
    s.async = false;
    (document.head || document.documentElement).appendChild(s);
  }

  function inject() {
    document.documentElement.setAttribute('data-kr-base', chrome.runtime.getURL(''));
    // three.js r147 UMD + loader first: the player skin needs globals
    script('vendor/three147.min.js');
    script('vendor/GLTFLoader147.js');
    script('playerskin.js');
    // then the cheat itself
    for (const f of ['scene.js', 'cheat.js', 'menu.js', 'bridge.js']) script(f);
  }

  function place() {
    if (document.getElementById('kr-load')) return;
    if (!document.body) return setTimeout(place, 300);
    const b = document.createElement('button');
    b.id = 'kr-load';
    b.textContent = 'LOAD';
    b.style.cssText = 'position:fixed;left:12px;top:86px;z-index:2147483647;' +
      'padding:6px 12px;border-radius:3px;border:1px solid rgba(179,157,255,.6);' +
      'background:rgba(10,10,14,.9);color:#b39dff;font:11px ui-monospace,monospace;' +
      'letter-spacing:1.5px;cursor:pointer;opacity:.85';
    b.onclick = () => { b.remove(); inject(); };
    document.body.appendChild(b);
  }

  if (document.readyState === 'complete') setTimeout(place, 300);
  else window.addEventListener('load', () => setTimeout(place, 700), { once: true });
  setTimeout(place, 2500);
  setInterval(() => { if (document.getElementById('kr-load')) return; place(); }, 2000);
})();
