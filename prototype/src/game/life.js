// Ambient life (pure sims, no drawing): butterflies / fireflies, the well bird, wind gusts, the cat's little routine.
// Everything is sparse and slow on purpose: never a screen full of particles.
export const LIFE = {
  butterflies: 2, flySpeed: 46, landChance: 0.45, landDur: [2.2, 4.5],
  fireflies: 5,
  gust: { every: [9, 16], speed: 430, width: 230, strength: 1 },
  bird: { flee: { dx: 190, dy: 300 }, away: [14, 28], stay: [40, 80], hopEvery: [1.6, 3.8] },
  cat: { speed: 78, wanderEvery: [16, 30], wanderDx: 80, nap: [9, 14] },
};
const rnd = (a, b, r = Math.random) => a + (b - a) * r();
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// ---- wind gusts: a soft front sweeps the field left -> right; crops (and the grass streaks) lean while it passes
export class Gusts {
  constructor(r = Math.random) { this.r = r; this.x = -9999; this.next = rnd(3, 6, r); this.on = false; }
  update(dt, W) {
    const G = LIFE.gust;
    if (this.on) { this.x += G.speed * dt; if (this.x > W + G.width * 2) { this.on = false; this.next = rnd(G.every[0], G.every[1], this.r); } }
    else { this.next -= dt; if (this.next <= 0) { this.on = true; this.x = -G.width * 2; } }
  }
  trigger() { this.on = true; this.x = -LIFE.gust.width * 2; }
  at(x) { if (!this.on) return 0; const u = (x - this.x) / LIFE.gust.width; return Math.exp(-u * u) * LIFE.gust.strength; }
}

// ---- butterflies (day) / fireflies (night), in field WORLD coords
export class Flyers {
  constructor(r = Math.random) { this.r = r; this.list = []; }
  // spots: [{x, y}] crop tops in world coords (where a butterfly may rest); box: {x0, x1, y0, y1} world region to roam
  // avoid: [{x, y, r}] locked wasteland (and any other locked beds) — butterflies don't spawn, land or linger there
  update(dt, env) {
    const { night, box, spots } = env, want = night ? LIFE.fireflies : LIFE.butterflies, kind = night ? 'firefly' : 'butterfly', r = this.r;
    this.list = this.list.filter(b => b.kind === kind || (b.fade -= dt) > 0);
    while (this.list.filter(b => b.kind === kind).length < want) {
      const b = { kind, x: 0, y: 0, tx: 0, ty: 0, t: rnd(0, 6, r), rest: 0, restAt: null, hue: Math.floor(r() * 3), fade: 1, life: 0 };
      this.place(b, env); this.pick(b, env); this.list.push(b);
    }
    for (const b of this.list) {
      b.t += dt; b.life += dt;
      if (b.kind === 'butterfly' && this.blocked(b.x, b.y, env)) { this.shooFrom(b, env); continue; }
      if (b.rest > 0 && b.kind === 'butterfly' && b.restAt && !(env.spots || []).some(s => Math.abs(s.x - b.restAt.x) < 24 && Math.abs(s.y - b.restAt.y) < 24)) { b.rest = 0; b.restAt = null; this.pick(b, env, true); continue; }   // the plant it sat on is gone (harvested): fly off, never sit on bare soil
      if (b.rest > 0) { b.rest -= dt; if (b.rest <= 0) { b.restAt = null; this.pick(b, env, true); } continue; }
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy), sp = (b.kind === 'firefly' ? 0.45 : 1) * LIFE.flySpeed;
      if (d < 8) {
        if (b.landing && !this.blocked(b.tx, b.ty, env)) { b.landing = false; b.rest = rnd(LIFE.landDur[0], LIFE.landDur[1], r); b.restAt = { x: b.tx, y: b.ty }; b.x = b.tx; b.y = b.ty; continue; }
        this.pick(b, env); continue;
      }
      b.x += (dx / d) * sp * dt + Math.sin(b.t * 2.3) * 9 * dt; b.y += (dy / d) * sp * dt + Math.cos(b.t * 3.1) * 16 * dt;
      if (b.kind === 'butterfly' && this.blocked(b.x, b.y, env)) this.shooFrom(b, env);
    }
  }
  blocked(x, y, env) { const avoid = env.avoid; if (!avoid) return false; for (const a of avoid) { if ((x - a.x) ** 2 + (y - a.y) ** 2 < a.r * a.r) return true; } return false; }
  nearestAvoid(x, y, env) { let best = null, bd = Infinity; for (const a of env.avoid || []) { const d = (x - a.x) ** 2 + (y - a.y) ** 2; if (d < a.r * a.r && d < bd) { bd = d; best = a; } } return best; }
  shooFrom(b, env) {
    const a = this.nearestAvoid(b.x, b.y, env); if (!a) return;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, out = a.r + 10;
    b.x = a.x + (dx / d) * out; b.y = a.y + (dy / d) * out; b.rest = 0; b.restAt = null; b.landing = false; this.pick(b, env, true);
  }
  place(b, env) { const { box } = env, r = this.r; if (b.kind === 'butterfly' && env.spots && env.spots.length) { const s = env.spots[Math.floor(r() * env.spots.length)]; b.x = s.x + rnd(-50, 50, r); b.y = s.y - rnd(30, 90, r); if (!this.blocked(b.x, b.y, env)) return; } for (let k = 0; k < 10; k++) { b.x = rnd(box.x0, box.x1, r); b.y = rnd(box.y0, box.y1, r); if (b.kind !== 'butterfly' || !this.blocked(b.x, b.y, env)) return; } }
  pick(b, env, leaving = false) {
    const { box, spots } = env, r = this.r;
    if (b.kind === 'butterfly' && !leaving && spots.length && r() < LIFE.landChance) { const s = spots[Math.floor(r() * spots.length)]; b.tx = s.x; b.ty = s.y; b.landing = true; return; }
    b.landing = false;
    // IGS-3b: a butterfly drifts around flowers and plants (just above them), not out over the middle of bare tilled earth - in a still frame a
    // butterfly over empty soil reads as one sitting on the dirt
    if (b.kind === 'butterfly' && spots.length) for (let k = 0; k < 10; k++) { const s = spots[Math.floor(r() * spots.length)]; b.tx = s.x + rnd(-60, 60, r); b.ty = s.y - rnd(30, 100, r);
      if (b.tx > box.x0 && b.tx < box.x1 && !this.blocked(b.tx, b.ty, env)) return; }
    for (let k = 0; k < 10; k++) { b.tx = rnd(box.x0, box.x1, r); b.ty = rnd(box.y0, box.y1, r); if (b.kind !== 'butterfly' || !this.blocked(b.tx, b.ty, env)) return; }
  }
  shoo(x, y, rad = 90) { for (const b of this.list) if (b.rest > 0 && dist2(b, { x, y }) < rad * rad) { b.rest = 0.01; } }
}

