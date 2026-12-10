// Pier fishing (pure): cast → wait → bite → reel. Catch goes to pantry as items (never coins).
// Weather lightly nudges wait time (rain bit faster, snow a touch slower) — cozy, not a meta.
import { CONFIG } from '../config.js';

export const FISH = CONFIG.fish;
export const FISH_BY_ID = Object.fromEntries(FISH.map(f => [f.id, f]));

export const FISH_PHASE = {
  ready: 'ready',       // at pier, waiting to cast
  casting: 'casting',   // short cast anim
  waiting: 'waiting',   // line in water
  bite: 'bite',         // bite window — tap to reel
  reeling: 'reeling',   // success pull
  miss: 'miss',         // soft miss, back to ready
  catch: 'catch',       // held for close-up / pantry hop
};

// Deterministic-ish pick from rarity weights. weatherKind optional.
// ctx: { night, full } — fish with when:'rain'/'night' only bite then; full:true fish need the 完整版
export const fishAvailable = (f, weatherKind = 'clear', ctx = {}) => (!f.when || (f.when === 'rain' ? weatherKind === 'rain' : f.when === 'night' ? !!ctx.night : f.when === 'clear' ? weatherKind === 'clear' && !ctx.night : true)) && (!f.full || !!ctx.full);
export function pickFish(rand01 = Math.random, weatherKind = 'clear', ctx = {}) {
  let weights = FISH.map(f => f.weight);
  // rain: common fish a bit more lively; snow: hush → slightly favour calm commons, rare a touch rarer
  if (weatherKind === 'rain') weights = FISH.map(f => f.rarity === 'common' ? f.weight * 1.1 : f.weight);
  if (weatherKind === 'snow') weights = FISH.map(f => f.rarity === 'rare' ? f.weight * 0.7 : f.weight * 1.05);
  if (ctx.lighthouse && ctx.night) weights = weights.map((w, i) => FISH[i].rarity === 'rare' ? w * 2 : w);   // IGS-4 重亮灯塔: rare fish twice as likely at night
  weights = weights.map((w, i) => fishAvailable(FISH[i], weatherKind, ctx) ? w : 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  let u = rand01() * sum;
  for (let i = 0; i < FISH.length; i++) { if (!weights[i]) continue; u -= weights[i]; if (u <= 0) return FISH[i].id; }
  return FISH[0].id;
}

export function waitRange(weatherKind = 'clear') {
  const F = CONFIG.fishing;
  let [a, b] = F.waitSec;
  if (weatherKind === 'rain') { a *= 0.85; b *= 0.88; }
  if (weatherKind === 'snow') { a *= 1.12; b *= 1.15; }
  return [a, b];
}

export function biteWindowSec(weatherKind = 'clear') {
  const w = CONFIG.fishing.biteWindowSec;
  if (weatherKind === 'rain') return w * 1.08;   // a little more forgiving in rain
  if (weatherKind === 'snow') return w * 0.95;
  return w;
}

export class FishSession {
  constructor() { this.reset(); }
  reset() {
    this.phase = FISH_PHASE.ready;
    this.t = 0;
    this.biteAt = 0;
    this.window = 1;
    this.fishId = null;
    this.lastResult = null; // 'catch' | 'miss' | null
    this.casts = 0;
    this.caught = [];
  }
  get busy() { return this.phase !== FISH_PHASE.ready && this.phase !== FISH_PHASE.miss; }
  get canCast() { return this.phase === FISH_PHASE.ready || this.phase === FISH_PHASE.miss; }
  get canReel() { return this.phase === FISH_PHASE.bite; }
  get prompt() {
    switch (this.phase) {
      case FISH_PHASE.ready:
      case FISH_PHASE.miss: return '';                     // the 抛竿 button says it
      case FISH_PHASE.casting: return '抛竿…';
      case FISH_PHASE.waiting: return '浮漂在轻轻晃…';
      case FISH_PHASE.bite: return '咬钩了！快收竿！';
      case FISH_PHASE.reeling: return '拉上来啦';
      case FISH_PHASE.catch: return '';
      default: return '';
    }
  }

  cast(rand01 = Math.random, weatherKind = 'clear', ctx = {}) {
    if (!this.canCast) return { ok: false, reason: 'busy' };
    const [lo, hi] = waitRange(weatherKind);
    this.phase = FISH_PHASE.casting;
    this.t = 0;
    this.casts++;
    this.fishId = pickFish(rand01, weatherKind, ctx);
    this.biteAt = lo + rand01() * (hi - lo);
    this.window = biteWindowSec(weatherKind);
    this.lastResult = null;
    return { ok: true, fishId: this.fishId, biteAt: this.biteAt };
  }

  // Call every frame. Returns events: { castDone, bite, miss, catchReady }
  update(dt) {
    const ev = {};
    const F = CONFIG.fishing;
    this.t += dt;
    if (this.phase === FISH_PHASE.casting) {
      if (this.t >= F.castSec) { this.phase = FISH_PHASE.waiting; this.t = 0; ev.castDone = true; }
    } else if (this.phase === FISH_PHASE.waiting) {
      if (this.t >= this.biteAt) { this.phase = FISH_PHASE.bite; this.t = 0; ev.bite = true; }
    } else if (this.phase === FISH_PHASE.bite) {
      if (this.t >= this.window) { this.phase = FISH_PHASE.miss; this.t = 0; this.lastResult = 'miss'; ev.miss = true; }
    } else if (this.phase === FISH_PHASE.reeling) {
      if (this.t >= F.reelSec) { this.phase = FISH_PHASE.catch; this.t = 0; ev.catchReady = true; }
    } else if (this.phase === FISH_PHASE.miss) {
      if (this.t >= F.missSec) { this.phase = FISH_PHASE.ready; this.t = 0; }
    } else if (this.phase === FISH_PHASE.catch) {
      if (this.t >= F.catchHoldSec) { this.phase = FISH_PHASE.ready; this.t = 0; this.fishId = null; ev.catchDone = true; }
    }
    return ev;
  }

  reel() {
    if (this.phase === FISH_PHASE.waiting) {
      // early reel: soft miss (no punish beyond a short beat)
      this.phase = FISH_PHASE.miss; this.t = 0; this.lastResult = 'miss';
      return { ok: false, reason: 'early' };
    }
    if (this.phase !== FISH_PHASE.bite) return { ok: false, reason: 'noBite' };
    this.phase = FISH_PHASE.reeling; this.t = 0; this.lastResult = 'catch';
    this.caught.push(this.fishId);
    return { ok: true, fishId: this.fishId };
  }

  // progress 0..1 within current wait (for bobber anim); bite pulse 0..1 during window
  waitProgress() {
    if (this.phase !== FISH_PHASE.waiting) return this.phase === FISH_PHASE.bite ? 1 : 0;
    return Math.min(1, this.t / Math.max(0.01, this.biteAt));
  }
  bitePulse() {
    if (this.phase !== FISH_PHASE.bite) return 0;
    return 1 - Math.min(1, this.t / Math.max(0.01, this.window));
  }
}

export function addFish(s, fishId, n = 1) {
  const f = FISH_BY_ID[fishId]; if (!f) return { ok: false, reason: 'invalid' };
  const qty = Math.max(1, Math.floor(n));
  s.inventory[fishId] = (s.inventory[fishId] || 0) + qty;
  s.stats.caught = (s.stats.caught || 0) + qty;
  return { ok: true, fishId, items: qty, total: s.inventory[fishId], sell: f.sell, name: f.name };
}

// r12: every catch has a size (cm, one decimal); the biggest of each kind is kept as a personal record — a small collection to chase.
export function rollSize(fishId, rand01 = Math.random) {
  const f = FISH_BY_ID[fishId]; if (!f || !f.cm) return 0; const [a, b] = f.cm;
  return Math.round((a + (b - a) * Math.pow(rand01(), 1.7)) * 10) / 10;          // big ones are rarer
}
export function recordSize(s, fishId, cm) {
  const best = s.stats.fishBest || (s.stats.fishBest = {}); const prev = best[fishId] || 0;
  if (cm > prev) best[fishId] = cm; return { record: prev > 0 && cm > prev, prev };
}
export function expectedSell(fishId) { return (FISH_BY_ID[fishId] && FISH_BY_ID[fishId].sell) || 0; }
