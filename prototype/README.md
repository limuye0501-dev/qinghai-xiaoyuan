# 晴海小院 — farming-loop prototype

Native-iOS-first design, built as a browser prototype for fast iteration. Canvas2D, no engine, no build step.

## Run
    cd /workspace/seaside-town && python3 -m http.server 8765
    open http://localhost:8765/index.html?debug=1      (use a phone-size window, e.g. 430x932)
The garden is taller than the screen: drag vertically to pan (a small arrow appears when more beds are off-screen).

URL params: `debug=1` debug panel (fast-forward, +coins, reset) · `fresh=1` wipe save · `hero=girl|boy` skip character select · `safe=0` no Dynamic Island/home-indicator insets.
On a device/in the page: tap the coin counter 5x to toggle the debug panel.

## Test
    node tests/logic.test.mjs        # pure logic: growth, offline, gating, save fallback, migration
    node tools/balance.mjs           # economy table + simulation (assumed numbers)
    python3 tests/e2e.py             # headless Chrome playthrough + screenshots -> screenshots-review/
    python3 tools/process_art.py     # re-cut assets/ from art-src/ raw AI sheets (magenta key) + regenerate src/game/atlas.js

## Layout
    src/config.js            every tunable (crops, timings, economy, IAP gating, layout sizes)
    src/game/state.js        PURE logic: plots, growth, plant/water/harvest/unlock, offline resume. No DOM/time/render.
    src/game/save.js         versioned two-slot checksummed saves + migrations; Settings kept separate
    src/game/game.js         controller: input -> actions -> state, effects, frame loop
    src/game/atlas.js        GENERATED sprite frame table
    src/render/              layout.js (viewport->design units), scene.js, ui.js, fx.js, sfx.js, tween.js, draw.js
    src/platform/browser.js  thin platform layer: viewport+safe area, storage, touch, lifecycle, audio, IAP stub
    assets/ art-src/ tools/ tests/ screenshots-review/
