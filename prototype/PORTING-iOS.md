# Porting plan: SpriteKit + SwiftUI

Principle: `src/game/state.js` + `config.js` + `save.js` are the contract; everything else is a view.

1. **Model (Swift, no UIKit/SpriteKit imports)** – port config.js to `GameConfig` (structs: `CropDef`, `PlotLayout`, `EconomyDef`) and state.js to `FarmState`/`Plot` (Codable) with the same pure functions: `status(plot, now)`, `plant`, `water`, `harvest`, `unlockPlot`, `resume`. Keep time as an injected `Date`; keep the anti-rollback `lastSeen` rule. Port logic.test.mjs to XCTest first, same cases.
2. **Save** – `Codable` + versioned JSON in Application Support; two alternating files + checksum (same as save.js) or a single file written with `.atomic` plus `.bak`. Keep the migration table. Settings in UserDefaults. Entitlements are never saved (StoreKit 2 `Transaction.currentEntitlements` on launch + `Transaction.updates`).
3. **World = SpriteKit `SKScene`** (portrait, `scaleMode = .aspectFill`, design size 750 wide, camera node for letterbox/safe area). Nodes: background `SKSpriteNode`; 17 `PlotNode: SKNode` (bed sprite, crop sprite switching `SKTexture` per stage, wet overlay, status bubble); `HeroNode` and `CatNode` with `SKAction` bob/hop; effects as `SKEmitterNode` (soil burst, splash, sparkles) + `SKAction` sequences for plant pop (scale with overshoot via `SKAction.scale` + custom timing function), harvest hop, coin fly (`SKAction.follow` along a `CGPath` to the HUD coin node), crop-to-pantry fly. Sprite sheets from `assets/` go into an Asset Catalog texture atlas (SpriteKit auto-packs); frame table in atlas.js is just names.
4. **Input** – `touchesBegan/Ended` on the scene; hit-test plots with the same diamond + crop-bbox test (or `SKNode.contains`), press feedback on touch-down, action on touch-up with 10 pt hysteresis.
5. **UI = SwiftUI over the SKView** (`SpriteView` or `UIHostingController` overlay): coin counter, 4 round buttons, seed sheet (`.sheet` with detents), pantry sheet, unlock `alert`/dialog, full-version sheet (StoreKit `ProductView` or custom with `Product.purchase()`), character-select first-run screen. Use safe-area insets natively (Dynamic Island / home indicator) instead of the browser's simulated values; `sensoryFeedback` for haptics, Reduce Motion honoured.
6. **Audio** – replace procedural WebAudio with short bundled .caf/.wav SFX via `AVAudioEngine`/`SKAction.playSoundFileNamed` (same event names: tap, plant, water, stage, ripe, harvest, coin, unlock, error, meow).
7. **IAP** – one non-consumable `com.…fullunlock`; `gatedCrops`/`gatedPlots` from config; Restore Purchases button; price from `Product.displayPrice` (never hard-coded). Remove the prototype stub.
8. **Lifecycle** – `scenePhase` .background -> save; .active -> `resume()` and show the "welcome back" summary. Local notification when the longest-growing crop ripens (optional, later).
9. **Order of work** – (a) model + XCTest, (b) save, (c) SpriteKit scene with static layout from layout.js maths, (d) planting/watering/harvest loop and juice, (e) SwiftUI chrome, (f) StoreKit, (g) device pass on iPhone Pro Max-size + a small phone (SE class).

## Farming beats (animation) – port notes
All timelines are pure functions in `src/game/beats.js` (no canvas / DOM) and are unit-tested in `tests/logic.test.mjs`; `game.js` only
schedules sound / haptic / particle events at the times in `BEATS`; `scene.js` samples the poses each frame. Logic (`state.js`) commits the
action at t=0 and never waits for an animation (sow/harvest are saved immediately; a plot just ignores taps while its beat plays).

