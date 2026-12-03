#!/bin/sh
# Build the single-file userscript from the sources.
# Every module is wrapped so one failure cannot take the rest down.
set -e
cd "$(dirname "$0")"
OUT="krunker-cheat.user.js"

{
  cat <<'HDR'
// ==UserScript==
// @name         Krunker Lab
// @namespace    krlab
// @version      2.3.0
// @description  ESP, aimbot, spinbot, skin en menu voor krunker.io
// @match        https://krunker.io/*
// @match        https://*.krunker.io/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getResourceURL
// @connect      127.0.0.1
// @resource     tungtung https://github.com/tygovansteenpaal/krunker-lab/releases/download/v1.0.0/tung_tung_tung_sahur.glb
// @require      https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js
// @require      https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js
// ==/UserScript==
HDR

  cat <<'BOOT'
/* boot badge: proves the script loaded even if the menu fails */
(function () {
  window.__krBoot = window.__krBoot || [];
  window.__krBoot.push('start ' + Date.now());
  var paint = function () {
    if (!document.body) return setTimeout(paint, 200);
    if (document.getElementById('kr-badge')) return;
    var d = document.createElement('div');
    d.id = 'kr-badge';
    d.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483600;' +
      'font:11px ui-monospace,monospace;padding:3px 7px;border-radius:3px;' +
      'background:rgba(10,10,14,.85);color:#b39dff;border:1px solid rgba(179,157,255,.35);' +
      'pointer-events:none;letter-spacing:.5px';
    d.textContent = 'KRUNKER LAB';
    document.body.appendChild(d);
    setInterval(function () {
      var sc = window.__krScene, lab = window.__krlab, inp = window.__krInput;
      var fail = (window.__krBoot || []).filter(function (x) { return x.indexOf('fail') === 0; })[0];
      d.textContent = 'KRUNKER LAB ' +
        (sc && sc.scene ? 'S1' : 'S0') + ' ' +
        (lab && lab.running ? 'R1' : 'R0') + ' ' +
        'H' + (inp ? inp.count() : 0) + ' ' +
        'T' + (lab && lab.esp ? lab.esp.targets.length : 0) +
        (fail ? '  ' + fail.slice(0, 40) : '');
    }, 500);
  };
  paint();
  window.addEventListener('error', function (e) {
    window.__krBoot.push('error ' + (e.message || ''));
  });
})();
BOOT

  for f in scene.js cheat.js menu.js bridge.js playerskin.js; do
    echo "/* ---- $f ---- */"
    echo "try {"
    cat "$f"
    echo "} catch (e) { (window.__krBoot = window.__krBoot || []).push('fail $f ' + (e && e.message)); }"
  done
} > "$OUT"

chmod 644 "$OUT" 2>/dev/null || true

# keep the extension copy in sync
mkdir -p extension/assets
cp cheat.js menu.js bridge.js scene.js playerskin.js extension/
cp viewmodel.js extension/viewmodel.js
cp assets/sahur.glb extension/assets/sahur.glb
cp assets/tung_tung_tung_sahur.glb extension/assets/tung_tung_tung_sahur.glb
mkdir -p extension/vendor
cp vendor/*.js extension/vendor/
echo "wrote $OUT ($(wc -c < "$OUT") bytes)"
