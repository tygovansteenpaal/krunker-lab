// inert until Insert: nothing touches the page before that
(() => {
  if (window.__krStub) return;
  window.__krStub = { armed: true };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Insert') return;
    console.log('[krlab] Insert pressed, payload not wired in lite build');
  }, true);
})();