| Beat | Timeline (s) | SpriteKit mapping |
|---|---|---|
| Sow (`sowPose`, hero `sow`) | trowel stabs 0–0.4; hole opens 0.06–0.32; 3 seeds arc from the hero's hand, land at 0.42/0.51/0.60; soil patted closed 0.66–0.94 (mound squash); seedling pops at 0.90 (`sproutPop`); damp patch fades by 2.4 | `SKAction.sequence` on a `SoilNode` (hole ellipse `SKShapeNode`, mound sprite scale squash); seeds = `SKAction.follow(path)`; seedling = scale with `backOut` timing + anchor at the base (0.45,0.12)->(1,1) |
| Water (hero `water`) | hero leans 0.055 rad, can bobs; 6 droplets/plot along an arc (0.42s), splash + 2 sparkles; wet tone 0→1 in 0.5 s, holds 3.5 s, then dries linearly to 0.45 over 70 s | wet = alpha of a feathered soil overlay (stacked ellipses -> one radial-gradient sprite); dry-back = `SKAction.fadeAlpha(to:duration:)` |
| Growth (`stageMorph`) | old stage cross-fades out while the new stage grows in (sy 0.5→1, sx 0.8→1, back-out) over 0.8 s + leaf burst, ring | two sprites on the `PlotNode` (old/new texture), `SKAction.group` |
| Idle (`wind`) | per-plot phase sway ±1.8° + a gust travelling left→right; ripe: glow + 9 px hop every 2.8 s + sparkles | `SKAction.repeatForever` with per-node phase offset; glow = additive radial sprite |
| Harvest (`harvestPose`, hero `harvest`) | squash (0–0.22), stretch + rustle (0.22–0.38), POP at 0.38: ghost hop, crumbs, leaf burst, produce icons arc to the 仓库 button (0.95 s, 170 pt peak, spin, trail) + "[icon] 番茄 +3" label (2.0 s) | `SKAction.sequence` on the crop sprite; produce = `SKAction.follow` + scale; label = SwiftUI/`SKLabelNode` + icon |
| Hero | `heroPose` returns lean (rad, pivot at the feet) / squash / lift; no walking | `SKAction.rotate` + `scaleY` on `HeroNode` |

Sounds (procedural now, bundle soft `.caf` later with the same names): `dig`, `seed`, `pat`, `sprout`, `water`, `stage`, `ripe`, `pull`, `rustle`, `harvest`, `pickup`, `sell`, `coin`.
Haptics (`UIImpactFeedbackGenerator`): dig/seed `.soft`, pat/stage/ripe `.light`, harvest pop `.medium`, water `.soft`.
**Reduce Motion**: `game.motion` (1 full, 0.3 reduced) feeds `damp()`: squash / lean / sway amplitudes shrink to 30 %, the sprout/stage morphs become
cross-fades, ripe hop is off and particle counts drop to ~40 %; fades and the produce→pantry flight remain (they carry information). Browser: `prefers-reduced-motion` or `?rm=1`; iOS: `UIAccessibility.isReduceMotionEnabled`.
Test helpers: `?manual=1` disables the rAF loop and `__game.tick(dt)` steps deterministically (`tests/clip.py` captures the plant→harvest strip/GIF/MP4; `tests/rm_perf.py` is the reduced-motion + frame-time probe).

## Hero walks and works the plot – port notes

