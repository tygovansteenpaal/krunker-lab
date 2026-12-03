# KRUNKER LAB

A Chrome extension for krunker.io: in-game menu, Sahur viewmodel, ESP overlay
and aim assist. Everything runs in the page. No packets, no memory patching.

## Install

1. `chrome://extensions` → Developer mode → Load unpacked → `extension/`
2. Open krunker.io, join a match, RightShift opens the menu.

Chrome 137+ ignores `--load-extension`; load it from the extensions page.

## Files

| file | role |
|---|---|
| `wasm.js` | catches the Emscripten instance at creation (memory + exports) |
| `cheat.js` | projection math, ESP renderer, aim humanizer, UBO camera tap |
| `menu.js` | the menu: tabs, sliders, configs |
| `bridge.js` | runtime: overlay canvas, scanner, menu mount, input relay |
| `viewmodel.js` | GLB viewmodel + motion rig |
| `extension/overlay.html` | transparent iframe that renders the viewmodel |
| `vendor/` | three.js r160 + GLTFLoader, patched to relative imports |
| `assets/sahur.glb` | Tung Tung Tung Sahur (Eks.Art, CC-BY-4.0) |

## Verified in a live match

Driven over CDP in Chrome 158 against real Team Deathmatch / TowerWar lobbies.

- menu mounts, `760x473`, tabs switch, sliders write to `kr.settings.v1`
- ESP overlay toggles (`none` ↔ `block`)
- viewmodel iframe loads the GLB and renders (`__vm: true`, 2400 px canvas)
- skin toggle hides and shows the viewmodel
- 61 fps with aim assist enabled
- config save/load/delete round-trips
- **ESP boxes on real players**: `scene.js` catches the three.js scene at
  creation and the box tracks a live enemy model with a distance tag
- **aim converges**: measured 130 px → 68 px → 19 px off the crosshair in 2.4 s
  with prediction and humanizer on
- **Sahur is the player**: `playerskin.js` hides your original meshes and mounts
  the GLB on your own player object, scaled to `playerHeight`
- triggerbot, FOV ring and lock dot
- viewmodel iframe off by default; it is a separate toggle now

## How positions are actually read

Not from WASM and not from uniforms. The simulation is WASM but the renderer is
three.js on the JS side, and every scene child is added through
`Array.prototype.push`. That hook catches the root scene (`type === 'Scene'`,
`name === 'Main'`) before the engine hides it. Player roots are the `Object3D`
children of that scene; the one holding a `PerspectiveCamera` is you, the rest
carry world positions in `.position`.

Open items:
- player objects expose no name or team on the JS side, so the label reads
  `player` and every target is treated as an enemy
- `playerHeight` is a guess at Krunker's model scale; the Visuals tab has a
  slider for it (default 15)
- joining a lobby still needs a real click for pointer lock

## Detection surface

No network writes, no game memory patched, no scene hook. The overlay only reads
the canvas the browser already composited. Statistics (accuracy, headshot rate)
remain the only signal, and the aim humanizer damps that without erasing it.
