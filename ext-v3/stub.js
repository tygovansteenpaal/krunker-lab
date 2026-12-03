// Nothing touches the page until the site is fully loaded and the game menu is
// on screen. Then the payload is added as plain script tags.
(() => {
  const FILES = ['scene.js', 'cheat.js', 'menu.js', 'bridge.js'];
  let done = false;

  function inject() {
    if (done) return;
    if (!document.getElementById('menuFPSDisplay')) return;   // game UI not up yet
    done = true;
    const v = '?v=' + Date.now();
    for (const f of FILES) {
      const s = document.createElement('script');
      s.src = chrome.runtime.getURL(f) + v;
      s.async = false;
      (document.head || document.documentElement).appendChild(s);
    }
  }

  function whenReady() {
    if (document.readyState !== 'complete') return;
    const t = setInterval(() => {
      inject();
      if (done) clearInterval(t);
    }, 700);
  }

  if (document.readyState === 'complete') whenReady();
  else window.addEventListener('load', whenReady, { once: true });
})();
