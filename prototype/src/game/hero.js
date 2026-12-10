// Hero movement controller: PURE logic (no canvas). The hero walks from the path onto the field, works a plot, then
// moves on to the next queued task or walks home. Positions are WORLD coordinates (they scroll with the field);
// pos === null means "at home" (the renderer pins the hero to the screen-space spot on the path).
// Game logic never waits for this: state.js commits an action immediately, the controller only decides when the
// *presentation* of that action (task.run) starts.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const WALK = { speed: 620, maxTrip: 1.7, stride: 70, idleSec: 2.4, rushPerTask: 0.45, rushMax: 2.4 };

export class HeroCtl {
  constructor() { this.reset(); }
  reset() { this.pos = null; this.at = null; this.state = 'home'; this.queue = []; this.cur = null; this.path = []; this.t = 0; this.idleT = 0; this.face = 1; this.phase = 0; this.moving = false; this.speed = WALK.speed; }
  get away() { return this.pos !== null; }
  get busy() { return this.state !== 'home' || this.queue.length > 0; }
  // task: { plot, kind, stand:{x,y}, dur, run() }  — run() is called on arrival
  push(task) { this.queue.push(task); this.idleT = 0; }
  rush() { return Math.min(WALK.rushMax, 1 + WALK.rushPerTask * Math.max(0, this.queue.length - (this.state === 'toTask' ? 0 : 1))); }
  _begin(env, fromHome = false) {
    this.cur = this.queue.shift(); this.path = env.route(fromHome ? { x: this.pos.x, y: this.pos.y, home: true } : this._from(), this.cur.stand); this.state = 'toTask'; this.at = this.cur.stand;
    let len = 0, p = this.pos; for (const q of this.path) { len += dist(p, q); p = q; }
    this.speed = Math.max(WALK.speed, len / WALK.maxTrip);          // long trips never take more than ~maxTrip seconds
  }
  _from() { return this.at ? { x: this.pos.x, y: this.pos.y, via: this.at.via, col: this.at.col, row: this.at.row } : this.pos; }
  _walk(dt, onArrive) {
    let rem = this.speed * dt * this.rush();
    while (this.path.length) {
      const q = this.path[0], d = dist(this.pos, q);
      if (d > 0.5 && Math.abs(q.x - this.pos.x) > 0.5) this.face = q.x > this.pos.x ? 1 : -1;
      if (d <= rem) { this.pos = { x: q.x, y: q.y }; rem -= d; this.path.shift(); this.phase += d / WALK.stride; }
      else { this.pos = { x: this.pos.x + (q.x - this.pos.x) * rem / d, y: this.pos.y + (q.y - this.pos.y) * rem / d }; this.phase += rem / WALK.stride; rem = 0; break; }
    }
    if (!this.path.length) onArrive(); else this.moving = true;
  }
  update(dt, env) {
    this.moving = false;
    switch (this.state) {
      case 'home': if (this.queue.length) { this.pos = { x: env.home().x, y: env.home().y }; this.face = 1; this._begin(env, true); } break;
      case 'toTask': this._walk(dt, () => { this.state = 'work'; this.t = 0; this.face = 1; if (this.cur.run) this.cur.run(); }); break;
      case 'work': this.t += dt; if (this.t >= this.cur.dur) { this.cur = null; if (this.queue.length) this._begin(env); else { this.state = 'idle'; this.idleT = 0; } } break;
      case 'idle': this.idleT += dt; if (this.queue.length) this._begin(env); else if (this.idleT > env.idleSec) { this.state = 'toHome'; this.path = env.route(this._from(), env.home()); this.speed = WALK.speed * 1.1; this.at = null; } break;
      case 'toHome':
        if (this.queue.length) { this._begin(env); break; }
        if (this.path.length) this.path[this.path.length - 1] = { x: env.home().x, y: env.home().y };      // the path home is planned once; only its end follows the camera
        this._walk(dt, () => { this.pos = null; this.at = null; this.state = 'home'; this.face = 1; });
        break;
    }
  }
}

// Route between two world points along the ridges. A stand spot is { x, y, via:{x,y}, col, row }: the spot itself sits in the
// front strip of its bed, `via` is the point on the ridge directly in front of it (the hero steps off the ridge into the bed).
//  home -> field: along the path, up the column ridge to the bed's front ridge, along it, one step into the bed
//  field -> field: step back onto the ridge, along it (up/down the column ridge when the row differs), one step in
//  field -> home: the reverse of the first
// F = layout field (needs ridgeX).  Column 0 has no ridge on its left, so the hero walks the grass margin there.
export function routeAlongRidges(F, from, to) {
  const colX = (c, y) => c <= 0 ? F.ridgeX(0, y) - 4 : F.ridgeX(c, y);
  // pier: walk along the path height then up to the harbour overlook (no ridges)
  if (to.pier || from.pier) {
    if (from.home || from.pier) return [{ x: from.x, y: from.y }, { x: to.x, y: from.y }, { x: to.x, y: to.y }];
    if (to.home || to.pier) {
      if (from.via) {
        const cx = colX(from.col || 0, from.via.y);
        return [{ x: from.via.x, y: from.via.y }, { x: cx, y: from.via.y }, { x: cx, y: to.y }, { x: to.x, y: to.y }];
      }
      return [{ x: from.x, y: from.y }, { x: from.x, y: to.y }, { x: to.x, y: to.y }];
    }
  }
  if (from.home) {
    const v = to.via || { x: to.x, y: to.y }, cx = colX(to.col || 0, v.y);
    return [{ x: cx, y: from.y }, { x: cx, y: v.y }, { x: v.x, y: v.y }, { x: to.x, y: to.y }];
  }
  if (to.home) {
    if (!from.via) return [{ x: from.x, y: to.y }, { x: to.x, y: to.y }];
    const cx = colX(from.col || 0, from.via.y);
    return [{ x: from.via.x, y: from.via.y }, { x: cx, y: from.via.y }, { x: cx, y: to.y }, { x: to.x, y: to.y }];
  }
  if (!to.via) return [{ x: to.x, y: to.y }];
  if (!from.via) return [{ x: to.via.x, y: to.via.y }, { x: to.x, y: to.y }];
  if (Math.abs(from.via.y - to.via.y) < 40) return [{ x: from.via.x, y: from.via.y }, { x: to.via.x, y: to.via.y }, { x: to.x, y: to.y }];
  const cx = colX(to.col || 0, from.via.y), cx2 = colX(to.col || 0, to.via.y);
  return [{ x: from.via.x, y: from.via.y }, { x: cx, y: from.via.y }, { x: cx2, y: to.via.y }, { x: to.via.x, y: to.via.y }, { x: to.x, y: to.y }];
}
