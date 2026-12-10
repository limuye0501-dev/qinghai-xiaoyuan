// Pure-logic tests (no browser). Run: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import * as L from '../src/game/state.js';
import { SaveManager, migrate, Settings } from '../src/game/save.js';

const mem = () => { const m = {}; return { m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = v; }, remove: k => { delete m[k]; } }; };
let wall = 1_700_000_000_000; const W = () => wall;
const ok = (n) => console.log('ok  -', n);
const HOME = CONFIG.plots.initialUnlocked[0];
const GATED = CONFIG.iap.gatedPlots[0];
const gatedSet = new Set(CONFIG.iap.gatedPlots);
const BUY = CONFIG.plots.unlockOrder[0];


// plant -> water -> grow -> harvest
{
  const s = L.newState(wall); s.ent = { full: false }; let now = L.gameNow(s, wall);
  s.stats.planted = 1;   // not the very first crop (that one is quick, tested below)
  assert.equal(L.plotStatus(s, HOME, now).kind, 'empty');
  assert.equal(L.plant(s, HOME, 'tomato', now).ok, true); assert.equal(s.coins, 250 - 14);
  assert.equal(L.plotStatus(s, HOME, now).kind, 'thirsty');
  assert.equal(L.plotStatus(s, HOME, now + 1e9).kind, 'thirsty', 'no growth until watered');
  assert.equal(L.water(s, HOME, now).ok, true); assert.equal(L.water(s, HOME, now).ok, false);
  assert.equal(L.plotStatus(s, HOME, now + 60e3).kind, 'growing');
  assert.equal(L.harvest(s, HOME, now + 60e3).ok, false);
  assert.equal(L.plotStatus(s, HOME, now + 180e3).kind, 'ripe');
  const h = L.harvest(s, HOME, now + 180e3); assert.equal(h.coins, undefined, 'harvest never returns coins'); assert.equal(h.items, 3);
  assert.equal(s.inventory.tomato, 3); assert.equal(s.coins, 250 - 14, 'harvest does not pay coins');
  assert.equal(s.plots[HOME].crop, null); ok('plant/water/grow/harvest (items only, no coins)');
}
// the very first crop ripens quickly (first loop in a few minutes); only that one
{
  const s = L.newState(wall); s.ent = { full: false }; const now = L.gameNow(s, wall), Q = CONFIG.growth.firstSec * 1000;
  L.plant(s, HOME, 'tomato', now); L.water(s, HOME, now); assert.equal(s.plots[HOME].quick, true);
  assert.equal(L.plotStatus(s, HOME, now + Q - 1000).kind, 'growing'); assert.equal(L.plotStatus(s, HOME, now + Q).kind, 'ripe');
  L.harvest(s, HOME, now + Q); assert.equal(s.plots[HOME].quick, false);
  L.plant(s, HOME, 'tomato', now + Q); L.water(s, HOME, now + Q); assert.equal(s.plots[HOME].quick, false);
  assert.equal(L.plotStatus(s, HOME, now + 2 * Q).kind, 'growing', 'second crop grows at normal speed');
  ok('first crop is quick (' + CONFIG.growth.firstSec + 's), later ones normal');
}
// selling: the only source of coins
{
  const s = L.newState(wall); s.ent = { full: false }; s.inventory = { tomato: 3, carrot: 2 };
  assert.equal(L.sell(s, 'tomato', 1).coins, 15); assert.equal(s.inventory.tomato, 2); assert.equal(s.coins, 250 + 15);
  const r = L.sell(s, 'tomato', 'all'); assert.equal(r.qty, 2); assert.equal(r.coins, 30); assert.equal(s.inventory.tomato, undefined, 'empty stacks are removed');
  assert.equal(L.sell(s, 'tomato', 1).reason, 'empty'); assert.equal(L.sell(s, 'nope', 1).reason, 'invalid');
  assert.equal(L.sell(s, 'carrot', 99).qty, 2, 'cannot sell more than owned'); assert.equal(s.coins, 250 + 15 + 30 + 28); assert.equal(s.stats.sold, 5);
  ok('sell 1 / sell all');
}
// gating + unlock costs
{
  const s = L.newState(wall); s.ent = { full: false }; const now = L.gameNow(s, wall);
  assert.equal(L.plant(s, HOME, 'corn', now).reason, 'gated'); assert.equal(L.unlockPlot(s, GATED).reason, 'gated');
  assert.equal(L.nextUnlockCost(s), 60 + 90 + 140); s.coins = 9999; const rb = L.unlockPlot(s, BUY); assert.equal(rb.ok, true); assert.deepEqual(rb.plots, [0, 1, 2]); assert.ok([0, 1, 2].every(j => s.plots[j].unlocked)); assert.equal(L.nextUnlockCost(s), 200 + 300 + 460);
  s.ent.full = true; assert.equal(L.plant(s, HOME, 'corn', now).ok, true); s.coins = 9999;
  // growth order: only the next plot can be dug; each row fills middle-out, so the earth stays one compact patch
  // growth order: a whole row at a time, so the dug earth is always one full-width patch
  assert.equal(L.unlockPlot(s, 13).reason, 'order');
  for (const i of CONFIG.plots.unlockOrder) { if (s.plots[i].unlocked) continue; assert.ok(L.nextUnlockRow(s).includes(i)); s.coins = 99999; const rr = L.unlockPlot(s, i); assert.equal(rr.ok, true); assert.equal(new Set(rr.plots.map(L.rowOfPlot)).size, 1); }
  assert.ok(s.plots[GATED].unlocked); assert.equal(L.nextUnlockPlot(s), -1); assert.equal(s.plots.filter(p => p.unlocked).length, s.plots.length);
  ok('IAP gating + escalating plot price');
}
// offline growth + resume summary + clock rollback + jump clamp
{
  const s = L.newState(wall); s.ent = { full: false }; let now = L.gameNow(s, wall); L.plant(s, HOME, 'carrot', now); L.water(s, HOME, now);
  wall += 5 * 60e3; const r = L.resume(s, wall); assert.deepEqual(r.ripened, ['carrot']); assert.equal(L.plotStatus(s, HOME, L.gameNow(s, wall)).kind, 'ripe');
  const before = L.gameNow(s, wall); wall -= 3600e3; L.touch(s, wall); assert.ok(L.gameNow(s, wall) >= before, 'clock set back must not rewind game time');
  wall += 3600e3 + 30 * 3600e3; const r2 = L.resume(s, wall); assert.ok(r2.awayMs > CONFIG.growth.offlineMaxMs);
  ok('offline growth, rollback guard, jump clamp');
}
// save: round trip, alternating slots, corruption fallback, migration
{
  const st = mem(); const sm = new SaveManager(st, W); const s = L.newState(wall); s.ent = { full: true }; s.hero = 'girl';
  sm.save(s); s.coins = 111; sm.save(s); s.coins = 222; sm.save(s);
  const sm2 = new SaveManager(st, W); const d = sm2.load(); assert.equal(d.coins, 222); assert.equal(d.hero, 'girl'); assert.equal(d.ent, undefined, 'entitlements are not saved');
  // corrupt the newest slot -> falls back to the previous good one
  const newest = [0, 1].map(i => JSON.parse(st.get('seaside.slot' + i))).sort((a, b) => b.seq - a.seq)[0];
  const idx = JSON.parse(st.get('seaside.slot0')).seq === newest.seq ? 0 : 1; st.m['seaside.slot' + idx] = '{"seq":99,"sum":"x","data":{';
  assert.equal(new SaveManager(st, W).load().coins, 111);
  st.m['seaside.slot0'] = 'garbage'; st.m['seaside.slot1'] = 'garbage'; assert.equal(new SaveManager(st, W).load(), null);
  const v0 = migrate({ coins: 5, plots: [{ unlocked: true, crop: null }] }); assert.equal(v0.v, L.SAVE_VERSION); assert.deepEqual(v0.inventory, {});
  // v1 (pre-sell prototype) -> v2: coins and produce counts are kept, junk is cleaned, plot count is fixed up
  const v1 = migrate({ v: 1, coins: 321, plots: [{ unlocked: true, crop: 'tomato', plantedAt: 1, wateredAt: 2 }], inventory: { tomato: 7, carrot: -2, ghost: 5, corn: 2.9, pumpkin: 'x' },
    stats: { planted: 4, harvested: 3, coinsEarned: 99 }, hero: 'boy', tutorial: { planted: true, harvested: true }, skewMs: 0, lastSeen: 1, createdAt: 1 });
  assert.equal(v1.v, L.SAVE_VERSION); assert.equal(v1.coins, 321); assert.deepEqual(v1.inventory, { tomato: 7, corn: 2 }); assert.equal(v1.stats.sold, 0); assert.equal(v1.stats.coinsEarned, 99);
  assert.equal(v1.plots.length, L.PLOT_COUNT); assert.equal(v1.plots[0].crop, 'tomato'); assert.equal(v1.hero, 'boy');
  // a v1 save with the old shape loads through SaveManager end-to-end
  const st3 = mem(); const old = { v: 1, coins: 50, plots: Array.from({ length: 17 }, (_, i) => ({ unlocked: i > 10, crop: null, plantedAt: 0, wateredAt: 0 })), inventory: { tomato: 3 }, stats: {}, hero: 'girl' };
  st3.set('seaside.slot0', JSON.stringify({ seq: 1, sum: (() => { let h = 2166136261; const s0 = JSON.stringify(old); for (let i = 0; i < s0.length; i++) { h ^= s0.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); })(), data: old }));
  const loaded = new SaveManager(st3, W).load(); assert.ok(loaded && loaded.v === L.SAVE_VERSION && loaded.inventory.tomato === 3 && loaded.coins === 50);
  ok('save round-trip, corruption fallback, v0 + v1 migration');
}
// every crop is ripe-able and pays more than it costs; profit per minute table sanity
// every crop pays back its seed when its harvest is sold; the loop is sustainable from the starting 250 coins
for (const c of CONFIG.crops) { assert.ok(c.sell > 0 && c.yield > 0); assert.ok(c.sell * c.yield > c.seedCost, c.id + ' must pay back its seed once sold'); assert.equal(c.coins, undefined, 'no per-harvest coin payout'); }
{
  const s = L.newState(wall); s.ent = { full: false }; let now = L.gameNow(s, wall); let spent = 0;
  for (const i of CONFIG.plots.initialUnlocked) { const r = L.plant(s, i, 'tomato', now); assert.ok(r.ok); spent += r.cost; L.water(s, i, now); }
  now += 200e3; for (const i of CONFIG.plots.initialUnlocked) L.harvest(s, i, now);
  assert.equal(s.coins, 250 - spent, 'a full harvest yields no coins by itself'); assert.equal(s.inventory.tomato, 18);
  L.sell(s, 'tomato', 'all'); assert.equal(s.coins, 250 - spent + 18 * 15); assert.ok(s.coins > 250, 'one cycle of selling leaves the player ahead');
  s.coins = 0; assert.equal(L.plant(s, HOME, 'carrot', now).reason, 'coins');   // broke with nothing to sell is the only dead end...
  s.inventory = { carrot: 1 }; L.sell(s, 'carrot', 'all'); assert.equal(L.plant(s, HOME, 'carrot', now).ok, true, '...and any produce gets the player planting again');
}
ok('economy sanity (sell-based)'); 
// ---- farming beats: pure timelines
{
  const B = await import('../src/game/beats.js');
  const s0 = B.sowPose(0), mid = B.sowPose(0.5), end = B.sowPose(B.BEATS.sow.settle + 0.01);
  assert.equal(s0.hole, 0); assert.ok(mid.hole > 0.9 && mid.seeds >= 1, 'hole is open while the seeds land');
  assert.equal(B.sowPose(B.BEATS.sow.patB + 0.01).hole < 0.02, true); assert.equal(B.sowPose(B.BEATS.sow.sprout - 0.01).sprouted, false); assert.equal(B.sowPose(B.BEATS.sow.sprout).sprouted, true);
  assert.ok(end.done && end.patch === 0 && end.hole === 0 && end.mound === 1 || end.patch === 0);
  assert.ok(B.seedArrive(2) < B.BEATS.sow.patA, 'all seeds land before the soil is patted');
  const h0 = B.harvestPose(0), hp = B.harvestPose(B.BEATS.harvest.anticipate), hq = B.harvestPose(B.BEATS.harvest.pop + 0.01);
  assert.ok(h0.sy === 1 && hp.sy < 0.95 && hq.popped, 'harvest: squash then pop'); assert.ok(B.harvestPose(B.BEATS.harvest.craterEnd).crater < 0.01);
  for (const k of ['sow', 'water', 'harvest']) { const r = B.heroPose(k, 99, 1); assert.ok(Math.abs(r.lean) < 1e-6 && r.sx === 1 && Math.abs(r.lift) < 1e-6, k + ' returns to rest'); assert.ok(Math.abs(B.heroPose(k, 0.3, 1).lean) < 0.2); }
  const sm = B.stageMorph(B.BEATS.stage.dur); assert.ok(Math.abs(sm.sx - 1) < 0.02 && Math.abs(sm.sy - 1) < 0.02 && sm.done);
  assert.ok(Math.abs(B.sproutPop(5).sy - 1) < 1e-9);
  for (let x = 0; x < 800; x += 80) for (let t = 0; t < 30; t += 0.7) assert.ok(Math.abs(B.wind(t, x, 1.3)) < 0.06);
  const d = B.damp({ sx: 1.2, sy: 0.8, lean: 0.1, lift: 10 }, 0.25); assert.ok(Math.abs(d.sx - 1.05) < 1e-9 && d.lean === 0.025);
  ok('farming beats timelines');
}

