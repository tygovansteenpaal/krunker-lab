// A single small button. Nothing else touches the page until you press it,
// so the game's own pointer lock can never be affected by our code.
(() => {
  if (window.__krBtn) return;
  window.__krBtn = true;

  function inject() {
    const v = '?v=' + Date.now();
    for (const f of ['scene.js', 'cheat.js', 'menu.js', 'bridge.js']) {
      const s = document.createElement('script');
      s.src = chrome.runtime.getURL(f) + v;
      s.async = false;
      (document.head || document.documentElement).appendChild(s);
    }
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
    b.onmouseenter = () => { b.style.opacity = '1'; };
    b.onmouseleave = () => { b.style.opacity = '.85'; };
    b.onclick = () => {
      b.remove();
      inject();
    };
    document.body.appendChild(b);
  }

  // place it as soon as there is a body, and keep trying: a cached load can
  // fire 'load' before a content script is ready to listen for it
  if (document.readyState === 'complete') setTimeout(place, 300);
  else window.addEventListener('load', () => setTimeout(place, 700), { once: true });
  setTimeout(place, 2500);
  setInterval(() => { if (document.getElementById('kr-load')) return; place(); }, 2000);
})();
