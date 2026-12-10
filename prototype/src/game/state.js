// Pure game logic. No DOM, no platform calls, no rendering. Time is always passed in.
import { CONFIG } from '../config.js';

export const SAVE_VERSION = 8;   // v6: yard decor (placed props, stats.decorBought); v7: stats.dishesMade (orders only ask for dishes you know); v8: life (beach finds, cat gifts, book rewards) + stats.found
export const CROPS = CONFIG.crops;
export const CROP_BY_ID = Object.fromEntries(CROPS.map(c => [c.id, c]));
export const FISH = CONFIG.fish || [];
export const FISH_BY_ID = Object.fromEntries(FISH.map(f => [f.id, f]));
export const DISHES = CONFIG.dishes || [];
export const DISH_BY_ID = Object.fromEntries(DISHES.map(d => [d.id, d]));
export const PLOT_COUNT = CONFIG.plots.rows.reduce((a, b) => a + b, 0);
export const FINDS = CONFIG.finds || [];
export const FIND_BY_ID = Object.fromEntries(FINDS.map(f => [f.id, f]));
export const itemDef = id => CROP_BY_ID[id] || FISH_BY_ID[id] || DISH_BY_ID[id] || FIND_BY_ID[id] || null;
export const isFind = id => !!FIND_BY_ID[id];
export const isFish = id => !!FISH_BY_ID[id];
export const isCrop = id => !!CROP_BY_ID[id];
export const isDish = id => !!DISH_BY_ID[id];

export const growMs = cropId => (CROP_BY_ID[cropId].growSec * 1000) / CONFIG.growth.timeScale;
// the very first crop of a new garden ripens quickly (first loop within a few minutes, without feeling rushed)
export const plotGrowMs = (p, mul = 1) => { const g = growMs(p.crop); const base = p.quick ? Math.min(g, (CONFIG.growth.firstSec || 45) * 1000 / CONFIG.growth.timeScale) : g; return base / Math.max(0.5, mul); };  // mul<1 (snow) stretches grow time

export function newState(wall) {
  const plots = [];
  for (let i = 0; i < PLOT_COUNT; i++) plots.push({ unlocked: CONFIG.plots.initialUnlocked.includes(i), crop: null, plantedAt: 0, wateredAt: 0 });
  return {
    v: SAVE_VERSION, coins: CONFIG.economy.startCoins, plots, inventory: {},
    stats: { planted: 0, harvested: 0, coinsEarned: 0, sold: 0, ordersFilled: 0, caught: 0, cooked: 0, decorBought: 0, dishesMade: {}, cropsGot: {}, fishBest: {}, found: {} },
    skewMs: 0,            // debug fast-forward, added to game time
    lastSeen: wall,       // highest wall clock seen (anti clock-rollback)
    createdAt: wall, tutorial: { planted: false, harvested: false },
    hero: null,           // 'girl' | 'boy' | null (null = show character select)
    orders: { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 },
    decor: { placed: {} },
    life: newLife(),
  };
}

// r13: small daily life — beach finds by the pier, the cat's presents, 收集册 rewards already claimed
export const newLife = () => ({ beachDay: null, beachTaken: [], catGiftAt: 0, catGifts: 0, bookClaimed: [], mailDay: null, friends: {}, projects: {} });

// Game time never runs backwards even if the device clock is set back.
export const gameNow = (s, wall) => Math.max(wall, s.lastSeen) + s.skewMs;
export function touch(s, wall) { if (wall > s.lastSeen) s.lastSeen = wall; }

export function plotStatus(s, i, now, growthMul = 1) {
  const p = s.plots[i];
  if (!p || !p.unlocked) return { kind: 'locked', stage: -1, progress: 0, remainingMs: 0 };
  if (!p.crop) return { kind: 'empty', stage: -1, progress: 0, remainingMs: 0 };
  if (!p.wateredAt) return { kind: 'thirsty', stage: 0, progress: 0, remainingMs: plotGrowMs(p, growthMul) };
  const total = plotGrowMs(p, growthMul);
  const progress = Math.min(1, Math.max(0, (now - p.wateredAt) / total));
  if (progress >= 1) return { kind: 'ripe', stage: 3, progress: 1, remainingMs: 0 };
  const [e1, e2] = CONFIG.growth.stageEdges;
  return { kind: 'growing', stage: progress < e1 ? 0 : progress < e2 ? 1 : 2, progress, remainingMs: total * (1 - progress) };
}

export const unlockedCount = s => s.plots.filter(p => p.unlocked).length;
const plotCost = k => Math.round((CONFIG.economy.unlockBase * Math.pow(CONFIG.economy.unlockGrowth, Math.max(0, k))) / 10) * 10;
// IGS-3b: the field grows a whole ROW at a time (Andrew: one big continuous field, like QQ农场), so the dug earth is always one
// full-width patch - never a step carved out of a rectangle. A row costs what its plots cost one by one (economy unchanged).
export function plotsInRow(r) { const rows = CONFIG.plots.rows; let k = 0; for (let j = 0; j < r; j++) k += rows[j]; return [...Array(rows[r] || 0).keys()].map(c => k + c); }
export function rowOfPlot(i) { const rows = CONFIG.plots.rows; let k = 0; for (let r = 0; r < rows.length; r++) { if (i < k + rows[r]) return r; k += rows[r]; } return -1; }
export function nextUnlockRow(s) {
  const ord = CONFIG.plots.unlockOrder || []; let i = -1;
  for (const j of ord) if (s.plots[j] && !s.plots[j].unlocked) { i = j; break; }
  if (i < 0) i = s.plots.findIndex(p => !p.unlocked);
  return i < 0 ? [] : plotsInRow(rowOfPlot(i)).filter(j => s.plots[j] && !s.plots[j].unlocked);
}
export function nextUnlockCost(s) {
  const bought = unlockedCount(s) - CONFIG.plots.initialUnlocked.length, n = Math.max(1, nextUnlockRow(s).length);
  let c = 0; for (let j = 0; j < n; j++) c += plotCost(bought + j); return c;
}