// ---- the little bird at the well (screen coords). perch -> hop between perches / peck -> flee when the hero passes
export class Bird {
  constructor(perches, r = Math.random) { this.r = r; this.perches = perches; this.state = 'perch'; this.at = 0; this.x = perches[0].x; this.y = perches[0].y; this.t = 0; this.hopT = rnd(1, 3, r); this.timer = rnd(LIFE.bird.stay[0], LIFE.bird.stay[1], r); this.face = 1; this.hop = 0; this.peck = 0; this.fly = null; }
  setPerches(p) { this.perches = p; if (this.state === 'perch') { const q = p[this.at]; this.x = q.x; this.y = q.y; } }
  flee(dir = -1) {
    if (this.state !== 'perch') return false;
    this.state = 'fly'; this.fly = { t: 0, x0: this.x, y0: this.y, x1: this.x + dir * 420, y1: this.y - 380, dur: 1.6 }; this.face = dir; return true;
  }
  update(dt, hero) {
    const B = LIFE.bird, r = this.r; this.t += dt;
    if (this.state === 'perch') {
      this.hop = Math.max(0, this.hop - dt); this.peck = Math.max(0, this.peck - dt);
      if (hero && Math.abs(hero.x - this.x) < B.flee.dx && Math.abs(hero.y - this.y) < B.flee.dy && hero.moving) { this.flee(hero.x < this.x ? 1 : -1); return 'flee'; }
      this.timer -= dt; if (this.timer <= 0) { this.flee(r() < 0.5 ? 1 : -1); return 'leave'; }
      this.hopT -= dt;
      if (this.hopT <= 0) {
        this.hopT = rnd(B.hopEvery[0], B.hopEvery[1], r);
        if (r() < 0.4 && this.perches.length > 1) { const n = (this.at + 1) % this.perches.length, q = this.perches[n]; this.face = q.x > this.x ? 1 : -1; this.at = n; this.hopFrom = { x: this.x, y: this.y }; this.hop = 0.45; this.hopTo = q; }
        else if (r() < 0.5) this.peck = 0.35; else this.face = -this.face;
      }
      if (this.hop > 0 && this.hopTo) { const u = 1 - this.hop / 0.45; this.x = this.hopFrom.x + (this.hopTo.x - this.hopFrom.x) * u; this.y = this.hopFrom.y + (this.hopTo.y - this.hopFrom.y) * u - Math.sin(u * Math.PI) * 26; }
      else if (this.hopTo) { this.x = this.hopTo.x; this.y = this.hopTo.y; this.hopTo = null; }
    } else if (this.state === 'fly') {
      const f = this.fly; f.t += dt; const u = Math.min(1, f.t / f.dur);
      this.x = f.x0 + (f.x1 - f.x0) * u; this.y = f.y0 + (f.y1 - f.y0) * (u * u * 0.6 + u * 0.4) - Math.sin(u * Math.PI) * 30;
      if (u >= 1) { this.state = 'away'; this.timer = rnd(B.away[0], B.away[1], r); }
    } else if (this.state === 'away') {
      this.timer -= dt;
      if (this.timer <= 0) { // glide back in to a perch
        this.at = Math.floor(r() * this.perches.length); const q = this.perches[this.at], dir = r() < 0.5 ? -1 : 1;
        this.state = 'land'; this.face = -dir; this.fly = { t: 0, x0: q.x + dir * 420, y0: q.y - 360, x1: q.x, y1: q.y, dur: 1.8 };
      }
    } else if (this.state === 'land') {
      const f = this.fly; f.t += dt; const u = Math.min(1, f.t / f.dur), e = 1 - (1 - u) * (1 - u);
      this.x = f.x0 + (f.x1 - f.x0) * e; this.y = f.y0 + (f.y1 - f.y0) * e;
      if (u >= 1) { this.state = 'perch'; this.timer = rnd(B.stay[0], B.stay[1], r); this.hopT = rnd(1, 3, r); }
    }
    return null;
  }
  get visible() { return this.state !== 'away'; }
  get flying() { return this.state === 'fly' || this.state === 'land'; }
}

