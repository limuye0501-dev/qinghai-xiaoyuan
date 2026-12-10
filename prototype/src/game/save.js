// Crash-safe versioned saves. Two alternating slots + checksum: a half-written slot never
// destroys the previous good one. Settings are stored separately from progress.
import { CONFIG } from '../config.js';
import { SAVE_VERSION, CROP_BY_ID, FISH_BY_ID, DISH_BY_ID, PLOT_COUNT } from './state.js';

const fnv = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

// MIGRATIONS[n] upgrades a save from version n to n+1.
export const MIGRATIONS = {
  0: d => { d.inventory = d.inventory || {}; d.stats = d.stats || { planted: 0, harvested: 0, coinsEarned: 0 };
    d.skewMs = d.skewMs || 0; d.tutorial = d.tutorial || { planted: true, harvested: true }; d.hero = d.hero || null; d.v = 1; return d; },
  // v1 -> v2: harvests no longer pay coins. Existing coins + pantry counts are kept as they are; the pantry is
  // sanitised (unknown crops dropped, counts floored to non-negative integers) and the new stats field is added.
  1: d => {
    const inv = {}; for (const [k, v] of Object.entries(d.inventory || {})) { const n = Math.floor(Number(v)); if (CROP_BY_ID[k] && Number.isFinite(n) && n > 0) inv[k] = n; }
    d.inventory = inv;
    d.stats = Object.assign({ planted: 0, harvested: 0, coinsEarned: 0 }, d.stats || {}); d.stats.sold = d.stats.sold || 0;
    d.tutorial = d.tutorial || { planted: true, harvested: true };
    // plot layout changed between prototypes: keep the unlocked flags, grow/shrink to the current plot count
    while (d.plots.length < PLOT_COUNT) d.plots.push({ unlocked: false, crop: null, plantedAt: 0, wateredAt: 0 });
    if (d.plots.length > PLOT_COUNT) d.plots.length = PLOT_COUNT;
    d.v = 2; return d; },
  // v2 -> v3: add the village order board (empty; refreshed on next play)
  2: d => {
    d.orders = d.orders && typeof d.orders === 'object' ? d.orders : { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 };
    d.orders.list = Array.isArray(d.orders.list) ? d.orders.list.filter(o => o && CROP_BY_ID[o.cropId] && o.qty > 0) : [];
    d.orders.nextId = Math.max(1, Math.floor(Number(d.orders.nextId) || 1));
    d.orders.deliveredToday = Math.max(0, Math.floor(Number(d.orders.deliveredToday) || 0));
    d.orders.totalDelivered = Math.max(0, Math.floor(Number(d.orders.totalDelivered) || 0));
    d.stats = Object.assign({ planted: 0, harvested: 0, coinsEarned: 0, sold: 0, ordersFilled: 0 }, d.stats || {});
    d.stats.ordersFilled = d.stats.ordersFilled || 0;
    d.v = 3; return d; },
  // v3 -> v4: pier fishing — pantry may hold fish ids; stats.caught
  3: d => {
    const inv = {};
    for (const [k, v] of Object.entries(d.inventory || {})) {
      const n = Math.floor(Number(v));
      if ((CROP_BY_ID[k] || FISH_BY_ID[k]) && Number.isFinite(n) && n > 0) inv[k] = n;
    }
    d.inventory = inv;
    d.stats = Object.assign({ planted: 0, harvested: 0, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 0 }, d.stats || {});
    d.stats.caught = d.stats.caught || 0;
    d.tutorial = d.tutorial || {};
    d.v = 4; return d;
  },
  // v4 -> v5: stove cooking — dishes in pantry; stats.cooked
  4: d => {
    const inv = {};
    for (const [k, v] of Object.entries(d.inventory || {})) {
      const n = Math.floor(Number(v));
      if ((CROP_BY_ID[k] || FISH_BY_ID[k] || DISH_BY_ID[k]) && Number.isFinite(n) && n > 0) inv[k] = n;
    }
    d.inventory = inv;
    d.stats = Object.assign({ planted: 0, harvested: 0, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 0, cooked: 0 }, d.stats || {});
    d.stats.cooked = d.stats.cooked || 0;
    d.tutorial = d.tutorial || {};
    d.v = 5; return d;
  },
  // v5 -> v6: yard decor — placed props; stats.decorBought
  5: d => {
    d.decor = d.decor && typeof d.decor === 'object' ? d.decor : { placed: {} };
    const placed = {};
    if (d.decor.placed && typeof d.decor.placed === 'object') {
      for (const [k, v] of Object.entries(d.decor.placed)) if (v) placed[k] = true;
    }
    d.decor = { placed };
    d.stats = Object.assign({ planted: 0, harvested: 0, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 0, cooked: 0, decorBought: 0 }, d.stats || {});
    d.stats.decorBought = d.stats.decorBought || 0;
    d.tutorial = d.tutorial || {};
    d.v = 6; return d;
  },
  // v6 -> v7: orders only ask for dishes you have cooked — remember which (seeded from what is in the pantry / already ordered)
  6: d => {
    d.stats = d.stats || {};
    const made = d.stats.dishesMade && typeof d.stats.dishesMade === 'object' ? d.stats.dishesMade : {};
    const isDish = id => (CONFIG.dishes || []).some(x => x.id === id);
    for (const [id, n] of Object.entries(d.inventory || {})) if (n > 0 && isDish(id)) made[id] = true;
    for (const o of (d.orders && d.orders.list) || []) if (isDish(o.cropId)) made[o.cropId] = true;
    d.stats.dishesMade = made;
    d.v = 7; return d;
  },
  7: d => {   // v8: life (beach finds / cat gifts / book rewards) + stats.found; the lazy r12 stats fields become real
    d.stats = d.stats || {};
    for (const k of ['cropsGot', 'fishBest', 'found']) if (!d.stats[k] || typeof d.stats[k] !== 'object') d.stats[k] = {};
    const L = d.life && typeof d.life === 'object' ? d.life : {};
    d.life = { beachDay: typeof L.beachDay === 'string' ? L.beachDay : null, beachTaken: Array.isArray(L.beachTaken) ? L.beachTaken : [],
      catGiftAt: +L.catGiftAt || 0, catGifts: +L.catGifts || 0, bookClaimed: Array.isArray(L.bookClaimed) ? L.bookClaimed : [], mailDay: typeof L.mailDay === 'string' ? L.mailDay : null };
    d.v = 8; return d;
  },
};
export function migrate(d) {
  d.v = d.v || 0;
  while (d.v < SAVE_VERSION) { const m = MIGRATIONS[d.v]; if (!m) return null; d = m(d); }
  return d.v === SAVE_VERSION ? d : null;
}
function valid(d) {
  return d && typeof d.coins === 'number' && Number.isFinite(d.coins) && Array.isArray(d.plots) && d.plots.length > 0 &&
    d.plots.every(p => p && typeof p.unlocked === 'boolean') && d.inventory && typeof d.inventory === 'object';
}