- **Controller is pure logic**: `src/game/hero.js` (`HeroCtl`) → port 1:1 to a Swift struct/class. States `home → toTask → work → idle → toHome`. `push(task{plot, kind, stand, dur, run})`; `update(dt, env)`; `env.route(a,b)` and `env.home()` are injected. Game logic (seed/water/harvest, inventory) commits **immediately** on tap; the task's `run` closure only starts the *presentation* when the hero arrives, so taps never wait for the walk and saves are never half-done.
- **Routing** (`routeAlongRidges`): the hero never crosses soil – leaves the path at the plot's x, climbs along the nearest column ridge, and crosses rows along the row ridge (`F.ridgeX / F.ridgeY` in `layout.js`, the same curves the ridges are drawn from). In SpriteKit this is just a `CGPath` / `SKAction.follow` over the same waypoints; keep the waypoints in world space so panning needs no special case.
- **Queue + rush**: several taps queue in order; walking speed rises up to 2.4× (`WALK.rushPerTask/rushMax`) as the queue grows, trips are capped at `maxTrip` seconds. `idleSec` (2.4 s) at the last plot, then the hero walks back to a camera-relative home point (re-resolved every frame while panning).
- **Frames**: 4 extra sprites per hero (`assets/chars/<hero>_poses.png`, atlas `chars[hero].poses`): `walkA`, `walkB` (alternate every stride = 70 pt of travel, mirrored when heading left, ±8 pt vertical bob), `dig` (trowel; sow), `reach` (empty hands; harvest). Watering reuses the idle sheet's watering-can frame. Pose frames are drawn at ×1.08 to match the idle sprite's visual height. Regenerate with `tools/process_poses.py` (sheet → 4 sprites).
- **Perspective + depth sort**: hero scale follows `heroScaleAt(worldY)` (bigger toward the bottom of the screen). Crops are drawn in two passes split at the hero's foot y (`cropPass(filter)`), so the hero walks in front of the plants above and behind the plants below. In SpriteKit: `zPosition = worldY` for hero and crop nodes.
- **Reduced motion**: bob and pose lean are damped (`damp(pose, motion)`), particle counts scaled by `g.n()`; the walk itself is kept (it is the feedback that something happens).
- **Shared presentation tweaks in the same round**: ripe cue = warm radial glow + golden ring on the soil + additive shine pass on the sprite + bigger sparkles (all skipped/softened under reduced motion); wet patch is a per-plot cached rounded-quad canvas with a feathered edge (`wetCanvas`) – in SpriteKit use an `SKSpriteNode` per plot with the same baked alpha mask, alpha = wet level.

### Round 2 additions (hero poses, stand spot, hints)
- **Pose frames now 8 per hero** (`atlas.chars[hero].poses.frames`, order `walkA, walkB, dig, reach, pullA, pullB, pourA, pourB`; built by `tools/process_poses.py` from `art-src/<hero>_poses_raw.jpg` + `<hero>_poses2_raw.jpg`).
  - Harvest: `reach` (0–0.1 s) → `pullA` (grip low, small strain wobble) → `pullB` (leaning back; the plant is lifted 30 pt by `harvestPose` and pops free at `BEATS.harvest.pop`).
  - Sow: `dig` with a rhythmic squash/lean on each stroke and pat (`BEATS.sow.digB / patA / patB`).
  - Water: `pourA` → `pourB` (tilt eased in/out, slight sway) and a **continuous procedural stream** (`drawStream`) from the spout to the plant base; the spout offset is `0.47·w, 0.31·h` of the `pourB` frame. In SpriteKit: emitter or a short chain of droplet nodes along the same parabola.
  - Crouching poses draw at ×1.2 (`CROUCH_SCALE`), standing poses at ×1.08, so the apparent size matches the idle sprite.
- **Stand spot** (`standOf`): the front strip of the plot's own bed, left of the plant (the hero faces right), ~36 pt in front of the crop base – clear of the neighbouring ridges. Stand objects carry `via` (the point on the ridge in front of it), `col`, `row`.
- **Routing** (`routeAlongRidges`) now: path → column ridge (column 0 uses the grass margin) → front ridge of the bed → one step into the bed; field↔field legs stay on the ridge (and use a column ridge when the row changes). The path home is planned once when the hero leaves; only its last waypoint follows the camera.
- **Perspective scale** is gentler (`0.58 + 0.42·t`), so the field hero is 70–85 % of the home hero; it is a function of world y, so walking in scales continuously.
- **Tutorial hints** are one-shot and tied to the step reached (`game.hint(flag, text)`): start → "先点一块空地…"; sprout appears → "小苗渴了，点一下它浇水"; first pour → "浇好啦，等它长大成熟"; first ripe → "熟了！点一下收获"; first harvest → "收成都在「仓库」里…". A hint is marked done only when actually shown (not while a panel or another toast is up). Flags live in `state.tutorial` (`waterHinted, growHinted, ripeHinted, pantryHinted`); missing keys read as false, so old saves need no migration.
- Wet patch: the cached per-plot canvas now includes seeded dark/light pockets and a darker centre for tone variation.

## Harvest close-up camera – port notes (SKCameraNode)