// ---- the cat (screen coords on the path): sit <-> nap, little wanders, greets, glances at the hero
export class CatCtl {
  constructor(home, r = Math.random) { this.r = r; this.home = { ...home }; this.x = home.x; this.y = home.y; this.state = 'sit'; this.t = 0; this.sleep = false; this.face = -1; this.hop = 0; this.walk = null; this.wanderT = rnd(LIFE.cat.wanderEvery[0], LIFE.cat.wanderEvery[1], r); this.look = 0; this.lookX = 0; }
  setHome(h) { const dx = h.x - this.home.x, dy = h.y - this.home.y; this.home = { ...h }; this.x += dx; this.y += dy; if (this.walk) { this.walk.x += dx; this.walk.y += dy; } }
  get walking() { return !!this.walk; }
  walkTo(x, y, then, speed) { this.sleep = false; this.t = 0; this.walk = { x, y, then, speed }; this.face = x > this.x ? 1 : -1; }
  wake() { this.sleep = false; this.t = 0; }
  glance(x, dur = 2.2) { this.wake(); this.look = dur; this.lookX = x; this.face = x > this.x ? 1 : -1; }
  update(dt, env = {}) {
    const C = LIFE.cat, r = this.r; this.hop = Math.max(0, this.hop - dt); this.t += dt;
    if (this.look > 0) { this.look -= dt; this.face = this.lookX > this.x ? 1 : -1; }
    if (this.walk) {
      const w = this.walk, dx = w.x - this.x, dy = w.y - this.y, d = Math.hypot(dx, dy), s = (w.speed || C.speed) * dt;
      if (d <= s) { this.x = w.x; this.y = w.y; this.walk = null; this.t = 0; if (w.then) w.then(); }
      else { this.x += (dx / d) * s; this.y += (dy / d) * s; this.face = dx > 0 ? 1 : -1; }
      return;
    }
    if (env.night) { // drifts home and sleeps by the shed
      if (Math.abs(this.x - this.home.x) > 2) { this.walkTo(this.home.x, this.home.y); return; }
      this.sleep = true; return;
    }
    if (env.busy) return;
    if (this.t > (this.sleep ? C.nap[1] : C.nap[0])) { this.t = 0; this.sleep = !this.sleep; }
    if (!this.sleep && this.look <= 0) {
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = rnd(C.wanderEvery[0], C.wanderEvery[1], r);
        const off = this.x - this.home.x, tx = Math.abs(off) > 20 ? this.home.x : this.home.x - rnd(30, C.wanderDx, r);
        this.walkTo(tx, this.home.y);
      }
    }
  }
}