const fail = reason => ({ ok: false, reason });

// Entitlements are NOT save data (re-derived from the store on launch): s.ent is transient.
export const hasFull = s => !!(s.ent && s.ent.full);
export const cropGated = (s, id) => CONFIG.iap.gatedCrops.includes(id) && !hasFull(s);
export const plotGated = (s, i) => CONFIG.iap.gatedPlots.includes(i) && !hasFull(s) && !s.plots[i].unlocked;

export function plant(s, i, cropId, now) {
  const p = s.plots[i]; const c = CROP_BY_ID[cropId];
  if (!p || !p.unlocked || p.crop || !c) return fail('invalid');
  if (cropGated(s, cropId)) return fail('gated');
  if (s.coins < c.seedCost) return fail('coins');
  s.coins -= c.seedCost; p.crop = cropId; p.plantedAt = now; p.wateredAt = 0; p.quick = s.stats.planted === 0 && !s.stats.harvested;
  s.stats.planted++; s.tutorial.planted = true;
  return { ok: true, cost: c.seedCost };
}
export function water(s, i, now) {
  const p = s.plots[i];
  if (!p || !p.crop || p.wateredAt) return fail('invalid');
  p.wateredAt = now; return { ok: true };
}
export const thirstyPlots = (s, now) => s.plots.map((_, i) => i).filter(i => plotStatus(s, i, now).kind === 'thirsty');
// Harvest gives produce only (counted in the pantry). Coins come from sell().
export function harvest(s, i, now) {
  if (plotStatus(s, i, now).kind !== 'ripe') return fail('notRipe');
  const p = s.plots[i]; const c = CROP_BY_ID[p.crop];
  s.inventory[c.id] = (s.inventory[c.id] || 0) + c.yield;
  s.stats.harvested++; s.tutorial.harvested = true;
  const got = s.stats.cropsGot || (s.stats.cropsGot = {}); got[c.id] = (got[c.id] || 0) + 1;   // r12b: 收集册 (lazy field, no save bump)
  p.crop = null; p.plantedAt = 0; p.wateredAt = 0; p.quick = false;
  return { ok: true, cropId: c.id, items: c.yield, total: s.inventory[c.id] };
}
export const stockOf = (s, cropId) => Math.max(0, Math.floor(s.inventory[cropId] || 0));
// Interim sell action (until the shop exists). qty: a positive integer or 'all'.
export function sell(s, itemId, qty = 1) {
  const c = itemDef(itemId); if (!c || c.sell == null) return fail('invalid');
  const have = stockOf(s, itemId); const n = qty === 'all' ? have : Math.min(have, Math.floor(qty));
  if (!(n > 0)) return fail('empty');
  const coins = n * c.sell; s.inventory[itemId] = have - n; if (s.inventory[itemId] <= 0) delete s.inventory[itemId];
  s.coins += coins; s.stats.coinsEarned += coins; s.stats.sold = (s.stats.sold || 0) + n;
  return { ok: true, cropId: itemId, itemId, qty: n, coins };
}
export const sellValue = (s, itemId) => { const c = itemDef(itemId); return stockOf(s, itemId) * (c && c.sell != null ? c.sell : 0); };
// the plot that wears the price tag for the next row (its middle); -1 when the field is complete
export function nextUnlockPlot(s) { const row = nextUnlockRow(s); return row.length ? row[(row.length - 1) >> 1] : -1; }
export function unlockPlot(s, i) {
  const p = s.plots[i]; if (!p || p.unlocked) return fail('invalid');
  if (plotGated(s, i)) return fail('gated');
  const row = nextUnlockRow(s); if (!row.includes(i)) return fail('order');
  const cost = nextUnlockCost(s);
  if (s.coins < cost) return fail('coins');
  s.coins -= cost; for (const j of row) s.plots[j].unlocked = true; return { ok: true, cost, plots: row };
}
export function fastForward(s, ms) { s.skewMs += ms; }
export function setHero(s, id) { if (!CONFIG.heroes.some(h => h.id === id)) return fail('invalid'); s.hero = id; return { ok: true }; }

// Called on load and on onShow. Returns what happened while away.
export function resume(s, wall) {
  const prevNow = s.lastSeen + s.skewMs;
  const away = wall - s.lastSeen;
  if (away > CONFIG.growth.offlineMaxMs) s.skewMs -= away - CONFIG.growth.offlineMaxMs;   // clamp absurd clock jumps
  touch(s, wall);
  const now = gameNow(s, wall);
  const ripened = [];
  s.plots.forEach((p, i) => {
    if (!p.unlocked || !p.crop || !p.wateredAt) return;
    const ripeAt = p.wateredAt + plotGrowMs(p);
    if (ripeAt > prevNow && ripeAt <= now) ripened.push(p.crop);
  });
  return { awayMs: Math.max(0, away), ripened };
}

export const inventoryTotal = s => Object.values(s.inventory).reduce((a, b) => a + b, 0);

export function formatDuration(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(t / 60), sec = t % 60;
  return m + ':' + String(sec).padStart(2, '0');
}
export function formatCoins(n) {
  n = Math.max(0, Math.floor(n) || 0);
  return n < 100000 ? String(n) : n < 1e8 ? (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万' : (n / 1e8).toFixed(1) + '亿';
}