- **Logic is pure**: `src/game/cine.js` (`Cine`, `CINE`, `chooseCine`) → port 1:1. States `in → hold → out`; `p` (0…1, smoothstep ease-in-out) is the single driver. `inT = outT = 0.6 s`, peak zoom 1.7× (capped so the 2× sprites stay crisp), anchor at (0.5 W, 0.45 H), plus a slow extra push (+0.06) and a ±5 pt drift while holding.
- **Camera mapping**: web `screen' = z·(screen − F) + A` ⇒ `SKCameraNode`: `camera.setScale(1 / z)` and `camera.position = focusWorld + (viewCenter − A)/z`, run as one `SKAction.group([scale, move])` with `timingMode = .easeInEaseOut` (0.6 s in, 0.6 s out). Focus `F` = a point between the hero's chest and the plant's fruit (`cineFocus()`); the clamp (`A ∈ [W − z(W−F), z·F]`) keeps the view inside the world – in SpriteKit clamp `camera.position` to the scene's bounds the same way. Focus is stored in world coords and re-evaluated each frame, so it follows any pan; panning is locked while the camera is active.
- **HUD** lives under a separate `SKCameraNode` child or `SKScene.overlay` (not scaled); its alpha goes 1 → 0.12 with `p` and back. Toast is cleared when the close-up starts.
- **Slow motion**: `Cine.timeScale` (0.5× for 0.4 s, 0.07 s ramp in, 0.18 s ramp out – no hit-stop) multiplies the game dt; set `scene.speed` / `physicsWorld.speed` from it. Camera and cine clock use real dt.
- **Grade / vignette / motes** (`drawCineOverlay`): `soft-light` warm fill + faint warm wash + low-sun glow (`lighter`) + radial vignette + 16 drifting bokeh motes. SpriteKit: a full-screen `SKSpriteNode` with a baked gradient (blendMode `.add` for glow, `.multiply`/alpha for vignette), or `SKEffectNode` + `CIColorControls` / `CITemperatureAndTint`; motes = `SKEmitterNode`, birth rate ~2/s, additive. Plant gleam = additive duplicate of the sprite (`blendMode = .add`, alpha 0.34 ramp).
- **Taps**: a tap during the zoom skips the close-up (0.25 s ease-out) **and still lands**: the point is converted through the inverse camera transform (`scene.convertPoint(fromView:)` does this for free) so it hits what the player sees.
- **Which version** (`chooseCine`): `full` on the first harvest of each crop type (`state.tutorial.cineSeen[crop]`) or a single harvest after ≥ 30 s; `light` (grade pulse only, no zoom/slow-mo) for rapid repeats (< 8 s) or when other hero tasks are queued; `fade` under reduced motion (no zoom, no slow-mo, no motes, softer grade); `none` when `settings.closeUp == false` (web: `?closeup=0`; add a toggle in the iOS settings screen).
- **Body language** (`harvestSeq` in `scene.js`): reach → grip low → lean back (pop) → **look down at the fruit cupped in both hands** (the harvested produce icon is drawn over the hands) → straighten up happy → idle. Long version only for `full`/`fade`; the held fruit is thrown to the pantry on a low arc so it never crosses her face. "番茄 +3" is placed to the right of the plant. The hopping plant ghost (`fx.ghost`) is drawn **behind** the hero (`under` layer).
- **Sound/haptic**: `chime` (soft rising glass notes) at the pop, light haptic at zoom start, medium at the pop (existing).
- **Watering**: new steeper can frames (`pourC` 45°, `pourD` 60°) with the spout tip stored per frame (`tx, ty`) so the stream starts exactly at the spout; chained watering (several plots) walks the front ridge and pours from its edge instead of stepping into every bed.
- **Assets**: `art-src/<hero>_poses3_raw.jpg` (tilt) and `_poses4_raw.jpg` (look at fruit / happy), processed by `tools/process_poses.py` (anchor = centre of the feet; hand/tip fractions written into the atlas).

## Round 4 – light, sound, life, haptics, selling, first minutes (port notes)

