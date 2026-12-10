// Tiny tween helpers. Anim retargets from its current value (interruptible).
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = t => ((ax * t + bx) * t + cx) * t;
  const Y = t => ((ay * t + by) * t + cy) * t;
  const dX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) { const e = X(t) - x; const d = dX(t); if (Math.abs(e) < 1e-4 || !d) break; t -= e / d; }
    return Y(Math.min(1, Math.max(0, t)));
  };
}
export const ease = {
  linear: t => t,
  strong: cubicBezier(0.23, 1, 0.32, 1),       // enter / exit / press
  inOut: cubicBezier(0.77, 0, 0.175, 1),       // on-screen moves
  sheet: cubicBezier(0.32, 0.72, 0, 1),
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inQuad: t => t * t,
  backOut: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export class Anim {
  constructor(v = 0) { this.v = v; this.from = v; this.to = v; this.t = 1; this.dur = 0.2; this.e = ease.strong; }
  go(to, dur = 0.2, e = ease.strong) { this.from = this.v; this.to = to; this.t = 0; this.dur = Math.max(dur, 1e-3); this.e = e; return this; }
  set(v) { this.v = this.from = this.to = v; this.t = 1; return this; }
  update(dt) {
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.dur); this.v = this.from + (this.to - this.from) * this.e(this.t); }
    return this.v;
  }
  get done() { return this.t >= 1; }
}