export class SaveManager {
  constructor(storage, wallFn) {
    this.storage = storage; this.wall = wallFn; this.seq = 0; this.slot = 0;
    this.k = i => CONFIG.save.key + '.slot' + i; this.lastWrite = 0; this.dirty = false;
  }
  _read(i) {
    try {
      const raw = this.storage.get(this.k(i)); if (!raw) return null;
      const o = JSON.parse(raw); if (!o || !o.data || fnv(JSON.stringify(o.data)) !== o.sum) return null;
      return o;
    } catch (e) { return null; }
  }
  load() {
    const cands = [0, 1].map(i => ({ i, o: this._read(i) })).filter(c => c.o).sort((a, b) => b.o.seq - a.o.seq);
    for (const { i, o } of cands) {
      const d = migrate(o.data);
      if (valid(d)) { this.seq = o.seq; this.slot = i ^ 1; return d; }   // next write goes to the other slot
    }
    return null;
  }
  save(state) {
    const data = JSON.parse(JSON.stringify(state)); delete data.ent;   // entitlements come from the store, not the save
    const payload = JSON.stringify({ seq: ++this.seq, sum: fnv(JSON.stringify(data)), data });
    try { this.storage.set(this.k(this.slot), payload); this.slot ^= 1; this.lastWrite = this.wall(); this.dirty = false; return true; }
    catch (e) { this.seq--; return false; }
  }
  // throttled autosave after a meaningful action
  request(state) { this.dirty = true; if (this.wall() - this.lastWrite >= CONFIG.save.throttleMs) this.save(state); }
  tick(state) { if (this.dirty && this.wall() - this.lastWrite >= CONFIG.save.throttleMs) this.save(state); }
  reset() { this.storage.remove(this.k(0)); this.storage.remove(this.k(1)); this.seq = 0; this.slot = 0; }
}

export class Settings {
  constructor(storage) { this.storage = storage; this.key = CONFIG.save.key + '.settings'; this.v = { sound: true, haptics: true, debug: false, closeUp: true, volume: 0.8, ambient: true };
    try { const raw = storage.get(this.key); if (raw) Object.assign(this.v, JSON.parse(raw)); } catch (e) {} }
  set(k, val) { this.v[k] = val; try { this.storage.set(this.key, JSON.stringify(this.v)); } catch (e) {} }
}
