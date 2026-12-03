/* language: JavaScript — krunker/wasm.js
 *
 * Krunker's engine is an Emscripten build: loader.mjs (JS glue) + loader.wasm
 * (the game). Everything worth reading lives in WASM linear memory, so the
 * first job is to catch the instance at creation time, before the glue hides
 * it in a module scope.
 */

(() => {
  if (window.__krWasm) return;

  const st = {
    exports: null,
    memory: null,
    names: [],
    error: null,
  };

  const attach = inst => {
    try {
      const ex = inst && inst.exports;
      if (!ex) return;
      st.exports = ex;
      st.names = Object.keys(ex);
      for (const k of st.names) {
        const v = ex[k];
        if (v instanceof WebAssembly.Memory) { st.memory = v; break; }
      }
      if (!st.memory) {
        for (const k of st.names) {
          const v = ex[k];
          if (v && typeof v === 'object' && v.buffer instanceof ArrayBuffer) { st.memory = v; break; }
        }
      }
      if (st.memory) {
        st.f32 = () => new Float32Array(st.memory.buffer);
        st.u8 = () => new Uint8Array(st.memory.buffer);
        st.i32 = () => new Int32Array(st.memory.buffer);
        st.bytes = st.memory.buffer.byteLength;
      }
      window.dispatchEvent(new CustomEvent('kr-wasm-ready'));
    } catch (e) {
      st.error = String(e && e.message || e);
    }
  };

  const wrap = name => {
    const orig = WebAssembly[name];
    if (typeof orig !== 'function') return;
    WebAssembly[name] = function (...args) {
      const r = orig.apply(this, args);
      const take = v => { try { attach(v && v.instance ? v.instance : v); } catch (e) {} return v; };
      if (r && typeof r.then === 'function') return r.then(take);
      return take(r);
    };
  };

  wrap('instantiate');
  wrap('instantiateStreaming');

  // constructor form: new WebAssembly.Instance(module, imports)
  const OI = WebAssembly.Instance;
  if (typeof OI === 'function') {
    WebAssembly.Instance = new Proxy(OI, {
      construct(target, args) {
        const inst = Reflect.construct(target, args);
        attach(inst);
        return inst;
      },
    });
  }

  window.__krWasm = st;
})();
