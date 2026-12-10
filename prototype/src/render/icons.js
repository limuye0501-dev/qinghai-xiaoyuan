// One place that knows how to draw any item: crop produce, fish, dishes and decor all come from painted sprite sheets.
import { ATLAS } from '../game/atlas.js';
import { ATLAS_R11 } from '../game/atlas_r11.js';
import { ATLAS_R12 } from '../game/atlas_r12.js';
import { ATLAS_R13 } from '../game/atlas_r13.js';
import { ATLAS_IGS4 } from '../game/atlas_igs4.js';

// r13 crops live in their own sheets; register them with the main atlas so every crop loop/lookup sees them
Object.assign(ATLAS.crops, ATLAS_R13.crops);

const SHEETS = [['fish', 'fishS'], ['dishes', 'dishS'], ['decor', 'decorS']];
export function iconFor(g, id) {
  const p = ATLAS.field.produce.frames[id]; if (p) return { img: g.img.produce, fr: p };
  for (const [k, ik] of SHEETS) { const A = ATLAS_R11[k], i = A.ids.indexOf(id); if (i >= 0 && g.img[ik]) return { img: g.img[ik], fr: A.frames[i] }; }
  { const A = ATLAS_R12.fullItems, i = A.ids.indexOf(id); if (i >= 0 && g.img.fullS) return { img: g.img.fullS, fr: A.frames[i] }; }   // r12 完整版 dishes + decor
  for (const [k, ik] of [['items', 'r13i'], ['full', 'r13f']]) { const A = ATLAS_R13[k], i = A.ids.indexOf(id); if (i >= 0 && g.img[ik]) return { img: g.img[ik], fr: A.frames[i] }; }   // r13 produce/fish/finds, dishes/decor
  for (const [k, ik] of [['items', 'igs4i'], ['dishes', 'igs4d']]) { const A = ATLAS_IGS4[k], i = A.ids.indexOf(id); if (i >= 0 && g.img[ik]) return { img: g.img[ik], fr: A.frames[i] }; }   // IGS-4 late fish/finds, dishes + float lamp
  return null;
}
// centered in a box (largest side = box); returns false when there is no sprite
export function drawIcon(g, ctx, id, cx, cy, box, alpha = 1) {
  const ic = iconFor(g, id); if (!ic) return false;
  const fr = ic.fr, s = Math.min(box / fr.w, box / fr.h);
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.drawImage(ic.img, fr.x, fr.y, fr.w, fr.h, cx - fr.w * s / 2, cy - fr.h * s / 2, fr.w * s, fr.h * s);
  ctx.restore(); return true;
}
// a sprite from one of the r13 extra sheets (villager faces, cooking pieces)
export function r13Sprite(g, sheet, id) { const A = ATLAS_R13[sheet], ik = { villagers: 'r13v', pieces: 'r13p', butterflies: 'r13b' }[sheet], i = A ? A.ids.indexOf(id) : -1; return i >= 0 && g.img[ik] ? { img: g.img[ik], fr: A.frames[i] } : null; }
export function iconScale(ic, box) { return Math.min(box / ic.fr.w, box / ic.fr.h); }
