// Farming animation timelines: PURE functions of time (no canvas, no DOM). The renderer samples them every frame and the
// game schedules sound / particle events at the times listed in BEATS. A SpriteKit port maps each pose to SKAction
// keyframes (see PORTING-iOS.md, "Farming beats"). Times are seconds from the moment the player's action is committed.
import { ease, clamp } from '../render/tween.js';

export const BEATS = {
  sow: {
    digA: 0.06, digB: 0.32,                    // the hole opens
    seedDepart: [0.0, 0.09, 0.18], seedFlight: 0.42,   // three seeds arc from the hero's hand into the hole
    patA: 0.66, patB: 0.94,                    // soil is patted closed
    sprout: 0.9,                               // the seedling pops out (logic is already committed at t=0)
    settle: 2.4,                               // damp patch has faded: sowing state cleared
  },
  harvest: {
    anticipate: 0.22, pull: 0.16, pop: 0.38,   // squash -> stretch -> pop out (produce flies at `pop`)
    craterEnd: 0.95,
  },
  stage: { dur: 0.8 },                         // growth stage morph
  water: { settleDry: 70 },                    // seconds for wet soil to dry back to its damp resting tone
};
export const seedArrive = k => BEATS.sow.seedDepart[k] + BEATS.sow.seedFlight;

const sm = (a, b, t) => ease.outCubic(clamp((t - a) / (b - a)));

// ---- plot: sowing --------------------------------------------------------------------------------
export function sowPose(t) {
  const B = BEATS.sow;
  const dig = sm(B.digA, B.digB, t), close = sm(B.patA, B.patB, t), k = clamp((t - B.patA) / (B.patB - B.patA));
  let seeds = 0; for (let i = 0; i < 3; i++) if (t >= seedArrive(i)) seeds++;
  return {
    hole: dig * (1 - close),                              // 0..1 size of the dug hole
    seeds: close > 0.6 ? 0 : seeds,                       // seeds lying in the hole
    squash: Math.sin(k * Math.PI) * (1 - 0.35 * k),       // the pat: mound squashes down then rebounds
    mound: close,                                         // freshly heaped soil
    patch: close * (1 - clamp((t - B.patB) / (B.settle - B.patB))),   // darker damp patch that fades
    sprouted: t >= B.sprout, done: t >= B.settle,
  };
}

// ---- plot: harvest (the plant is pulled out of the ground) -----------------------------------------
export function harvestPose(t) {
  const B = BEATS.harvest, ant = sm(0, B.anticipate, t), pull = sm(B.anticipate, B.anticipate + B.pull, t);
  const popped = t >= B.pop;
  const sy = 1 - 0.09 * ant + 0.24 * pull, sx = 1 + 0.05 * ant - 0.12 * pull;
  const rustle = t > B.anticipate * 0.7 && t < B.pop ? Math.sin(t * 70) * 0.06 * clamp((B.pop - t) / 0.18 + 0.4) : 0;
  const crater = popped ? 1 - sm(B.pop, B.craterEnd, t) : sm(B.anticipate, B.pop, t);
  return { sx, sy, lift: 30 * pull, shake: rustle, popped, crater: crater * (popped ? 1 : 0.7), done: t >= B.craterEnd };
}

// ---- plot: growth stage morph + idle wind ---------------------------------------------------------
export function stageMorph(t) {      // t in seconds since the stage changed
  const k = clamp(t / BEATS.stage.dur), e = ease.backOut(clamp(k * 1.25), 2.0);
  return { oldAlpha: 1 - clamp(k * 2.4), oldScale: 1 + 0.07 * k, sx: 0.8 + 0.2 * e + 0.03 * Math.sin(k * 9) * (1 - k), sy: 0.5 + 0.5 * e, alpha: clamp(k * 4), done: k >= 1 };
}
export function sproutPop(t, dur = 0.6) {
  const k = clamp(t / dur), e = ease.backOut(k, 2.1);
  return { sx: 0.45 + 0.55 * e, sy: 0.12 + 0.88 * e, alpha: clamp(k * 6), done: k >= 1 };
}
// gentle breeze: per-plot phase + a gust that travels left -> right across the field
export function wind(t, x, phase) {
  const g = Math.max(0, Math.sin(t * 0.55 - x * 0.007)); return Math.sin(t * 1.4 + phase * 3) * 0.018 + g * g * g * 0.03 * Math.sin(t * 3.1 + phase);
}

// ---- hero ------------------------------------------------------------------------------------------
// returns { lean (rad, toward the field), sx, sy, lift }. dur is only used by 'water' (variable length).
export function heroPose(kind, t, dur = 1) {
  const env = (a, b, c, d) => sm(a, b, t) * (1 - sm(c, d, t));
  if (kind === 'sow') {
    const e = env(0, 0.14, 1.0, 1.3), bob = 0.6 + 0.4 * Math.sin(t * 15);
    return { lean: 0.02 * e, sx: 1, sy: 1 - 0.015 * e * bob, lift: 0 };
  }
  if (kind === 'water') {
    const e = env(0, 0.18, Math.max(0.3, dur - 0.3), dur), tilt = Math.sin(t * 7) * 0.012 * e;
    return { lean: 0.02 * e + tilt, sx: 1, sy: 1, lift: 0 };
  }
  if (kind === 'harvest') {
    const B = BEATS.harvest, crouch = sm(0, B.anticipate, t) * (1 - sm(B.anticipate, B.anticipate + B.pull, t));
    const reach = sm(B.anticipate, B.anticipate + B.pull, t) * (1 - sm(B.pop, B.pop + 0.3, t));
    const hop = t > B.pop ? Math.sin(clamp((t - B.pop) / 0.4) * Math.PI) * 14 : 0;
    return { lean: 0, sx: 1, sy: 1, lift: hop };
  }
  return { lean: 0, sx: 1, sy: 1, lift: 0 };
}
export const HERO_DUR = { sow: 1.4, harvest: 0.85 };

// reduced motion: keep position changes and fades, drop squash / sway / lean amplitude
export function damp(p, m) {
  if (m >= 1) return p; const o = { ...p };
  for (const k of ['sx', 'sy']) if (k in o) o[k] = 1 + (o[k] - 1) * m;
  for (const k of ['lean', 'lift', 'shake']) if (k in o) o[k] *= m;
  return o;
}