### Day-cycle light (`src/game/daycycle.js` pure, `drawDayLight` in scene.js)
- `dayLight(hour)` → weights `{dawn, day, golden, night}` + `name`. Hour = device clock (`Date`), debug override `?hour=17.9`, debug chip 「时辰」, `__game.setHour(h)`.
- The painting is never repainted. Port as overlay nodes above the world, below the HUD (inside the camera, so they zoom with the close-up):
  - day: very light soft-light lift (the after-rain clarity is the painting itself);
  - dawn: soft-light peach `rgb(255,168,180)` 0.46 + multiply lavender 0.22 + a screen haze down from the sea;
  - golden: overlay amber `rgb(255,150,50)` 0.42 + multiply `rgb(255,214,160)` 0.34 + a screen sun glow top-left (same warm/clear family as after-rain);
  - night: multiply `rgb(44,60,122)` × 0.58 + soft-light blue 0.25, then ADDITIVE glows: village windows, shed lamp, well lantern, a warm light around the hero and the path home, moon glints on the sea. Fireflies replace butterflies.
- SpriteKit: `SKSpriteNode(color:size:)` full-screen with `blendMode = .multiply` / `.screen`; soft-light/overlay have no SK blend mode → use a tiny `SKShader` (or a `CIFilter` on an `SKEffectNode` with `shouldRasterize` once per hour change). Glows are radial-gradient textures with `blendMode = .add`. Update the weights once a minute, not per frame.
- The close-up grade is softened by 45% during golden hour (they would stack).

### Ambient sound (`src/render/sfx.js`)
- Buses: master(volume) ← sfx | ambience | music. Settings: `sound`, `ambient`, `volume` (0–1, default 0.8; no UI yet).
- Ambience: two looped filtered-noise beds (brown noise → lowpass ≈380–640 Hz with a slow 7.5 s swell = sea; white noise → bandpass 650 Hz = leaf wind, louder while a gust passes) + sparse one-shots: bird chirps by day (more at dawn), a rare gull, crickets at night. Ducked 45% under the close-up. Paused on background.
- Music: only `sting()` – a plucked C-major pentatonic arpeggio over a soft pad, through a feedback delay, ≈2.5 s, played when a FULL close-up starts.
- iOS: `AVAudioEngine` with three mixer nodes; ambience can be two short looping CAF files rendered from this generator (or AVAudioSourceNode noise + AVAudioUnitEQ). Respect the silent switch with `.ambient` session category.

### Ambient life (`src/game/life.js`, pure)
- `Gusts`: a soft front sweeps left→right every 9–16 s (`at(x)` 0..1). Crops lean downwind (`sway -= gust * 0.05`, ripe ×1.3), 3 faint wind streaks ride the front (off under reduced motion).
- `Flyers`: max 2 butterflies by day (rest on crop tops 2–4.5 s, shooed when the hero works that plot), 5 fireflies at night. World coordinates.
- `Bird`: a sparrow on the well rim / roof beam / barrel. Hops, pecks, turns; flies off when the walking hero passes (or on tap), returns after 14–28 s.
- `CatCtl`: sit ↔ nap, short wanders, goes home and sleeps at night, `walkTo` (first-launch greeting), `glance` (end of the full close-up, the welcome-back). No walk-cycle sprite yet: a trot = bob + tilt + flip (art TODO).

### Haptics (`src/game/haptics.js`) – game asks for an ACTION, platform plays the TIER
| action | tier | iOS |
|---|---|---|
| tap / open / select / cat | selection | `UISelectionFeedbackGenerator().selectionChanged()` |
| stage / ripe / pat / coin (each coin landing, a string of very light ticks) | light | `UIImpactFeedbackGenerator(style: .light)` |
| water / grip (pull stage 1) / basket | soft | `UIImpactFeedbackGenerator(style: .soft)` |
| dig / plant | rigid | `UIImpactFeedbackGenerator(style: .rigid).impactOccurred(intensity: 0.7)` |
| pop (pull stage 2: out of the soil) | medium | `UIImpactFeedbackGenerator(style: .medium)` |
| unlock / purchase | success | `UINotificationFeedbackGenerator().notificationOccurred(.success)` |
| error | warning | `.notificationOccurred(.warning)` |
- Keep one prepared generator per tier (`prepare()` when a beat is scheduled). Settings `haptics=false` silences everything (`Game.buzz`). Later: Core Haptics patterns for the two-stage pull and the coin string.

