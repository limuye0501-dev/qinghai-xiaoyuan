// Yard decor (pure): buy a catalog item → place into its fixed slot (permanent, no sell-back).
import { CONFIG } from '../config.js';
import { hasFull } from './state.js';

export const DECOR = CONFIG.decor || [];
export const DECOR_BY_ID = Object.fromEntries(DECOR.map(d => [d.id, d]));

const fail = reason => ({ ok: false, reason });

export function ensureDecor(s) {
  if (!s.decor || typeof s.decor !== 'object') s.decor = { placed: {} };
  if (!s.decor.placed || typeof s.decor.placed !== 'object') s.decor.placed = {};
  return s.decor;
}

export const isPlaced = (s, id) => !!(s.decor && s.decor.placed && s.decor.placed[id]);
export const placedList = s => DECOR.filter(d => isPlaced(s, d.id));
export const placedCount = s => placedList(s).length;

// seasonal pieces (months: 0-based) are only in the shop in their months; once bought they stay
export const inSeason = (d, month = new Date().getMonth()) => !d.months || d.months.includes(month);
export function canBuy(s, id, opts = {}) {
  const d = DECOR_BY_ID[id];
  if (!d) return fail('invalid');
  if (isPlaced(s, id)) return fail('owned');
  if (d.reward) return fail('reward');                       // earned from the 收集册, never sold
  if (d.full && !hasFull(s)) return fail('full');
  if (!inSeason(d, opts.month)) return fail('season');
  if (s.coins < d.price) return fail('coins');
  return { ok: true, decor: d };
}

/** Spend coins and mark the fixed slot as placed. One-shot; no undo/sell-back. */
export function buyDecor(s, id, opts = {}) {
  const check = canBuy(s, id, opts);
  if (!check.ok) return check;
  const d = check.decor;
  ensureDecor(s);
  s.coins -= d.price;
  s.decor.placed[id] = true;
  s.stats.decorBought = (s.stats.decorBought || 0) + 1;
  return { ok: true, decor: d, price: d.price, fx: d.fx, fy: d.fy };
}

export const glowingDecor = s => placedList(s).filter(d => d.glow);
// shop listing: reward pieces only once earned; seasonal pieces only in season (or once owned)
export const shopList = (s, month = new Date().getMonth()) => DECOR.filter(d => isPlaced(s, d.id) || (!d.reward && inSeason(d, month)));
/** 收集册 reward: place a reward piece for free. */
export function grantDecor(s, id) { const d = DECOR_BY_ID[id]; if (!d || isPlaced(s, id)) return fail('owned'); ensureDecor(s); s.decor.placed[id] = true; return { ok: true, decor: d }; }
