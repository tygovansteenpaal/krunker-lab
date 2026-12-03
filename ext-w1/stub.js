(() => {
  function inject() {
    if (!document.getElementById('menuFPSDisplay')) return;
    clearInterval(t);
    const s = document.createElement('script');
    s.src = chrome.runtime.getURL('wrap.js') + '?v=' + Date.now();
    (document.head || document.documentElement).appendChild(s);
  }
  let t = setInterval(inject, 700);
  window.addEventListener('load', () => setTimeout(inject, 500), { once: true });
})();