### Quieter HUD
- 完整版 has no sparkle; the button is removed after purchase. 钓鱼 is faded (55%) and says 「钓鱼 · 即将开放」. HUD alpha is multiplied, never reset, so the close-up dims every button.
- Hints: one at a time, never over a sheet (opening a sheet dismisses a hint), never during the close-up / a camera glide (they wait); any toast requested during a full close-up is deferred until it ends. Harvesting marks 「熟了！点一下收获」 done.

### Selling (仓库)
- Tap 卖1个 / 全卖 → the row icon dips, up to 5 produce icons hop into the wicker basket (top-right of the sheet, squash + soft thunk), then coins arc from the basket to the top-left counter (path never crosses the buttons), each landing ticks a light haptic; the counter ROLLS up (`coinShown` eases toward coins − pending, soft ticks). Spending snaps down at once.
- Closing the pantry after the first sale ever, or ≥ 8 items this visit: a short 「今天卖出了这些」 card (icons ×n, +coins).

### First minutes and return
- First launch: 2.2 s camera "breath" (1.055× → 1×, off under reduced motion) → the cat trots over and meows (heart) → THEN 「先点一块空地，种点什么吧」.
- The very first crop of a new garden ripens in 45 s (`CONFIG.growth.firstSec`, plot flag `quick`), so the first plant → water → ripen → close-up → pantry → sell loop fits in about 2 minutes.
- Return (launch or foreground after > 30 s away with crops ripened): the camera glides (eased, 0.8–1.7 s) to the ripe crop nearest the view, THEN 「欢迎回来！有 N 株作物等你收获」, a sparkle ring, the cat glances. A drag cancels the glide (the line still shows). `__game.simulateReturn(ms)` for tests.

## Settings (round 5) – SwiftUI mapping

The prototype's settings live in `Settings` (`src/game/save.js`), stored under the progress key + `.settings` as JSON. Keys:

| Key | Type | Default | Meaning |
|---|---|---|---|
| `volume` | 0…1 | 0.8 | Music + ambience (sea, wind, birds, the close-up sting). 0 is off. Does **not** scale sound effects. |
| `sound` | Bool | true | Sound effects (tap, dig, water, harvest, coins…). |
| `haptics` | Bool | true | All haptic tiers (`Game.buzz` → `UIImpactFeedbackGenerator` / selection / notification). Off silences every action. |
| `closeUp` | Bool | true | Harvest close-up camera (`Cine`). Also gated by the `?closeup=0` debug param. |

The browser sheet (`drawSettings` in `ui.js`) is a bottom paper sheet titled 「设置」, opened from a quiet wooden cog top-right (same row as the coin pill). It has a volume slider and three instant toggles (音效, 触感, 收获特写 with the subtitle 「收成时镜头会轻轻拉近」).

**SwiftUI:** a custom painted sheet, not a default `List` + system-blue toggles — same paper/wood/leaf tokens as the pantry. Bind each row to the keys above; writes persist immediately (UserDefaults or the settings file next to the save).

```swift
// sketched mapping — keep the same keys so a transferred save still works
Toggle("音效", isOn: $settings.sound)
Toggle("触感", isOn: $settings.haptics)
    .sensoryFeedback(.selection, trigger: settings.haptics)
Toggle("收获特写", isOn: $settings.closeUp)
Slider(value: $settings.volume, in: 0...1) { Text("环境与音乐") }
```

Audio: `volume` drives the ambience and music mixer nodes on `AVAudioEngine`; `sound` gates the SFX mixer only. The close-up sting is music (follows `volume`, not `sound`). Honor the silent switch with an `.ambient` session category, and Reduce Motion already skips the close-up zoom (`chooseCine` → `fade`).

Hit targets ≥44 pt; the slider tracks 1:1 while dragged; toggles commit on release with a selection haptic. Reduced motion: fade the sheet, no travel.

## Village order board (phase 1) – port notes

Pure logic: `src/game/orders.js`. State: `s.orders = { dayKey, list[], nextId, deliveredToday, totalDelivered }` (save v3).

