(() => {
  function inject() {
    if (!document.getElementById('menuFPSDisplay')) return;
    clearInterval(t);
    ['cheat.js','menu.js'].forEach(f => {
      const s = document.createElement('script');
      s.src = chrome.runtime.getURL(f) + '?v=' + Date.now();
      (document.head || document.documentElement).appendChild(s);
    });
  }
  let t = setInterval(inject, 700);
  window.addEventListener('load', () => setTimeout(inject, 500), { once: true });
})();
