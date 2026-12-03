(() => {
  if (window.__krWrap) return;
  window.__krWrap = true;
  const origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function () {
    return origAdd.apply(this, arguments);
  };
})();