- Refresh on calendar day change, first launch (empty list), or return after ≥4h when empty. 1–3 slips.
- Payout = market sell × ~1.35, rounded to 5, with a tip floor of 8 (tomato×3 → 60 vs pantry 45).
- Delivery: take from pantry, pay coins, soft handoff FX (produce → board → coins → counter) + 「谢谢！」.
- Board is screen-space near the well (`L.board`), drawn over the painted foreground.
- SwiftUI: chalk-wood sheet titled 「村子的订单」; one CTA per slip. Same keys migrate with the save.

### Weather — rain & snow (`src/game/weather.js` pure, draw in scene.js)
- Daily kind from `dayKeyOf` + month-aware weights (`CONFIG.weather`); same day → same sky until midnight.
- Debug: `?weather=rain|snow|clear` or `__game.setWeather('rain'|'snow'|'clear'|null)`; debug chip「天气」cycles.
- Compose: `drawDayLight` applies weather grade after dawn/day/golden/night; particles (`drawRain` / `drawSnow`) in screen space after the grade; `drawSnowDust` on path/roofs/ridges.
- Rain: cooler wet grade, depth streaks, wet beds via `pa.wet`, sea mist, ambient hiss. After `rainSoakSec` (~22s) auto-waters all thirsty plots once (`雨水润了田地`).
- Snow: cool bright winter grade (not muddy grey), soft flakes, light dusting, hush ambient. `growthMul` 0.92 stretches grow time while snowing (live status only).
- Reduced motion: fewer particles (grade kept). Butterflies hide in rain/snow by day; night fireflies stay.
- Ambient mood.weather ducks birds/waves; mute/volume rules unchanged.

### Pier fishing (`src/game/fishing.js` pure, draw in scene/ui)
- Tap 钓鱼 → hero walks to `L.pier` (bg fractions in `CONFIG.fishing.pier`), camera to `camMin`. Exit「回院子」.
- Loop: cast → wait → bite window → reel. Miss is soft. Catch → pantry item (never coins); sell from 仓库 like crops.
- Species/weights/sell in `CONFIG.fish`. Weather lightly nudges wait (`waitRange`). Save v4: `stats.caught`, fish ids in inventory.
- Close-up reuses `chooseCine` / `Cine` with `plot=-1` (focus on hero+rod). Haptics: cast/bite/reel/fishCatch/fishMiss.
- Reduced motion: fewer ripples/particles; fade-grade close-up still available.

### Stove cooking (`src/game/cooking.js` pure, UI in ui.js)
- Pot HUD button「灶台」opens recipe sheet;「仓库」chip opens pantry. Three beats: chop → stir → plate (`CookSession`).
- Dishes in `CONFIG.dishes`; pantry via `DISH_BY_ID` / `itemDef`. Save v5: `stats.cooked`.
- Order board may request dishes (`kind:'dish'`, qty 1) after `stats.cooked > 0` (`CONFIG.cooking.dishChance`).
- Haptics: chop/stir/plate/cookDone. Reduced motion shortens step durations (`rmScale`).

### Yard decor (`src/game/decor.js` pure, draw in scene.js)
- HUD「商店」opens「院子小店」catalog;「完整版」chip opens IAP when locked.
- Fixed slots (`fx`/`fy` bg fractions). One-time buy places permanently; no sell-back (copy says so).
- Save v6: `decor.placed`, `stats.decorBought`. Night: `glow:true` props add lantern glow in `drawDayLight`.
- Haptics: decorPlace. Place pop + sparkle; reduced motion keeps a short fade/sparkle.

## Round 12 – "would I pay ¥18" pass (port notes)
- **Music**: `assets/audio/music_day.mp3` (80 bpm, 48 s loop) + `music_night.mp3` (62 bpm, 62 s), original, synthesized by `tools/make_music.py`
  (sources in `audio-src/*.wav`). Two looping sources crossfaded by `day.night`, ducked in rain/quiet (`sfx.js` `MUSIC`, `_music`).
  Loaded with `platform.loadArrayBuffer` (browser: fetch; WeChat: `wx.getFileSystemManager().readFile` → ArrayBuffer; iOS: `AVAudioPlayer`
  per track with `numberOfLoops = -1`, crossfade with `setVolume(_:fadeDuration:)`). Starts after the first tap (autoplay rule). ≈1.3 MB.
