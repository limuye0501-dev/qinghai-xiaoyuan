// Village order board (pure logic): daily chalkboard requests for pantry produce.
// Payout is a small tip over market sell (see CONFIG.orders) so the board is the nicer way to sell, without printing money.
import { CONFIG } from '../config.js';
import { CROP_BY_ID, CROPS, DISH_BY_ID, DISHES, FISH_BY_ID, itemDef, stockOf, hasFull } from './state.js';
import { grantDecor } from './decor.js';

const fail = reason => ({ ok: false, reason });
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const round5 = n => Math.round(n / 5) * 5;

export const dayKeyOf = wall => {
  const d = new Date(wall);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

export const marketValue = (itemId, qty) => {
  const c = itemDef(itemId); return c && c.sell != null ? c.sell * qty : 0;
};

// ~1.35× market, rounded to 5, with a small tip floor so tiny orders still feel worth walking over
export function orderPayout(cropId, qty) {
  const base = marketValue(cropId, qty);
  if (!base) return 0;
  // tip over market, then round to a friendly 5 so the board never shows awkward amounts like 61
  const tipped = base + Math.max(CONFIG.orders.tipFloor, Math.round(base * (CONFIG.orders.tipRate - 1)));
  return Math.max(base + CONFIG.orders.tipFloor, round5(Math.max(tipped, base * CONFIG.orders.tipRate)));
}

export function emptyOrders() {
  return { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 };
}

// Crops the player can grow without the full version, plus unlocked gated ones once bought.
export function availableCrops(s) {
  return CROPS.filter(c => !CONFIG.iap.gatedCrops.includes(c.id) || hasFull(s));
}

function pickQty(c, r) {
  // Prefer one harvest or a half-harvest; never more than two harvests' worth
  const one = c.yield, half = Math.max(1, Math.ceil(one / 2));
  const choices = [half, one, Math.min(one + half, one * 2)];
  return choices[Math.floor(r() * choices.length)];
}

function villager(r) {
  const P = CONFIG.orders.people;
  return P[Math.floor(r() * P.length)];
}
// dishes the player has actually cooked before: the board never asks for something they have never made
export const knownDishes = s => DISHES.filter(d => d.orderable !== false && s.stats && s.stats.dishesMade && s.stats.dishesMade[d.id] && (!d.full || hasFull(s)));

export function makeOrder(s, r = Math.random) {
  const dishChance = (CONFIG.cooking && CONFIG.cooking.dishChance) || 0.3;
  const dishes = knownDishes(s);
  // After the player has cooked a dish, the board may ask for it (qty 1). Only dishes they have made before.
  if (dishes.length && r() < dishChance) {
    const d = dishes[Math.floor(r() * dishes.length)], v = villager(r);
    return {
      id: 0,
      cropId: d.id,   // field name kept for save compat; value may be a dish id
      qty: 1,
      payout: orderPayout(d.id, 1),
      who: v.name,
      note: v.dishNotes[Math.floor(r() * v.dishNotes.length)], face: v.face,
      kind: 'dish',
    };
  }
  // IGS-3c: once you've landed a kind of fish, the village sometimes asks for it (fishing feeds the board, not only the market)
  const fishes = Object.keys((s.stats && s.stats.fishBest) || {}).filter(id => FISH_BY_ID[id] && FISH_BY_ID[id].sell);
  if (fishes.length && r() < (CONFIG.orders.fishChance || 0)) {
    const fid = fishes[Math.floor(r() * fishes.length)], v = villager(r), qty = r() < 0.3 ? 2 : 1, fn = v.fishNotes || v.notes;
    return { id: 0, cropId: fid, qty, payout: orderPayout(fid, qty), who: v.name, note: fn[Math.floor(r() * fn.length)], face: v.face, kind: 'fish' };
  }
  const pool = availableCrops(s);
  if (!pool.length) return null;
  const c = pool[Math.floor(r() * pool.length)];
  const qty = pickQty(c, r), v = villager(r);
  return {
    id: 0,
    cropId: c.id,
    qty,
    payout: orderPayout(c.id, qty),
    who: v.name,
    note: v.notes[Math.floor(r() * v.notes.length)], face: v.face,
    kind: 'crop',
  };
}

// Refresh when the calendar day changes, or when the board is empty on first launch / after a long away.
// Keeps undelivered same-day orders. Returns { refreshed, list }.
export function refreshOrders(s, wall, opts = {}) {
  const O = s.orders || (s.orders = emptyOrders());
  const key = dayKeyOf(wall);
  const away = opts.awayMs || 0;
  const force = !!opts.force;
  const empty = !O.list.length;
  const newDay = O.dayKey !== key;
  const longAway = away >= CONFIG.orders.refreshAwayMs;
  if (!force && !newDay && !empty && !(longAway && empty)) return { refreshed: false, list: O.list };
  if (newDay) { O.deliveredToday = 0; O.dayKey = key; }
  else if (!O.dayKey) O.dayKey = key;

  const r = opts.rand || Math.random;
  const want = CONFIG.orders.countMin + Math.floor(r() * (CONFIG.orders.countMax - CONFIG.orders.countMin + 1));
  // Prefer a tomato order early so the first harvest can feed the board
  const list = [];
  const used = new Set();
  for (let k = 0; k < want; k++) {
    let o = makeOrder(s, r);
    if (!o) break;
    // Avoid duplicate crop on the same board when possible
    let tries = 0;
    while (used.has(o.cropId) && tries++ < 6) o = makeOrder(s, r);
    if (!o || used.has(o.cropId)) continue;
    used.add(o.cropId);
    o.id = O.nextId++;
    list.push(o);
  }
  // First ever board: bias the first slip toward tomato×(yield) so the tutorial loop lands
  if (O.totalDelivered === 0 && list.length && CROP_BY_ID.tomato && (!CONFIG.iap.gatedCrops.includes('tomato') || hasFull(s))) {
    const t = list[0];
    t.cropId = 'tomato'; t.qty = CROP_BY_ID.tomato.yield; t.payout = orderPayout('tomato', t.qty); t.who = '邻居奶奶'; t.face = 'granny'; t.note = '给孙子做汤'; t.kind = 'crop';
  }
  O.list = list;
  return { refreshed: true, list: O.list };
}

export function canDeliver(s, orderId) {
  const O = s.orders; if (!O) return fail('none');
  const o = O.list.find(x => x.id === orderId); if (!o) return fail('missing');
  if (stockOf(s, o.cropId) < o.qty) return fail('stock');
  return { ok: true, order: o };
}

// Commit: take produce from pantry, pay coins. Presentation is the caller's job.
export function deliverOrder(s, orderId) {
  const check = canDeliver(s, orderId); if (!check.ok) return check;
  const o = check.order, O = s.orders;
  s.inventory[o.cropId] = stockOf(s, o.cropId) - o.qty;
  if (s.inventory[o.cropId] <= 0) delete s.inventory[o.cropId];
  let bonus = s.life && s.life.projects && s.life.projects.market ? Math.max(5, Math.round(o.payout * 0.1 / 5) * 5) : 0;   // IGS-3d 周末小集市
  if (festivalOn(s, O.dayKey)) bonus += Math.max(5, Math.round(o.payout * 0.3 / 5) * 5);                                  // IGS-4 晴海祭: +30% on festival Saturdays
  s.coins += o.payout + bonus;
  s.stats.coinsEarned = (s.stats.coinsEarned || 0) + o.payout + bonus;
  s.stats.ordersFilled = (s.stats.ordersFilled || 0) + 1;
  s.orders.list = s.orders.list.filter(x => x.id !== orderId);
  s.orders.deliveredToday = (s.orders.deliveredToday || 0) + 1;
  s.orders.totalDelivered = (s.orders.totalDelivered || 0) + 1;
  const friend = befriend(s, o.who);
  return { ok: true, order: o, coins: o.payout + bonus, bonus, remaining: s.orders.list.length, friend };
}
// IGS-3c friendship: every delivery to a villager counts; at CONFIG.orders.friendLevels they warm up (a heart) and send a gift
export const friendCount = (s, who) => ((s.life && s.life.friends) || {})[who] || 0;
// IGS-4: hearts 4-5 (家传菜 + the end of their story) are 完整版; without it the row stops at 3
export const maxHearts = s => (hasFull(s) ? CONFIG.orders.friendLevels.length : Math.min(3, CONFIG.orders.friendLevels.length));
export const friendHearts = (s, who) => { const n = friendCount(s, who); return Math.min(maxHearts(s), CONFIG.orders.friendLevels.filter(t => n >= t).length); };
// a 家传菜 is learned once its teacher reaches the 4th heart (derived, so old saves / a later purchase just work)
export const teacherOf = face => CONFIG.orders.people.find(p => p.face === face) || null;
export const heartsGot = (s, who) => { const H = s.life && s.life.hearts; return H && H[who] != null ? H[who] : Math.min(3, friendHearts(s, who)); };
export const dishLearned = (s, d) => !d.teach || (hasFull(s) && !!teacherOf(d.teach) && heartsGot(s, teacherOf(d.teach).name) >= 4);
function befriend(s, who) {
  const v = CONFIG.orders.people.find(p => p.name === who); if (!v) return null;
  const Lf = s.life || (s.life = {}), F = Lf.friends || (Lf.friends = {}), H = Lf.hearts || (Lf.hearts = {});
  const before = H[who] != null ? H[who] : Math.min(3, friendHearts(s, who));   // IGS-4: hearts actually awarded (old saves: ≤3 were)
  F[who] = (F[who] || 0) + 1; const lvl = friendHearts(s, who); if (lvl <= before) return null; H[who] = lvl;
  const k = lvl - 1, line = (v.friendLines || [])[k] || '谢谢你一直照顾我。';
  let coins = 0, decor = null, recipe = null;
  for (let j = before; j < lvl; j++) {       // a purchase can lift a capped friend by two hearts at once: every gift still arrives
    let c = CONFIG.orders.friendCoins[j] || 0;
    if (j === 2 && v.friendGift && grantDecor(s, v.friendGift).ok) { decor = v.friendGift; c = 0; }
    if (j === 3) { const d = DISHES.find(x => x.teach === v.face); if (d) recipe = d.id; }
    coins += c;
  }
  if (coins) { s.coins += coins; s.stats.coinsEarned = (s.stats.coinsEarned || 0) + coins; }
  return { lvl, who, face: v.face, line, coins, decor, recipe };
}

// IGS-4 晴海祭 (完整版 village wish): every Saturday once funded. dayKey 'YYYY-MM-DD' -> weekday (local calendar, same as dayKeyOf)
export const FESTIVAL_WEEKDAY = (CONFIG.festival && CONFIG.festival.weekday != null) ? CONFIG.festival.weekday : 6;
export function festivalOn(s, dayKey) {
  if (!dayKey || !hasFull(s) || !(s.life && s.life.projects && s.life.projects.festival)) return false;
  const [y, m, d] = dayKey.split('-').map(Number); return new Date(y, m - 1, d).getDay() === FESTIVAL_WEEKDAY;
}
// thank-you line for a delivered order (villager's own words; old saves' villagers fall back to a generic line)
export function thanksFor(o, r = Math.random) {
  const v = CONFIG.orders.people.find(p => p.name === o.who);
  return { who: o.who, face: (v && v.face) || o.face || null, line: v && v.thanks ? v.thanks[Math.floor(r() * v.thanks.length)] : '谢谢你！' };
}
export const faceOf = o => { const v = CONFIG.orders.people.find(p => p.name === o.who); return (v && v.face) || o.face || null; };

export const openOrderCount = s => (s.orders && s.orders.list ? s.orders.list.length : 0);
export const readyOrderCount = s => (s.orders && s.orders.list ? s.orders.list.filter(o => stockOf(s, o.cropId) >= o.qty).length : 0);
