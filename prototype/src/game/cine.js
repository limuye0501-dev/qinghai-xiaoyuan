// Harvest close-up camera: PURE logic (no canvas). A cozy push-in on the plant + hero, a slow hold with a gentle drift,
// a short slow-motion at the pop, then an ease back out. The renderer asks view() for the zoom / pivot every frame.
// Kinds:  'full'  zoom + grade + slow-mo      'light'  grade/glow pulse only (rapid repeat harvests)
//         'fade'  reduced motion: grade fade only, never any zoom or slow-mo
import { clamp } from '../render/tween.js';
export const CINE = {
  zoom: 1.74,              // peak zoom; with the slow push it tops out at 1.8 (capped so the sprites stay crisp)
  inT: 0.6, outT: 0.6, skipOutT: 0.25,
  outAtHarvestT: 0.8,      // seconds into the harvest timeline when the camera starts easing out
  push: 0.06, drift: 5,    // extra slow push-in and sideways drift during the hold
  anchor: { x: 0.5, y: 0.53 },   // where the focus point ends up on screen (fraction of W/H)
  slow: { scale: 0.5, dur: 0.4, rampIn: 0.07, rampOut: 0.18 },
  maxHold: 6,              // safety: never stay zoomed longer than this
  gradeMax: { full: 1, light: 0.55, fade: 0.8 },
  gapSec: 30,              // a single harvest after a pause this long gets the full close-up again
  rapidSec: 8,             // harvests closer together than this are "rapid": light version
};
const io = t => { t = clamp(t); return t * t * (3 - 2 * t); };      // ease-in-out (smoothstep)
export { io as easeInOut };

export class Cine {
  constructor() { this.reset(); }
  reset() { this.kind = null; this.plot = -1; this.state = 'idle'; this.c = 0; this.o = 0; this.p = 0; this.p0 = 0; this.outDur = CINE.outT; this.slowT = -1; this.hold = 0; }
  get active() { return this.state !== 'idle'; }
  get zooming() { return this.active && this.kind === 'full'; }
  // whether the zoom is far enough in that screen taps no longer line up with the unzoomed layout
  get blocksInput() { return this.zooming && this.p > 0.15; }
  start(kind, plot) { this.reset(); this.kind = kind; this.plot = plot; this.state = 'in'; }
  popped() { if (this.kind === 'full') this.slowT = 0; }
  finish() { if (this.state === 'in' || this.state === 'hold') { this.p0 = this.p; this.state = 'out'; this.o = 0; this.outDur = CINE.outT; } }
  skip() { if (this.active) { if (this.state !== 'out') { this.p0 = this.p; this.state = 'out'; this.o = 0; } this.outDur = CINE.skipOutT; this.slowT = -1; } }
  update(dt) {            // dt = REAL seconds (the camera is not slowed by its own slow-mo)
    if (!this.active) return;
    this.c += dt;
    if (this.slowT >= 0) this.slowT += dt;
    if (this.state === 'in') { this.p = io(this.c / CINE.inT); if (this.c >= CINE.inT) this.state = 'hold'; }
    else if (this.state === 'hold') { this.p = 1; this.hold += dt; if (this.hold > CINE.maxHold) this.finish(); }
    if (this.state === 'out') { this.o += dt; this.p = this.p0 * (1 - io(this.o / this.outDur)); if (this.o >= this.outDur) this.reset(); }
  }
  // game-time multiplier: dips to slow.scale around the pop, soft ramps both ways (no hit-stop)
  get timeScale() {
    if (this.slowT < 0) return 1; const S = CINE.slow, t = this.slowT;
    if (t < S.rampIn) return 1 + (S.scale - 1) * io(t / S.rampIn);
    if (t < S.rampIn + S.dur) return S.scale;
    const u = (t - S.rampIn - S.dur) / S.rampOut; return u >= 1 ? 1 : S.scale + (1 - S.scale) * io(u);
  }
  get grade() { return this.active ? this.p * (CINE.gradeMax[this.kind] || 1) : 0; }
  // Transform for the world layers.  F = focus point on the (unzoomed) screen; returns the pivot so that
  // screen' = z * (screen - F) + A, with A clamped so the zoomed view never shows past the edges of the screen.
  view(F, W, H) {
    if (!this.zooming || this.p <= 0.0005) return null;
    const hold = this.state === 'idle' ? 0 : clamp((this.c - CINE.inT) / 1.6), z = 1 + (CINE.zoom - 1) * this.p + CINE.push * hold * this.p;
    const T = { x: CINE.anchor.x * W, y: CINE.anchor.y * H }, k = this.p;
    let ax = F.x + (T.x - F.x) * k + Math.sin(this.c * 0.9) * CINE.drift * k, ay = F.y + (T.y - F.y) * k + Math.cos(this.c * 0.7) * CINE.drift * 0.6 * k;
    ax = clamp(ax, W - z * (W - F.x), z * F.x); ay = clamp(ay, H - z * (H - F.y), z * F.y);       // clamp to the world bounds
    return { z, ax, ay, fx: F.x, fy: F.y };
  }
  map(v, x, y) { return v ? { x: v.z * (x - v.fx) + v.ax, y: v.z * (y - v.fy) + v.ay } : { x, y }; }
}

// which version to play for a harvest tap.  ctx: { motion, enabled, firstOfCrop, sinceLastHarvest (s), busy (hero has other work queued / camera already active) }
export function chooseCine(ctx) {
  if (!ctx.enabled) return 'none';
  if (ctx.motion < 1) return ctx.busy ? 'none' : 'fade';
  if (ctx.busy) return ctx.active ? 'none' : 'light';
  if (ctx.sinceLastHarvest < CINE.rapidSec) return 'light';
  return ctx.firstOfCrop || ctx.sinceLastHarvest > CINE.gapSec ? 'full' : 'light';
}
