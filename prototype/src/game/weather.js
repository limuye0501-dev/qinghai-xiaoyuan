// Daily weather (pure): clear | rain | snow. Deterministic from the calendar day key so a return visit
// sees the same sky until midnight. Debug override is the caller's job (?weather= / setWeather).
import { CONFIG } from '../config.js';

export const WEATHERS = ['clear', 'rain', 'snow'];
export const weatherLabel = k => (CONFIG.weather.labels && CONFIG.weather.labels[k]) || k;

// FNV-ish hash of a day key -> [0,1)
export function dayHash(dayKey) {
  let h = 2166136261;
  const s = String(dayKey || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  // IGS-3: murmur3 finaliser — plain FNV left consecutive day keys correlated (Dec 9/10/11 all landed in the same band: 3 snow days running)
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Month-aware weights: winter leans snow, summer leans rain, otherwise mostly clear. Always sums to 1.
export function weatherWeights(dayKey) {
  const m = Number(String(dayKey || '').split('-')[1]) || 6;
  const W = CONFIG.weather;
  if (m === 12 || m <= 2) return W.winter || { clear: 0.40, rain: 0.15, snow: 0.45 };
  if (m >= 6 && m <= 8) return W.summer || { clear: 0.45, rain: 0.50, snow: 0.05 };
  return W.default || { clear: 0.55, rain: 0.30, snow: 0.15 };
}

function rawWeather(dayKey, u) {
  const w = weatherWeights(dayKey);
  let acc = 0;
  for (const k of WEATHERS) { acc += w[k] || 0; if (u < acc) return k; }
  return 'clear';
}
export function prevDayKey(dayKey) {
  const [y, m, d] = String(dayKey || '').split('-').map(Number); if (!y || !m || !d) return null;
  const t = new Date(Date.UTC(y, m - 1, d) - 86400000); return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
}
// IGS-3: never more than 2 wet/snow days of the same kind in a row — the third clears up (the game must not feel stuck in winter / rain)
export function pickWeather(dayKey, rand01) {
  const k = rawWeather(dayKey, rand01 == null ? dayHash(dayKey) : rand01);
  if (k === 'clear' || rand01 != null) return k;
  const p1 = prevDayKey(dayKey), p2 = p1 && prevDayKey(p1);
  if (p1 && p2 && rawWeather(p1, dayHash(p1)) === k && rawWeather(p2, dayHash(p2)) === k && pickWeatherNoChain(p2) === k) return 'clear';
  return k;
}
function pickWeatherNoChain(dayKey) { const p = prevDayKey(dayKey), pp = p && prevDayKey(p), k = rawWeather(dayKey, dayHash(dayKey)); return (k !== 'clear' && p && pp && rawWeather(p, dayHash(p)) === k && rawWeather(pp, dayHash(pp)) === k) ? 'clear' : k; }

export function weatherInfo(kind) {
  const k = WEATHERS.includes(kind) ? kind : 'clear';
  const C = CONFIG.weather;
  return {
    kind: k,
    label: weatherLabel(k),
    // snow: a tiny slow on growth (still cozy; never a grind). rain/clear: normal.
    growthMul: k === 'snow' ? (C.snowGrowthMul || 0.92) : 1,
    // rain soaks thirsty plots after this many continuous seconds
    rainSoakSec: C.rainSoakSec || 22,
    rains: k === 'rain',
    snows: k === 'snow',
    clear: k === 'clear',
  };
}

// Soft particle sims (positions only). Renderer draws them. Reduced motion → fewer.
export class RainSim {
  constructor(n = 70) {
    this.list = []; this.n = n; this.t = 0;
  }
  resize(n) { this.n = n; while (this.list.length > n) this.list.pop(); }
  spawn(W, H, r = Math.random) {
    const deep = r(); // 0 near (big/fast) .. 1 far (small/slow)
    return {
      x: r() * (W + 240) - 40,
      y: -20 - r() * H * 0.4,
      z: 0.35 + deep * 0.65,
      len: 10 + (1 - deep) * 18,
      vx: -110 - (1 - deep) * 90,          // r13: a visible slant (wind off the sea)
      vy: 520 + (1 - deep) * 480,
    };
  }
  update(dt, W, H, active) {
    this.t += dt;
    if (!active) { this.list.length = 0; return; }
    while (this.list.length < this.n) this.list.push(this.spawn(W, H));
    for (const d of this.list) {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y > H + 30 || d.x < -60) { Object.assign(d, this.spawn(W, H)); d.y = -30 - Math.random() * 80; }
    }
  }
}

export class SnowSim {
  constructor(n = 48) {
    this.list = []; this.n = n; this.t = 0;
  }
  resize(n) { this.n = n; while (this.list.length > n) this.list.pop(); }
  spawn(W, H, r = Math.random) {
    const deep = r();
    return {
      x: r() * (W + 60) - 30,
      y: -20 - r() * H * 0.5,
      z: 0.4 + deep * 0.6,
      r: 2.2 + (1 - deep) * 4.2,
      vx: -8 + r() * 16,
      vy: 28 + (1 - deep) * 42,
      ph: r() * Math.PI * 2,
    };
  }
  update(dt, W, H, active) {
    this.t += dt;
    if (!active) { this.list.length = 0; return; }
    const fresh = this.list.length === 0;
    while (this.list.length < this.n) { const f = this.spawn(W, H); if (fresh) f.y = Math.random() * H; this.list.push(f); }   // IGS-3e: the first fill covers the whole sky (it used to start above the top, so the first ~20 s only the top third had snow)
    for (const f of this.list) {
      f.ph += dt * 1.4;
      f.x += (f.vx + Math.sin(f.ph) * 18) * dt;
      f.y += f.vy * dt;
      if (f.y > H + 20 || f.x < -40 || f.x > W + 40) { Object.assign(f, this.spawn(W, H)); f.y = -20 - Math.random() * 60; }
    }
  }
}
