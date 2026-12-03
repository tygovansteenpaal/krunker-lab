// Attach to krunker tabs, watch for the engine worker, attach to it and hook
// WebAssembly before its module is instantiated.
const HOOK = `(() => {
  if (self.__wasm) return 'already';
  self.__wasm = null;
  const grab = (inst) => {
    try {
      const ex = inst && inst.exports ? inst.exports : (inst && inst.instance && inst.instance.exports);
      if (!ex) return;
      for (const k in ex) {
        const v = ex[k];
        if (v instanceof WebAssembly.Memory) { self.__wasm = v; self.__wasmKey = k; break; }
      }
    } catch (e) {}
  };
  const wrap = (n) => {
    const o = WebAssembly[n];
    if (typeof o !== 'function') return;
    WebAssembly[n] = function () {
      const r = o.apply(this, arguments);
      const take = (x) => { grab(x && x.instance ? x.instance : x); return x; };
      if (r && typeof r.then === 'function') return r.then(take);
      return take(r);
    };
  };
  wrap('instantiate');
  wrap('instantiateStreaming');
  const OI = WebAssembly.Instance;
  if (typeof OI === 'function') {
    WebAssembly.Instance = new Proxy(OI, { construct(t, a) { const i = Reflect.construct(t, a); grab(i); return i; } });
  }
  return 'hooked';
})()`;

const tabState = new Map();
const workerState = new Map();

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!tab.url || !/krunker\.io/.test(tab.url)) return;
  if (tabState.get(tabId) === 'on') return;
  tabState.set(tabId, 'on');
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    await chrome.debugger.sendCommand({ tabId }, 'Target.setDiscoverTargets', { discover: true });
    console.log('[klw] tab attached', tabId);
  } catch (e) {
    tabState.delete(tabId);
    console.warn('[klw] tab attach failed', e && e.message);
  }
});

async function hookWorker(targetId) {
  if (workerState.has(targetId)) return;
  workerState.set(targetId, 'trying');
  try {
    await chrome.debugger.attach({ targetId }, '1.3');
    await chrome.debugger.sendCommand({ targetId }, 'Runtime.enable');
    const r = await chrome.debugger.sendCommand({ targetId }, 'Runtime.evaluate', {
      expression: HOOK, returnByValue: true,
    });
    workerState.set(targetId, 'hooked:' + (r && r.result ? r.result.value : '?'));
    console.log('[klw] worker hooked', targetId, r && r.result && r.result.value);
  } catch (e) {
    workerState.set(targetId, 'fail:' + (e && e.message));
    console.warn('[klw] worker attach failed', e && e.message);
  }
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
    const ti = params && params.targetInfo;
    if (ti && (ti.type === 'worker' || ti.type === 'shared_worker' || ti.type === 'service_worker')) {
      if (ti.type === 'worker') hookWorker(ti.targetId);
    }
  }
});

chrome.debugger.onDetach.addListener((src) => {
  if (src.tabId != null) tabState.delete(src.tabId);
  if (src.targetId != null) workerState.delete(src.targetId);
});

// diagnostics
self.__w = async (targetId, expr) => {
  const r = await chrome.debugger.sendCommand({ targetId }, 'Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r && r.result ? r.result.value : null;
};
self.__ws = () => ({ tabs: [...tabState.entries()], workers: [...workerState.entries()] });