- **Snow day**: `assets/bg_snow.jpg` is a painted winter version of `bg.jpg` with the identical layout; on snow days it replaces bg everywhere
  (background, foreground cutout cache key includes the weather, meadow cells). Dug beds get a cached flake layer + white veil (`drawSnowBlanket`),
  meadow props show only rocks/stumps with snow caps. iOS: swap the bg SKSpriteNode texture; flakes = one pre-rendered texture.
- **Meadow**: locked cells draw the painted lawn (bg image at its screen position, clipped to the cells) + `ATLAS_R12.meadow` props; seams get tufts.
- **Furrows** on dug beds (`drawFurrows`) are 4 stroked polylines per bed — pre-render per plot into a texture on iOS.
- **Pier**: zoom 1.2 around image point (500, 830) (`PIER.zoom/focus`), fish shadows = soft layered silhouettes, sailboat/gull/jumps are pure f(t).
  Float nibbles at `nibbleTimes`; catch card (`drawFishCard`) with size in cm and personal best (`stats.fishBest`, lazy field, no save bump).
- **Cooking**: full-screen painted kitchen (`assets/kitchen.jpg`); 切菜 board+knife → chopped chunks (icon cut 3x2) sear raw→golden in the pan
  (tint via source-atop into a cached canvas; iOS: `colorBlendFactor`) → 装盘 the finished dish is lifted out of the pan onto the placemat.
- **Order board**: one chalk row per order (item icon ×qty, gold tick when in stock), "+N" chip when more than 2.
- **收集册** (new panel `book`, HUD button left of the cog): crops (`stats.cropsGot`, lazy), fish (`stats.fishBest`), dishes (`stats.dishesMade`);
  undiscovered = silhouette (source-atop tint), 完整版 items tagged. Red dot when the discovered count goes up.
- **完整版 content**: corn, watermelon, 黄油烤玉米 / 西瓜冰沙 (`full:true`, not orderable), 木秋千 / 小风车 decor, +5 plots. Gating in cooking.js/decor.js.
- **Decor slots** moved inside fx 0.11–0.89 so nothing is cut on a 393-wide phone (bg box overhangs the screen there); sizes up ~30%.
- Harvest: the plant being pulled is always drawn behind the hero; flying produce 60 px; hearts above the head.

## IGS-2 / IGS-3 – field, weather, night, notes (port notes)
- **One continuous field** (Andrew 2026-12-07): no beds/walkways. SpriteKit: one soil SKSpriteNode (seamless soil_dry/soil_wet texture) clipped by an SKCropNode of the field outline; furrows + clods + "soil life" (patches, lit clumps, seedlings away from planting spots, edge grass) baked once into a texture (`drawFieldFurrows`, `drawSoilLife`). Locked land = the lawn painting through a wobbly (`meadowWob`) mask.
- **Snow days**: no soil drawn at all; the winter painting shows through and a baked snowfield texture (broken soft drifts, feathered edge via destination-out strokes) sits on top. Crops use a pre-baked "snow-dusted" variant per frame (silhouette minus itself shifted down = top rims, patchy; cool tint). Grade is only a light soft-light + top lift (no milky veil).
- **Night**: environment-only tint pass (hue → teal-blue, blue multiply) applied BEFORE the order board, crops, hero, cat — in SpriteKit put lawn/field/decor under one SKEffectNode with a CIColorMatrix, characters outside it. Then a lighter global multiply/screen, warm additive glows, fireflies.
- **Weather pick**: FNV + murmur3 finaliser on the day key (plain FNV correlated consecutive days); never 3 same wet days in a row; snow only Dec–Feb (~30% of winter days). Rain/snow water the field from the sky (first soak 22 s rain / 8 s snow, then every 2 s).
- **Notes/toasts**: a toast pauses (hidden) while a catch card is up; letter/cat-gift notes wait while a sheet is open; order thank-yous close with their sheet; flyers in the air when a sheet opens finish under it.
- **Order slips**: villager portrait (R46 circle) is the slip's lead; requested item sits inline by the title.
- **Cat gift**: the present (32 pt) lies at the cat's front paws for 6.4 s.
