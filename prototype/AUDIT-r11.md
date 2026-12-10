# r11 消费者视角审查（晴海小院）

Baseline snapshot (pre-edit): /workspace/seaside-town-snapshot-r11
Tool: `python3 tests/audit_play.py --sizes 393x852,375x667 --heroes girl,boy --out DIR` plays the whole loop from `?fresh=1`, screenshots every state and runs an automatic text-layout check (tests/overlap_js.py). It reports overlapping labels, labels hidden under a button, clipped labels and Dynamic Island hits.
- Pass 1 (before fixes): screenshots-review/r11-audit-pass1/  (19 shots with layout issues + 2 blocked flows)
- Pass 2 (after the first batch): screenshots-review/r11-audit-pass2/  (0 text overlaps; 1 blocked flow found in the test itself: the shop now scrolls on 375×667 → the audit learned to drag-scroll)
- Pass 3: screenshots-review/r11-audit-pass3/  (208 shots, 0 layout issues; 1 timeout flake on 375-boy, re-run clean 64/64; visual review found #26)
- **Final pass (after toast-lane fix): screenshots-review/r11-audit/: 4 runs (393x852 / 375x667 × girl / boy) × 64 shots = 256 shots, 0 layout issues (overlaps, hidden under button, clipped, Dynamic Island), 0 page errors.**

B = before (pass1), A = after (final pass). Paths are relative to screenshots-review/.

## Findings and status

| # | Cat | Sev | Finding | Fix | Status |
|---|-----|-----|---------|-----|--------|
| 1 | 布局 | P0 | The shop's 完整版 chip covered the close X: tapping close opened the paywall | Chips moved left of the X | fixed |
| 2 | 常识 | P0 | Fishing happened while standing in the field (the "pier" was the top of the field) | A real dock scene (painted pier), fade in/out, hero on the planks, rod + float in the sea | fixed B r11-audit-pass1/393x852-girl/29-fish-waiting.png A r11-audit/393x852-girl/29-fish-waiting.png |
| 2b | 画面 | P2 | Pier: the rod (drawn after the hero) crosses the hero's body/arm in some frames; the rod does not always meet the hand | Accepted for r11 (cosmetic); a hand-anchor per pose would fix it | left |
| 3 | 体验 | P1 | The catch was just a toast and float text, much weaker than the harvest close-up | Catch card: big painted fish, light burst, name, "已放进仓库 · 能卖 N 金币"; "第一次钓到" badge | fixed 33-fish-catch.png |
| 4 | 文字 | P1 | Fishing toast noise ("还没咬钩，再等等", "差一点点", "跑掉了…", "回院子啦") stacked over the HUD | Turned into the in-scene prompt line; a stale "not yet" line clears when the float dips | fixed 30/31/35 |
| 4b | 文字 | P2 | The first-time fishing tutorial hint stays up while the float dips (under the "码头钓鱼" chip), while the middle prompt says "咬钩了！快收竿！" | Not P0/P1 (no overlap, both lines agree). Fix later: clear the fishing hint once the float is in the water | left (r11-audit/375x667-boy/31-fish-bite.png) |
| 5 | 常识 | P0 | Decor props sat in odd places: the lantern inside a locked plot, the flower pot covering the board label, floating bunting | Painted sprites, new grounded slots, perspective scale and contact shadows; the cat bed sits where the cat lives (the cat sleeps in it) | fixed B r11-audit-pass1/393x852-girl/49-decor-day.png A 49-decor-day.png |
| 6 | 布局 | P1 | The shop showed placeholder colour dots instead of thumbnails | 2-column catalog with the real painted props; "已摆好" badge | fixed 46/48-shop |
| 7 | 布局 | P0 | On 375×667 the shop and pantry were cut off (猫窝/彩旗 unreachable), and the pantry footnote overlapped "海里钓的" | Generic sheet scrolling (drag + flick inertia, fade edges, thumb); hits only where visible | fixed 375x667-*/46-shop.png, 19-pantry.png |
| 8 | 常识 | P2 | The pantry listed every crop as ×0 | Shows only what you own, grouped (菜园/海里/灶台); a row sold this session stays put so the next row never jumps under your finger | fixed 19/21 |
| 9 | 稳定 | P0 | Delivering or selling fish/dishes looked up crop atlas frames (crash risk) | iconFor()/drawIcon() for any item id (crop/fish/dish/decor sprites) | fixed |
| 10 | 文字 | P1 | Toasts stacked and covered the order board they pointed at ("小黑板有人订菜啦" over the board) | Single toast queue (merge same text, hints give way); toast sits under the board, above an open sheet, under the title while fishing | fixed 05/16/17 |
| 11 | 文字 | P1 | Stove: "卖 xx" was hidden behind 开始做; the third ingredient ran into the button | Price after the dish name; ingredients as icon + have/need chips that always fit | fixed 40-stove-recipes |
| 12 | 常识 | P2 | The cooking pan was an empty dark pan, and finishing zoomed the farm pointlessly (plus toast + float) | Real ingredients in the pan (hop while chopping, orbit while stirring), the dish pops up on the plate; farm cine and toast removed | fixed 41–44 |
| 13 | 文字 | P1 | Cooking: "正在翻炒…" sat under the CTA button | Sheet re-laid (pan 1.35×, status above CTA); the audit now flags labels hidden under buttons | fixed 42-cook-stir |
| 14 | 文字 | P1 | Orders: the subtitle overlapped the title "村里的订单"; "+120" was cut by 还差; long notes ran into the reward | Subtitle moved down; reward top-right; fitText shrinks/ellipsizes long lines; rows 136 | fixed 23-orders-sheet |
| 15 | 文字 | P2 | Board said "订货" (wrong word) plus a redundant "小黑板" label; awkward copy "多一点点心意钱" | "订单"; label removed; copy "送订单比直接卖给收购站多赚一些。" / "送过去" | fixed |
| 16 | 常识 | P1 | The board could order a dish you had never cooked | Orders only ask for dishes in stats.dishesMade; SAVE v7 migration seeds it from the pantry/orders | fixed (logic test) |
| 17 | 数值 | P2 | grill_sardine price outlier | sardine×3 → sells 30 (same ~1.6× band as the others) | fixed (logic test) |
| 18 | 常识 | P1 | Rain only wet planted beds | Rain wets every unlocked bed; beds dry slowly after it stops | fixed 57/58 |
| 19 | 画面 | P1 | Snow: bright lime-green grass; white ovals floating on roofs/top | Frost desaturation, fine settled flecks on the path lip/ridges; white veils step back at night (no grey fog) | fixed 60/61 |
| 20 | 画面 | P2 | Lime-green lawn at night | Moonlight desaturation pass | fixed 56 |
| 21 | 常识 | P2 | The first session could start in snow (today's date), so new players learned the farm in fog | The first session (before any harvest) is always clear, decided once per session | fixed 04 |
| 22 | 体验 | P1 | The cat's walk was a squash-bob of the sitting sprite (feet never moved) | Painted 4-frame trot (assets/chars/cat_walk.png), 9 fps, flips with direction | fixed 64-cat-wander |
| 23 | 文字 | P2 | HUD "商店" vs sheet "院子小店" | Button "小店" | fixed |
| 24 | 常识 | P2 | Pier-only: farm window/lantern/path glows were drawn over the sea at night | Skipped at the pier | fixed 37 |
| 26 | 文字 | P1 | 375×667: the "摆好了" toast sat on the shop's title and 完整版 chip (no room above a tall sheet) | Sheets are capped to always leave a toast lane under the coin pill | fixed B r11-audit-pass3/375x667-girl/47-decor-buy-pop.png A r11-audit/375x667-girl/47-decor-buy-pop.png |
| 25 | 布局 | P2 | Close-up zoom: world labels (board badge) pass under the dimmed HUD | Transient during the 1 s zoom; HUD is dimmed. Audit ignores world-vs-HUD during the cine | accepted |

## Tests
- node tests/logic.test.mjs: all pass (+ new r11 test: known dishes only, grill_sardine band, v6→v7)
- python3 tests/e2e.py: pass, now also asserts **no text overlap / clip / island** on every screenshot (tests/overlap_js.py)
- python3 tests/rm_perf.py: pass (1.4 ms/frame)

## Progress log
- batch 1: toast queue, icons, sheet scroll, pantry/orders/stove/shop, cooking reveal, decor sprites, cat walk, pier scene, weather fixes, board copy. Pass 2 clean of overlaps.
- batch 2: cook sheet relayout, order row spacing, hidden-under-button audit check, audit drag-scroll, first-session clear weather. Final pass running.
- batch 3: toast lane above tall sheets (375×667). Final full pass started.

## Final results (2026-12-08 14:3x UTC+8)
- Final pass: 256/256 shots, 0 layout issues, 0 errors (screenshots-review/r11-audit/)
- node tests/logic.test.mjs: all passed (incl. r11 test)
- python3 tests/e2e.py: exit 0, console errors [], text overlaps [] (e2e now runs the shared overlap check on every screenshot)
- python3 tests/rm_perf.py: exit 0, 1.7–1.9 ms/frame
- Visual review of key shots (field day, pier, catch card, stove, orders, shop, decor, snow): no P0/P1. Left: #2b rod crosses body, #4b stale tutorial hint at bite (both P2).

## Counts by category (found / fixed)
- 文字 (overlap/wording): 8 / 7  (#4, 10, 11, 13, 14, 15, 23, 26 fixed; 4b left)
- 常识: 7 / 7  (#2, 5, 8, 16, 18, 21, 24)
- 布局/UX: 6 / 6  (#1, 6, 7, 9, 22, + audit/e2e tooling)
- 画面/feel: 4 / 3 (#19, 20, 12 fixed; 2b left)
- 数值: 1 / 1 (#17)

## r11b (Andrew's consumer review of the final shots)
| # | Cat | Sev | Finding | Fix | Status |
|---|-----|-----|---------|-----|--------|
| 27 | 常识 | P1 | Pier: hero stood facing the camera, idle, rod floating beside her (hands not holding it); stood at the bucket edge | New painted SEATED fishing poses for 小芽 and 小河 (waiting / cast / bite / reel; assets/chars/{girl,boy}_fish.png, rod in both hands). She sits on the plank edge with legs dangling over the water, soft contact shadow; the line leaves from the painted rod tip (per-pose tip anchor); bite = yanked shake. Pose follows the fishing phase | fixed B r11-audit/393x852-girl/29-fish-waiting.png A r11b-audit/393x852-girl/29-fish-waiting.png |
| 28 | 画面 | P1 | A white ▽ at the bottom ridge (the "more field below" scroll hint, a filled triangle) | Replaced by a soft double chevron, gone for good after the first manual scroll | fixed B r11-audit/393x852-girl/49-decor-day.png A r11b-audit/393x852-girl/49-decor-day.png |
| 29 | 文字 | P2 | Fishing how-to hint stayed up after casting (#4b) | Dismissed on the first cast | fixed |
| 30 | 常识 | P2 | Farm tutorial tips ("先点一块空地…") could pop up while fishing | They wait until back in the yard | fixed |
| 31 | 画面 | P2 | Pier at night: fireflies over the sea and a lantern halo on her hands | Skipped at the pier | fixed |
Tools: tests/pier_shots.py (pier-only quick check for both heroes with the overlap check).
