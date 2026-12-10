// Stove cooking (pure): pick recipe → spend pantry → chop / stir / plate → dish item.
// No stamina, no long real-time wait — the three beats are juicy presentation.
import { CONFIG } from '../config.js';
import { stockOf, itemDef, hasFull } from './state.js';
import { dishLearned } from './orders.js';

export const DISHES = CONFIG.dishes || [];
export const DISH_BY_ID = Object.fromEntries(DISHES.map(d => [d.id, d]));
export const COOK_STEPS = (CONFIG.cooking && CONFIG.cooking.steps) || [
  { id: 'chop', label: '切菜', cta: '切好了', sec: 0.95 },
  { id: 'stir', label: '翻炒', cta: '炒香了', sec: 1.15 },
  { id: 'plate', label: '装盘', cta: '出锅啦', sec: 0.85 },
];

// IGS-3j: how a dish is made decides the vessel on the stove + the beat names (soup in a skillet / a slush '翻炒' defied common sense)
export function cookMethod(d) {
  if (!d) return 'stir';
  if (d.vessel === 'glass') return 'ice';
  if (/soup|stew|braise|roll/.test(d.id)) return 'stew';
  if (d.vessel === 'board' || /grill|skewer|fry/.test(d.id)) return 'grill';
  return 'stir';
}
const METHOD_BEATS = {
  stir:  [['切菜', '切好了'], ['翻炒', '炒香了'], ['装盘', '出锅啦']],
  grill: [['切菜', '切好了'], ['煎烤', '烤香了'], ['装盘', '出锅啦']],
  stew:  [['切菜', '切好了'], ['炖煮', '炖好了'], ['盛汤', '盛出来']],
  ice:   [['切块', '切好了'], ['拌冰', '拌匀了'], ['装杯', '倒进杯']],
};
export function methodBeats(d) { return METHOD_BEATS[cookMethod(d)]; }
const fail = reason => ({ ok: false, reason });
const round5 = n => Math.round(n / 5) * 5;

export function ingredientValue(ingredients) {
  let v = 0;
  for (const [id, n] of Object.entries(ingredients || {})) {
    const d = itemDef(id); if (d && d.sell != null) v += d.sell * n;
  }
  return v;
}

// Balance check helper (sell should land ~1.4–1.8× ingredients)
export function suggestedSell(ingredients) {
  return round5(ingredientValue(ingredients) * 1.55 + 8);
}

export function canCook(s, recipeId) {
  const d = DISH_BY_ID[recipeId]; if (!d) return fail('invalid');
  if (d.full && !hasFull(s)) return fail('full');
  if (!dishLearned(s, d)) return fail('learn');     // IGS-4 家传菜: taught at the 4th heart
  for (const [id, n] of Object.entries(d.ingredients)) {
    if (stockOf(s, id) < n) return fail('stock');
  }
  return { ok: true, dish: d };
}

export function spendIngredients(s, recipeId) {
  const check = canCook(s, recipeId); if (!check.ok) return check;
  const d = check.dish;
  for (const [id, n] of Object.entries(d.ingredients)) {
    s.inventory[id] = stockOf(s, id) - n;
    if (s.inventory[id] <= 0) delete s.inventory[id];
  }
  return { ok: true, dish: d };
}

export function addDish(s, dishId, n = 1) {
  const d = DISH_BY_ID[dishId]; if (!d) return fail('invalid');
  const qty = Math.max(1, Math.floor(n));
  s.inventory[dishId] = (s.inventory[dishId] || 0) + qty;
  s.stats.cooked = (s.stats.cooked || 0) + qty;
  (s.stats.dishesMade || (s.stats.dishesMade = {}))[dishId] = true;
  return { ok: true, dishId, items: qty, total: s.inventory[dishId], sell: d.sell, name: d.name };
}

export class CookSession {
  constructor() { this.reset(); }
  reset() {
    this.active = false;
    this.recipeId = null;
    this.step = 0;          // 0 chop, 1 stir, 2 plate
    this.t = 0;
    this.dur = 1;
    this.done = false;      // finished plating, dish granted
    this.waitingTap = false; // beat finished, waiting for CTA
    this.granted = false;
  }
  get stepDef() { return COOK_STEPS[this.step] || COOK_STEPS[0]; }
  get progress() { return this.waitingTap ? 1 : Math.min(1, this.t / Math.max(0.01, this.dur)); }
  get beat() { const b = methodBeats(DISH_BY_ID[this.recipeId]); return b && b[this.step] ? b[this.step] : [this.stepDef.label, this.stepDef.cta]; }
  get label() { return this.beat[0]; }
  get cta() { return this.waitingTap || this.progress >= ((CONFIG.cooking && CONFIG.cooking.earlyTapAt) || 0.42) ? this.beat[1] : '…'; }
  get canAdvance() {
    if (!this.active || this.done) return false;
    const early = (CONFIG.cooking && CONFIG.cooking.earlyTapAt) || 0.42;
    return this.waitingTap || this.progress >= early;
  }

  start(recipeId, motion = 1) {
    if (this.active) return fail('busy');
    if (!DISH_BY_ID[recipeId]) return fail('invalid');
    this.active = true; this.recipeId = recipeId; this.step = 0; this.done = false; this.granted = false;
    this._beginStep(motion);
    return { ok: true, recipeId, step: this.step };
  }

  _beginStep(motion = 1) {
    const def = this.stepDef;
    const rm = (CONFIG.cooking && CONFIG.cooking.rmScale) || 0.45;
    this.dur = def.sec * (motion < 1 ? rm : 1);
    this.t = 0; this.waitingTap = false;
  }

  // every frame while cooking
  update(dt) {
    if (!this.active || this.done) return {};
    const ev = {};
    if (!this.waitingTap) {
      this.t += dt;
      if (this.t >= this.dur) { this.t = this.dur; this.waitingTap = true; ev.beatReady = true; }
    }
    return ev;
  }

  // player taps the step CTA
  advance(motion = 1) {
    if (!this.active || this.done) return fail('idle');
    if (!this.canAdvance) return fail('early');
    const finishedStep = this.step;
    if (this.step >= COOK_STEPS.length - 1) {
      this.done = true; this.waitingTap = false; this.active = true;
      return { ok: true, finished: true, step: finishedStep, recipeId: this.recipeId };
    }
    this.step++; this._beginStep(motion);
    return { ok: true, finished: false, step: finishedStep, next: this.step };
  }

  cancel() { this.reset(); return { ok: true }; }
}

export const orderableDishes = () => DISHES.filter(d => d.orderable !== false);