// ---- hero controller: walks along ridges, works tasks in order, rushes when the queue grows, walks home
{
  const { HeroCtl, routeAlongRidges } = await import('../src/game/hero.js');
  const F = { ridgeX: (c, y) => 160 + c * 220 };
  const home = { x: 58, y: 1030, home: true }, env = { home: () => home, route: (a, b) => routeAlongRidges(F, a, b), idleSec: 1 };
  const stand = (col, row, x, y, vy) => ({ x, y, via: { x, y: vy }, col, row });
  const S7 = stand(1, 1, 330, 700, 760), S8 = stand(2, 1, 550, 700, 760), S4 = stand(1, 0, 330, 420, 480);
  const h = new HeroCtl(), ran = []; const task = (n, s) => ({ plot: n, kind: 'sow', stand: s, dur: 0.5, run: () => ran.push(n) });
  h.push(task(7, S7)); h.push(task(8, S8)); h.push(task(4, S4));
  let steps = 0, maxJump = 0, last = null, maxY = -1e9;
  while ((h.busy) && steps++ < 4000) { h.update(1 / 60, env); if (h.pos && last) maxJump = Math.max(maxJump, Math.hypot(h.pos.x - last.x, h.pos.y - last.y)); last = h.pos && { ...h.pos }; }
  assert.deepEqual(ran, [7, 8, 4], 'tasks run in tap order');
  assert.equal(h.state, 'home'); assert.equal(h.pos, null); assert.equal(h.at, null); assert.ok(steps / 60 < 16, 'whole trip is quick');
  assert.ok(maxJump < 30, 'no teleporting between frames: ' + maxJump);
  const r1 = routeAlongRidges(F, home, S7);
  assert.deepEqual(r1[0], { x: 380, y: 1030 }, 'leaves the path at the column ridge'); assert.deepEqual(r1[1], { x: 380, y: 760 }, 'climbs the ridge to the front ridge');
  assert.deepEqual(r1[2], { x: 330, y: 760 }); assert.deepEqual(r1[3], { x: 330, y: 700 }, 'one step off the ridge into the bed');
  const r2 = routeAlongRidges(F, { x: 330, y: 700, via: S7.via, col: 1, row: 1 }, S8);
  assert.deepEqual(r2.map(p => p.y), [760, 760, 700], 'same row: along the front ridge only');
  const r3 = routeAlongRidges(F, { x: 550, y: 700, via: S8.via, col: 2, row: 1 }, S4); assert.ok(r3.length === 5 && r3.every(p => p.x !== undefined), 'row change goes via a column ridge');
  const r4 = routeAlongRidges(F, { x: 330, y: 700, via: S7.via, col: 1, row: 1 }, home); assert.deepEqual(r4[r4.length - 1], { x: 58, y: 1030 });
  const h2 = new HeroCtl(); h2.push(task(1, S7)); assert.equal(h2.rush(), 1); for (let i = 0; i < 5; i++) h2.push(task(i, S7)); assert.ok(h2.rush() > 1.5 && h2.rush() <= 2.4, 'rushes when taps queue up');
  ok('hero walks along ridges, queues taps, returns home');
}
// ---- harvest close-up camera
{
  const { Cine, CINE, chooseCine } = await import('../src/game/cine.js');
  const c = new Cine(), W = 750, H = 1626, F = { x: 300, y: 1000 };
  assert.equal(c.view(F, W, H), null); c.start('full', 7);
  let prev = 1, mono = true, maxStep = 0; for (let i = 0; i < 36; i++) { c.update(1 / 60); const v = c.view(F, W, H); if (v.z < prev - 1e-9) mono = false; maxStep = Math.max(maxStep, v.z - prev); prev = v.z; }
  assert.ok(mono && Math.abs(prev - CINE.zoom) < 0.01, 'zoom eases in to the peak: ' + prev); assert.ok(maxStep < 0.05, 'smooth steps');
  const v = c.view(F, W, H); assert.ok(v.ax - v.z * v.fx <= 1e-6 && v.ax + v.z * (W - v.fx) >= W - 1e-6, 'never shows past the left/right edge');
  assert.ok(v.ay - v.z * v.fy <= 1e-6 && v.ay + v.z * (H - v.fy) >= H - 1e-6, 'never shows past the top/bottom edge');
  const edge = c.view({ x: 20, y: 40 }, W, H); assert.ok(edge.ax - edge.z * 20 <= 1e-6, 'focus near a corner still clamps to the bounds');
  c.popped(); assert.equal(c.timeScale, 1); c.update(0.2); assert.equal(c.timeScale, CINE.slow.scale, 'slow-mo at the pop'); c.update(1.0); assert.equal(c.timeScale, 1, 'back to normal speed');
  c.finish(); for (let i = 0; i < 50; i++) c.update(1 / 60); assert.ok(!c.active && c.view(F, W, H) === null, 'ends cleanly after the ease-out');
  c.start('full', 1); c.update(0.3); const mid = c.p; c.skip(); c.update(0.3); assert.ok(!c.active, 'tap skips: quick ease out from mid-zoom'); assert.ok(mid > 0 && mid < 1);
  const l = new Cine(); l.start('light', 2); l.update(0.5); assert.equal(l.view(F, W, H), null, 'light version never zooms'); assert.ok(l.grade > 0 && !l.blocksInput);
  const f = new Cine(); f.start('fade', 2); f.popped(); f.update(0.5); assert.equal(f.timeScale, 1, 'reduced motion: no slow-mo'); assert.equal(f.view(F, W, H), null);
  const base = { enabled: true, motion: 1, firstOfCrop: true, sinceLastHarvest: 999, busy: false, active: false };
  assert.equal(chooseCine(base), 'full'); assert.equal(chooseCine({ ...base, firstOfCrop: false, sinceLastHarvest: 12 }), 'light'); assert.equal(chooseCine({ ...base, firstOfCrop: false, sinceLastHarvest: 60 }), 'full', 'single harvest after a pause');
  assert.equal(chooseCine({ ...base, sinceLastHarvest: 3 }), 'light', 'rapid taps'); assert.equal(chooseCine({ ...base, busy: true }), 'light'); assert.equal(chooseCine({ ...base, busy: true, active: true }), 'none');
  assert.equal(chooseCine({ ...base, motion: 0.3 }), 'fade'); assert.equal(chooseCine({ ...base, enabled: false }), 'none');
  ok('harvest close-up camera: ease, clamp, slow-mo, skip, version choice');
}
// day cycle, ambient life, haptics tiers
{
  const { dayLight, nightK } = await import('../src/game/daycycle.js');
  const { Gusts, Bird, CatCtl, Flyers } = await import('../src/game/life.js');
  const { hapticTier, HAPTIC_TIERS } = await import('../src/game/haptics.js');
  assert.equal(dayLight(6.3).name, 'dawn'); assert.equal(dayLight(12).name, 'day'); assert.equal(dayLight(17.9).name, 'golden'); assert.equal(dayLight(22.5).name, 'night'); assert.equal(dayLight(2).name, 'night');
  assert.equal(nightK(12), 0); assert.equal(nightK(23), 1); assert.ok(nightK(19.9) > 0 && nightK(19.9) < 1, 'dusk fades in');
  for (let h = 0; h < 24; h += 0.25) { const d = dayLight(h); assert.ok(d.day >= 0 && d.night <= 1 && d.dawn + d.golden + d.night <= 1.6, 'weights sane at ' + h); }
  let r = 0.3; const R = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  const G = new Gusts(R); let seen = 0; for (let k = 0; k < 24 * 40; k++) { G.update(1 / 24, 750); if (G.at(375) > 0.5) seen++; } assert.ok(seen > 0, 'a gust passes within 40s');
  const B = new Bird([{ x: 60, y: 300 }, { x: 140, y: 300 }], R); assert.equal(B.state, 'perch');
  B.update(0.1, { x: 120, y: 330, moving: true }); assert.equal(B.state, 'fly', 'bird flies off when the hero walks past');
  for (let k = 0; k < 24 * 60; k++) B.update(1 / 24, null); assert.ok(['perch', 'land', 'away'].includes(B.state), 'bird comes back');
  const C = new CatCtl({ x: 600, y: 1400 }, R); C.walkTo(300, 1400, () => { C.greeted = true; }, 150); for (let k = 0; k < 24 * 3; k++) C.update(1 / 24, {}); assert.ok(C.greeted && C.x === 300, 'cat walks over and greets');
  C.update(1 / 24, { night: true }); for (let k = 0; k < 24 * 8; k++) C.update(1 / 24, { night: true }); assert.ok(C.sleep && Math.abs(C.x - 600) < 1, 'cat goes home and sleeps at night');
  const F = new Flyers(R); for (let k = 0; k < 24 * 20; k++) F.update(1 / 24, { night: false, box: { x0: 0, x1: 700, y0: 0, y1: 600 }, spots: [{ x: 300, y: 300 }] });
  assert.ok(F.list.filter(b => b.kind === 'butterfly').length <= 2, 'sparse: at most 2 butterflies');
  const avoid = [{ x: 100, y: 100, r: 80 }];
  const F2 = new Flyers(R);
  for (let k = 0; k < 24 * 30; k++) F2.update(1 / 24, { night: false, box: { x0: 0, x1: 700, y0: 0, y1: 600 }, spots: [{ x: 400, y: 400 }], avoid });
  for (const b of F2.list) {
    if (b.kind !== 'butterfly') continue;
    assert.ok((b.x - 100) ** 2 + (b.y - 100) ** 2 >= 80 * 80 * 0.85, 'butterfly stays off the locked plot');
    if (b.restAt) assert.ok((b.restAt.x - 100) ** 2 + (b.restAt.y - 100) ** 2 >= 80 * 80, 'does not land on the locked plot');
  }
  assert.equal(hapticTier('dig'), 'rigid'); assert.equal(hapticTier('pop'), 'medium'); assert.equal(hapticTier('coin'), 'light'); assert.equal(hapticTier('unlock'), 'success');
  assert.ok(Object.values(HAPTIC_TIERS).every(t => Array.isArray(t.web) && t.ios));
  ok('day cycle phases, gusts, bird flees + returns, cat greets + sleeps at night, sparse butterflies, haptic tiers');
}
// settings persist (volume / sfx / haptics / close-up)
{
  const store = mem();
  const a = new Settings(store); a.set('volume', 0.35); a.set('sound', false); a.set('haptics', false); a.set('closeUp', false);
  const b = new Settings(store);
  assert.equal(b.v.volume, 0.35); assert.equal(b.v.sound, false); assert.equal(b.v.haptics, false); assert.equal(b.v.closeUp, false);
  ok('settings persist volume, sound, haptics, close-up');
}
// village order board
{
  const O = await import('../src/game/orders.js');
  assert.equal(O.orderPayout('tomato', 3), 60, 'tomato×3 tip over market 45');
  assert.equal(O.orderPayout('carrot', 2), 40);
  assert.equal(O.marketValue('tomato', 3), 45);
  const s = L.newState(wall); s.ent = { full: false };
  assert.ok(s.orders && Array.isArray(s.orders.list));
  let r = 0.17; const R = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  const ref = O.refreshOrders(s, wall, { rand: R, force: true });
  assert.ok(ref.refreshed && ref.list.length >= 1 && ref.list.length <= 3, '1–3 orders');
  assert.equal(s.orders.dayKey, O.dayKeyOf(wall));
  const again = O.refreshOrders(s, wall, { rand: R }); assert.equal(again.refreshed, false, 'same day keeps the board');
  // cannot deliver without stock
  const id = s.orders.list[0].id, crop = s.orders.list[0].cropId, qty = s.orders.list[0].qty, pay = s.orders.list[0].payout;
  assert.equal(O.deliverOrder(s, id).reason, 'stock');
  s.inventory[crop] = qty - 1; assert.equal(O.deliverOrder(s, id).reason, 'stock');
  s.inventory[crop] = qty; const coins0 = s.coins;
  const d = O.deliverOrder(s, id); assert.ok(d.ok); assert.equal(d.coins, pay); assert.equal(s.coins, coins0 + pay);
  assert.equal(s.inventory[crop] || 0, 0); assert.equal(s.stats.ordersFilled, 1);
  assert.ok(!s.orders.list.some(o => o.id === id), 'slip removed');
  // day change refreshes
  s.orders.list = []; s.orders.dayKey = '2000-01-01';
  const next = O.refreshOrders(s, wall + 86400e3, { rand: R }); assert.ok(next.refreshed && next.list.length >= 1);
  // save v2 -> v3 migration
  const st = mem(); st.set('x', JSON.stringify({ v: 2, coins: 10, plots: s.plots, inventory: { tomato: 1 }, stats: { planted: 1, harvested: 1, coinsEarned: 0, sold: 0 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: { planted: true, harvested: true }, hero: 'girl' }));
  // use SaveManager with custom key? easier: migrate() directly
  const v2 = { v: 2, coins: 10, plots: L.newState(wall).plots, inventory: { tomato: 1 }, stats: { planted: 1, harvested: 1, coinsEarned: 0, sold: 0 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: { planted: true, harvested: true }, hero: 'girl' };
  const vN = migrate(JSON.parse(JSON.stringify(v2))); assert.equal(vN.v, L.SAVE_VERSION); assert.ok(vN.orders && Array.isArray(vN.orders.list)); assert.equal(vN.stats.ordersFilled, 0); assert.equal(vN.stats.caught || 0, 0);
  ok('order board payout, refresh, deliver, day change, migrate to current');
}

// weather: daily pick, growth mul, rain soak config
{
  const W = await import('../src/game/weather.js');
  assert.equal(W.pickWeather('2026-12-08'), W.pickWeather('2026-12-08'), 'deterministic same day');
  assert.notEqual(W.dayHash('2026-01-01'), W.dayHash('2026-01-02'));
  const winter = W.weatherWeights('2026-12-15');
  assert.ok(winter.snow >= winter.rain, 'winter leans snow');
  const summer = W.weatherWeights('2026-07-01');
  assert.ok(summer.rain >= summer.snow, 'summer leans rain');
  assert.equal(W.weatherInfo('snow').growthMul, 0.92);
  assert.equal(W.weatherInfo('rain').growthMul, 1);
  assert.equal(W.weatherInfo('rain').rainSoakSec, 22);
  assert.equal(W.weatherInfo('bogus').kind, 'clear');
  { // IGS-3: no stuck weather — at most 2 same wet days in a row; winter snow share stays a minority (2 years of days)
    let prev = null, run = 0, maxRun = 0, win = 0, snow = 0;
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) { const k = new Date(t).toISOString().slice(0, 10), w = W.pickWeather(k);
      run = w !== 'clear' && w === prev ? run + 1 : 1; prev = w; if (w !== 'clear') maxRun = Math.max(maxRun, run);
      const m = +k.slice(5, 7); if (m === 12 || m <= 2) { win++; if (w === 'snow') snow++; } else assert.notEqual(w, 'snow', 'no snow outside Dec-Feb: ' + k); }
    assert.ok(maxRun <= 2, 'max same-wet streak ' + maxRun); assert.ok(snow / win > 0.18 && snow / win < 0.42, 'winter snow share ' + (snow / win).toFixed(2));
  }
  // growth stretch under snow
  const s = L.newState(wall); s.plots[0].unlocked = true; s.plots[0].crop = 'tomato'; s.plots[0].plantedAt = wall; s.plots[0].wateredAt = wall;
  const clearMs = L.plotStatus(s, 0, wall, 1).remainingMs;
  const snowMs = L.plotStatus(s, 0, wall, 0.92).remainingMs;
  assert.ok(snowMs > clearMs && Math.abs(snowMs / clearMs - 1 / 0.92) < 0.01, 'snow stretches grow time');
  // particle sims
  const rain = new W.RainSim(12); rain.update(0.05, 750, 1400, true); assert.equal(rain.list.length, 12);
  rain.update(0.05, 750, 1400, false); assert.equal(rain.list.length, 0);
  const snow = new W.SnowSim(8); snow.update(0.1, 750, 1400, true); assert.equal(snow.list.length, 8);
  ok('weather pick, weights, growth mul, rain/snow sims');
}


// pier fishing: pick, session phases, pantry sell, v3→v4 migrate
{
  const F = await import('../src/game/fishing.js');
  const { migrate } = await import('../src/game/save.js');
  assert.ok(F.FISH.length >= 4);
  assert.equal(F.pickFish(() => 0), F.FISH[0].id);
  const sess = new F.FishSession();
  assert.ok(sess.canCast);
  const c = sess.cast(() => 0.2, 'clear'); assert.ok(c.ok); assert.equal(sess.phase, 'casting');
  sess.update(0.6); assert.equal(sess.phase, 'waiting');
  sess.t = sess.biteAt; sess.update(0.01); assert.equal(sess.phase, 'bite');
  const reel = sess.reel(); assert.ok(reel.ok); assert.equal(sess.phase, 'reeling');
  const m = new F.FishSession(); m.cast(() => 0.5, 'rain'); m.update(0.6); m.t = m.biteAt; m.update(0.01);
  m.update(m.window + 0.05); assert.equal(m.phase, 'miss'); assert.equal(m.lastResult, 'miss');
  const s = L.newState(wall); const add = F.addFish(s, 'sardine', 2); assert.ok(add.ok); assert.equal(s.inventory.sardine, 2); assert.equal(s.stats.caught, 2);
  const sold = L.sell(s, 'sardine', 1); assert.ok(sold.ok); assert.equal(sold.coins, 6);
  const v3 = { v: 3, coins: 10, plots: L.newState(wall).plots, inventory: { tomato: 2 }, stats: { planted: 1, harvested: 1, coinsEarned: 0, sold: 0, ordersFilled: 0 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: {}, hero: 'girl', orders: { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 } };
  const vN = migrate(JSON.parse(JSON.stringify(v3))); assert.equal(vN.v, L.SAVE_VERSION); assert.equal(vN.stats.caught, 0); assert.equal(vN.stats.cooked || 0, 0);
  ok('fishing pick/session/miss, fish pantry sell, migrate to current');
}


// stove cooking: recipes, spend, session beats, dish sell, orders dish, v4→v5
{
  const C = await import('../src/game/cooking.js');
  const { migrate } = await import('../src/game/save.js');
  const O = await import('../src/game/orders.js');
  assert.ok(C.DISHES.length >= 5);
  assert.equal(C.suggestedSell({ tomato: 2 }), 55);
  const s = L.newState(wall); s.inventory = { tomato: 3, carrot: 2, sardine: 2, mackerel: 1, cabbage: 1, snapper: 1 };
  assert.ok(C.canCook(s, 'tomato_stir').ok);
  const spent = C.spendIngredients(s, 'tomato_stir'); assert.ok(spent.ok); assert.equal(s.inventory.tomato, 1);
  const sess = new C.CookSession(); assert.ok(sess.start('tomato_stir', 1).ok);
  sess.update(1); assert.ok(sess.canAdvance);
  assert.ok(sess.advance(1).ok); sess.update(2); assert.ok(sess.advance(1).ok); sess.update(2);
  const fin = sess.advance(1); assert.ok(fin.finished);
  const add = C.addDish(s, 'tomato_stir'); assert.ok(add.ok); assert.equal(s.inventory.tomato_stir, 1); assert.equal(s.stats.cooked, 1);
  const sold = L.sell(s, 'tomato_stir', 1); assert.ok(sold.ok); assert.equal(sold.coins, 55);
  s.stats.cooked = 2;
  let r = 0.05; const R = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  let sawDish = false;
  for (let i = 0; i < 40; i++) { const o = O.makeOrder(s, R); if (o && o.kind === 'dish') { sawDish = true; assert.equal(o.qty, 1); assert.ok(L.DISH_BY_ID[o.cropId]); break; } }
  assert.ok(sawDish, 'board can ask for a dish after cooking');
  const v4 = { v: 4, coins: 10, plots: L.newState(wall).plots, inventory: { tomato: 1, sardine: 1 }, stats: { planted: 1, harvested: 1, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 1 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: {}, hero: 'girl', orders: { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 } };
  const v5 = migrate(JSON.parse(JSON.stringify(v4))); assert.equal(v5.v, L.SAVE_VERSION); assert.equal(v5.stats.cooked, 0); assert.ok(v5.decor);
  ok('cooking recipes/session/dish sell, dish orders, migrate to current');
}


// yard decor: buy/place, sink coins, v5→v6 migrate
{
  const D = await import('../src/game/decor.js');
  const { migrate } = await import('../src/game/save.js');
  assert.ok(D.DECOR.length >= 6);
  const s = L.newState(wall); assert.ok(s.decor && s.decor.placed);
  assert.equal(s.v, L.SAVE_VERSION);
  const cheap = D.DECOR.find(d => d.price <= s.coins);
  assert.ok(cheap);
  const before = s.coins;
  const r = D.buyDecor(s, cheap.id); assert.ok(r.ok); assert.equal(s.coins, before - cheap.price);
  assert.ok(D.isPlaced(s, cheap.id)); assert.equal(s.stats.decorBought, 1);
  assert.equal(D.buyDecor(s, cheap.id).reason, 'owned');
  const pricey = D.DECOR.filter(d => d.price > s.coins)[0];
  if (pricey) assert.equal(D.canBuy(s, pricey.id).reason, 'coins');
  const v5 = { v: 5, coins: 10, plots: L.newState(wall).plots, inventory: { tomato: 1 }, stats: { planted: 1, harvested: 1, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 0, cooked: 1 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: {}, hero: 'girl', orders: { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 } };
  const v6 = migrate(JSON.parse(JSON.stringify(v5))); assert.equal(v6.v, L.SAVE_VERSION); assert.ok(v6.decor && v6.decor.placed); assert.equal(v6.stats.decorBought, 0);
  ok('yard decor buy/place, no sell-back, v5→v6');
}

// r11: common-sense rules — orders only ask for dishes you have cooked; grill_sardine is no longer a price outlier; v6→v7
{
  const O = await import('../src/game/orders.js');
  const { migrate } = await import('../src/game/save.js');
  const s = L.newState(wall); s.stats.cooked = 0;
  let r = 0.3; const R = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  for (let i = 0; i < 60; i++) { const o = O.makeOrder(s, R); if (o) assert.notEqual(o.kind, 'dish', 'no dish orders before you have cooked anything'); }
  s.stats.dishesMade = { tomato_stir: true };
  let seen = new Set(); for (let i = 0; i < 200; i++) { const o = O.makeOrder(s, R); if (o && o.kind === 'dish') seen.add(o.cropId); }
  assert.deepEqual([...seen], ['tomato_stir'], 'only dishes you know');
  const gs = L.DISH_BY_ID.grill_sardine; assert.deepEqual(gs.ingredients, { sardine: 3 });
  const mk = Object.entries(gs.ingredients).reduce((a, [id, n]) => a + n * (L.itemDef ? L.itemDef(id).sell : 6), 0);
  assert.ok(gs.sell > mk && gs.sell <= mk * 1.8, 'dish premium in the same band as the others');
  const v6 = { v: 6, coins: 10, plots: L.newState(wall).plots, inventory: { carrot_soup: 1 }, stats: { planted: 1, harvested: 1, cooked: 2 }, skewMs: 0, lastSeen: wall, createdAt: wall, tutorial: {}, hero: 'girl', decor: { placed: {} }, orders: { dayKey: null, list: [{ id: 1, cropId: 'harbor_soup', qty: 1 }], nextId: 2, deliveredToday: 0, totalDelivered: 0 } };
  const v7 = migrate(JSON.parse(JSON.stringify(v6))); assert.equal(v7.v, L.SAVE_VERSION);
  assert.ok(v7.stats.dishesMade.carrot_soup && v7.stats.dishesMade.harbor_soup && !v7.stats.dishesMade.tomato_stir);
  ok('orders only ask for known dishes, grill_sardine priced in band, v6→v7');
}

// r12: 完整版 dishes / decor are gated; every catch has a size and the best one per kind is kept
{
  const CK = await import('../src/game/cooking.js'), D = await import('../src/game/decor.js'), FI = await import('../src/game/fishing.js');
  const s = L.newState(wall); s.ent = { full: false }; s.coins = 5000; Object.assign(s.inventory, { corn: 4, watermelon: 2, strawberry: 4 });
  assert.equal(CK.canCook(s, 'corn_grill').reason, 'full'); assert.equal(CK.canCook(s, 'melon_slush').reason, 'full');
  assert.equal(D.canBuy(s, 'swing').reason, 'full'); assert.equal(D.canBuy(s, 'windmill').reason, 'full');
  s.ent.full = true; assert.ok(L.hasFull(s));
  assert.ok(CK.canCook(s, 'corn_grill').ok); assert.ok(D.buyDecor(s, 'windmill').ok);
  for (const d of CK.DISHES.filter(d => d.full)) { const mk = CK.ingredientValue(d.ingredients); assert.ok(d.sell > mk && d.sell <= mk * 1.8, d.id + ' priced in the dish band'); assert.equal(d.orderable, true, d.id + ' r13: the board may ask for it once cooked'); }
  for (const f of FI.FISH) { for (let i = 0; i < 50; i++) { const cm = FI.rollSize(f.id); assert.ok(cm >= f.cm[0] && cm <= f.cm[1], f.id + ' size in range'); } }
  const s2 = L.newState(wall); assert.deepEqual(FI.recordSize(s2, 'bream', 30), { record: false, prev: 0 });
  assert.deepEqual(FI.recordSize(s2, 'bream', 28), { record: false, prev: 30 }); assert.deepEqual(FI.recordSize(s2, 'bream', 33.5), { record: true, prev: 30 });
  assert.equal(s2.stats.fishBest.bream, 33.5);
  ok('完整版 dishes/decor gated, fish sizes in range, personal records');
}

// r12b: 收集册 counts each crop kind you've harvested (lazy stats field; old saves without it still harvest fine)
{
  const s = L.newState(wall); delete s.stats.cropsGot; const i = s.plots.findIndex(p => p.unlocked);
  assert.ok(L.plant(s, i, 'carrot', wall).ok); s.plots[i].wateredAt = wall;
  const r = L.harvest(s, i, wall + 1e9); assert.ok(r.ok, 'harvest ok'); assert.equal(s.stats.cropsGot.carrot, 1);
  ok('收集册: harvest records the crop kind');
}

// r13: condition fish, beach finds, cat gifts, mailbox letters, 收集册 rewards, seasonal/reward decor, v7 -> v8 migration
{
  const FI = await import('../src/game/fishing.js'), X = await import('../src/game/extras.js'), D = await import('../src/game/decor.js'), O = await import('../src/game/orders.js');
  const seq = n => { let k = 0; return () => ((k++ * 0.6180339) % 1); };
  const pick = (wx, ctx) => { const r = seq(), set = new Set(); for (let i = 0; i < 4000; i++) set.add(FI.pickFish(r, wx, ctx)); return set; };
  const clearDay = pick('clear', { night: false, full: false });
  assert.ok(!clearDay.has('puffer') && !clearDay.has('squid') && !clearDay.has('seabass'), 'no condition / full fish on a clear free day');
  assert.ok(pick('rain', { night: false, full: false }).has('puffer'), 'puffer bites in the rain (free)');
  assert.ok(!pick('clear', { night: true, full: false }).has('squid'), 'night squid needs the full version');
  assert.ok(pick('clear', { night: true, full: true }).has('squid'), 'night squid at night with full');
  assert.ok(!pick('clear', { night: false, full: true }).has('squid'), 'no squid by day');
  assert.ok(pick('snow', { night: false, full: true }).has('seabass'), 'seabass with full');
  // beach finds: 3 a day, stable within the day, reset next day, go to pantry + found stats
  const s = L.newState(wall); s.ent = { full: false };
  const a1 = X.beachToday(s, '2026-12-08'), a2 = X.beachToday(s, '2026-12-08');
  assert.equal(a1.length, 3); assert.deepEqual(a1.map(x => x.id), a2.map(x => x.id));
  const t0 = X.takeFind(s, 0, '2026-12-08'); assert.ok(t0.ok); assert.equal(s.inventory[t0.id], 1); assert.equal(s.stats.found[t0.id], 1);
  assert.equal(X.takeFind(s, 0, '2026-12-08').reason, 'taken'); assert.equal(t0.left, 2);
  assert.ok(!X.beachToday(s, '2026-12-09')[0].taken, 'new day, fresh finds');
  assert.ok(L.itemDef(t0.id) && L.itemDef(t0.id).sell > 0, 'finds are sellable');
  // cat gift: not before a couple of harvests; then spaced by catGiftMinMs
  assert.equal(X.catGiftDue(s, wall), false); s.stats.harvested = 3;
  assert.equal(X.catGiftDue(s, wall), false, 'first call arms the timer');
  assert.equal(X.catGiftDue(s, wall + CONFIG.beach.catGiftMinMs * 0.39), false); assert.equal(X.catGiftDue(s, wall + CONFIG.beach.catGiftMinMs * 0.41), true);
  const g1 = X.giveCatGift(s, wall + 1e6, () => 0.1); assert.ok(g1.ok && s.inventory[g1.id] >= 1); assert.equal(X.catGiftDue(s, wall + 1e6 + 1000), false);
  // mailbox: only with the mailbox placed; one letter a day
  assert.equal(X.mailReady(s, '2026-12-08'), false); s.decor.placed.mailbox = true; assert.equal(X.mailReady(s, '2026-12-08'), true);
  const c0 = s.coins, m1 = X.openMail(s, '2026-12-08'); assert.ok(m1.ok && m1.line && m1.face); assert.ok(m1.coins ? s.coins === c0 + m1.coins : s.inventory[m1.item] >= 1);
  assert.equal(X.openMail(s, '2026-12-08').reason, 'none'); assert.equal(X.mailReady(s, '2026-12-09'), true);
  // book rewards: claim once, only when reached; the chime is a reward, never for sale
  assert.equal(X.claimBookReward(s, 0, 5).reason, 'notYet'); const cb = s.coins; assert.ok(X.claimBookReward(s, 0, 6).ok); assert.equal(s.coins, cb + 60);
  assert.equal(X.claimBookReward(s, 0, 6).reason, 'claimed');
  assert.equal(D.canBuy(s, 'shell_chime').reason, 'reward'); assert.ok(X.claimBookReward(s, 1, 12).ok); assert.ok(D.isPlaced(s, 'shell_chime'));
  // seasonal snowman: shop in Dec-Feb only (and needs full)
  s.ent.full = true; s.coins = 9999;
  assert.equal(D.canBuy(s, 'snowman', { month: 6 }).reason, 'season'); assert.ok(D.canBuy(s, 'snowman', { month: 11 }).ok);
  assert.ok(!D.shopList(s, 6).some(d => d.id === 'snowman')); assert.ok(D.shopList(s, 0).some(d => d.id === 'snowman'));
  // villagers: every order has a face + a thank-you line
  for (let i = 0; i < 30; i++) { const o = O.makeOrder(s); const th = O.thanksFor(o); assert.ok(th.face && th.line.length > 2, 'villager face + thanks'); }
  assert.equal(O.thanksFor({ who: '小海' }).line, '谢谢你！', 'old-save villager falls back');
  // v7 -> v8 migration keeps everything and adds life
  const v7 = { v: 7, coins: 10, plots: [{ unlocked: true, crop: null }], inventory: { tomato: 2 }, stats: { planted: 1, cropsGot: { tomato: 2 } }, orders: { list: [] }, decor: { placed: {} } };
  const v8 = migrate(JSON.parse(JSON.stringify(v7))); assert.equal(v8.v, L.SAVE_VERSION); assert.equal(L.SAVE_VERSION, 8);
  assert.deepEqual(v8.life, { beachDay: null, beachTaken: [], catGiftAt: 0, catGifts: 0, bookClaimed: [], mailDay: null }); assert.deepEqual(v8.stats.cropsGot, { tomato: 2 }); assert.deepEqual(v8.stats.found, {});
  ok('r13: condition fish, beach finds, cat gifts, mail, book rewards, seasonal decor, villagers, v8 migration');
}

{ // IGS-2: every tile on the paywall preview exists in the game and is really behind 完整版 (no promise the purchase doesn't keep)
  const X = await import('../src/game/extras.js'); const D = await import('../src/game/decor.js');
  const s = L.newState(); s.coins = 99999; const full = id => CONFIG.iap.gatedCrops.includes(id);
  for (const c of ['corn', 'watermelon', 'potato', 'pepper']) { assert.ok(L.CROP_BY_ID[c], c); assert.ok(full(c), c + ' gated'); assert.ok(L.cropGated(s, c)); }
  for (const f of ['squid', 'seabass']) { const d = CONFIG.fish.find(x => x.id === f); assert.ok(d && d.full, f + ' full-only'); }
  for (const r of ['corn_grill', 'melon_slush', 'potato_fry', 'squid_skewer', 'bass_soup']) { const d = CONFIG.dishes.find(x => x.id === r); assert.ok(d, r);
    assert.ok(Object.keys(d.ingredients).some(i => full(i) || (CONFIG.fish.find(x => x.id === i) || {}).full), r + ' needs a full ingredient'); }
  for (const id of ['swing', 'windmill', 'mailbox', 'snowman']) { assert.equal(D.canBuy(s, id, { month: 11 }).reason, 'full', id + ' needs full'); }
  assert.equal(CONFIG.iap.gatedPlots.length, 5);
  s.ent = { full: true }; for (const id of ['swing', 'windmill', 'mailbox']) assert.ok(D.canBuy(s, id, { month: 5 }).ok, id + ' buyable after purchase'); assert.ok(D.canBuy(s, 'snowman', { month: 0 }).ok);
  for (const c of ['corn', 'watermelon', 'potato', 'pepper']) assert.ok(!L.cropGated(s, c));
  { // IGS-4: every preview tile exists and is gated
    const s2 = L.newState(); s2.coins = 99999; const fullOnly = id => { if (id === 'plots' || id === 'hearts') return true;
      if (L.CROP_BY_ID[id]) return CONFIG.iap.gatedCrops.includes(id); const f = CONFIG.fish.find(x => x.id === id); if (f) return !!f.full;
      const d = CONFIG.dishes.find(x => x.id === id); if (d) return !!d.full; const dc = CONFIG.decor.find(x => x.id === id); if (dc) return !!dc.full || id === 'lantern' && !!CONFIG.projects.find(p => p.id === 'festival' && p.full); return false; };
    assert.equal(CONFIG.iap.preview.length, 20);
    for (const [id] of CONFIG.iap.preview) { assert.ok(['plots', 'hearts'].includes(id) || L.itemDef(id) || CONFIG.decor.find(x => x.id === id), id + ' exists'); assert.ok(fullOnly(id), id + ' gated'); }
    assert.equal(X.fundProject(s2, 'festival').reason, 'full'); }
  ok('paywall preview == real full set (crops, fish, dishes, decor, plots, stories, festival)');
}

{ // IGS-4 late game: hearts 4-5 (完整版) teach a 家传菜, festival Saturdays, new fish conditions, bottle letters, book 38/45
  const O = await import('../src/game/orders.js'); const K = await import('../src/game/cooking.js'); const F = await import('../src/game/fishing.js'); const X = await import('../src/game/extras.js');
  const s = L.newState(); s.coins = 0; s.orders.dayKey = '2026-12-12';
  s.life.friends['邻居奶奶'] = 17; assert.equal(O.friendHearts(s, '邻居奶奶'), 3, 'free caps at 3');
  assert.equal(K.canCook(s, 'eggplant_bream').reason, 'full');
  s.ent = { full: true }; assert.equal(O.friendHearts(s, '邻居奶奶'), 4); s.life.hearts = { '邻居奶奶': 4 }; assert.ok(O.dishLearned(s, K.DISH_BY_ID.eggplant_bream)); assert.ok(!O.dishLearned(s, K.DISH_BY_ID.veg_skewer));
  s.life.friends['阿福'] = 12; s.inventory = { pepper: 1, eggplant: 1, corn: 1 }; assert.equal(K.canCook(s, 'veg_skewer').reason, 'learn');
  s.orders.list = [{ id: 1, cropId: 'carrot', qty: 1, payout: 20, who: '阿福' }]; s.inventory.carrot = 1; const r = O.deliverOrder(s, 1);
  assert.equal(r.friend.lvl, 4); assert.equal(r.friend.recipe, 'veg_skewer'); assert.ok(K.canCook(s, 'veg_skewer').ok);
  // hearts beyond the cap all pay out when a purchase lifts them at once
  const s3 = L.newState(); s3.life.friends['花店妹妹'] = 17; s3.ent = { full: true }; s3.orders.list = [{ id: 1, cropId: 'carrot', qty: 1, payout: 20, who: '花店妹妹' }]; s3.inventory.carrot = 1; s3.coins = 0;
  const r3 = O.deliverOrder(s3, 1); assert.equal(r3.friend.lvl, 5); assert.equal(r3.friend.recipe, 'cabbage_roll'); assert.equal(r3.friend.coins, 300); assert.equal(s3.coins, 320);
  // festival: Saturdays only, needs the wish + 完整版
  s.life.projects.festival = true; assert.ok(O.festivalOn(s, '2026-12-12')); assert.ok(!O.festivalOn(s, '2026-12-11')); s.ent = { full: false }; assert.ok(!O.festivalOn(s, '2026-12-12')); s.ent = { full: true };
  s.orders.dayKey = '2026-12-12'; s.orders.list = [{ id: 2, cropId: 'carrot', qty: 1, payout: 100, who: '邮局阿姨' }]; s.inventory.carrot = 1; const c0 = s.coins; O.deliverOrder(s, 2); assert.equal(s.coins - c0, 130);
  // fish: flyingfish only on clear days, octopus rain + full, kinme night + full; lighthouse doubles rare at night
  assert.ok(F.fishAvailable(F.FISH_BY_ID.flyingfish, 'clear', {})); assert.ok(!F.fishAvailable(F.FISH_BY_ID.flyingfish, 'rain', {})); assert.ok(!F.fishAvailable(F.FISH_BY_ID.flyingfish, 'clear', { night: true }));
  assert.ok(!F.fishAvailable(F.FISH_BY_ID.octopus, 'rain', {})); assert.ok(F.fishAvailable(F.FISH_BY_ID.octopus, 'rain', { full: true })); assert.ok(F.fishAvailable(F.FISH_BY_ID.kinme, 'clear', { night: true, full: true }));
  let rare0 = 0, rare1 = 0; for (let i = 0; i < 4000; i++) { const u = (i + 0.5) / 4000; if (F.FISH_BY_ID[F.pickFish(() => u, 'clear', { night: true, full: true })].rarity === 'rare') rare0++; if (F.FISH_BY_ID[F.pickFish(() => u, 'clear', { night: true, full: true, lighthouse: true })].rarity === 'rare') rare1++; }
  assert.ok(rare1 > rare0 * 1.6, 'lighthouse ' + rare0 + ' -> ' + rare1);
  // dish prices stay in the cozy band (ingredients x 1.4-1.8)
  for (const id of ['pumpkin_soup', 'berry_ice', 'eggplant_bream', 'veg_skewer', 'moon_stew', 'kinme_braise', 'cabbage_roll']) { const d = K.DISH_BY_ID[id], v = K.ingredientValue(d.ingredients); assert.ok(d.sell >= v * 1.4 && d.sell <= v * 1.85, id + ' ' + d.sell + '/' + v); }
  assert.equal(CONFIG.bottleLetters.length, 7); assert.ok(CONFIG.bookRewards.some(m => m.decor === 'float_lamp'));
  const all = CONFIG.crops.length + CONFIG.fish.length + CONFIG.dishes.length + CONFIG.finds.length; assert.ok(CONFIG.bookRewards.every(m => m.at <= all), 'book milestones reachable (' + all + ')');
  ok('IGS-4 hearts 4-5 + 家传菜, festival Saturdays, weather fish, lighthouse, dish prices, book milestones');
}

// IGS-3c: villagers remember you (hearts + gifts at 2/5/9 deliveries, 3rd heart = a yard piece) and the board asks for fish you've caught
{
  const O = await import('../src/game/orders.js');
  const s = L.newState(wall); const who = CONFIG.orders.people[1].name, v = CONFIG.orders.people[1];
  const give = () => { s.orders.list = [{ id: 500 + (s.orders.nextId++), cropId: 'tomato', qty: 1, payout: 20, who, face: v.face }]; s.inventory.tomato = 1; return O.deliverOrder(s, s.orders.list[0].id); };
  assert.equal(O.friendHearts(s, who), 0); assert.equal(give().friend, null);
  const c0 = s.coins, f1 = give().friend; assert.equal(f1.lvl, 1); assert.equal(s.coins, c0 + 20 + CONFIG.orders.friendCoins[0]); assert.equal(O.friendHearts(s, who), 1);
  let f; for (let k = 0; k < 3; k++) f = give().friend; assert.equal(f.lvl, 2);
  for (let k = 0; k < 4; k++) f = give().friend; assert.equal(f.lvl, 3); assert.equal(f.decor, v.friendGift); assert.ok(s.decor.placed[v.friendGift]);
  assert.equal(give().friend, null); assert.equal(O.friendHearts(s, '小海'), 0);
  const s2 = L.newState(wall); s2.stats.fishBest = { sardine: 20 }; let fishOrders = 0;
  for (let k = 0; k < 400; k++) { const o = O.makeOrder(s2); if (o && o.kind === 'fish') { fishOrders++; assert.equal(o.cropId, 'sardine'); assert.ok(o.payout > 0 && o.note); } }
  assert.ok(fishOrders > 50 && fishOrders < 160, 'fish orders ~25%: ' + fishOrders);
  const s3 = L.newState(wall); for (let k = 0; k < 200; k++) { const o = O.makeOrder(s3); assert.notEqual(o && o.kind, 'fish'); }
  ok('IGS-3c friendship hearts + gifts, fish orders only for fish you have caught');
}

// IGS-3d village wishes: pay once, the effect is real (market = +10% on orders); can't fund twice or without coins
{
  const X = await import('../src/game/extras.js'), O = await import('../src/game/orders.js');
  const s = L.newState(wall); s.coins = 100; assert.equal(X.fundProject(s, 'market').reason, 'coins');
  s.coins = 5000; const r = X.fundProject(s, 'market'); assert.ok(r.ok); assert.equal(s.coins, 5000 - CONFIG.projects.find(p => p.id === 'market').price); assert.equal(X.fundProject(s, 'market').reason, 'done');
  s.orders.list = [{ id: 77, cropId: 'tomato', qty: 1, payout: 50, who: '阿福', face: 'cafe' }]; s.inventory.tomato = 1; const c0 = s.coins, d = O.deliverOrder(s, 77);
  assert.equal(d.bonus, 5); assert.ok(s.coins >= c0 + 55); assert.ok(X.projectDone(s, 'market')); assert.ok(!X.projectDone(s, 'fish_net'));
  ok('IGS-3d village wishes (coin sink with real effects)');
}

console.log('all logic tests passed');

