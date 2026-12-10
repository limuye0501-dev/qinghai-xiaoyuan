// World drawing (background, beds, crops, characters). Reads g (Game) but owns no game rules.
import { ATLAS_R11 } from '../game/atlas_r11.js';
import { ATLAS_R12 } from '../game/atlas_r12.js';
import { CONFIG } from '../config.js';
import { ATLAS } from '../game/atlas.js';
import { CROP_BY_ID, plotStatus, plotGated, nextUnlockCost, nextUnlockPlot } from '../game/state.js';
import { ease, clamp } from './tween.js';
import { BEATS, sowPose, harvestPose, stageMorph, sproutPop, wind, heroPose, damp } from '../game/beats.js';
import { diamondPath, lock, drop, rr, text, coin, tabularWidth, quadPath } from './draw.js';
import { DAYCYCLE as CONFIG_DAY } from '../game/daycycle.js';
import { DECOR, isPlaced, glowingDecor } from '../game/decor.js';
import { FISH_BY_ID } from '../game/fishing.js';
import { drawIcon, iconFor, r13Sprite } from './icons.js';
import { stockOf } from '../game/state.js';

const C = CONFIG.colors;

export function drawFrame(ctx, img, fr, x, y, sx = 1, sy = sx, alpha = 1) {
  if (alpha < 1) ctx.globalAlpha = alpha;
  ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
  ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h);
  ctx.restore(); ctx.globalAlpha = 1;
}

export function cropScale(cropId) { return CROP_BY_ID[cropId].scale * CONFIG.plots.cropMul; }

// ---------------------------------------------------------------------------------------------- background
// Layering (back to front): painted bg -> field (world, scrolls) -> FOREGROUND (the same painting with the lawn
// punched out: hedge, trees, well, shed, path, flowers) -> crops -> characters. So the field passes behind scenery.
// snow days swap in a painted winter version of the same painting (same layout), so the whole yard is under snow
const isSnow = g => !!(g.weather && g.weather.kind === 'snow' && g.img.bgSnow);
export const bgImg = g => isSnow(g) ? g.img.bgSnow : g.img.bg;
export function drawBackground(g, ctx) {
  const bx = g.L.lawn.box; ctx.drawImage(bgImg(g), bx.x, bx.y, bx.w, bx.h);
}
export function drawForeground(g, ctx, t) {
  const L = g.L, key = [L.W | 0, L.H | 0, L.dpr, L.scale.toFixed(3), isSnow(g) ? 's' : 'g'].join('/');
  if (!g.fg || g.fg.key !== key) {
    const px = L.scale * L.dpr, w = Math.round(L.W * px), h = Math.round(L.H * px);
    const c = g.p.makeCanvas(w, h), x = c.getContext('2d');
    x.setTransform(px, 0, 0, px, 0, 0); drawBackground(g, x);
    // punch the lawn out with a soft edge (shadow trick: portable, no ctx.filter needed)
    const OFF = 6000; x.save(); x.globalCompositeOperation = 'destination-out'; x.shadowColor = '#000'; x.shadowBlur = 9 * px; x.shadowOffsetX = -OFF * px; x.fillStyle = '#000';
    x.beginPath(); L.lawn.poly.forEach(([lx, ly], n) => n ? x.lineTo(lx + OFF, ly) : x.moveTo(lx + OFF, ly)); x.closePath(); x.fill(); x.restore();
    g.fg = { key, canvas: c };
  }
  ctx.drawImage(g.fg.canvas, 0, 0, L.W, L.H);
  // harbour glints (the sea is part of the foreground now)
  const bx = L.lawn.box, s = CONFIG.bg.sea, x0 = bx.x + s[0] * bx.w, x1 = bx.x + s[2] * bx.w, y0 = bx.y + s[1] * bx.h, y1 = bx.y + s[3] * bx.h;
  for (let i = 0; i < 10; i++) {
    const ph = i * 1.7, a = Math.max(0, Math.sin(t * 1.3 + ph)); if (a < 0.3) continue;
    const x = x0 + (x1 - x0) * ((i * 0.37) % 1), y = y0 + (y1 - y0) * ((i * 0.53) % 1);
    ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 7 * a, y, 14 * a, 2); ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------------------------- the field
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lerpv = (a, b, t) => a + (b - a) * t;
function outlinePath(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); }
function fillTex(ctx, img, tile, rot = 0, ox = 0, oy = 0) {
  const s = tile / img.width; ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = ctx.createPattern(img, 'repeat'); ctx.fillRect(-4000, -4000, 8000, 12000); ctx.restore();
}
const SOIL_TILE = 380, SOIL_ROT = 0.0;
// the section of the field that belongs to cell (r, c): runs ridge-centre to ridge-centre; edge cells reach the outline
function territory(ctx, F, r, c) {
  const last = F.nRows - 1, nC = F.nCols;
  const y0 = r === 0 ? -120 : F.rowTop[r], y1 = r === last ? F.bot + 120 : F.rowBot[r];
  const xAt = (y, cc) => cc <= 0 ? F.Lx(y) - 120 : cc >= nC ? F.Rx(y) + 120 : lerpv(F.innerX(y, -1), F.innerX(y, 1), cc / nC);
  ctx.beginPath(); ctx.moveTo(xAt(y0, c), y0); ctx.lineTo(xAt(y0, c + 1), y0); ctx.lineTo(xAt(y1, c + 1), y1); ctx.lineTo(xAt(y1, c), y1); ctx.closePath();
}
// Soft raised earth ridge (田埂): a wobbly centre line with varying width, a shadow, a lit slope, a crest highlight,
// crumbs of soil along its edges. Light comes from the upper left.
function ridgeBand(ctx, pts, wAt, seed, tufts) {
  const rnd = rng(seed), n = pts.length, ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  const L = [], R = [], Cc = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len; if (nx + ny > 0) { nx = -nx; ny = -ny; }      // normal pointing to the light (up/left)
    const s = i * 0.55, wob = 0.8 * Math.sin(s + ph[0]) + 0.6 * Math.sin(s * 2.3 + ph[1]);
    const u = i / (n - 1), endK = 0.22 + 0.78 * Math.min(1, u / 0.16, (1 - u) / 0.16);                 // ridge ends melt into the soil
    const w = wAt(pts[i], u) * endK * (1 + 0.16 * Math.sin(s * 1.3 + ph[2]) + 0.1 * Math.sin(s * 3.1));
    const cx = pts[i].x + nx * wob * 2.2, cy = pts[i].y + ny * wob * 2.2;
    Cc.push({ x: cx, y: cy, nx, ny, w });
  }
  const poly = (o0, o1, fill, dx = 0, dy = 0) => {
    ctx.beginPath();
    Cc.forEach((c, i) => { const f = o0 * c.w / 2; i ? ctx.lineTo(c.x + c.nx * f + dx, c.y + c.ny * f + dy) : ctx.moveTo(c.x + c.nx * f + dx, c.y + c.ny * f + dy); });
    for (let i = n - 1; i >= 0; i--) { const c = Cc[i], f = o1 * c.w / 2; ctx.lineTo(c.x + c.nx * f + dx, c.y + c.ny * f + dy); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  ctx.lineJoin = 'round';
  poly(1.55, -1.55, 'rgba(34,18,8,0.26)', 3, 5);         // cast shadow on the furrows
  poly(1.18, -1.18, 'rgba(60,36,18,0.55)');                // dark outer skirt
  poly(1.0, -1.0, '#9a6b3e');                              // packed earth
  poly(1.0, -0.1, '#ad7c48');                              // sunlit slope (light side)
  poly(0.55, -0.05, 'rgba(238,204,152,0.36)');             // crest highlight
  poly(-0.1, -0.9, 'rgba(70,42,20,0.35)');                 // shaded slope
  // crumbs + pebbles along the edges
  for (let i = 0; i < n; i++) {
    const c = Cc[i]; if (rnd() < 0.55) continue;
    const side = rnd() < 0.5 ? -1 : 1, f = side * (0.7 + rnd() * 0.5) * c.w / 2, r = 1.8 + rnd() * 3.2;
    ctx.fillStyle = side < 0 ? 'rgba(210,172,120,0.75)' : 'rgba(58,34,16,0.7)';
    ctx.beginPath(); ctx.ellipse(c.x + c.nx * f, c.y + c.ny * f, r * 1.3, r, 0, 0, 7); ctx.fill();
  }
  if (tufts) tufts.push(...Cc);
  return Cc;
}
// horizontal / vertical extent of the (wobbly) outline polygon at a given y / x
function span(pts, v, vertical) {
  let lo = Infinity, hi = -Infinity; const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], a0 = vertical ? a.x : a.y, b0 = vertical ? b.x : b.y;
    if ((a0 - v) * (b0 - v) > 0 || a0 === b0) continue;
    const k = (v - a0) / (b0 - a0), c = vertical ? lerpv(a.y, b.y, k) : lerpv(a.x, b.x, k); lo = Math.min(lo, c); hi = Math.max(hi, c);
  }
  return [lo, hi];
}
function drawRidges(g, ctx, F) {
  const tuftPts = [], widthAt = (pt) => F.ridge * 1.9 * (0.82 + 0.34 * clamp(pt.y / F.bot, 0, 1)), step = 20, rnd = rng(55);
  const hy = F.ridgeY, vx = F.ridgeX;
  const horiz = [], vert = [];
  for (let r = 1; r < F.nRows; r++) {
    const [xl, xr] = span(F.outline, hy(r, 375), false), pts = [];
    for (let x = xl + 6; x <= xr - 6; x += step) pts.push({ x, y: hy(r, x) });
    horiz.push([pts, 300 + r]);
  }
  for (let c = 1; c < F.nCols; c++) {
    const pts = []; const y0 = span(F.outline, vx(c, F.rowTop[0]), true)[0] + 6;
    for (let y = y0; y <= F.bot + 30; y += step) pts.push({ x: vx(c, y), y });
    vert.push([pts, 400 + c]);
  }
  const bands = [];
  for (const [pts, seed] of horiz) bands.push(ridgeBand(ctx, pts, widthAt, seed, tuftPts));
  for (const [pts, seed] of vert) bands.push(ridgeBand(ctx, pts, widthAt, seed, tuftPts));
  // junction mounds where ridges cross
  const junc = [];
  for (let r = 1; r < F.nRows; r++) for (let c = 1; c < F.nCols; c++) {
    const x = vx(c, F.rowTop[r]), y = hy(r, x), w = widthAt({ y }) * 1.1; junc.push({ x, y, w });
    const gr = ctx.createRadialGradient(x - w * 0.15, y - w * 0.18, 1, x, y, w * 0.95);
    gr.addColorStop(0, '#c4965e'); gr.addColorStop(0.55, '#9a6b3e'); gr.addColorStop(1, 'rgba(70,42,20,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, w * 0.95, w * 0.75, 0, 0, 7); ctx.fill();
  }
  // r13: the ridge tops are grass walkways (the painted lawn itself), so the tilled land reads as separate beds with green paths
  // between them — like a real allotment — instead of one big brown slab. Earth banks stay visible on both sides.
  if (g.img.bg) {
    const bx = g.L.lawn.box, camY = g.camY || 0, band = (Cc, k) => { ctx.beginPath(); Cc.forEach((c, i) => { const f = k * c.w / 2; i ? ctx.lineTo(c.x + c.nx * f, c.y + c.ny * f) : ctx.moveTo(c.x + c.nx * f, c.y + c.ny * f); });
      for (let i = Cc.length - 1; i >= 0; i--) { const c = Cc[i], f = -k * c.w / 2; ctx.lineTo(c.x + c.nx * f, c.y + c.ny * f); } ctx.closePath(); };
    const strips = bands.map(Cc => Cc.slice(2, -2)).filter(Cc => Cc.length > 2);
    ctx.save(); for (const Cc of strips) { band(Cc, 1.85); ctx.fillStyle = 'rgba(30,18,8,0.20)'; ctx.fill(); band(Cc, 1.62); ctx.fillStyle = 'rgba(120,82,44,0.55)'; ctx.fill(); } ctx.restore();   // a low earth bank, then the turf;          // soft contact shade under the turf lip
    ctx.save(); ctx.beginPath();
    for (const Cc of strips) { const Q = Cc.map(c => ({ x: c.x - c.nx * 1.5, y: c.y - c.ny * 1.5 - 1, w: c.w, nx: c.nx, ny: c.ny })); Q.forEach((c, i) => { const f = 1.45 * c.w / 2; i ? ctx.lineTo(c.x + c.nx * f, c.y + c.ny * f) : ctx.moveTo(c.x + c.nx * f, c.y + c.ny * f); }); for (let i = Q.length - 1; i >= 0; i--) { const c = Q[i], f = -1.45 * c.w / 2; ctx.lineTo(c.x + c.nx * f, c.y + c.ny * f); } ctx.closePath(); }
    for (const j of junc) { ctx.moveTo(j.x + j.w * 0.95, j.y); ctx.ellipse(j.x, j.y - 1, j.w * 0.95, j.w * 0.62, 0, 0, 7); }
    ctx.clip(); ctx.drawImage(bgImg(g), bx.x, bx.y + camY, bx.w, bx.h);
    ctx.fillStyle = 'rgba(255,250,220,0.08)'; ctx.fillRect(-2000, -4000, 6000, 12000);                                                 // turf on top catches a little more light
    ctx.restore();
  }
  // grass tufts + pebbles growing out of the ridges, here and there
  const rn = rng(911), small = ATLAS.field.tufts.frames.filter(f => f.h < 70 && f.w < 160), pebbles = ATLAS.field.stones.frames.filter(f => f.w < 60);
  if (!isSnow(g)) for (const c of tuftPts) {                       // r13: grass spilling over the turf edge so the walkways aren't cut with scissors
    if (rn() > 0.16) continue; const side = rn() < 0.5 ? -1 : 1, f = side * c.w * 0.72, fr = small[(rn() * small.length) | 0], sc = 0.26 + rn() * 0.14;
    ctx.save(); ctx.translate(c.x + c.nx * f, c.y + c.ny * f + 5); ctx.scale(rn() < 0.5 ? -sc : sc, sc); ctx.drawImage(g.img.tufts, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore();
  }
  for (const c of tuftPts) {
    const r = rn(); if (r > 0.075) continue;
    const peb = r < 0.02 && pebbles.length, fr = peb ? pebbles[(rn() * pebbles.length) | 0] : small[(rn() * small.length) | 0], sc = peb ? 0.5 + rn() * 0.4 : 0.34 + rn() * 0.2, f = rn() < 0.5;
    ctx.save(); ctx.translate(c.x, c.y + (peb ? 2 : 6)); ctx.scale(f ? -sc : sc, sc);
    ctx.drawImage(peb ? g.img.stones : g.img.tufts, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore();
  }
}
// small deterministic dressing for wasteland cells: a big weed clump + stones + tufts, all lying in the cell
function drawWasteDressing(g, ctx, P, seedOffset = 0) {
  const A = ATLAS.field, rnd = rng(P.i * 7919 + 101 + seedOffset), q = P.quad, st = A.stones.frames, tf = A.tufts.frames;
  const at = (u, v) => ({ x: lerpv(lerpv(q.tl.x, q.tr.x, u), lerpv(q.bl.x, q.br.x, u), v), y: lerpv(lerpv(q.tl.y, q.tr.y, u), lerpv(q.bl.y, q.br.y, u), v) });
  const items = [];
  for (let k = 0; k < 5; k++) { const pt = at(0.16 + rnd() * 0.68, 0.12 + rnd() * 0.76); items.push({ img: g.img.stones, fr: st[(rnd() * st.length) | 0], sc: 0.30 + rnd() * 0.16, ...pt, f: rnd() < 0.5 }); }
  const small = tf.filter(f => f.h < 70), big = tf.filter(f => f.h >= 200);
  for (let k = 0; k < 3; k++) { const pt = at(0.14 + rnd() * 0.72, 0.15 + rnd() * 0.72); items.push({ img: g.img.tufts, fr: small[(rnd() * small.length) | 0], sc: 0.55 + rnd() * 0.3, ...pt, f: rnd() < 0.5 }); }
  if (big.length) { const pt = at(0.25 + rnd() * 0.5, 0.35 + rnd() * 0.45); items.push({ img: g.img.tufts, fr: big[(rnd() * big.length) | 0], sc: 0.30 + rnd() * 0.10, ...pt, f: rnd() < 0.5 }); }
  const snowy = isSnow(g);
  items.sort((a, b) => a.y - b.y);
  g.meadowSpots = items.filter(it => !it.hard && it.fl).map(it => ({ x: it.x, y: it.y - it.fr.ay * it.sc * 0.75 }));   // butterflies may rest on these flowers
  for (const it of items) { if (snowy && !it.hard) continue; ctx.save(); ctx.translate(it.x, it.y); ctx.scale(it.f ? -it.sc : it.sc, it.sc); ctx.drawImage(it.img, it.fr.x, it.fr.y, it.fr.w, it.fr.h, -it.fr.ax, -it.fr.ay, it.fr.w, it.fr.h); ctx.restore(); }
}
function stampEdgeStones(g, ctx, F) {
  const img = g.img.stones, frames = ATLAS.field.stones.frames.filter(f => f.w < 110 && f.w > 28), pts = F.outline, rnd = rng(313);
  let acc = 0, next = 60;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    while (next < acc + len) {
      const k = (next - acc) / len, x = lerpv(a.x, b.x, k), y = lerpv(a.y, b.y, k), fr = frames[(rnd() * frames.length) | 0], sc = 0.45 + rnd() * 0.4, out = 2 + rnd() * 9;
      const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
      ctx.save(); ctx.translate(x + nx * out, y + ny * out + 3); ctx.scale(rnd() < 0.5 ? -sc : sc, sc); ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore();
      next += 130 + rnd() * 190;
    }
    acc += len;
  }
}
function stampEdge(g, ctx, F) {
  const img = g.img.tufts, frames = ATLAS.field.tufts.frames.filter(f => f.h < 70 && f.w < 160), pts = F.outline, rnd = rng(77);
  let acc = 0, next = 14;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    while (next < acc + len) {
      const k = (next - acc) / len, x = lerpv(a.x, b.x, k), y = lerpv(a.y, b.y, k), fr = frames[(rnd() * frames.length) | 0], sc = 0.26 + rnd() * 0.16, out = 2 + rnd() * 6;
      const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;      // outward normal
      ctx.save(); ctx.translate(x + nx * out, y + ny * out + 4); ctx.scale(rnd() < 0.5 ? -sc : sc, sc); ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore();
      next += 46 + rnd() * 50;
    }
    acc += len;
  }
}
// cached low-res canvas of seeded soft blobs: warm light patches + damp dark patches + a few clods
function drawMottle(g, ctx, F) {
  const key = [F.bot | 0, g.L.W | 0].join('/');
  if (!g.mottle || g.mottle.key !== key) {
    const S = 0.5, W = Math.ceil(g.L.W * S), H = Math.ceil((F.bot + 80) * S), c = g.p.makeCanvas(W, H), x = c.getContext('2d'), rnd = rng(2024);
    const blob = (cx, cy, r, col, a) => {   // soft, stretched along the furrows (x) so it never reads as a round spot
      x.save(); x.translate(cx, cy); x.scale(2.4, 1); const gr = x.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); x.fillStyle = gr; x.fillRect(-r, -r, r * 2, r * 2); x.restore();
    };
    const n = Math.round(F.bot / 14);
    for (let i = 0; i < n; i++) {
      const cx = rnd() * W, cy = rnd() * H, r = (30 + rnd() * 70) * S * 1.3, k = rnd();
      if (k < 0.5) blob(cx, cy, r, 'rgba(226,170,106,A)', 0.18 + rnd() * 0.14);
      else if (k < 0.8) blob(cx, cy, r, 'rgba(60,34,16,A)', 0.10 + rnd() * 0.10);
      else blob(cx, cy, r * 0.6, 'rgba(232,190,130,A)', 0.10);
    }
    for (let i = 0; i < n * 0.8; i++) {   // small clods
      const cx = rnd() * W, cy = rnd() * H, r = (1.4 + rnd() * 2.4) * S * 1.6;
      x.fillStyle = rnd() < 0.5 ? 'rgba(206,160,104,0.30)' : 'rgba(52,30,14,0.38)'; x.beginPath(); x.ellipse(cx, cy, r * 1.5, r, 0, 0, 7); x.fill();
    }
    g.mottle = { key, canvas: c };
  }
  ctx.drawImage(g.mottle.canvas, 0, -40, g.L.W, F.bot + 80);
}
// damp earth in the exact shape of one bed (rounded quad) with a feathered edge; cached per plot, drawn with the wet level as alpha
function wetCanvas(g, P) {
  const q = P.quad, key = [P.i, g.L.W | 0, q.tl.x | 0, q.tl.y | 0, q.br.x | 0, q.br.y | 0].join('/'), cache = g.wetCache || (g.wetCache = {});
  if (cache[P.i] && cache[P.i].key === key) return cache[P.i];
  const pad = 30, xs = [q.tl.x, q.tr.x, q.br.x, q.bl.x], ys = [q.tl.y, q.tr.y, q.br.y, q.bl.y], bx = Math.min(...xs) - pad, by = Math.min(...ys) - pad, bw = Math.max(...xs) - bx + pad, bh = Math.max(...ys) - by + pad, S = 0.6;
  const c = g.p.makeCanvas(Math.ceil(bw * S), Math.ceil(bh * S)), x = c.getContext('2d'), pts = [q.tl, q.tr, q.br, q.bl].map(v => ({ x: v.x + (v.x < (bx + bw / 2) ? -8 : 8), y: v.y + (v.y < by + bh / 2 ? -6 : 6) }));
  const path = () => { x.beginPath(); for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], z = pts[(i + 3) % 4], r = 0.28, p0 = { x: a.x + (z.x - a.x) * r, y: a.y + (z.y - a.y) * r }, p1 = { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r }; i ? x.lineTo(p0.x, p0.y) : x.moveTo(p0.x, p0.y); x.quadraticCurveTo(a.x, a.y, p1.x, p1.y); } x.closePath(); };
  x.setTransform(S, 0, 0, S, -bx * S, -by * S); x.save(); path(); x.clip(); fillTex(x, g.img.soilWet, SOIL_TILE, SOIL_ROT); x.fillStyle = 'rgba(30,16,8,0.10)'; x.fillRect(bx, by, bw, bh);
  const rj = rng(P.i * 977 + 13), blob = (cx, cy, r, col) => { x.save(); x.translate(cx, cy); x.scale(1.9, 1); const gr = x.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = gr; x.fillRect(-r, -r, r * 2, r * 2); x.restore(); };
  for (let k = 0; k < 7; k++) blob(bx + pad + rj() * (bw - pad), by + pad + rj() * (bh - pad), 22 + rj() * 26, 'rgba(18,9,4,' + (0.12 + rj() * 0.12) + ')');        // darker, wetter pockets
  for (let k = 0; k < 6; k++) blob(bx + pad + rj() * (bw - pad), by + pad + rj() * (bh - pad), 20 + rj() * 24, 'rgba(176,130,86,' + (0.10 + rj() * 0.10) + ')');   // lighter, drier-looking patches
  blob(bx + bw / 2, by + bh * 0.58, 70, 'rgba(14,7,3,0.18)'); x.restore();
  x.globalCompositeOperation = 'destination-out'; x.lineJoin = 'round'; path();                       // feather: erase a soft band along the border
  for (const [w, a] of [[64, 0.2], [46, 0.22], [30, 0.26], [16, 0.3]]) { x.lineWidth = w; x.strokeStyle = 'rgba(0,0,0,' + a + ')'; x.stroke(); }
  return (cache[P.i] = { key, canvas: c, x: bx, y: by, w: bw, h: bh });
}
export function drawField(g, ctx, t) {          // world space: caller has translated by -camY
  const L = g.L, F = L.field, S = g.state, pts = F.outline, I = g.img;
  if (isSnow(g)) { drawMeadow(g, ctx, F); return; }   // IGS-3: snow day — the dug field is buried; the winter painting + the feathered snowfield (drawSnowBlanket) blend as one
  // soft contact shadow so the tilled patch sits ON the grass
  if (!isSnow(g)) { ctx.save(); outlinePath(ctx, pts); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(30,60,18,0.28)'; ctx.lineWidth = 22; ctx.stroke(); ctx.restore(); }
  // tilled soil (the whole patch) + per-section content
  ctx.save(); outlinePath(ctx, pts); ctx.clip();
  fillTex(ctx, I.soilDry, SOIL_TILE, SOIL_ROT);
  const cellOf = (r, c) => L.plots.find(q => q.row === r && q.col === c);
  // IGS-2: ONE continuous field (Andrew 2026-12-07: like old QQ农场, no separate square beds) — no per-bed tone tiles or mounds
  ctx.fillStyle = 'rgba(214,150,84,0.2)'; ctx.fillRect(-100, -300, 1000, F.bot + 600);     // warm the soil up
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = 'rgba(132,82,44,0.34)'; ctx.fillRect(-100, -300, 1000, F.bot + 600); ctx.restore();   // lift the shadows: sunlit dry earth, not mud
  { const gl = ctx.createLinearGradient(0, -40, L.W * 0.4, F.bot + 40); gl.addColorStop(0, 'rgba(250,206,140,0.16)'); gl.addColorStop(0.5, 'rgba(250,206,140,0)'); gl.addColorStop(1, 'rgba(50,28,12,0.10)'); ctx.fillStyle = gl; ctx.fillRect(-100, -300, 1000, F.bot + 600); }   // one light across the whole field (upper left)
  drawMottle(g, ctx, F);                                                                     // light/dark patches: no flat colour
  for (const [w, a] of [[78, 0.04], [58, 0.05], [40, 0.06], [24, 0.07], [12, 0.08]]) { outlinePath(ctx, pts); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(48,26,10,' + a + ')'; ctx.lineWidth = w; ctx.stroke(); }   // soft inner shade = volume
  for (let r = 0; r < F.nRows; r++) for (let c = 0; c < F.nCols; c++) {
    const P = cellOf(r, c); if (!P || !S.plots[P.i].unlocked) continue;
    const wet = g.pa[P.i].wet.v;
    if (wet > 0.01) { const wc = wetCanvas(g, P); ctx.globalAlpha = Math.min(1, wet) * 0.52; ctx.drawImage(wc.canvas, wc.x, wc.y, wc.w, wc.h); ctx.globalAlpha = 1; }   // damp patch around a watered plant (feathered)
  }
  drawFieldFurrows(g, ctx, F);                                    // long furrows running right across the whole field
  drawSoilLife(g, ctx, F);                                        // IGS-3: tended, living soil (clumps, damp streaks, a few seedlings, grass creeping in)
  { const n = g.day ? g.day.night : 0; if (n > 0.05) {          // IGS-3: moonlight catches the furrow crests and clumps, so the empty field at night is textured, not a dark slab
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.55 * n; ctx.drawImage(g.furrowC.c, 0, -80, L.W, F.bot + 160); ctx.drawImage(g.soilLifeC.c, 0, -80, L.W, F.bot + 160);
    ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(70,96,130,' + (0.16 * n) + ')'; ctx.fillRect(-100, -300, 1000, F.bot + 600); ctx.restore(); } }
  ctx.restore();
  // rim of the patch + grass tufts along the edge
  if (!isSnow(g)) { outlinePath(ctx, pts); ctx.strokeStyle = 'rgba(52,32,14,0.55)'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(); }   // (under snow the rim is buried: no dark frame)
  stampEdgeStones(g, ctx, F); if (!isSnow(g)) stampEdge(g, ctx, F);
  drawMeadow(g, ctx, F);
}
// IGS-2: furrows run the full width of the field (one field, not beds): 4 per plot row so plants sit on a mound, gentle wobble,
// light from the upper left; a scatter of clods and pebbles over the whole field. Cached (static) per layout.
function drawFieldFurrows(g, ctx, F) {
  const key = [F.bot | 0, g.L.W | 0, F.nRows].join('/');
  if (!g.furrowC || g.furrowC.key !== key) {
    const S = 0.75, W = g.L.W, H = F.bot + 160, c = g.p.makeCanvas(Math.ceil(W * S), Math.ceil(H * S)), x = c.getContext('2d'), rnd = rng(6061);
    x.setTransform(S, 0, 0, S, 0, 80 * S); x.lineCap = 'round'; x.lineJoin = 'round';
    for (let r = 0; r < F.nRows; r++) { const y0 = F.rowTop[r], h = F.rowBot[r] - y0, k = 0.8 + 0.3 * clamp(y0 / F.bot, 0, 1);
      for (let j = 0; j < 4; j++) { const yb = y0 + h * (0.2 + j * 0.2), ph = rnd() * 6, ph2 = rnd() * 6;
        const line = (dy, col, w) => { x.beginPath(); for (let xx = F.Lx(yb) - 10, i = 0; xx <= F.Rx(yb) + 10; xx += 14, i++) { const yy = yb + dy + Math.sin(xx * 0.017 + ph) * 2.2 + Math.sin(xx * 0.043 + ph2) * 1.1; i ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.strokeStyle = col; x.lineWidth = w * k; x.stroke(); };
        line(h * 0.035, 'rgba(40,22,8,0.34)', 10); line(h * 0.05, 'rgba(46,24,8,0.30)', 2.4); line(0, 'rgba(150,104,62,0.50)', 10); line(-h * 0.012, 'rgba(232,190,134,0.46)', 3.8); } }   // IGS-3i: crisper furrows so an empty field still reads as tilled rows (QQ农场 empty beds)
    const peb = ATLAS.field.stones.frames.filter(f => f.w < 50);
    for (let i = 0; i < 160; i++) { const yy = rnd() * F.bot, xx = lerpv(F.Lx(yy), F.Rx(yy), 0.03 + rnd() * 0.94), r = 1.4 + rnd() * 2.6;
      x.fillStyle = rnd() < 0.5 ? 'rgba(214,170,116,0.55)' : 'rgba(56,32,14,0.45)'; x.beginPath(); x.ellipse(xx, yy, r * 1.5, r, 0, 0, 7); x.fill(); }
    if (peb.length && g.img.stones) for (let i = 0; i < 18; i++) { const yy = rnd() * F.bot, xx = lerpv(F.Lx(yy), F.Rx(yy), 0.05 + rnd() * 0.9), fr = peb[(rnd() * peb.length) | 0], sc = 0.35 + rnd() * 0.3;
      x.save(); x.translate(xx, yy); x.scale(sc, sc); x.drawImage(g.img.stones, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); x.restore(); }
    g.furrowC = { key, c };
  }
  ctx.drawImage(g.furrowC.c, 0, -80, g.L.W, F.bot + 160);
}
// IGS-3: empty tilled soil should look cared-for and alive, not a plain brown expanse (Stardew / 牧場物語 / Ooblets fields):
// richer painted variation (sun-baked crust vs. dark moist earth along the troughs), soft clumps with a lit top, a few tiny
// volunteer seedlings and clover ONLY away from the planting spots (never where a tap means "this bed"), and lawn grass
// creeping in over the edge. Cached per layout (static).
function drawSoilLife(g, ctx, F) {
  const L = g.L, key = [F.bot | 0, L.W | 0, F.nRows, L.plots.length].join('/');
  if (!g.soilLifeC || g.soilLifeC.key !== key) {
    const S = 0.75, W = L.W, H = F.bot + 160, c = g.p.makeCanvas(Math.ceil(W * S), Math.ceil(H * S)), x = c.getContext('2d'), rnd = rng(9137);
    x.setTransform(S, 0, 0, S, 0, 80 * S); x.lineCap = 'round'; x.lineJoin = 'round';
    const inField = (px, py) => py > 6 && py < F.bot - 6 && px > F.Lx(py) + 8 && px < F.Rx(py) - 8;
    const nearPlant = (px, py, k = 1) => L.plots.some(P => { const q = P.quad, w = (q.tr.x - q.tl.x) * 0.36 * k, h = (q.bl.y - q.tl.y) * 0.40 * k, cy = P.y + CONFIG.plots.cropBaseDy - h * 0.35; return ((px - P.x) / w) ** 2 + ((py - cy) / h) ** 2 < 1; });
    const blob = (cx, cy, r, sx, col) => { x.save(); x.translate(cx, cy); x.scale(sx, 1); const gr = x.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = gr; x.fillRect(-r, -r, r * 2, r * 2); x.restore(); };
    // 1. painted variation: big soft patches of sun-baked crust and of darker, richer earth
    for (let i = 0; i < Math.round(F.bot / 22); i++) { const yy = rnd() * F.bot, xx = lerpv(F.Lx(yy), F.Rx(yy), rnd()), r = 40 + rnd() * 80;
      blob(xx, yy, r, 2.0 + rnd(), rnd() < 0.5 ? 'rgba(236,190,128,' + (0.10 + rnd() * 0.10) + ')' : 'rgba(58,32,14,' + (0.10 + rnd() * 0.10) + ')'); }
    // 2. moist dark earth gathering in the furrow troughs (broken, not ruled lines)
    for (let r = 0; r < F.nRows; r++) { const y0 = F.rowTop[r], h = F.rowBot[r] - y0;
      for (let j = 0; j < 4; j++) { const yb = y0 + h * (0.2 + j * 0.2) + h * 0.06; for (let k = 0; k < 6; k++) { const xx = lerpv(F.Lx(yb), F.Rx(yb), rnd()); blob(xx, yb, 16 + rnd() * 18, 3.2, 'rgba(40,20,8,' + (0.10 + rnd() * 0.10) + ')'); } } }
    // 3. soft clumps of turned earth: shadow under, warm lit top (light from the upper left)
    for (let i = 0; i < 130; i++) { const yy = 10 + rnd() * (F.bot - 20), xx = lerpv(F.Lx(yy), F.Rx(yy), 0.04 + rnd() * 0.92), r = 3.5 + rnd() * 6;
      if (!inField(xx, yy)) continue;
      x.fillStyle = 'rgba(42,22,8,0.30)'; x.beginPath(); x.ellipse(xx + r * 0.3, yy + r * 0.35, r * 1.45, r * 0.75, 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(128,84,46,0.85)'; x.beginPath(); x.ellipse(xx, yy, r * 1.3, r * 0.8, rnd() * 0.4 - 0.2, 0, 7); x.fill();
      x.fillStyle = 'rgba(214,166,108,0.55)'; x.beginPath(); x.ellipse(xx - r * 0.3, yy - r * 0.3, r * 0.7, r * 0.35, -0.2, 0, 7); x.fill(); }
    // 4. a few tiny volunteer seedlings / clover — only between planting spots and near the edges
    const seedling = (px, py, sc) => { x.save(); x.translate(px, py); x.scale(sc, sc);
      x.strokeStyle = '#4f7a2a'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(1, -4, 0, -8); x.stroke();
      for (const sd of [-1, 1]) { x.save(); x.translate(0, -8); x.rotate(sd * 0.9); x.fillStyle = sd < 0 ? '#7fb446' : '#96c95a'; x.beginPath(); x.ellipse(0, -4.5, 2.6, 5, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,210,0.35)'; x.beginPath(); x.ellipse(-0.8, -5.5, 0.9, 2.4, 0, 0, 7); x.fill(); x.restore(); }
      x.fillStyle = 'rgba(40,22,8,0.25)'; x.beginPath(); x.ellipse(1, 1, 4, 1.4, 0, 0, 7); x.fill(); x.restore(); };
    const clover = (px, py, sc) => { x.save(); x.translate(px, py); x.scale(sc, sc * 0.8);
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * 2.1; x.fillStyle = k ? '#6fa23c' : '#86bb4c'; x.beginPath(); x.arc(Math.cos(a) * 3.2, Math.sin(a) * 3.2, 3.2, 0, 7); x.fill(); } x.restore(); };
    let placed = 0;
    for (let i = 0; i < 600 && placed < 24; i++) { const yy = 14 + rnd() * (F.bot - 28), edge = rnd() < 0.55, u = edge ? (rnd() < 0.5 ? 0.02 + rnd() * 0.06 : 0.92 + rnd() * 0.06) : rnd(), xx = lerpv(F.Lx(yy), F.Rx(yy), u);
      if (!inField(xx, yy) || nearPlant(xx, yy, 1.15)) continue; placed++;
      if (rnd() < 0.6) seedling(xx, yy, 1.4 + rnd() * 0.7); else clover(xx, yy, 1.3 + rnd() * 0.5); }
    // 5. lawn grass creeping in over the rim (blades lean inward, darker at the root, sunlit tips)
    const pts = F.outline; let acc = 0, next = 6;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;   // inward normal (outline is clockwise on screen)
      while (next < acc + len) { const k = (next - acc) / len, px = lerpv(a.x, b.x, k), py = lerpv(a.y, b.y, k), cnt = 3 + ((rnd() * 4) | 0);
        for (let j = 0; j < cnt; j++) { const bl = 7 + rnd() * 13, ang = Math.atan2(ny, nx) + (rnd() - 0.5) * 1.1, ox = (rnd() - 0.5) * 10;
          const x0 = px + ox * (b.x - a.x) / len - nx * 3, y0 = py + ox * (b.y - a.y) / len - ny * 3, x1 = x0 + Math.cos(ang) * bl, y1 = y0 + Math.sin(ang) * bl - bl * 0.35;
          x.strokeStyle = rnd() < 0.5 ? 'rgba(78,128,40,0.95)' : 'rgba(104,156,52,0.95)'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo((x0 + x1) / 2 + (rnd() - 0.5) * 4, (y0 + y1) / 2 - 3, x1, y1); x.stroke();
          x.strokeStyle = 'rgba(190,220,120,0.6)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(lerpv(x0, x1, 0.6), lerpv(y0, y1, 0.6) - 1); x.lineTo(x1, y1); x.stroke(); }
        next += 16 + rnd() * 26; }
      acc += len; }
    g.soilLifeC = { key, c };
  }
  ctx.drawImage(g.soilLifeC.c, 0, -80, L.W, F.bot + 160);
}
// r12b: a dug bed looks tended — darker raked soil and 4 neat furrows (crest light from the upper left, shadow below), slightly hand-made wobble
function drawFurrows(ctx, P) {
  const q = P.quad, at = (u, v) => ({ x: lerpv(lerpv(q.tl.x, q.tr.x, u), lerpv(q.bl.x, q.br.x, u), v), y: lerpv(lerpv(q.tl.y, q.tr.y, u), lerpv(q.bl.y, q.br.y, u), v) });
  const rnd = rng(P.i * 31 + 7);
  ctx.save(); quadPath(ctx, q); ctx.clip();
  const c0 = at(0.5, 0.5), gr = ctx.createRadialGradient(c0.x, c0.y, 10, c0.x, c0.y, Math.hypot(q.br.x - q.tl.x, q.br.y - q.tl.y) * 0.6);
  ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(214,128,62,0.42)'; quadPath(ctx, q); ctx.fill(); ctx.globalCompositeOperation = 'source-over';   // freshly turned, warm earth
  gr.addColorStop(0, 'rgba(60,34,14,0.14)'); gr.addColorStop(1, 'rgba(60,34,14,0.02)'); ctx.fillStyle = gr; quadPath(ctx, q); ctx.fill();
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const v = 0.2 + k * 0.2, ph = rnd() * 6, line = (dv, col, w) => { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const u = 0.1 + 0.8 * i / 12, p = at(u, v + dv + Math.sin(i * 0.9 + ph) * 0.006); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
    line(0.035, 'rgba(40,22,8,0.30)', 9);          // furrow shadow
    line(0.0, 'rgba(150,104,62,0.55)', 10);        // mound
    line(-0.012, 'rgba(226,184,128,0.40)', 3.5);   // crest highlight
  }
  ctx.restore();
}
// r12: land you haven't cleared yet is the lawn itself — wild meadow with flowers, a rock, a stump — not brown wasteland.
// The tilled patch only exists where you've dug, so the yard is green and visibly grows as you buy plots.
// The meadow IS the painted lawn behind the field (drawn at its screen position), so it joins the surrounding grass seamlessly.
function meadowWob(x, y) {   // smooth 2D noise vector: the dug/wild boundary meanders instead of following the plot grid
  return { x: 24 * Math.sin(y * 0.019 + x * 0.006) + 13 * Math.sin(y * 0.041 + x * 0.013 + 2.4) + 9 * Math.sin(y * 0.057 + 1.3) + 4 * Math.sin(y * 0.13 + x * 0.02), y: 15 * Math.sin(x * 0.022 + y * 0.009 + 0.7) + 8 * Math.sin(x * 0.067 + 2.1) + 3 * Math.sin(x * 0.15) };   // IGS-3b: wider, slower meander (no straight cuts)
}
// IGS-3b: the dug ground as smooth closed loops. Trace the outline of the union of bought cells on the plot grid, densify it,
// add the meadow meander, then round it with a few averaging passes - so a partly bought field is one soft, organic patch with
// rounded corners and meandering sides (no stepped corner, no ruler-straight cut). Cached per unlock set; shared by meadow + snow.
function dugLoops(g, F, ext) {
  const L = g.L, S = g.state, nR = F.nRows, nC = F.nCols;
  const key = S.plots.map(p => (p.unlocked ? 1 : 0)).join('') + '|' + F.bot + '|' + (L.W | 0);
  const cache = g._dugLoops || (g._dugLoops = {}); if (cache[ext] && cache[ext].key === key) return cache[ext].loops;
  const cellOf = (r, c) => L.plots.find(q => q.row === r && q.col === c);
  const dug = (r, c) => { if (r < 0 || r >= nR || c < 0 || c >= nC) return false; const P = cellOf(r, c); return !!P && !!S.plots[P.i].unlocked; };
  const Y = r => r <= 0 ? -ext : r >= nR ? F.bot + ext : F.rowTop[r];
  const X = (y, c) => c <= 0 ? F.Lx(y) - ext : c >= nC ? F.Rx(y) + ext : lerpv(F.innerX(y, -1), F.innerX(y, 1), c / nC);
  const edges = new Map(), add = (r0, c0, r1, c1) => { const k = r0 + ',' + c0; if (!edges.has(k)) edges.set(k, []); edges.get(k).push([r1, c1]); };
  for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) { if (!dug(r, c)) continue;
    if (!dug(r - 1, c)) add(r, c, r, c + 1); if (!dug(r, c + 1)) add(r, c + 1, r + 1, c + 1);
    if (!dug(r + 1, c)) add(r + 1, c + 1, r + 1, c); if (!dug(r, c - 1)) add(r + 1, c, r, c); }
  const loops = [];
  for (const [k0, outs0] of edges) while (outs0.length) {
    let [r, c] = k0.split(',').map(Number); const raw = []; let guard = 0;
    while (guard++ < 400) { const outs = edges.get(r + ',' + c); if (!outs || !outs.length) break; const [r1, c1] = outs.shift();
      for (let i = 0; i < 16; i++) { const u = i / 16; let x, y;
        if (c === c1) { y = lerpv(Y(r), Y(r1), u); x = X(y, c); } else { y = Y(r); x = lerpv(X(y, c), X(y, c1), u); }
        const w = meadowWob(x, y); raw.push([x + w.x, y + w.y]); }
      r = r1; c = c1; }
    if (raw.length < 8) continue;
    let pts = raw; const n = pts.length;
    for (let pass = 0; pass < 4; pass++) { const q = new Array(n);   // rounding: [1,2,3,2,1] average around the loop
      for (let i = 0; i < n; i++) { let sx = 0, sy = 0; for (const [d, wt] of [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]]) { const p = pts[(i + d + n) % n]; sx += p[0] * wt; sy += p[1] * wt; } q[i] = [sx / 9, sy / 9]; }
      pts = q; }
    loops.push(pts);
  }
  cache[ext] = { key, loops }; return loops;
}
function loopsPath(ctx, loops) { for (const pts of loops) { pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); } }
function drawMeadow(g, ctx, F) {
  const L = g.L, S = g.state, nR = F.nRows, nC = F.nCols;
  const cellOf = (r, c) => L.plots.find(q => q.row === r && q.col === c);
  const isWild = (r, c) => { if (r < 0 || r >= nR || c < 0 || c >= nC) return false; const P = cellOf(r, c); return !P || !S.plots[P.i].unlocked; };
  const wild = []; for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) if (isWild(r, c)) wild.push([r, c]);
  if (!wild.length || !g.img.bg) return;
  const bx = L.lawn.box, camY = g.camY || 0;
  const loops = dugLoops(g, F, 160);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -3000, 6000, F.bot + 6000); loopsPath(ctx, loops);
  ctx.clip('evenodd'); ctx.drawImage(bgImg(g), bx.x, bx.y + camY, bx.w, bx.h);
  ctx.restore();
  // seam: where meadow meets a dug bed, a soft shade on the soil side + a dense fringe of grass tufts hides the cut
  const tf = ATLAS.field.tufts.frames.filter(f => f.h < 70 && f.w < 160), rnd = rng(4242), seams = [];
  const H = (r, c) => { const y = F.rowTop[r]; return [{ x: c <= 0 ? F.Lx(y) - 10 : lerpv(F.innerX(y, -1), F.innerX(y, 1), c / nC), y }, { x: c + 1 >= nC ? F.Rx(y) + 10 : lerpv(F.innerX(y, -1), F.innerX(y, 1), (c + 1) / nC), y }]; };
  const V = (r, cc) => { const ya = F.rowTop[r], yb = F.rowBot[r], x = yy => lerpv(F.innerX(yy, -1), F.innerX(yy, 1), cc / nC); return [{ x: x(ya), y: ya }, { x: x(yb), y: yb }]; };
  for (const [r, c] of wild) {
    if (r > 0 && !isWild(r - 1, c) && cellOf(r - 1, c)) seams.push({ seg: H(r, c), dir: -1, v: false });           // bed above
    if (r < nR - 1 && !isWild(r + 1, c) && cellOf(r + 1, c)) seams.push({ seg: H(r + 1, c), dir: 1, v: false });    // bed below
    if (c > 0 && !isWild(r, c - 1)) seams.push({ seg: V(r, c), dir: -1, v: true });
    if (c < nC - 1 && !isWild(r, c + 1)) seams.push({ seg: V(r, c + 1), dir: 1, v: true });
  }
  if (!isSnow(g)) for (const pts of loops) {   // IGS-3b: a tufted fringe along the smoothed dug edge (inside the field only)
    let acc = 0, next = 6;
    for (let i = 0; i < pts.length; i++) { const p0 = pts[i], p1 = pts[(i + 1) % pts.length]; acc += Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); if (acc < next) continue;
      next = acc + 12 + rnd() * 9; const x = p0[0], y = p0[1] + 6;
      if (y < -24 || y > F.bot - 8 || x < F.Lx(y) + 10 || x > F.Rx(y) - 10) continue;
      const fr = tf[(rnd() * tf.length) | 0], sc = 0.30 + rnd() * 0.2, f = rnd() < 0.5;
      ctx.save(); ctx.translate(x, y); ctx.scale(f ? -sc : sc, sc); ctx.drawImage(g.img.tufts, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore(); }
  }
  // wild dressing per cell: a few flower clumps + tall grass, sometimes a rock or a stump; deterministic per cell; back to front
  const M = ATLAS_R12.meadow, id = n => M.frames[M.ids.indexOf(n)], flowers = ['daisy', 'buttercup', 'clover', 'dandelion', 'forgetmenot', 'cosmos'];
  const items = [];
  for (const [r, c] of wild) {
    const q = F.cellQuad(r, c), rj = rng(r * 97 + c * 13 + 5);
    const at = (u, v) => ({ x: lerpv(lerpv(q.tl.x, q.tr.x, u), lerpv(q.bl.x, q.br.x, u), v), y: lerpv(lerpv(q.tl.y, q.tr.y, u), lerpv(q.bl.y, q.br.y, u), v) });
    const persp = 0.78 + 0.3 * clamp(q.tl.y / F.bot, 0, 1);
    const spots = [[0.2, 0.25], [0.78, 0.3], [0.16, 0.8], [0.84, 0.78], [0.5, 0.9]];   // corners + front: the middle stays clear for the lock badge
    const n = 3 + ((rj() * 2) | 0);
    for (let k = 0; k < n; k++) { const sp = spots[(k + ((rj() * 5) | 0)) % 5], pt = at(sp[0] + (rj() - 0.5) * 0.12, sp[1] + (rj() - 0.5) * 0.1);
      const roll = rj(), nm = roll < 0.12 ? (rj() < 0.5 ? 'rock' : 'stones2') : roll < 0.18 ? 'stump' : roll < 0.4 ? (rj() < 0.5 ? 'tallgrass' : 'fern') : flowers[(rj() * flowers.length) | 0];
      items.push({ hard: nm === 'stump' || nm === 'rock' || nm === 'stones2', fl: flowers.includes(nm), fr: id(nm), x: pt.x, y: pt.y, sc: (nm === 'stump' || nm === 'rock' ? 0.42 : 0.5 + rj() * 0.16) * persp, f: rj() < 0.5 }); }
  }
  const snowy = isSnow(g);
  items.sort((a, b) => a.y - b.y);
  g.meadowSpots = items.filter(it => !it.hard && it.fl).map(it => ({ x: it.x, y: it.y - it.fr.ay * it.sc * 0.75 }));   // butterflies may rest on these flowers
  for (const it of items) { if (snowy && !it.hard) continue; ctx.save(); ctx.translate(it.x, it.y); ctx.scale(it.f ? -it.sc : it.sc, it.sc);
    ctx.fillStyle = snowy ? 'rgba(90,110,150,0.16)' : 'rgba(30,50,14,0.18)'; ctx.beginPath(); ctx.ellipse(0, -2, it.fr.w * 0.36, 9, 0, 0, 7); ctx.fill();
    ctx.drawImage(g.img.meadow, it.fr.x, it.fr.y, it.fr.w, it.fr.h, -it.fr.ax, -it.fr.ay, it.fr.w, it.fr.h);
    if (snowy) { ctx.fillStyle = 'rgba(248,251,255,0.95)'; ctx.beginPath(); ctx.ellipse(0, -it.fr.ay * 0.82, it.fr.w * 0.3, it.fr.h * 0.12, 0, 0, 7); ctx.fill(); }
    ctx.restore(); }
}

export function drawPlots(g, ctx, t, mode = 'all', filter = null) {  // mode: beds (field + badges, world) | crops
  const L = g.L, S = g.state;
  if (mode !== 'crops') {
    drawField(g, ctx, t);
    ctx.save(); ctx.translate(0, g.camY || 0); drawSnowBlanket(g, ctx, t); ctx.restore();          // snow on the ground, under badges + crops
    for (const P of L.plots) {
      const i = P.i, p = S.plots[i], st = g.status(i), unlocked = p.unlocked;
      if (g.isPressed('plot:' + i) && unlocked) { quadPath(ctx, P.quad); ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill(); }
      if (g.panel && g.panel.plot === i && g.panel.type !== 'ad') {
        // IGS-3b: a soft sunlit pool on the soil where the seed will go (the white quad outline read as a debug box on one continuous field)
        const q = P.quad, rw = (q.tr.x - q.tl.x) * 0.42, cx = P.x, cy = P.y + CONFIG.plots.cropBaseDy, pu = 0.75 + 0.25 * Math.sin(t * 4);
        ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.36); const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
        gl.addColorStop(0, 'rgba(255,244,200,' + (0.42 * pu) + ')'); gl.addColorStop(0.6, 'rgba(255,236,170,' + (0.22 * pu) + ')'); gl.addColorStop(1, 'rgba(255,236,170,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, rw, 0, 7); ctx.fill(); ctx.restore();
      }
      if (!unlocked) drawLocked(g, ctx, P, i, t);
      // (no bouncing white ▽ on empty plots — the start toast already points the player; the mark read as a stray mid-field glyph)
    }
  }
  if (mode !== 'beds') {
    for (const P of L.plots) {
      const i = P.i, p = S.plots[i];
      const pa = g.pa[i]; if (!p.unlocked || !g.plotVisible(P) || (filter && !filter(P))) continue;
      if (pa.sow || pa.harv) drawSoilFx(g, ctx, P, pa);
      if (pa.harv) { if (!pa.harv.popped) drawHarvestCrop(g, ctx, P, pa, t); }
      else if (p.crop && !pa.hideCrop) drawCrop(g, ctx, P, i, g.status(i), pa, t);
    }
  }
}

function drawLocked(g, ctx, P, i, t) {
  const S = g.state; if (i !== nextUnlockPlot(S)) return;   // only the next plot in the growth order wears a price; the rest is plain meadow
  const gated = plotGated(S, i), cost = nextUnlockCost(S);
  const afford = !gated && S.coins >= cost;
  const q = P.quad, cx = (q.tl.x + q.tr.x + q.br.x + q.bl.x) / 4, cy = (q.tl.y + q.tr.y + q.br.y + q.bl.y) / 4;
  lock(ctx, cx, cy - 14, 1.0, afford ? 1 : 0.85);
  if (gated) {
    rr(ctx, cx - 44, cy + 18, 88, 30, 15); ctx.fillStyle = '#3f7a8a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
    text(ctx, '完整版', cx, cy + 33, { size: 19, fill: '#fff', align: 'center' });
  } else if (afford) {
    const w = tabularWidth(ctx, String(cost), 22) + 44, by = Math.sin(t * 3 + i) * 2;
    rr(ctx, cx - w / 2, cy + 16 + by, w, 32, 16); ctx.fillStyle = '#fff7d6'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
    coin(ctx, cx - w / 2 + 18, cy + 32 + by, 10);
    text(ctx, String(cost), cx - w / 2 + 34, cy + 33 + by, { size: 22, fill: C.ink });
  } else {
    const w = tabularWidth(ctx, String(cost), 22) + 44;
    rr(ctx, cx - w / 2, cy + 16, w, 32, 16); ctx.fillStyle = 'rgba(255,247,214,.82)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
    coin(ctx, cx - w / 2 + 18, cy + 32, 10); text(ctx, String(cost), cx - w / 2 + 34, cy + 33, { size: 22, fill: C.tomato });
  }
}

// earth around the plant's foot: the dug hole + seeds, the patted mound, the damp patch, the crater left by a pulled plant
function drawSoilFx(g, ctx, P, pa) {
  const q = P.quad, s = (q.tr.x - q.tl.x) / 190, x = P.x, y = P.y + CONFIG.plots.cropBaseDy, m = g.motion;
  let hole = 0, mound = 0, patch = 0, squash = 0, seeds = 0, crater = 0;
  if (pa.sow) { const w = sowPose(pa.sow.t); hole = w.hole; mound = w.mound; patch = w.patch; squash = w.squash; seeds = w.seeds; }
  if (pa.harv) crater = harvestPose(pa.harv.t).crater;
  const ell = (rx, ry, fill, dx = 0, dy = 0) => { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, rx * s, ry * s, 0, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
  ctx.save();
  if (patch > 0.01) ell(52, 17, 'rgba(46,26,12,' + (0.34 * patch) + ')', 0, 2);
  const open = Math.max(hole, crater * 0.9);
  if (open > 0.01) {
    ell(52 * open + 6, 18 * open + 2, 'rgba(190,142,92,0.6)', 0, 1);            // turned-up lip
    ell(44 * open + 4, 14.5 * open + 1.4, '#2b190b');                            // hole
    ell(36 * open + 2, 8.5 * open + 1, '#4a2c14', 0, -2.5);                        // sunlit far wall
    for (let k = 0; k < seeds; k++) { ctx.save(); ctx.translate(x + (k - 1) * 15 * s, y + 1 + (k % 2) * 4); ctx.rotate(k * 1.7); ctx.fillStyle = '#e8d3a0'; ctx.beginPath(); ctx.ellipse(0, 0, 5.2, 3.2, 0, 0, 7); ctx.fill(); ctx.restore(); }
  }
  if (mound > 0.01) {                                                            // heaped soil being patted
    const sq = squash * m;
    ctx.save(); ctx.translate(x, y + 2); ctx.scale(1 + 0.12 * sq, 1 - 0.38 * sq);
    ctx.beginPath(); ctx.ellipse(0, 0, 28 * s * mound, 12 * s * mound, 0, 0, 7); ctx.fillStyle = '#5f3d21'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-3 * s, -3 * s, 19 * s * mound, 6.5 * s * mound, 0, 0, 7); ctx.fillStyle = 'rgba(190,140,88,0.55)'; ctx.fill(); ctx.restore();
  }
  if (pa.sow && pa.sow.t < 0.42) {                                                // trowel stabs the ground twice
    const tt = pa.sow.t, a = clamp(tt / 0.05) * (1 - clamp((tt - 0.34) / 0.08)), stab = m < 1 ? 0.5 : Math.pow(Math.abs(Math.sin(tt * 14)), 0.7);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x + 40 * s, y - 52 * s + stab * 40 * s); ctx.rotate(-0.5); ctx.scale(1.15, 1.15);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#4a2c12';
    rr(ctx, -5.5, -58, 11, 30, 5); ctx.fillStyle = '#a56a32'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, -26); ctx.quadraticCurveTo(-10, -28, -6, -28); ctx.lineTo(6, -28); ctx.quadraticCurveTo(10, -28, 10, -26); ctx.lineTo(0, 10); ctx.closePath(); ctx.fillStyle = '#c3cfd3'; ctx.fill(); ctx.strokeStyle = '#56666c'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, -24); ctx.lineTo(-1, 2); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

// the crop being pulled out: squash (anticipation) -> stretch + rustle; the pop itself is handled by fx.ghost
function drawHarvestCrop(g, ctx, P, pa, t) {
  const h = pa.harv, pose = damp(harvestPose(h.t), g.motion), fr = ATLAS.crops[h.cid].frames[3], base = cropScale(h.cid);
  ctx.save(); ctx.translate(P.x, P.y + CONFIG.plots.cropBaseDy - pose.lift); ctx.rotate(pose.shake);
  ctx.scale(base * pose.sx, base * pose.sy); ctx.drawImage(g.img.crops[h.cid], fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h);
  const gl = clamp((h.t - BEATS.harvest.anticipate * 0.6) / 0.25) * (g.motion < 1 ? 0.4 : 1);       // leaves and fruit gleam as it comes free
  if (gl > 0.01) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.34 * gl; ctx.drawImage(g.img.crops[h.cid], fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); }
  ctx.restore();
}
// close-up mood (screen space, over the world, under the HUD): warm golden-hour grade, soft vignette, drifting light motes
export function drawCineOverlay(g, ctx, t) {
  const c = g.cine, a = c.grade * (1 - 0.45 * (g.day ? g.day.golden : 0)); if (a < 0.004) return; const W = g.L.W, H = g.L.H;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,176,96,' + (0.45 * a) + ')'; ctx.fillRect(0, 0, W, H);                       // golden-hour colour
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(255,200,130,' + (0.07 * a) + ')'; ctx.fillRect(0, 0, W, H);
  const sun = ctx.createRadialGradient(W * 0.2, H * 0.12, 20, W * 0.2, H * 0.12, W * 0.95); sun.addColorStop(0, 'rgba(255,226,160,' + 0.16 * a + ')'); sun.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);                                                      // low sun glow from the upper left
  ctx.globalCompositeOperation = 'source-over';
  const vg = ctx.createRadialGradient(W / 2, H * 0.47, W * 0.36, W / 2, H * 0.47, H * 0.74); vg.addColorStop(0, 'rgba(90,40,16,0)'); vg.addColorStop(1, 'rgba(90,40,16,' + 0.34 * a + ')');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);                                                                                              // soft vignette
  if (g.motion >= 1) {                                                                                                                       // bokeh / light motes
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const sp = 0.012 + (i % 5) * 0.004, u = (i * 0.173 + t * sp) % 1, x = ((i * 0.37 + Math.sin(t * 0.3 + i) * 0.03) % 1) * W, y = H * (1.05 - u * 1.15), r = 12 + (i * 7 % 26), fl = 0.5 + 0.5 * Math.sin(t * 1.4 + i * 2.1);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,236,170,' + (0.34 * a * fl) + ')'); gr.addColorStop(0.6, 'rgba(255,214,130,' + (0.12 * a * fl) + ')'); gr.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  ctx.restore();
}

// IGS-3: a crop frame with fresh snow resting on every upward-facing edge (leaf tops, fruit shoulders) + a faint cool cast.
// Built once per frame: white silhouette minus itself shifted down = the top rims; softened, then laid over the sprite.
function snowDusted(g, cid, img, fr, soil) {
  const cache = g.snowCropC || (g.snowCropC = {}), key = cid + ':' + fr.x + ':' + fr.y + (soil ? ':s' : '');
  if (cache[key]) return cache[key];
  const w = fr.w, h = fr.h, c = g.p.makeCanvas(w, h), x = c.getContext('2d'), m = g.p.makeCanvas(w, h), mx = m.getContext('2d'), d = Math.max(4, Math.round(h * 0.028));
  x.drawImage(img, fr.x, fr.y, w, h, 0, 0, w, h);
  mx.drawImage(img, fr.x, fr.y, w, h, 0, 0, w, h); mx.globalCompositeOperation = 'source-in'; mx.fillStyle = '#fbfdff'; mx.fillRect(0, 0, w, h);
  mx.globalCompositeOperation = 'destination-out'; mx.drawImage(img, fr.x, fr.y, w, h, 0, d, w, h);            // keep only the top rims
  mx.globalCompositeOperation = 'destination-out'; const rnd = rng(w * 7 + h); mx.fillStyle = 'rgba(0,0,0,0.55)';   // patchy, not an outline
  for (let i = 0; i < Math.round(w * h / 900); i++) { mx.beginPath(); mx.arc(rnd() * w, rnd() * h, 3 + rnd() * 9, 0, 7); mx.fill(); }
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(206,224,255,0.14)'; x.fillRect(0, 0, w, h);    // cool winter light on the leaves
  x.globalAlpha = 0.92; x.drawImage(m, 0, -1); x.globalAlpha = 0.5; x.drawImage(m, 0, -Math.round(d * 0.5)); x.globalAlpha = 1;
  if (soil) {   // IGS-3g: every stage (soil band = lower 30%/70% cut); IGS-3f: seedling frames carry a painted soil mound - snow it over (keeps the painted light/shade) so the sprout pokes through a snowy hummock
    try { x.globalCompositeOperation = 'source-over'; const id = x.getImageData(0, 0, w, h), D = id.data;
      for (let p = 0; p < D.length; p += 4) { const r = D[p], gg = D[p + 1], b = D[p + 2], a = D[p + 3]; if (a < 8) continue;
        const brown = r > gg + 6 && r > b + 18 && gg >= b - 4 && r - gg < 75 && r < 215, row = (p >> 2) / w | 0; if (!brown || row < h * soil) continue;   // r-g<75: soil, never a red/orange fruit
        const L = (0.3 * r + 0.59 * gg + 0.11 * b) / 255, v = Math.min(1, Math.max(0, (row - 0.3 * h) / (0.7 * h))), sh = Math.min(1.05, (0.99 + 0.16 * (L - 0.35)) * (1.03 - 0.12 * v)), k = 0.94;   // lit from above, the painted clods kept as soft relief
        D[p] = r + (236 * sh - r) * k; D[p + 1] = gg + (242 * sh - gg) * k; D[p + 2] = b + (252 * Math.min(1.01, sh) - b) * k; }
      x.putImageData(id, 0, 0); } catch (e) { /* tainted canvas: keep the dusted frame */ }
  }
  return (cache[key] = c);
}
function drawCrop(g, ctx, P, i, st, pa, t) {
  const p = g.state.plots[i], cr = g.img.crops[p.crop], atl = ATLAS.crops[p.crop], m = g.motion;
  const fr = atl.frames[st.stage], base = cropScale(p.crop), x = P.x, y = P.y + CONFIG.plots.cropBaseDy;
  let sx = 1, sy = 1, lift = 0, alpha = 1, rot = 0, morph = null;
  if (pa.popKind === 'plant' && pa.popT < 0.6) {                    // sprout unfurls from the soil
    const sp = sproutPop(pa.popT); sx = m < 1 ? 1 : sp.sx; sy = m < 1 ? 1 : sp.sy; alpha = sp.alpha;
  } else if (pa.popKind === 'stage' && pa.popT < BEATS.stage.dur) {  // old stage fades out while the new one grows in (squash & stretch)
    morph = stageMorph(pa.popT); if (m >= 1) { sx = morph.sx; sy = morph.sy; } alpha = m < 1 ? 1 : morph.alpha;
  } else if (pa.popKind === 'water' && pa.popT < 0.55) {            // perks up when watered
    const k = pa.popT / 0.55, b = Math.sin(k * Math.PI) * (1 - k * 0.5); sx = 1 + 0.05 * b * m; sy = 1 - 0.07 * b * m;
  }
  if (st.kind === 'ripe' && m >= 1) {                                // invites a tap: little hop every few seconds + a breathing glow
    const u = ((t + pa.phase) % 2.8) / 2.8;
    if (u < 0.22) { const k = Math.sin(u / 0.22 * Math.PI); lift += k * 9; sy *= 1 + 0.05 * k; sx *= 1 - 0.03 * k; }
  }
  const stageK = st.stage === 0 ? 0.25 : st.stage / 3 + 0.4;
  const gu = g.gust ? g.gust.at(P.x) : 0;                            // a passing gust leans the plant downwind (ripe ones a little more)
  const sway = (wind(t, P.x, pa.phase) * (st.kind === 'ripe' ? 1.25 : 1) - gu * (0.05 + 0.012 * Math.sin(t * 7 + pa.phase)) * (st.kind === 'ripe' ? 1.3 : 1)) * stageK * (m < 1 ? 0.2 : 1);
  ctx.save();
  if (st.kind === 'ripe') {                                          // warm glow behind the fruit
    const fh = fr.h * base, br = 0.5 + 0.5 * Math.sin(t * 2.1 + pa.phase * 2), gl = 0.26 + 0.12 * br, gr = ctx.createRadialGradient(x, y - fh * 0.5, 4, x, y - fh * 0.5, fh * 0.8);
    gr.addColorStop(0, 'rgba(255,240,150,' + gl + ')'); gr.addColorStop(0.6, 'rgba(255,226,120,' + gl * 0.45 + ')'); gr.addColorStop(1, 'rgba(255,226,120,0)'); ctx.fillStyle = gr; ctx.fillRect(x - fh, y - fh * 1.5, fh * 2, fh * 1.8);
    ctx.save(); ctx.translate(x, y - 2); ctx.scale(1, 0.26); ctx.beginPath(); ctx.arc(0, 0, fr.w * base * 0.42, 0, 7);   // a warm golden ring on the soil under the plant
    ctx.fillStyle = isSnow(g) ? 'rgba(255,226,140,' + (0.10 + 0.05 * br) + ')' : 'rgba(255,214,96,' + (0.2 + 0.1 * br) + ')'; ctx.fill(); ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,236,150,' + (0.45 + 0.2 * br) + ')'; ctx.stroke(); ctx.restore();
  }
  const press = g.isPressed('plot:' + i) ? 0.97 : 1;
  const snowy = isSnow(g);
  const put = (frame, a, kx, ky) => {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y - lift); ctx.rotate(rot); if (press !== 1) ctx.scale(press, press);
    ctx.transform(1, 0, sway, 1, 0, 0); ctx.scale(base * kx, base * ky);
    if (snowy) ctx.drawImage(snowDusted(g, p.crop, cr, frame, frame === atl.frames[0] ? 0.3 : frame === atl.frames[1] ? 0.5 : 0.7), -frame.ax, -frame.ay, frame.w, frame.h);   // IGS-3: snow-dusted leaves (winter, not withered)
    else ctx.drawImage(cr, frame.x, frame.y, frame.w, frame.h, -frame.ax, -frame.ay, frame.w, frame.h);
    ctx.restore();
  };
  const snowCap = () => { if (!(g.weather && g.weather.kind === 'snow' && alpha > 0.5)) return;              // r13: snow heaped over the painted soil at the plant's foot (no bare brown disc in a white bed)
    const n = g.day ? g.day.night : 0, rw = 50 * (P.quad.tr.x - P.quad.tl.x) / 190 * (st.stage === 0 ? 0.62 : 1), rh = rw * 0.30, kk = 1 - 0.25 * n;   // IGS-3b: a sprout gets a small cap (the wide one read as a halo on the snow)
    ctx.save(); ctx.globalAlpha = kk; ctx.translate(0, -rh * 0.95);
    ctx.fillStyle = 'rgba(118,144,190,0.16)'; ctx.beginPath(); ctx.ellipse(x + rw * 0.08, y + rh * 0.55, rw * 0.92, rh * 0.6, 0, 0, 7); ctx.fill();
    const gm = ctx.createLinearGradient(0, y - rh, 0, y + rh); gm.addColorStop(0, '#fbfcff'); gm.addColorStop(0.6, '#e9eff8'); gm.addColorStop(1, 'rgb(224,231,242)'); ctx.fillStyle = gm;   // bottom = the field's snow tone, so the cap melts into the ground
    ctx.beginPath(); ctx.ellipse(x - rw * 0.42, y + rh * 0.12, rw * 0.55, rh * 0.78, 0, 0, 7); ctx.ellipse(x + rw * 0.45, y + rh * 0.18, rw * 0.52, rh * 0.72, 0, 0, 7); ctx.ellipse(x, y + rh * 0.05, rw * 0.62, rh * 0.62, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(x - rw * 0.35, y - rh * 0.25, rw * 0.30, rh * 0.18, -0.1, 0, 7); ctx.fill();
    ctx.restore();
  };
  if (st.stage === 0) snowCap();                                      // IGS-3b: a sprout pokes up THROUGH the snow (the cap used to bury it, leaving its progress bar floating)
  if (morph && morph.oldAlpha > 0.01 && pa.prevStage != null && pa.prevStage !== st.stage) put(atl.frames[pa.prevStage], morph.oldAlpha, sx * morph.oldScale, sy * morph.oldScale);
  put(fr, alpha, sx, sy);
  if (st.stage > 0) snowCap();
  if (st.kind === 'ripe' && alpha > 0.9) {                                // a soft shine over the fruit itself (additive, follows the sprite's shape): it reads as ripe even at phone size
    const br = 0.5 + 0.5 * Math.sin(t * 2.1 + pa.phase * 2); ctx.globalCompositeOperation = 'lighter'; put(fr, 0.10 + 0.10 * br * (m < 1 ? 0.3 : 1), sx, sy); ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

// status bubbles, progress bars: drawn after every bed so taller plants never cover them
export function drawIndicators(g, ctx, t) {
  const L = g.L, S = g.state;
  // IGS-3n/3o: a thirsty bubble that would sit on the hero's head / body is not drawn while she is out working (the camera now follows her to the top row, right under row-0 bubbles)
  const hsn = g.heroScreen(), hf = ATLAS.chars[S.hero || 'girl'].frames[0], hR = g.hero && g.hero.pos && !g.atPier ? { x0: hsn.x - hf.w * 0.34 * hsn.s - 28, x1: hsn.x + hf.w * 0.34 * hsn.s + 28, y0: hsn.y - hf.ay * hsn.s * 1.15 - 36, y1: hsn.y - 20 } : null;
  for (const P of L.plots) {
    const i = P.i, p = S.plots[i]; if (!p.unlocked || !p.crop || g.pa[i].hideCrop || !g.plotVisible(P)) continue;
    const st = g.status(i);
    const fh = ATLAS.crops[p.crop].frames[st.stage].h * cropScale(p.crop);
    if (st.kind === 'thirsty' && !(g.weather && (g.weather.rains || g.weather.snows))) {   // rain / melting snow waters it — no can icon
      const by = Math.sin(t * 3.2 + i) * 5, bY = P.y - Math.max(fh, 56) - 30 + by, B = L.board, sy = bY - (g.camY || 0);
      let bx = P.x;   // IGS-3k: a bubble under the screen-fixed order board steps out to its right edge instead of painting over the slate's text
      if (B && Math.abs(bx - B.x) < B.w / 2 + 6 + 30 && sy > B.y - B.h * 0.55 - 40 && sy < B.y + B.h * 0.45 + 30) bx = B.x + B.w / 2 + 6 + 32;
      if (hR && ((g.hero.cur && g.hero.cur.plot === i) || (bx > hR.x0 && bx < hR.x1 && sy > hR.y0 && sy < hR.y1))) continue;   // IGS-3o: no bubble on her (a 30% ghost still read as stuck on the can); the one she's on its way to is already handled
      ctx.save(); ctx.translate(bx, bY);
      ctx.beginPath(); ctx.moveTo(-8, 22); ctx.lineTo(0, 36); ctx.lineTo(8, 22); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 25); ctx.lineTo(0, 38); ctx.lineTo(9, 25); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke();
      drop(ctx, 0, 1, 1.05); ctx.restore();
    } else if (st.kind === 'growing') {
      // IGS-4: bigger, higher-contrast bar (it read as a thin dark line at 375x667): cream track, bright fill with a top highlight, dark rim
      const small = (g.L.H || 1334) < 1400, w = small ? 100 : 88, h = small ? 18 : 15, x = P.x - w / 2, y = Math.min((P.quad.bl.y + P.quad.br.y) / 2 - 16 - (h - 11), P.y + CONFIG.plots.cropBaseDy + 18);   // IGS-3b: right under the plant's foot
      rr(ctx, x, y + 2, w, h, h / 2); ctx.fillStyle = 'rgba(30,40,34,.28)'; ctx.fill();
      rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = 'rgba(255,250,232,.92)'; ctx.fill();
      if (st.progress > 0.01) { const fw = Math.max(h - 4, (w - 4) * st.progress); rr(ctx, x + 2, y + 2, fw, h - 4, (h - 4) / 2); ctx.fillStyle = st.progress > 0.85 ? '#f2b33a' : '#6cc63e'; ctx.fill();
        rr(ctx, x + 4, y + 3, Math.max(0, fw - 4), (h - 4) * 0.35, (h - 4) * 0.18); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill(); }
      rr(ctx, x, y, w, h, h / 2); ctx.lineWidth = 2.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
    }
  }
}

const WALK_SCALE = 1.08;      // pose frames are drawn a touch larger than the idle sprite so the apparent height matches
const POSE = { walkA: 0, walkB: 1, dig: 2, reach: 3, pullA: 4, pullB: 5, pourA: 6, pourB: 7, pourC: 8, pourD: 9, lookA: 10, lookB: 11 };
const CROUCH_SCALE = 1.2;     // crouching frames are drawn bigger: a kneeling hero would otherwise read tiny next to the crops
// pose changes cut cleanly (a cross-fade between two different poses looks like a ghost); only the settle into lookB / idle cross-fades, so nothing snaps upright
// Harvest body language, as [start time, frame, scale]: reach -> grip low -> lean back (pop) -> look at the fruit in both hands -> straighten up, happy -> idle
const harvestSeq = (long, pop) => long
  ? [[0, 'reach', CROUCH_SCALE], [0.1, 'pullA', CROUCH_SCALE], [pop - 0.07, 'pullB', WALK_SCALE * 1.03], [pop + 0.24, 'lookA', WALK_SCALE], [1.12, 'lookB', WALK_SCALE, 0.1], [1.42, 'idle', 1, 0.16]]
  : [[0, 'reach', CROUCH_SCALE], [0.1, 'pullA', CROUCH_SCALE], [pop - 0.07, 'pullB', WALK_SCALE * 1.03], [pop + 0.32, 'idle', 1, 0.12]];
// hero: walk cycle (2 frames + bob, mirrored when heading left); dig / reach / two-handed pull / look-at-fruit / watering poses; idle.
// Every pose gets a little life (rhythmic squash on the dig strokes, strain wobble on the pull, sway while pouring).
// IGS-3r: the hero's REAL drawn extent (opaque pixels of the frame, incl. the can / arms / hat), so "does she cover the order board" is
// answered from what is on screen, not from a guessed body box (the guessed box + 14px inset missed the can and hair over the slate)
const _fbox = new Map();
export function frameOpaqueBox(img, fr) {
  const key = (img && img.src || '') + ':' + fr.x + ',' + fr.y + ',' + fr.w + ',' + fr.h; let b = _fbox.get(key); if (b) return b;
  b = { x0: -fr.ax + fr.w * 0.12, x1: fr.w - fr.ax - fr.w * 0.12, y0: -fr.ay + fr.h * 0.04, y1: fr.h - fr.ay };     // fallback (no pixel access, e.g. a mini-game runtime)
  try {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(fr.w, fr.h) : Object.assign(document.createElement('canvas'), { width: fr.w, height: fr.h });
    const cx = c.getContext('2d'); cx.drawImage(img, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h); const d = cx.getImageData(0, 0, fr.w, fr.h).data;
    let x0 = fr.w, x1 = -1, y0 = fr.h, y1 = -1;
    for (let y = 0; y < fr.h; y += 2) for (let x = 0; x < fr.w; x += 2) if (d[(y * fr.w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= x0) b = { x0: x0 - fr.ax, x1: x1 + 2 - fr.ax, y0: y0 - fr.ay, y1: y1 + 2 - fr.ay };
  } catch (e) { /* keep the fallback */ }
  _fbox.set(key, b); return b;
}
const POSE_SCALE = { idle: 1, walkA: 1.08, walkB: 1.08, pourA: 1.08, pourC: 1.08, pourD: 1.08, reach: 1.2, pullA: 1.2, pullB: 1.08 * 1.03, lookA: 1.08, lookB: 1.08, dig: 1.2 };
export function heroBoxAt(g, x, fy, s, pose = 'idle', face = 1) {   // screen rect of the hero drawn with feet at (x, fy), base scale s
  const hero = g.state.hero || 'girl', atl = ATLAS.chars[hero], idle = pose === 'idle';
  const img = idle ? g.img[hero] : g.img[hero + 'Poses'], fr = idle ? atl.frames[0] : atl.poses.frames[POSE[pose]], sc = s * (POSE_SCALE[pose] || 1);
  if (!img || !fr) return { x0: x - 60 * s, x1: x + 60 * s, y0: fy - 390 * s, y1: fy };
  const b = frameOpaqueBox(img, fr);
  return face >= 0 ? { x0: x + b.x0 * sc, x1: x + b.x1 * sc, y0: fy + b.y0 * sc, y1: fy + b.y1 * sc } : { x0: x - b.x1 * sc, x1: x - b.x0 * sc, y0: fy + b.y0 * sc, y1: fy + b.y1 * sc };
}
export function boardSlateRect(g) {   // the readable part of the order board: wooden frame + slate + ledge + the badge / '+N' chips on its corners (posts excluded)
  const B = g.L.board; if (!B) return null;
  return { x0: B.x - B.w / 2 - 8, x1: B.x + B.w / 2 + 20, y0: B.y - B.h * 0.44 - 14, y1: B.y + B.h * 0.36 + 20 };
}
export const rectsHit = (a, b, pad = 0) => !!(a && b) && a.x1 > b.x0 - pad && a.x0 < b.x1 + pad && a.y1 > b.y0 - pad && a.y0 < b.y1 + pad;
export function drawHero(g, ctx, t) {
  const hero = g.state.hero || 'girl', atl = ATLAS.chars[hero], hc = g.hero, hsn = g.heroScreen(), m = g.motion, k = hsn.s / CONFIG.chars.heroScale;
  const act = g.heroAct, breath = Math.sin(t * 2) * 0.012, PF = atl.poses.frames;
  let layers = null, face = 1, bob = 0, lean = 0, sqx = 1, sqy = 1, held = 0;      // layers: [{img, fr, sc, a}] drawn bottom-up (two while cross-fading)
  const L1 = (name, scale, a = 1) => name === 'idle' ? { img: g.img[hero], fr: atl.frames[0], sc: hsn.s, a } : { img: g.img[hero + 'Poses'], fr: PF[POSE[name]], sc: hsn.s * scale, a };
  const idle = () => [L1('idle', 1)];
  layers = idle();
  if (hc.moving) {
    layers = [L1(Math.floor(hc.phase) % 2 ? 'walkB' : 'walkA', WALK_SCALE)]; face = hc.face;
    bob = Math.abs(Math.sin(hc.phase * Math.PI)) * 8 * k * (m < 1 ? 0.4 : 1); lean = 0.03;
  } else if (act && act.t < act.dur + 0.3) {
    const a = act.t, B = BEATS;
    if (act.kind === 'sow' && a < B.sow.sprout) {
      layers = [L1('dig', CROUCH_SCALE)];
      const stroke = a < B.sow.digB + 0.1 ? Math.abs(Math.sin(a * Math.PI * 4.2)) : (a > B.sow.patA - 0.05 && a < B.sow.patB ? Math.abs(Math.sin((a - B.sow.patA) * Math.PI * 7)) : 0);   // dig strokes, then pats
      sqy = 1 - 0.05 * stroke * m; sqx = 1 + 0.03 * stroke * m; lean = 0.045 * stroke * m;
    } else if (act.kind === 'harvest' && a > 0.02) {
      const seq = harvestSeq(!!act.long, B.harvest.pop); let i = 0; while (i + 1 < seq.length && a >= seq[i + 1][0]) i++;
      const u = i > 0 && seq[i][3] ? clamp((a - seq[i][0]) / seq[i][3]) : 1, cur = L1(seq[i][1], seq[i][2], u);
      layers = u < 1 ? [L1(seq[i - 1][1], seq[i - 1][2]), cur] : [cur];
      const nm = seq[i][1];
      if (nm === 'reach') sqy = 1 - 0.04 * Math.min(1, a / 0.1) * m;
      else if (nm === 'pullA') { sqy = 1 - 0.04 * m; lean = Math.sin(a * 70) * 0.012 * m; }                         // grip low, straining
      else if (nm === 'pullB') { const k2 = Math.min(1, (a - seq[i][0]) / 0.12); lean = -0.05 * k2 * m; sqy = 1 + 0.03 * Math.sin(Math.min(1, (a - B.harvest.pop) / 0.2) * Math.PI) * m; }   // leans back: it pops free
      else if (nm === 'lookA') { held = clamp((a - seq[i][0]) / 0.14); sqy = 1 - 0.012 * Math.sin((a - seq[i][0]) * 5) * m; lean = 0.02 * m; }              // looks down at the fruit, a little rock
      else if (nm === 'lookB') { held = 1 - clamp((a - seq[i][0]) / 0.1); lean = -0.012 * m; sqy = 1 + 0.012 * Math.sin((a - seq[i][0]) * 9) * m; }
    } else if (act.kind === 'water' && a < act.dur + 0.1) {
      const tilt = Math.min(1, Math.max(0, (a - 0.05) / 0.16)) * (a > act.dur - 0.2 ? Math.max(0, (act.dur - a) / 0.2) : 1);      // can tips forward, holds, tips back
      const nm = tilt < 0.3 ? 'pourA' : tilt < 0.75 ? 'pourC' : 'pourD', prev = tilt < 0.3 ? null : tilt < 0.75 ? 'pourA' : 'pourC';
      layers = [L1(nm, WALK_SCALE)]; lean = 0.03 * tilt * m + Math.sin(a * 9) * 0.008 * tilt * m; sqy = 1 - 0.012 * tilt * m;
      if (prev && Math.abs(tilt - (tilt < 0.75 ? 0.3 : 0.75)) < 0.08) layers = [L1(prev, WALK_SCALE), L1(nm, WALK_SCALE, 0.5 + (tilt - (tilt < 0.75 ? 0.3 : 0.75)) / 0.16)];
    } else if (act.kind === 'cast') {
      layers = [L1('reach', WALK_SCALE)]; lean = -0.06 * m; sqy = 1 - 0.02 * m;
    } else if (act.kind === 'reel') {
      layers = [L1('pullB', CROUCH_SCALE)]; lean = -0.05 * m; sqy = 1 + 0.02 * Math.sin(a * 10) * m;
    }
  }
  if (act && act.kind === 'water' && !hc.moving && act.t < act.dur + 0.3) face = act.face || 1;
  if (act && act.kind === 'harvest' && !hc.moving && act.t < act.dur + 0.3) face = act.face || 1;   // IGS-3p: a quick pick from the plant's right side (clear of the order board) is mirrored   // IGS-3d: left-edge column: she pours facing left from inside the field
  const pose = damp(act && !hc.moving ? heroPose(act.kind, act.t, act.dur) : { lean: 0, sx: 1, sy: 1, lift: 0 }, m);
  const hop = g.heroHop > 0 ? Math.sin((1 - g.heroHop / 0.3) * Math.PI) * 10 : 0;
  // IGS-3m: out in the field she follows the same rule as the plants (plotVisible): once her feet are above the lawn's top edge (the field scrolled down while she
  // works a top row) she has walked behind the hedge - fade her out instead of drawing her in the sky over the village
  const vis = heroVis(g, hsn); g._heroDrawn = { x: hsn.x, y: hsn.y, s: hsn.s, vis, f: (g._heroDrawn && g._heroDrawn.f || 0) + 1 }; if (vis <= 0.01) return;   // _heroDrawn: read by the per-frame regression sampler
  const a0 = g.heroAlpha == null ? 1 : g.heroAlpha;
  if (g.heroAlpha == null) { ctx.save(); ctx.globalAlpha *= vis; ctx.fillStyle = 'rgba(30,70,40,.22)'; ctx.beginPath(); ctx.ellipse(hsn.x, hsn.y - 2, 58 * k, 12 * k, 0, 0, 7); ctx.fill(); ctx.restore(); }
  { let bx = null; for (const Ly of layers) { const b = frameOpaqueBox(Ly.img, Ly.fr), sc = Ly.sc * pose.sx * sqx, yy = hsn.y - hop - pose.lift - bob, sy = Ly.sc * pose.sy * sqy;
      const r = face >= 0 ? { x0: hsn.x + b.x0 * sc, x1: hsn.x + b.x1 * sc } : { x0: hsn.x - b.x1 * sc, x1: hsn.x - b.x0 * sc }; r.y0 = yy + b.y0 * sy; r.y1 = yy + b.y1 * sy;
      bx = bx ? { x0: Math.min(bx.x0, r.x0), x1: Math.max(bx.x1, r.x1), y0: Math.min(bx.y0, r.y0), y1: Math.max(bx.y1, r.y1) } : r; } g._heroDrawn.box = bx; g._heroBoxLast = { box: bx, x: hsn.x, y: hsn.y }; }   // IGS-3r: real drawn extent (sampler + board check)
  for (const Ly of layers) {
    const fr = Ly.fr;
    ctx.save(); ctx.globalAlpha = Ly.a * a0 * vis; ctx.translate(hsn.x, hsn.y - hop - pose.lift - bob); ctx.rotate((lean + pose.lean) * face);       // pivot at the feet
    ctx.scale(face * Ly.sc * pose.sx * sqx * (1 - breath), Ly.sc * pose.sy * sqy * (1 + breath)); ctx.drawImage(Ly.img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h);
    if (act && act.cid && fr === PF[POSE.lookA]) {                                  // the harvested fruit, cupped in both hands (covers the little one baked into the sprite)
      const pic = iconFor(g, act.cid), pf = pic.fr, want = 46 / Ly.sc, s = Math.min(want / pf.w, want / pf.h) * (1 + 0.14 * Math.sin(clamp(held) * Math.PI) * m) * (1 + 0.03 * Math.sin(t * 5));   // never smaller than full size: it always covers the fruit baked into the sprite (no 1-frame show-through)
      ctx.drawImage(pic.img, pf.x, pf.y, pf.w, pf.h, (fr.hx * fr.w - fr.ax) - pf.w * s / 2, (fr.hy * fr.h - fr.ay) - pf.h * s / 2 - 4, pf.w * s, pf.h * s);
    }
    ctx.restore();
  }
  if (vis > 0.6 && act && act.kind === 'water' && act.plot != null && !hc.moving && act.t > 0.14 && act.t < act.dur - 0.16) drawStream(g, ctx, t, act);
}
export function heroVis(g, hsn = g.heroScreen()) {   // 1 = fully shown; 0 = behind the hedge (feet above the lawn top, same rule + margin as a plant's base)
  if (g.atPier || !g.hero || !g.hero.pos || globalThis.__noHeroCull) return 1;   // __noHeroCull: test hook (proves the regression check catches the old bug)
  const L = g.L, top = L.lawn.topAt(hsn.x) + 18; return clamp((hsn.y - top) / 36 + 0.0001);
}
// the water: a stream of drops along a falling arc from the spout to the plant; a little thicker in the middle of the pour
function drawStream(g, ctx, t, act) {
  const sp = g.spout(), tg = g.plotScreen(act.plot), ty = Math.max(tg.y + CONFIG.plots.cropBaseDy - 30, sp.y + 22), a = act.t, env = Math.min(1, (a - 0.14) / 0.1, (act.dur - 0.16 - a) / 0.1), n = g.motion < 1 ? 9 : 18;
  ctx.save(); ctx.globalAlpha = 0.85 * Math.max(0, env);
  for (let i = 0; i < n; i++) {
    const u = ((a * 2.6 + i / n) % 1), x = sp.x + (tg.x - sp.x) * u, y = sp.y + (ty - sp.y) * (u * u * 0.85 + u * 0.15), r = 2.8 + 1.7 * Math.sin(u * Math.PI);   // IGS-3f: finer drops so the seedling under them stays readable
    ctx.fillStyle = i % 3 ? '#bfe9ff' : '#ffffff'; ctx.beginPath(); ctx.ellipse(x, y, r * 0.8, r * 1.35, Math.atan2(ty - sp.y, tg.x - sp.x) * 0.3, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(205,240,255,0.5)'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath();
  for (let s = 0; s <= 10; s++) { const u = s / 10 * 0.9, x = sp.x + (tg.x - sp.x) * u, y = sp.y + (ty - sp.y) * (u * u * 0.85 + u * 0.15); s ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke(); ctx.restore();
}
export function drawCat(g, ctx, t) {
  // sit / sleep sprites + a painted 4-frame trot (feet really move). Sit art faces left, the walk art faces right.
  const C = g.cat, catA = ATLAS.chars.cat, sleeping = C.sleep && !C.walking, cf = catA.frames[sleeping ? 1 : 0];
  const cs = CONFIG.chars.catScale, breathe = Math.sin(t * (sleeping ? 1.2 : 2.4)) * 0.018, jump = C.hop > 0 ? Math.sin((1 - C.hop / 0.35) * Math.PI) * 24 : 0;
  const x = C.x, y = C.y, night = g.day && g.day.night > 0.05 ? g.day.night : 0;
  ctx.save(); ctx.fillStyle = 'rgba(30,70,40,' + (0.2 * (1 - 0.35 * night)) + ')'; ctx.beginPath(); ctx.ellipse(x, y - 2, C.walking ? 52 : 46, 9, 0, 0, 7); ctx.fill(); ctx.restore();
  ctx.save(); ctx.globalAlpha = 1 - 0.22 * night;
  if (C.walking && g.img.catWalk) {
    const W = ATLAS_R11.catWalk, fps = g.motion >= 1 ? 9 : 5, fr = W.frames[((t * fps) | 0) % W.frames.length], ws = cs * 0.92;
    ctx.translate(x, y - jump); ctx.scale(C.face > 0 ? 1 : -1, 1);
    drawFrame(ctx, g.img.catWalk, fr, 0, 0, ws, ws);
  } else {
    ctx.translate(x, y - jump); ctx.scale(C.face > 0 ? -1 : 1, 1);
    drawFrame(ctx, g.img.cat, cf, 0, 0, cs * (1 - breathe), cs * (1 + breathe));
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------- order chalkboard (screen space, by the well)
export function drawOrderBoard(g, ctx, t) {
  const B = g.L.board; if (!B) return;
  const ck = g.cine && g.cine.active && g.cine.kind === 'full' ? clamp((g.cine.p || 0) * 2.2, 0, 1) : 0;   // IGS-3j: the harvest close-up zooms the world - the screen-fixed slate fades out fast instead of being cut at the edge
  if (ck >= 0.999) return; const bf = 1 - 0.72 * (g.boardFade || 0);   // IGS-3q: see-through while she stands under it
  if (ck > 0 || bf < 0.999) { ctx.save(); ctx.globalAlpha *= (1 - ck) * bf; drawOrderBoardInner(g, ctx, t); ctx.restore(); return; }
  drawOrderBoardInner(g, ctx, t);
}
function drawOrderBoardInner(g, ctx, t) {
  const A0 = ctx.globalAlpha;   // IGS-3q: every alpha below is relative (absolute sets left the ledge + chips opaque while the board faded)
  const B = g.L.board;
  const open = g.ordersOpen | 0, ready = g.ordersReady | 0, happy = g.boardHappy || 0;
  const press = g.isPressed('board');
  const bob = happy > 0 ? Math.sin((1 - happy / 1.2) * Math.PI) * 10 : Math.sin(t * 1.6) * 1.5;
  const sc = press ? 0.97 : (happy > 0 ? 1 + 0.04 * Math.sin((1 - happy / 1.2) * Math.PI) : 1);
  ctx.save(); ctx.translate(B.x, B.y + bob); ctx.scale(sc, sc);
  // soft shadow on the grass
  ctx.fillStyle = 'rgba(30,50,40,.22)'; ctx.beginPath(); ctx.ellipse(0, B.h * 0.48, B.w * 0.42, 10, 0, 0, 7); ctx.fill();
  // posts
  ctx.fillStyle = '#6b4224'; ctx.fillRect(-B.w * 0.38, 10, 12, B.h * 0.42); ctx.fillRect(B.w * 0.38 - 12, 10, 12, B.h * 0.42);
  ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 3; ctx.strokeRect(-B.w * 0.38, 10, 12, B.h * 0.42); ctx.strokeRect(B.w * 0.38 - 12, 10, 12, B.h * 0.42);
  // wooden frame
  const fw = B.w, fh = B.h * 0.8, fx = -fw / 2, fy = -fh * 0.55;   // IGS-3e: taller slate so a tall 2nd-row icon (eggplant) never sits on the rail
  rr(ctx, fx - 6, fy - 6, fw + 12, fh + 12, 14); ctx.fillStyle = '#8a5527'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#3a2412'; ctx.stroke();
  // chalkboard
  rr(ctx, fx, fy, fw, fh, 10); ctx.fillStyle = '#2f4a3a'; ctx.fill();
  rr(ctx, fx + 4, fy + 4, fw - 8, fh - 8, 8); ctx.fillStyle = '#3a5c48'; ctx.fill();
  // chalk title
  text(ctx, '订单', 0, fy + 28, { size: 26, fill: '#f2f0e4', align: 'center', weight: 700 });
  ctx.globalAlpha = A0 * 0.55; ctx.strokeStyle = '#d9d4c0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-34, fy + 38); ctx.lineTo(34, fy + 38); ctx.stroke(); ctx.globalAlpha = A0;
  // r12b: what people want, readable as a list — one chalk row per order: the painted item, ×qty, and a gold tick when you already have enough
  const all = (g.state.orders && g.state.orders.list) || [], list = all.slice(0, 2);
  list.forEach((o, i) => {
    const yy = fy + 62 + i * 40, have = stockOf(g.state, o.cropId) >= o.qty;
    if (FISH_BY_ID[o.cropId]) { ctx.fillStyle = 'rgba(236,244,240,.22)'; ctx.beginPath(); ctx.ellipse(-36, yy, 27, 17, 0, 0, 7); ctx.fill(); ctx.save(); ctx.translate(-36, yy); ctx.rotate(-0.35); drawIcon(g, ctx, o.cropId, 0, 0, 50, 1); ctx.restore(); }   // IGS-3c: a long thin fish needs a bigger box + a pale chalk patch to read on the dark board
    else drawIcon(g, ctx, o.cropId, -36, yy, 34, 1);
    text(ctx, '×' + o.qty, -12, yy + 1, { size: 24, fill: '#f2f0e4', align: 'left', weight: 700 });
    if (have) { const cx = 38, cy = yy; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, 7); ctx.fillStyle = '#ffd36a'; ctx.fill(); ctx.strokeStyle = '#2f4a3a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 5, cy); ctx.lineTo(cx - 1, cy + 4); ctx.lineTo(cx + 6, cy - 4); ctx.stroke(); }
  });
  if (!open) {
    text(ctx, '今日已清', 0, fy + fh * 0.62, { size: 18, fill: 'rgba(242,240,228,.7)', align: 'center', weight: 600 });
  }
  // happy hearts after a delivery
  if (happy > 0) {
    const u = 1 - happy / 1.2;
    ctx.globalAlpha = A0 * Math.max(0, 1 - u);
    star4(ctx, fw / 2 + 10, fy + 20 - u * 18, 13, 1); star4(ctx, -fw / 2 - 8, fy + 34 - u * 22, 10, 1);   // IGS-3b: painted sparkles beside the board (the rising ✦ glyphs drifted up under the coin pill on 375)
    ctx.globalAlpha = A0;
  }
  // chalk ledge
  rr(ctx, fx - 4, fy + fh - 6, fw + 8, 14, 6); ctx.fillStyle = '#a86f35'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#5a3416'; ctx.stroke();
  // more orders inside: a chalk-white chip ON TOP of the frame's bottom-right corner (IGS-3l: it was drawn before the ledge, which hid all but a crescent)
  if (all.length > 2) { const cx = fw / 2 + 2, cy = fy + fh + 2; ctx.fillStyle = 'rgba(30,20,10,.25)'; ctx.beginPath(); ctx.arc(cx + 1, cy + 3, 17, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 7); ctx.fillStyle = '#f2f0e4'; ctx.fill(); ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, '+' + (all.length - 2), cx, cy + 1, { size: 18, fill: '#3a5c48', align: 'center', weight: 800 }); }
  // badge when ready to deliver
  if (ready > 0 && happy <= 0) {
    const bx = fw * 0.42, by = fy + 6, pulse = 1 + 0.06 * Math.sin(t * 3.4);
    ctx.save(); ctx.translate(bx, by); ctx.scale(pulse, pulse);
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.fillStyle = C.tomato; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(ctx, String(ready), 0, 1, { size: 20, fill: '#fff', align: 'center' });
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------- ambient life
const BFLY = [['#ffd84a', '#b8770e'], ['#fbfaf2', '#3c3c3c'], ['#ffa04a', '#5a3518']];   // brimstone, cabbage white, small tortoiseshell: saturated enough to read as insects, not paper
export function drawButterflies(g, ctx, t) {               // world coords (call inside translate(0, -camY))
  for (const b of g.flyers.list) {
    if (b.kind !== 'butterfly') continue;
    const a = Math.min(1, b.life / 0.8) * (b.fade < 1 ? Math.max(0, b.fade) : 1); if (a < 0.02) continue;
    const resting = b.rest > 0, flap = resting ? 0.35 + 0.35 * Math.max(0, Math.sin(b.t * 1.7)) : Math.abs(Math.sin(b.t * 15)), [c1, c2] = BFLY[b.hue];
    const dir = b.tx >= b.x ? 1 : -1;
    const hy = resting ? 0 : Math.sin(b.t * 5) * 2;
    if (!resting) { ctx.save(); ctx.globalAlpha *= a * 0.26; ctx.fillStyle = '#203010'; ctx.beginPath(); ctx.ellipse(b.x + 6, b.y + 48, 10 * (0.4 + 0.6 * flap), 3.5, 0, 0, 7); ctx.fill(); ctx.restore(); }   // tiny shadow on the ground: it's flying
    const sp = r13Sprite(g, 'butterflies', ['brimstone', 'cabbage', 'tortoise'][b.hue % 3]);
    if (sp) {                          // r13: painted butterfly (top view); each wing half folds about the body (cos-squash), body turns toward where it's going
      const want = resting ? -0.15 * dir : Math.atan2(b.tx - b.x, -(b.ty - b.y) - 40) * 0.6; b.ang = b.ang == null ? want : b.ang + (want - b.ang) * 0.08;
      const fr = sp.fr, k = 46 / fr.w, half = fr.w / 2, fold = resting ? 0.25 + 0.75 * (1 - flap * 0.9) : 0.12 + 0.88 * flap;
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(b.x, b.y + hy); ctx.rotate(b.ang); ctx.scale(k, k * (resting ? 0.92 : 0.86));
      for (const side of [-1, 1]) { ctx.save(); ctx.scale(fold, 1);
        if (side < 0) ctx.drawImage(sp.img, fr.x, fr.y, half, fr.h, -half, -fr.h / 2, half, fr.h); else ctx.drawImage(sp.img, fr.x + half, fr.y, half, fr.h, 0, -fr.h / 2, half, fr.h);
        if (fold < 0.6) { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = 'rgba(40,30,20,' + (0.25 * (0.6 - fold)) + ')'; ctx.fillRect(side < 0 ? -half : 0, -fr.h / 2, half, fr.h); }   // a wing turned edge-on catches less light
        ctx.restore(); }
      ctx.restore(); continue;
    }
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(b.x, b.y + hy); ctx.scale(dir * 1.55, 1.55); ctx.rotate(-0.25);
    for (const side of [-1, 1]) {      // forewing (rounded teardrop with a dark tip band + white dots) and hindwing; flap = squash in x
      ctx.save(); ctx.scale(side * (0.18 + 0.82 * flap), 1);
      ctx.beginPath(); ctx.moveTo(0.5, -2); ctx.bezierCurveTo(4, -15, 15, -17, 16, -10); ctx.bezierCurveTo(16.5, -5, 9, -1, 0.5, 0); ctx.closePath();
      ctx.fillStyle = c1; ctx.fill(); ctx.save(); ctx.clip(); ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(17, -14, 5, 0, 7); ctx.fill(); ctx.restore();
      ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(60,40,30,.75)'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.5, 0); ctx.bezierCurveTo(8, 0, 12, 4, 10, 9); ctx.bezierCurveTo(7, 12, 2, 8, 0.5, 2); ctx.closePath();
      ctx.fillStyle = c1; ctx.fill(); ctx.strokeStyle = 'rgba(60,40,30,.75)'; ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = '#4a3428'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 7); ctx.stroke();
    ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -5); ctx.quadraticCurveTo(-2, -10, -4, -12); ctx.moveTo(0, -5); ctx.quadraticCurveTo(2, -10, 4, -12); ctx.stroke();
    ctx.restore();
  }
}
export function drawFireflies(g, ctx, t) {               // world coords, drawn AFTER the night overlay so they glow
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const b of g.flyers.list) {
    if (b.kind !== 'firefly') continue;
    const a = Math.min(1, b.life / 1.5) * (b.fade < 1 ? Math.max(0, b.fade) : 1) * (0.35 + 0.65 * Math.max(0, Math.sin(b.t * 1.6 + b.hue * 2))) * g.day.night; if (a < 0.03) continue;
    const gr = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 16); gr.addColorStop(0, 'rgba(236,255,170,' + 0.9 * a + ')'); gr.addColorStop(0.3, 'rgba(200,255,120,' + 0.35 * a + ')'); gr.addColorStop(1, 'rgba(200,255,120,0)');
    ctx.fillStyle = gr; ctx.fillRect(b.x - 16, b.y - 16, 32, 32);
  }
  ctx.restore();
}
export function drawBird(g, ctx, t) {                   // screen coords: the little sparrow at the well
  const B = g.bird; if (!B.visible) return;
  const fly = B.flying, flap = fly ? Math.sin(t * 26) : 0, peck = B.peck > 0 ? Math.sin((1 - B.peck / 0.35) * Math.PI) : 0;
  ctx.save(); ctx.translate(B.x, B.y); ctx.scale(B.face * 0.9, 0.9);
  if (!fly) { ctx.fillStyle = 'rgba(40,30,20,.18)'; ctx.beginPath(); ctx.ellipse(0, 1, 11, 3, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#7a5a3c'; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-20, -4 + (fly ? 0 : 2)); ctx.lineTo(-17, -11); ctx.closePath(); ctx.fill();   // tail
  ctx.beginPath(); ctx.ellipse(0, -9, 11, 8, -0.15, 0, 7); ctx.fillStyle = '#9a7552'; ctx.fill();                                                        // body
  ctx.beginPath(); ctx.ellipse(2, -6, 7, 4.5, -0.1, 0, 7); ctx.fillStyle = '#f2e4cc'; ctx.fill();                                                          // belly
  const hx = 8 + peck * 3, hy = -16 + peck * 9; ctx.beginPath(); ctx.arc(hx, hy, 6, 0, 7); ctx.fillStyle = '#8a6646'; ctx.fill();
  ctx.beginPath(); ctx.arc(hx + 1.5, hy + 2, 3.2, 0, 7); ctx.fillStyle = '#f2e4cc'; ctx.fill();
  ctx.fillStyle = '#2a1c12'; ctx.beginPath(); ctx.arc(hx + 2.4, hy - 1, 1.3, 0, 7); ctx.fill();
  ctx.fillStyle = '#e0a040'; ctx.beginPath(); ctx.moveTo(hx + 5, hy - 1); ctx.lineTo(hx + 10, hy + 0.5); ctx.lineTo(hx + 5, hy + 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6b4c30';
  if (fly) { ctx.beginPath(); ctx.moveTo(-4, -12); ctx.lineTo(6, -12); ctx.lineTo(-2, -12 - 16 * flap); ctx.closePath(); ctx.fill(); }
  else { ctx.beginPath(); ctx.ellipse(-2, -10, 7, 4, -0.3, 0, 7); ctx.fill(); ctx.strokeStyle = '#c08a50'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-1, -1); ctx.lineTo(-2, 2); ctx.moveTo(3, -1); ctx.lineTo(3, 2); ctx.stroke(); }
  ctx.restore();
}
export function drawGust(g, ctx, t) {                    // a few faint wind streaks riding the gust front (screen coords, above the field)
  const G = g.gust; if (!G.on || g.motion < 1) return;
  const Lo = g.L, top = Lo.lawn.top + 60, bot = Lo.lawn.bot - 160;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = 2.5;
  for (let k = 0; k < 3; k++) {
    const y = top + (bot - top) * ((k * 0.37 + 0.2) % 1), x = G.x - k * 70 - 40, a = 0.22 * Math.max(0, Math.min(1, (x + 100) / 200, (Lo.W + 100 - x) / 200));
    if (a <= 0.01) continue; ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'; ctx.beginPath();
    for (let s = 0; s <= 8; s++) { const u = s / 8, px = x - 140 + u * 140, py = y + Math.sin(u * 5 + t * 3 + k) * 6 - u * 8; s ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------- yard decor (screen space, fixed slots on painted yard)
export function drawDecorYard(g, ctx, t) {
  // painted props on fixed, grounded slots; smaller further up the yard (same perspective as the field) + a contact shadow
  const S = g.state; if (!S || !S.decor || !g.img.decorS) return;
  if (g.isFestival && g.isFestival()) drawFestival(g, ctx, t);
  const bx = g.L.lawn.box, k0 = bx.w / 750, pops = g.decorPop || {}, night = g.day ? g.day.night || 0 : 0;
  const list = DECOR.filter(d => isPlaced(S, d.id) && (!d.snowOnly || isSnow(g))).map(d => ({ d, ...decorSpot(g, d) })).sort((a, b) => a.y - b.y);   // a snowman only stands there on snow days
  for (const { d, x, y, persp } of list) {
    const ic = iconFor(g, d.id); if (!ic) continue;
    const img = ic.img, fr = ic.fr; let sc = d.size * k0 * persp / Math.max(fr.w, fr.h);
    const pop = pops[d.id];
    if (pop != null) { const u = Math.min(1, pop); sc *= g.motion < 1 ? 0.85 + 0.15 * u : (u < 0.55 ? 0.55 + 0.7 * (u / 0.55) : 1.25 - 0.25 * ((u - 0.55) / 0.45)); }
    const flat = d.id === 'path_stones';
    ctx.save(); ctx.fillStyle = 'rgba(30,45,30,' + (flat ? 0.10 : 0.22) * (1 - 0.4 * night) + ')';
    ctx.beginPath(); ctx.ellipse(x, y - 2, fr.w * sc * (flat ? 0.5 : 0.42), Math.max(5, fr.h * sc * 0.07), 0, 0, 7); ctx.fill(); ctx.restore();
    ctx.save(); ctx.globalAlpha = 1 - 0.18 * night;
    if (d.id === 'shell_chime' && g.motion >= 1) {            // the shells sway a little in the breeze (pivot at the stand's foot, tiny angle)
      const gust = g.gust ? g.gust.at(x) : 0; ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.7) * 0.012 + gust * 0.02); ctx.translate(-x, -y); }
    ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, x - fr.ax * sc, y - fr.ay * sc, fr.w * sc, fr.h * sc);
    if (d.id === 'mailbox' && g.mailReady) {                  // flag up + a letter peeking out when today's letter has arrived
      const bob = g.motion >= 1 ? Math.sin(t * 3) * 3 : 0, lx = x + fr.w * sc * 0.02, ly = y - fr.h * sc * 0.9 + bob;
      ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#c9a77a'; ctx.lineWidth = 2; ctx.save(); ctx.translate(lx, ly); ctx.rotate(-0.12);
      ctx.fillRect(-22, -14, 44, 28); ctx.strokeRect(-22, -14, 44, 28); ctx.beginPath(); ctx.moveTo(-22, -14); ctx.lineTo(0, 2); ctx.lineTo(22, -14); ctx.stroke();
      ctx.fillStyle = '#e8603c'; ctx.beginPath(); ctx.arc(0, 2, 5, 0, 7); ctx.fill(); ctx.restore();
      g.hit('mailbox', { x: x - 60, y: y - fr.h * sc - 40, w: 120, h: fr.h * sc + 50 }, () => g.openMail());
    }
    ctx.restore();
  }
}
// IGS-4 晴海祭: paper lanterns on sagging strings over the hedge (screen space, like the painted yard). Returns lantern centres for the night glow.
export function festivalLanterns(g) {
  const F = CONFIG.festival, bx = g.L.lawn.box, out = []; if (!F) return out;
  F.strings.forEach(([a, b], si) => { const A = { x: bx.x + a[0] * bx.w, y: bx.y + a[1] * bx.h }, B = { x: bx.x + b[0] * bx.w, y: bx.y + b[1] * bx.h }, sag = Math.hypot(B.x - A.x, B.y - A.y) * 0.08;
    for (let i = 0; i <= 24; i++) { const u = i / 24; out.push({ wire: si, u, x: A.x + (B.x - A.x) * u, y: A.y + (B.y - A.y) * u + Math.sin(u * Math.PI) * sag }); } });
  return out;
}
function drawFestival(g, ctx, t) {
  const F = CONFIG.festival, pts = festivalLanterns(g), night = g.day ? Math.max(g.day.night || 0, (g.day.golden || 0) * 0.5) : 0, m = g.motion >= 1;
  ctx.save(); const bx = g.L.lawn.box, ph = (F.poleH || 0.05) * bx.h;
  for (const [a, b] of F.strings) for (const q of [a, b]) { const x = bx.x + q[0] * bx.w, y = bx.y + q[1] * bx.h;   // bamboo poles: the wire is tied to something you can see
    ctx.fillStyle = 'rgba(30,45,30,.22)'; ctx.beginPath(); ctx.ellipse(x, y + ph, 9, 3.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#a8894a'; ctx.fillRect(x - 3.5, y - 6, 7, ph + 6); ctx.fillStyle = '#7d6332'; ctx.fillRect(x - 3.5, y + ph * 0.45, 7, 2.5); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x - 2.5, y - 5, 2, ph + 4); }
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(60,40,28,.7)';
  for (let w = 0; w < F.strings.length; w++) { const ws = pts.filter(p => p.wire === w); ctx.beginPath(); ws.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    for (let k = 1; k <= F.perString; k++) { const p = ws[Math.round(k / (F.perString + 1) * 24)], sw = m ? (Math.sin(t * (F.swayHz || 0.32) * 2 * Math.PI + k * 0.9 + w * 1.7) * 0.75 + Math.sin(t * 0.9 + k * 1.6) * 0.25) * (F.sway || 0.06) : 0, col = F.colors[(k + w) % F.colors.length];
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(sw); ctx.strokeStyle = 'rgba(60,40,28,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 8); ctx.stroke();
        ctx.fillStyle = '#3a2a1e'; ctx.fillRect(-7, 7, 14, 4); ctx.fillRect(-7, 33, 14, 4);
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 22, 12, 13, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(80,40,20,.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, 22, 6, 13, 0, 0, 7); ctx.stroke();
        const fk = m ? 1 - (F.flicker || 0) * (0.5 + 0.5 * Math.sin(t * 7.3 + k * 2.9 + w)) * (0.6 + 0.4 * Math.sin(t * 3.1 + k * 1.3)) : 1;   // IGS-4b warm flicker
        if (night > 0.05) { ctx.fillStyle = 'rgba(255,236,170,' + (0.62 * night * fk) + ')'; ctx.beginPath(); ctx.ellipse(0, 22, 9, 10, 0, 0, 7); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-4, 17, 3, 5, -0.3, 0, 7); ctx.fill(); ctx.restore(); } }
  ctx.restore();
}
export function festivalLanternCentres(g, t = 0) { const F = CONFIG.festival, pts = festivalLanterns(g), out = []; for (let w = 0; w < F.strings.length; w++) { const ws = pts.filter(p => p.wire === w); for (let k = 1; k <= F.perString; k++) { const p = ws[Math.round(k / (F.perString + 1) * 24)], sw = g.motion >= 1 ? (Math.sin(t * (F.swayHz || 0.32) * 2 * Math.PI + k * 0.9 + w * 1.7) * 0.75 + Math.sin(t * 0.9 + k * 1.6) * 0.25) * (F.sway || 0.06) : 0; out.push({ x: p.x - Math.sin(sw) * 22, y: p.y + Math.cos(sw) * 22 }); } } return out; }   // IGS-4b: glow follows the swaying lantern
// screen position + perspective factor of a decor slot (the cat bed sits where the cat lives)
export function decorSpot(g, d) {
  const bx = g.L.lawn.box;
  if (d.cat) { const h = g.cat ? g.cat.home : g.L.cat; return { x: h.x + 6, y: h.y + 8, persp: 0.95 }; }
  const fy = d.fy;
  return { x: bx.x + d.fx * bx.w, y: bx.y + fy * bx.h, persp: 0.45 + 0.55 * Math.max(0, Math.min(1, (fy - 0.2) / 0.66)) };
}

// IGS-3: night tint for the ENVIRONMENT only (lawn, hedges, field, decor) — drawn before crops / hero / cat, so the yard turns a
// moonlit teal-blue while the plants and the characters keep their own colours under the lighter global grade.
export function drawNightEnv(g, ctx) {
  const n = g.day ? g.day.night : 0; if (n < 0.02 || g.atPier) return; const W = g.L.W, H = g.L.H;
  ctx.save();
  ctx.globalCompositeOperation = 'hue'; ctx.fillStyle = 'rgba(40, 96, 190, ' + (0.55 * n) + ')'; ctx.fillRect(-W, -H, W * 3, H * 3);
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(96, 122, 190, ' + (0.45 * n) + ')'; ctx.fillRect(-W, -H, W * 3, H * 3);
  ctx.restore();
}
export function drawDayLight(g, ctx, t) {
  // Time-of-day grade over the WHOLE world (lawn, hedges, trees, path, flowers, field, hero, cat).
  // Multiply alone cannot cool the yellow-green lawn (it has almost no blue to scale), which is why
  // night used to read as "dark soil, daylight grass". A source-over cool veil adds blue and darkens evenly.
  const D = g.day, Lo = g.L, W = Lo.W, H = Lo.H, bx = Lo.lawn.box, X0 = -W, Y0 = -H, WW = W * 3, HH = H * 3;
  const at = (fx, fy) => [bx.x + fx * bx.w, bx.y + fy * bx.h];
  ctx.save();
  if (D.day > 0.02) { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,252,236,' + (0.10 * D.day) + ')'; ctx.fillRect(X0, Y0, WW, HH); }   // after-rain: a touch brighter and cleaner, no hue shift

  if (D.dawn > 0.02) {                                                // lower pink-peach light, cool shadows, a soft mist — must read at phone size
    const d = D.dawn;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(42, 32, 62, ' + (0.24 * d) + ')'; ctx.fillRect(X0, Y0, WW, HH);   // the sun is still low
    ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255, 152, 162, ' + (0.58 * d) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    // cool shadow side (the low sun comes from the sea at the top; shadows fall toward the path)
    ctx.globalCompositeOperation = 'multiply';
    const sh = ctx.createLinearGradient(0, 0, 0, H);
    sh.addColorStop(0, 'rgba(230, 220, 255, 0)'); sh.addColorStop(0.35, 'rgba(186, 188, 230, ' + (0.10 * d) + ')'); sh.addColorStop(1, 'rgba(140, 150, 210, ' + (0.28 * d) + ')');
    ctx.fillStyle = sh; ctx.fillRect(X0, Y0, WW, HH);
    // warm low sun over the harbour
    ctx.globalCompositeOperation = 'screen';
    const sx = W * 0.28, sy = bx.y + 0.02 * bx.h, sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.55);
    sun.addColorStop(0, 'rgba(255, 186, 165, ' + (0.22 * d) + ')'); sun.addColorStop(0.45, 'rgba(255, 170, 180, ' + (0.08 * d) + ')'); sun.addColorStop(1, 'rgba(255, 178, 188, 0)');
    ctx.fillStyle = sun; ctx.fillRect(X0, Y0, WW, HH);
    // gentle mist: a band over the sea, a softer one across the field
    ctx.globalCompositeOperation = 'source-over';
    const mist = (y, h, a) => { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(255, 236, 240, 0)'); g.addColorStop(0.5, 'rgba(255, 236, 240, ' + a + ')'); g.addColorStop(1, 'rgba(255, 236, 240, 0)'); ctx.fillStyle = g; ctx.fillRect(X0, y, WW, h); };
    mist(bx.y - 10, 200, 0.14 * d);
    mist(Lo.lawn.top + 40, 260, 0.10 * d);
  }

  if (D.golden > 0.02) {                                              // warm, clear, see-through — same family as the after-rain light, over every layer
    const gld = D.golden;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(255, 150, 70, ' + (0.10 * gld) + ')'; ctx.fillRect(X0, Y0, WW, HH);  // a little added warmth so the lawn goes golden too (not just the soil)
    ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = 'rgba(255, 150, 50, ' + (0.38 * gld) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(255, 214, 160, ' + (0.30 * gld) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'screen'; const sx = W * 0.1, sy = -H * 0.04, gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.8);
    gr.addColorStop(0, 'rgba(255, 206, 120, ' + (0.34 * gld) + ')'); gr.addColorStop(0.45, 'rgba(255, 170, 90, ' + (0.14 * gld) + ')'); gr.addColorStop(1, 'rgba(255, 170, 90, 0)'); ctx.fillStyle = gr; ctx.fillRect(X0, Y0, WW, HH);
  }

  const n0 = D.night, pk = g.atPier ? (g._pierNightK || 0) : 0, n = Math.max(0, n0 - 0.72 * pk);   // IGS-4: the lantern-lit pier painting is already night - grade it lightly
  if (n0 > 0.02) {
    // IGS-3: pretty moonlit blue, not grey murk — a deep blue MULTIPLY darkens while keeping colours (no source-over grey veil, no
    // saturation drain), then a thin navy veil only for the blue cast; warm accents (windows, lanterns, fireflies) come on top.
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(70, 92, 170, ' + (0.50 * n) + ')'; ctx.fillRect(X0, Y0, WW, HH);       // darken, keep colour
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = 'rgba(10, 34, 70, ' + (0.18 * n) + ')'; ctx.fillRect(X0, Y0, WW, HH);         // moonlit blue-teal in the shadows (lawn goes teal, reds stay red, soil stays earthy)
    // 3. soft moonlight, a little stronger toward the sea
    ctx.globalCompositeOperation = 'soft-light';
    const moon = ctx.createLinearGradient(0, 0, 0, H);
    moon.addColorStop(0, 'rgba(170, 190, 230, ' + (0.18 * n) + ')'); moon.addColorStop(0.45, 'rgba(150, 170, 210, ' + (0.08 * n) + ')'); moon.addColorStop(1, 'rgba(130, 150, 190, ' + (0.04 * n) + ')');
    ctx.fillStyle = moon; ctx.fillRect(X0, Y0, WW, HH);
    // r12b: a pool of moonlight over the yard (screen, cool blue) so crops and the field stay readable — pretty blue night, not murk
    if (!g.atPier) { ctx.globalCompositeOperation = 'screen'; const mx = W * 0.62, my = Lo.lawn.top + (Lo.lawn.bot - Lo.lawn.top) * 0.45, mr = H * 0.6, mp = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mp.addColorStop(0, 'rgba(96, 140, 180, ' + (0.24 * n) + ')'); mp.addColorStop(0.6, 'rgba(70, 110, 160, ' + (0.09 * n) + ')'); mp.addColorStop(1, 'rgba(70, 110, 160, 0)'); ctx.fillStyle = mp; ctx.fillRect(X0, Y0, WW, HH); }
    // 4. warm lanterns / windows (additive). Hero and cat are already graded; a tight warm rim lifts them so they don't get lost.
    ctx.globalCompositeOperation = 'lighter';
    const glow = (x, y, r, col, a) => { const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(0.28, 'rgba(' + col + ',' + a * 0.42 + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    if (!g.atPier) {
    CONFIG_DAY.glowWindows.forEach(([fx, fy], k) => { const [x, y] = at(fx, fy), fl = 0.85 + 0.15 * Math.sin(t * 1.3 + k * 2.1); glow(x, y, 26, '255,196,110', 0.75 * n * fl); glow(x, y, 7, '255,236,180', 0.9 * n); });
    CONFIG_DAY.glowLanterns.forEach(([fx, fy, s], k) => { const [x, y] = at(fx, fy), fl = 0.9 + 0.1 * Math.sin(t * 2.3 + k); glow(x, y, 150 * s, '255,178,90', 0.30 * n * fl); glow(x, y, 16 * s, '255,236,180', 0.85 * n); });
    if (g.isFestival && g.isFestival()) festivalLanternCentres(g, t).forEach((p, k) => { const fl = 0.9 + 0.1 * Math.sin(t * 2.4 + k * 1.3) - 0.14 * (0.5 + 0.5 * Math.sin(t * 6.7 + k * 2.3)) * (0.5 + 0.5 * Math.sin(t * 2.9 + k)); glow(p.x, p.y, 70, '255,170,90', 0.32 * n * fl); glow(p.x, p.y, 10, '255,236,190', 0.8 * n); });   // IGS-4 晴海祭
    glowingDecor(g.state).forEach((d, k) => { const sp = decorSpot(g, d), lh = d.size * (g.L.lawn.box.w / 750) * sp.persp * 0.62, x = sp.x - lh * 0.12, y = sp.y - lh, fl = 0.88 + 0.12 * Math.sin(t * 2.1 + k * 1.7); glow(x, y, 120 * sp.persp + 40, '255,178,90', 0.34 * n * fl); glow(x, y, 16, '255,236,180', 0.9 * n); });
    }
    if (g.atPier) drawPierNight(g, ctx, t, n0, glow, pk);
    const hs = g.heroScreen(), hx = hs.x + 8, hy = hs.y - 150 * hs.s / CONFIG.chars.heroScale;
    if (!g.atPier) { glow(hx + 18, hy, 80, '255,214,160', 0.18 * n);          // tight lantern rim on the hero
    glow(hx, hy, 220, '255,190,130', 0.08 * n); }              // a light lift, so the grade stays but she isn't lost
    if (g.cat && !g.atPier) glow(g.cat.x, g.cat.y - 40, 70, '255,186,120', 0.05 * n);   // cat stays in the night grade; only a tiny warm hint
    if (!g.atPier) glow(g.L.hero.x + 40, g.L.hero.y - 20, 240, '255,184,110', 0.09 * n);   // the path home stays a little warm
    if (!g.atPier) { const s = CONFIG.bg.sea, x0 = bx.x + s[0] * bx.w, x1 = bx.x + s[2] * bx.w, y0 = bx.y + s[1] * bx.h, y1 = bx.y + s[3] * bx.h;
    for (let i = 0; i < 8; i++) { const a = Math.max(0, Math.sin(t * 0.9 + i * 2.3)); if (a < 0.4) continue; const x = x0 + (x1 - x0) * ((i * 0.41 + 0.1) % 1), y = y0 + (y1 - y0) * ((i * 0.57) % 1); ctx.fillStyle = 'rgba(200,220,255,' + 0.5 * a * n + ')'; ctx.fillRect(x - 6 * a, y, 12 * a, 1.6); } }
  }

  
  // ---- weather grade on top of the day cycle (same full-world rect; never the HUD) ----
  const WX = g.weather && g.weather.kind;
  if (WX === 'rain') {
    const r = 1 - 0.25 * n;                                         // a touch softer at night so lanterns still read
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(28, 42, 68, ' + (0.22 * r) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(140, 160, 190, ' + (0.28 * r) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(90, 120, 160, ' + (0.18 * r) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'source-over';
    const mist = ctx.createLinearGradient(0, bx.y, 0, bx.y + bx.h * 0.22);
    mist.addColorStop(0, 'rgba(200, 220, 240, ' + (0.14 * r) + ')'); mist.addColorStop(1, 'rgba(200, 220, 240, 0)');
    ctx.fillStyle = mist; ctx.fillRect(X0, bx.y - 20, WW, bx.h * 0.28);
  } else if (WX === 'snow') {
    // IGS-3: the winter painting + snowfield already ARE the snow; the grade is only a crisp cool lift. No milky veil, no colour drain:
    // the hero, the crops and the cat keep their colours (the old veil made plants look withered and the hero washed out).
    const r = 1 - 0.8 * n;
    ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,' + (0.08 * r) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(226, 238, 255, ' + (0.22 * r) + ')'; ctx.fillRect(X0, Y0, WW, HH);
    ctx.globalCompositeOperation = 'screen';
    const lift = ctx.createLinearGradient(0, 0, 0, H * 0.4);
    lift.addColorStop(0, 'rgba(255, 255, 255, ' + (0.14 * r) + ')'); lift.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = lift; ctx.fillRect(X0, Y0, WW, H * 0.4 - Y0);
  }
  ctx.restore();
}

// r12: night at the pier is a reason to go fishing at night — a moon and its path on the water, the town's windows lit across the bay,
// a lantern on the post beside you. (called inside the night grade, composite = lighter)
const PIER_NIGHT = { moon: [0.64, 0.165], lantern: [488, 880], windows: [[455, 262], [478, 292], [512, 255], [540, 300], [566, 270], [598, 248], [612, 296], [646, 262], [668, 305], [700, 272], [722, 300], [395, 292], [430, 300], [742, 250]] };
function drawPierNight(g, ctx, t, n0, glow, pk = 0) {
  const G = pierGeom(g), Lo = g.L, m = g.motion >= 1, hy = G.oy + PIER.horizon * G.s;
  // IGS-4: on the painted night the moon, windows and lantern are in the picture: only a soft flicker on the painted lantern + the lighthouse
  { const PL = G.P(83, 562), fl = 0.9 + 0.1 * Math.sin(t * 2.7); if (pk > 0.01) { glow(PL.x, PL.y, 240, '255,170,80', 0.16 * pk * fl); glow(PL.x, PL.y, 40, '255,220,160', 0.35 * pk * fl); } }
  if (g.state && g.state.life && g.state.life.projects && g.state.life.projects.lighthouse) drawLighthouse(g, ctx, t, G, n0, glow);
  const n = n0 * (1 - pk);   // procedural moon path + windows only where the painting isn't already night; the lantern by her seat stays lit either way
  const mx = Lo.W * PIER_NIGHT.moon[0];
  // IGS-3e: the moon is just above the frame (the painting has almost no open sky: an orb landed on the sea on short screens and in front of the
  // hillside houses on tall ones) - only its soft light from above and its broken path on the water show
  glow(mx, -60, 320, '190,210,255', 0.26 * n);
  for (let i = 0; i < 26; i++) {                     // moon path: broken glints in a column that widens toward you
    const k = i / 26, y = hy + 8 + k * k * (G.bob.y - hy + 120) + Math.sin(i * 12.7) * 6, w = 10 + k * 70 * (0.6 + 0.4 * Math.abs(Math.sin(i * 3.3))), x = mx + Math.sin(i * 7.3 + (m ? t * 0.8 : 0)) * w * 0.5, a = 0.5 + 0.5 * Math.sin((m ? t * 2.2 : 0) + i * 1.9);
    ctx.fillStyle = 'rgba(220,232,255,' + (0.5 * a * n * (1 - k * 0.5)) + ')'; ctx.fillRect(x - w * 0.25, y, w * 0.5, 2 + k * 2);
  }
  if (n > 0.02) PIER_NIGHT.windows.forEach(([ix, iy], k) => { const p = G.P(ix, iy), fl = 0.85 + 0.15 * Math.sin(t * 1.1 + k * 2.3); glow(p.x, p.y, 16, '255,196,110', 0.8 * n * fl); glow(p.x, p.y, 4, '255,236,190', 0.9 * n); });
  const L0 = G.P(...PIER_NIGHT.lantern), fl = 0.9 + 0.1 * Math.sin(t * 2.7), nl = n0 * (1 - 0.35 * pk), n2 = n0;
  glow(L0.x, L0.y, 300, '255,170,80', 0.26 * nl * fl); glow(L0.x, L0.y, 60, '255,214,150', 0.55 * nl * fl);
  ctx.save(); ctx.globalCompositeOperation = 'source-over';            // the lantern itself, hung on the post
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L0.x, L0.y - 34); ctx.lineTo(L0.x, L0.y - 20); ctx.stroke();
  ctx.fillStyle = '#4a3420'; ctx.fillRect(L0.x - 13, L0.y - 22, 26, 6); ctx.fillRect(L0.x - 13, L0.y + 14, 26, 6);
  ctx.fillStyle = 'rgba(255,220,150,' + (0.55 + 0.45 * n2) + ')'; ctx.fillRect(L0.x - 10, L0.y - 16, 20, 30);
  ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 2; ctx.strokeRect(L0.x - 10, L0.y - 16, 20, 30); ctx.beginPath(); ctx.moveTo(L0.x, L0.y - 16); ctx.lineTo(L0.x, L0.y + 14); ctx.stroke();
  ctx.restore();
}

// IGS-4 重亮灯塔: a lighthouse on the far headland (left horizon) - a lamp that pulses and a soft beam that sweeps across the bay at night
// IGS-4b: the painted lighthouse sprite (one sprite for all pier variants + a snow-cap variant), only once the 重亮灯塔 wish is funded.
// Drawn right after the pier paintings, so the night/rain grade treats it like the rest of the far shore.
function pierLighthouseFunded(g) { return !!(g.state && g.state.life && g.state.life.projects && g.state.life.projects.lighthouse); }
function pierLighthouseRect(G) {
  const C = CONFIG.lighthouse, img = null, B = G.P(...C.foot), h = C.h * G.s;
  return { B, h };
}
function drawPierLighthouseTower(g, ctx, G) {
  if (!pierLighthouseFunded(g)) return;
  const C = CONFIG.lighthouse, day = g.img.lighthouse, snow = g.img.lighthouseSnow; if (!day) return;
  const B = G.P(...C.foot), h = C.h * G.s, w = h * day.width / day.height, yb = B.y + h * (C.sink || 0);
  const sk = g._pierSnowK || 0;
  ctx.save();
  if (sk < 0.99) ctx.drawImage(day, B.x - w / 2, yb - h, w, h);
  if (snow && sk > 0.01) { ctx.globalAlpha = Math.min(1, sk); ctx.drawImage(snow, B.x - w / 2, yb - h, w, h); }
  ctx.restore();
}
export function pierLighthouseLamp(g, G) {
  const C = CONFIG.lighthouse, day = g.img.lighthouse, B = G.P(...C.foot), h = C.h * G.s, w = day ? h * day.width / day.height : h * 0.57, yb = B.y + h * (C.sink || 0);
  return { x: B.x - w / 2 + C.lamp[0] * w, y: yb - h + C.lamp[1] * h };
}
function drawLighthouse(g, ctx, t, G, n, glow) {
  // the beam sweeps out over the bay from the lamp room of the painted tower and lays a moving band of light on the water
  if (n < 0.05) return; const Lo = g.L, m = g.motion >= 1, P = g.img.lighthouse ? pierLighthouseLamp(g, G) : G.P(252, 296);   // lamp room; the tower stands on the rocky tip of the village headland (pier-image coords), not in open water
  const ph = m ? (t * 0.5) % (Math.PI * 2) : 0.9, sw = Math.sin(ph), on = Math.max(0, sw);
  glow(P.x, P.y, 90, '255,236,180', 0.55 * n * (0.6 + 0.4 * on)); glow(P.x, P.y, 14, '255,250,230', 0.9 * n);
  if (on < 0.02) return;
  const ang = -0.05 + 0.32 * (1 - on), len = Lo.W * 1.15, half = 0.06;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createLinearGradient(P.x, P.y, P.x + Math.cos(ang) * len, P.y + Math.sin(ang) * len); gr.addColorStop(0, 'rgba(255,240,200,' + (0.30 * n * on) + ')'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(P.x + Math.cos(ang - half) * len, P.y + Math.sin(ang - half) * len); ctx.lineTo(P.x + Math.cos(ang + half) * len, P.y + Math.sin(ang + half) * len); ctx.closePath(); ctx.fill();
  for (let i = 1; i <= 12; i++) { const d = i / 12 * len * 0.85, x = P.x + Math.cos(ang) * d, y = P.y + Math.sin(ang) * d + 4, w = 8 + i * 4; ctx.fillStyle = 'rgba(255,240,210,' + (0.32 * n * on * (1 - i / 14)) + ')'; ctx.fillRect(x - w / 2, y, w, 2); }   // glints where the beam touches the sea
  ctx.restore();
}

// Rain streaks (screen space). Far drops are shorter/dimmer/slower — cheap depth.
export function drawRain(g, ctx, t) {
  // r13: rain reads as rain — overcast cool grade, angled two-tone streaks (near ones long + bright), crown splashes on the lawn,
  // puddles on the path that mirror the sky and ring with drops, and a wet sheen on the beds. All light enough that the painting shows through.
  const raining = !!(g.weather && g.weather.rains), now = t, dt = Math.min(0.1, Math.max(0, now - (g._rainT || now))); g._rainT = now;
  g._rainK = clamp((g._rainK || 0) + (raining ? dt / 1.5 : -dt / 2.5)); const K = g._rainK;
  if (K <= 0.001) return;
  const Lo = g.L, W = Lo.W, H = Lo.H || ctx.canvas.height, m = g.motion >= 1, n = g.day ? g.day.night : 0;
  ctx.save();
  // overcast: cool, slightly dim, a little desaturated (night already grades its own blue)
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(196,208,224,' + (0.55 * K * (1 - 0.6 * n)) + ')'; ctx.fillRect(-20, -20, W + 40, H + 40);
  ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,' + (0.10 * K) + ')'; ctx.fillRect(-20, -20, W + 40, H + 40);
  ctx.globalCompositeOperation = 'source-over';
  // the streaks: angled along their fall, a bright head and a faint tail, two depths
  const sim = g.rainSim;
  if (sim && sim.list.length) { ctx.lineCap = 'round';
    for (const d of sim.list) { const near = 1 - d.z, sp = Math.hypot(d.vx, d.vy), ux = d.vx / sp, uy = d.vy / sp, len = d.len * 1.7 + 8;
      const a = (0.22 + 0.45 * near) * K;
      ctx.strokeStyle = 'rgba(214,230,250,' + a * 0.45 + ')'; ctx.lineWidth = 1 + 1.8 * near;
      ctx.beginPath(); ctx.moveTo(d.x - ux * len, d.y - uy * len); ctx.lineTo(d.x - ux * len * 0.4, d.y - uy * len * 0.4); ctx.stroke();
      ctx.strokeStyle = 'rgba(236,244,255,' + a + ')';
      ctx.beginPath(); ctx.moveTo(d.x - ux * len * 0.45, d.y - uy * len * 0.45); ctx.lineTo(d.x, d.y); ctx.stroke(); } }
  ctx.restore();
}

export function drawRainGround(g, ctx, t) {   // r13: puddles, splashes and bed sheen sit UNDER the hero/cat (drawn before them)
  const K = g._rainK || 0; if (K <= 0.001) return;
  const Lo = g.L, W = Lo.W, m = g.motion >= 1;
  ctx.save();
  if (!g.atPier && g.mode === 'play') {
    const cy = g.camY || 0, pathY = Lo.cat.y + 6;
    // puddles on the dirt path: sky reflection + a bright rim, drops ring in them
    const PUD = [[0.18, 0, 54], [0.47, 8, 40], [0.80, -2, 60]];
    for (let k = 0; k < PUD.length; k++) { const [u, dy, r] = PUD[k], x = u * W, y = pathY + dy;
      ctx.save(); ctx.globalAlpha = K;
      const pud = () => { ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.2, 0, 0, 7); ctx.ellipse(x + r * 0.45, y + r * 0.05, r * 0.5, r * 0.15, 0.1, 0, 7); };
      pud(); ctx.fillStyle = 'rgba(58,40,26,0.30)'; ctx.fill();                                      // darker wet mud around it
      ctx.save(); ctx.translate(0, 1.5); ctx.scale(1, 1); pud(); ctx.restore();
      const gr = ctx.createLinearGradient(0, y - r * 0.2, 0, y + r * 0.2); gr.addColorStop(0, 'rgba(120,138,160,0.55)'); gr.addColorStop(0.6, 'rgba(168,186,206,0.50)'); gr.addColorStop(1, 'rgba(96,108,124,0.45)');
      ctx.beginPath(); ctx.ellipse(x, y, r * 0.9, r * 0.16, 0, 0, 7); ctx.ellipse(x + r * 0.45, y + r * 0.05, r * 0.42, r * 0.11, 0.1, 0, 7); ctx.fillStyle = gr; ctx.fill();
      ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.05, r * 0.32, r * 0.035, 0, 0, 7); ctx.fillStyle = 'rgba(235,242,250,0.35)'; ctx.fill();
      ctx.clip(); ctx.lineWidth = 1.4;
      for (let j = 0; j < (m ? 3 : 1); j++) { const per = 0.8 + j * 0.23, ph = ((t + k * 0.31 + j * 0.47) / per) % 1, nn = Math.floor((t + k * 0.31 + j * 0.47) / per), rx = x + (((nn * 0.618 + j * 0.3) % 1) - 0.5) * r * 1.2;
        ctx.strokeStyle = 'rgba(240,248,255,' + 0.8 * (1 - ph) + ')'; ctx.beginPath(); ctx.ellipse(rx, y, 2 + ph * 16, 0.6 + ph * 3.6, 0, 0, 7); ctx.stroke(); }
      ctx.restore(); }
    // crown splashes scattered over lawn + beds (bigger near the camera)
    const top = Lo.lawn.top + 40, bot = Lo.lawn.bot + 30, N = m ? 34 : 10; ctx.lineCap = 'round';
    for (let k = 0; k < N; k++) { const per = 0.55 + (k % 5) * 0.09, ph = ((t + k * 0.377) / per) % 1, nn = Math.floor((t + k * 0.377) / per);
      if (ph > 0.42) continue; const q = ph / 0.42;
      const u = ((k * 0.618 + nn * 0.371) % 1), v = ((k * 0.283 + nn * 0.529) % 1), x = 20 + u * (W - 40), y = top + v * (bot - top), sc = 0.6 + 0.8 * v, a = (1 - q) * 0.75 * K;
      ctx.strokeStyle = 'rgba(232,242,255,' + a + ')'; ctx.lineWidth = 1.5 * sc;
      const h = (3 + 7 * Math.sin(q * Math.PI)) * sc, sp = (2 + q * 7) * sc;
      ctx.beginPath(); ctx.moveTo(x - sp * 0.4, y); ctx.lineTo(x - sp, y - h); ctx.moveTo(x, y); ctx.lineTo(x, y - h * 1.15); ctx.moveTo(x + sp * 0.4, y); ctx.lineTo(x + sp, y - h); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x, y + 1, (2 + q * 10) * sc, (0.6 + q * 2.6) * sc, 0, 0, 7); ctx.stroke(); }
    // wet sheen on the unlocked beds: soft diagonal glints sliding slowly (the beds themselves are darkened by pa.wet)
    ctx.save(); ctx.translate(0, -cy); ctx.globalCompositeOperation = 'screen';
    for (const P of Lo.plots) { if (!g.state.plots[P.i].unlocked) continue; const q = P.quad;
      ctx.save(); quadPath(ctx, q); ctx.clip();
      const sx = lerpv(q.tl.x, q.tr.x, ((t * 0.05 + P.i * 0.37) % 1.4) - 0.2), gr = ctx.createLinearGradient(sx - 40, q.tl.y, sx + 40, q.bl.y);
      gr.addColorStop(0, 'rgba(180,200,225,0)'); gr.addColorStop(0.5, 'rgba(180,200,225,' + 0.16 * K + ')'); gr.addColorStop(1, 'rgba(180,200,225,0)');
      ctx.fillStyle = gr; ctx.fillRect(q.tl.x - 60, q.tl.y, q.tr.x - q.tl.x + 120, q.bl.y - q.tl.y); ctx.restore(); }
    ctx.restore();
  }
  ctx.restore();
}

export function drawSnow(g, ctx, t) {
  const sim = g.snowSim; if (!sim || !sim.list.length) return;
  ctx.save();
  const pier = !!g.atPier;
  if (pier) { const n = g.day ? g.day.night : 0; ctx.fillStyle = 'rgba(' + Math.round(214 - 160 * n) + ',' + Math.round(224 - 156 * n) + ',' + Math.round(240 - 130 * n) + ',' + (0.20 + 0.12 * n) + ')'; ctx.fillRect(0, 0, g.L.W, g.L.H); }   // IGS-3e: snowy overcast over the summer sea; IGS-3p: at night a dim blue-grey veil (a white one made the snow night read as day)   // IGS-3e: a snowy, overcast sky over the bright summer sea painting
  for (const f of sim.list) {
    const a = 0.55 + 0.40 * (1 - f.z);
    const rr = f.r * (pier ? 1.45 : 1.15);
    if (pier) { ctx.globalAlpha = a * 0.28; ctx.fillStyle = 'rgb(96,118,150)'; ctx.beginPath(); ctx.arc(f.x + 0.6, f.y + 1.2, rr * 1.08, 0, 7); ctx.fill(); }   // a faint cool rim so flakes read over the pale water
    ctx.globalAlpha = a * 0.35; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(f.x, f.y, rr * 1.8, 0, 7); ctx.fill();   // soft halo
    ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, 7); ctx.fill();
    if (rr > 3.0) { ctx.globalAlpha = a * 0.5; ctx.beginPath(); ctx.arc(f.x - rr * 0.35, f.y + rr * 0.2, rr * 0.5, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

// r12: snow settles. A soft, patchy white blanket over the lawn + field (screen space, under crops / decor / hero), so a snow day
// looks like snow on the ground instead of a white wash over summer grass. Cached; fades in with the weather.
export function drawSnowBlanket(g, ctx, t) {   // the yard itself is the winter painting; this lays soft snow drifts over the dug beds
  const W = g.weather; if (!W || W.kind !== 'snow') return;
  const Lo = g.L, n = g.day ? g.day.night : 0, k = 1 - 0.25 * n, S = g.state;
  const F = Lo.field, pts = F.outline, xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(...xs) - 20, x1 = Math.max(...xs) + 20, y0 = Math.min(...ys) - 20, y1 = Math.max(...ys) + 20;
  // r13: volumetric drifts, cached (rebuilt only when beds are bought / planted): rounded snow rows with blue-grey troughs,
  // a lit crest, soft occlusion along each bed's lower edge, and a little mound of snow around every plant.
  const key = [x0, y0, x1, y1].map(v => v | 0).join('/') + '|' + S.plots.map(p => (p.unlocked ? 1 : 0) + (p.crop ? 'c' : '')).join('') + '|' + Lo.dpr + '|' + Lo.scale.toFixed(3) + (n > 0.5 ? '|N' : '|D');
  if (!g.snowBedC || g.snowBedC.key !== key) {
    const px = Lo.scale * Lo.dpr, cw = Math.ceil((x1 - x0) * px), ch = Math.ceil((y1 - y0) * px), c = g.p.makeCanvas(cw, ch), x = c.getContext('2d');
    x.setTransform(px, 0, 0, px, -x0 * px, -y0 * px);
    const cellPath = P => { const last = F.nRows - 1, nC = F.nCols, r = P.row, cc0 = P.col;
      const ya = r === 0 ? -120 : F.rowTop[r], yb = r === last ? F.bot + 120 : F.rowBot[r], xAt = (y, cc) => cc <= 0 ? F.Lx(y) - 120 : cc >= nC ? F.Rx(y) + 120 : lerpv(F.innerX(y, -1), F.innerX(y, 1), cc / nC);
      const cs = [[xAt(ya, cc0), ya], [xAt(ya, cc0 + 1), ya], [xAt(yb, cc0 + 1), yb], [xAt(yb, cc0), yb]];
      for (let e = 0; e < 4; e++) { const [ax, ay] = cs[e], [bx2, by2] = cs[(e + 1) % 4]; for (let i = 0; i < 16; i++) { const u = i / 16, px = lerpv(ax, bx2, u), py = lerpv(ay, by2, u), w = meadowWob(px, py); (e || i) ? x.lineTo(px + w.x, py + w.y) : x.moveTo(px + w.x, py + w.y); } }
      x.closePath(); };
    const dl = dugLoops(g, F, 120);   // IGS-3b: the same smoothed dug loops as the meadow, so snow and grass meet on one soft edge
    const unionPath = () => { x.beginPath(); loopsPath(x, dl); };
    const borderPath = unionPath;   // locked cells' edges: inside the dug clip only the dug/meadow boundary shows
    x.save(); outlinePath(x, pts); x.clip(); unionPath(); x.clip();
    // IGS-3b: the buried field must still READ as the field — a slightly cooler, shaded snow than the lawn, drifts heaped along
    // the buried furrow lines, and a soft sunken edge where the dug ground meets the snowy grass.
    x.fillStyle = 'rgb(223,230,243)'; x.fillRect(x0, y0, x1 - x0, y1 - y0);   // IGS-3f: closer to the lawn snow so the field blends (relief comes from the furrows)
    const sky = x.createLinearGradient(0, y0, 0, y1); sky.addColorStop(0, 'rgba(160,184,224,0.14)'); sky.addColorStop(1, 'rgba(255,250,240,0.06)'); x.fillStyle = sky; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.lineCap = 'round'; x.lineJoin = 'round'; const rnd = rng(717), dk = n > 0.5 ? 0.9 : 1.2;
    for (let i = 0; i < 10; i++) { const yy = y0 + rnd() * (y1 - y0), xx = lerpv(F.Lx(yy), F.Rx(yy), rnd()), rr = 60 + rnd() * 90;   // shallow hollows
      x.save(); x.translate(xx, yy); x.scale(2.2, 0.6); const gh = x.createRadialGradient(0, 0, 0, 0, 0, rr); gh.addColorStop(0, 'rgba(130,156,204,0.10)'); gh.addColorStop(1, 'rgba(130,156,204,0)'); x.fillStyle = gh; x.fillRect(-rr, -rr, rr * 2, rr * 2); x.restore(); }
    for (let r = 0; r < F.nRows; r++) { const ry0 = F.rowTop[r], h = F.rowBot[r] - ry0;
      for (let j = 0; j < 5; j++) { const yb = ry0 + h * (0.1 + j * 0.2), ph = rnd() * 6, ph2 = rnd() * 6, L0 = F.Lx(yb) - 20, R0 = F.Rx(yb) + 20;   // same lines as the soil furrows underneath
        let xs = L0;
        while (xs < R0) { const len = R0 - L0 + 1, xe = Math.min(R0, xs + len), amp = 0.75 + rnd() * 0.35;
          const seg = (dy, col, w) => { x.beginPath(); for (let xx = xs, i2 = 0; xx <= xe + 0.1; xx += 10, i2++) { const u = (xx - xs) / Math.max(1, xe - xs), env = 0.35 + 0.65 * Math.sin(u * Math.PI), yy = yb + dy * env + Math.sin(xx * 0.017 + ph) * 2.6 + Math.sin(xx * 0.043 + ph2) * 1.3; i2 ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.strokeStyle = col; x.lineWidth = w; x.stroke(); };
          for (const [wk, ak] of [[0.18, 0.13], [0.10, 0.19], [0.045, 0.25]]) seg(h * 0.05, 'rgba(110,136,188,' + (ak * amp * dk) + ')', h * wk);   // IGS-3h: daylight washes the furrows out - deeper lee shadow by day (dk)   // IGS-3e: deeper troughs so the buried furrows read
          seg(h * 0.06, 'rgba(92,116,166,' + (0.26 * amp * dk) + ')', Math.max(2, h * 0.014));   // blue-grey trough in the lee
          for (const [wk, ak] of [[0.10, 0.34], [0.05, 0.55]]) seg(-h * 0.015, 'rgba(255,255,255,' + (ak * amp) + ')', h * wk);               // lit crest
          xs = xe >= R0 ? R0 + 1 : xe - 10; } } }
    for (const P of Lo.plots) { if (!S.plots[P.i].unlocked || !S.plots[P.i].crop) continue; const q = P.quad, hgt = q.bl.y - q.tl.y;   // a drift heaped around each plant
      const bx = P.x, by = P.y + CONFIG.plots.cropBaseDy, rw = (q.tr.x - q.tl.x) * 0.30, rh = hgt * 0.12;
      const gsh = x.createRadialGradient(bx + rw * 0.25, by + rh * 0.5, 2, bx + rw * 0.2, by + rh * 0.4, rw * 1.1); gsh.addColorStop(0, 'rgba(110,138,188,0.30)'); gsh.addColorStop(1, 'rgba(110,138,188,0)');
      x.fillStyle = gsh; x.beginPath(); x.ellipse(bx + rw * 0.18, by + rh * 0.45, rw * 1.1, rh * 1.0, 0, 0, 7); x.fill(); }
    borderPath(); for (const [lw, al] of [[56, 0.035], [34, 0.045], [18, 0.05]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(110,136,186,' + al + ')'; x.stroke(); }   // IGS-3f: a faint, wide dip where the beds meet the snowy grass (the old tight blue band read as a rim)
    outlinePath(x, pts); for (const [lw, al] of [[56, 0.025], [30, 0.035]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(110,136,186,' + al + ')'; x.stroke(); }
    // fine crystalline grain (very light): fresh snow is not a flat fill
    { const r = rng(91); for (let i = 0; i < 700; i++) { const sx = x0 + r() * (x1 - x0), sy = y0 + r() * (y1 - y0); x.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.9)' : 'rgba(150,172,210,0.18)'; x.fillRect(sx, sy, 1.6, 1.6); } }
    x.restore();
    // feather the snowfield edge into the painted snow around it (no visible slab / frame)
    x.save(); x.globalCompositeOperation = 'destination-out'; x.lineJoin = 'round';
    for (const path of [borderPath, () => outlinePath(x, pts)]) { path(); for (const [lw, al] of [[40, 0.18], [24, 0.25], [12, 0.35], [5, 0.5]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(0,0,0,' + al + ')'; x.stroke(); } }   // IGS-3f: wider feather
    x.restore();
    g.snowBedC = { key, c };
  }
  ctx.save(); ctx.translate(0, -(g.camY || 0));
  ctx.globalAlpha = k; ctx.drawImage(g.snowBedC.c, x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = 1;
  // sparkle: a few crystals catch the light and twinkle (static glints in reduced motion)
  { const r = rng(4242), m = g.motion >= 1; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) { const P = Lo.plots[(r() * Lo.plots.length) | 0], u = r(), v = r(), ph = r() * 6; if (!S.plots[P.i].unlocked) continue; const q = P.quad;
      const sx = lerpv(lerpv(q.tl.x, q.tr.x, u), lerpv(q.bl.x, q.br.x, u), v), sy = lerpv(lerpv(q.tl.y, q.tr.y, u), lerpv(q.bl.y, q.br.y, u), v);
      const a = (m ? Math.max(0, Math.sin(t * 1.6 + ph * 3)) ** 6 : (i % 5 === 0 ? 0.7 : 0)) * k; if (a < 0.05) continue;
      ctx.fillStyle = 'rgba(255,255,255,' + a + ')'; ctx.fillRect(sx - 5 * a, sy - 0.8, 10 * a, 1.6); ctx.fillRect(sx - 0.8, sy - 5 * a, 1.6, 10 * a); }
    ctx.restore(); }
  ctx.restore();
}
export function drawSnowDust(g, ctx, t) {
  // fine settled snow: many small soft flecks along the path lip and ridge tops (no floating white ovals)
  if (!g.weather || g.weather.kind !== 'snow' || g.atPier) return;
  const Lo = g.L, F = Lo.field, cam = g.camY;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.save(); ctx.fillStyle = 'rgb(250,253,255)';
  for (let i = 0; i < 70; i++) { const x = rnd() * Lo.W, y = Lo.lawn.bot - 14 + rnd() * 50, r = 2 + rnd() * 5; ctx.globalAlpha = 0.35 + rnd() * 0.4; ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r * 0.6, 0, 0, 7); ctx.fill(); }
  ctx.translate(0, -cam);
  if (false && F && F.nRows && typeof F.ridgeY === 'function') {   // IGS-3: no ridges in the one continuous field — these flecks drew dashed lines across the snowfield
    for (let r = 1; r < F.nRows; r++) for (let k = 0; k < 26; k++) {
      const x = Lo.W * (0.08 + 0.84 * rnd()), y = F.ridgeY(r, x);
      if (y - cam < Lo.lawn.top || y - cam > Lo.lawn.bot) continue;
      const rr = 1.5 + rnd() * 3.5; ctx.globalAlpha = 0.3 + rnd() * 0.4; ctx.beginPath(); ctx.ellipse(x, y - 3, rr * 2, rr * 0.55, 0, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

// ---- Pier scene (r11): fishing happens on a real dock over the sea, not on the top of the field.
// The painted pier (750x1333) is cover-fitted; the deck, the water spot and the hero stand are image coords.
const PIER = { stand: [262, 1150], bob: [548, 690], heroS: 1.0, horizon: 300, zoom: 1.2, focus: [500, 830] };   // r12: a real cast — the float lands out in open water, not beside the pier
export function pierGeom(g) {
  // r12b: a closer, composed shot — zoomed in ~20% on the space between her seat and the float, so she reads and the sea isn't an empty slab
  const Lo = g.L, iw = ATLAS_R11.pier.w, ih = ATLAS_R11.pier.h, s = Math.max(Lo.W / iw, Lo.H / ih) * PIER.zoom;
  const ox = clamp(Lo.W * 0.5 - PIER.focus[0] * s, Lo.W - iw * s, 0), oy = clamp(Lo.H * 0.56 - PIER.focus[1] * s, Lo.H - ih * s, 0);
  const P = (ix, iy) => ({ x: ox + ix * s, y: oy + iy * s });
  return { s, ox, oy, P, stand: P(...PIER.stand), bob: P(...PIER.bob) };
}
// IGS-3d 码头串灯: post tops in pier-image coords; a sagging wire between them with warm bulbs that glow at dusk/night
const PIER_LIGHT_RUNS = [[[62, 742], [218, 790], [484, 873]], [[355, 1050], [165, 1220]]];
function drawPierLights(g, ctx, t, G) {
  const n = g.day ? Math.max(g.day.night || 0, (g.day.golden || 0) * 0.6) : 0, s = G.s;
  for (const run of PIER_LIGHT_RUNS) for (let k = 0; k + 1 < run.length; k++) {
    const a = G.P(...run[k]), b = G.P(...run[k + 1]), len = Math.hypot(b.x - a.x, b.y - a.y), sag = len * 0.12, N = Math.max(3, Math.round(len / (38 * s)));
    const at = u => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * sag });
    ctx.save(); ctx.beginPath(); for (let i = 0; i <= 24; i++) { const p = at(i / 24); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
    ctx.lineWidth = Math.max(1.5, 2.2 * s); ctx.strokeStyle = 'rgba(52,40,30,.75)'; ctx.stroke();
    for (let i = 1; i < N; i++) { const p = at(i / N), r = Math.max(4, 6.5 * s), tw = 0.85 + 0.15 * Math.sin(t * 2 + i * 1.7 + k);
      if (n > 0.05) { ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(p.x, p.y + r, 0, p.x, p.y + r, r * 6); gl.addColorStop(0, 'rgba(255,200,110,' + (0.8 * n * tw) + ')'); gl.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y + r, r * 6, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      ctx.fillStyle = n > 0.05 ? 'rgba(255,236,170,' + (0.75 + 0.25 * n) + ')' : '#f6e3a6'; ctx.beginPath(); ctx.ellipse(p.x, p.y + r, r * 0.75, r, 0, 0, 7); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(120,80,40,.55)'; ctx.stroke(); }
    ctx.restore(); }
}
// IGS-4: how much of each painted variant shows. Night uses the lantern-lit painting on clear and rainy nights (rain streaks + ripples are
// drawn on top); a snowy night keeps the snowed dock under the usual night grade, so snow never vanishes when the sun goes down.
export function pierWeatherK(g, t) {
  const W = g.weather || {}, gap = g._pierWxT == null ? 99 : t - g._pierWxT, dt = Math.min(0.1, Math.max(0, gap)); g._pierWxT = t;
  const ease = (k, on) => gap > 0.5 ? (on ? 1 : 0) : Math.max(0, Math.min(1, (g[k] || 0) + (on ? dt / 1.5 : -dt / 2.5)));   // arriving at the dock: no fade-in from sunny
  g._pierRainK = ease('_pierRainK', !!W.rains); g._pierSnowK = ease('_pierSnowK', !!W.snows);
  const n = g.day ? g.day.night : 0, night = !!g.img.pierNight ? n * (1 - g._pierSnowK) : 0;
  return { rain: g._pierRainK, snow: g._pierSnowK, night: night * (g._pierRainK > 0.5 ? 0.85 : 1), n };
}
export function drawPierBackground(g, ctx, t) {
  const G = pierGeom(g), img = g.img.pier; if (!img) return;
  const PW = ATLAS_R11.pier.w * G.s, PH = ATLAS_R11.pier.h * G.s, layer = (im, a) => { if (im && a > 0.01) { ctx.save(); ctx.globalAlpha = Math.min(1, a); ctx.drawImage(im, G.ox, G.oy, PW, PH); ctx.restore(); } };
  ctx.drawImage(img, G.ox, G.oy, PW, PH);
  // IGS-4: real painted variants of the same dock (same composition) cross-fade in with the weather / the night: a wet dock with puddles,
  // a snowed-in dock, a lantern-lit night. The old snow-dust overlay stays only as a fallback when the snowy painting is missing.
  { const K = pierWeatherK(g, t);
    layer(g.img.pierRain, K.rain);
    if (g.img.pierSnowy) layer(g.img.pierSnowy, K.snow); else layer(g.img.pierSnow, K.snow);
    layer(g.img.pierNight, K.night); g._pierNightK = K.night; }
  if (g.state && g.state.life && g.state.life.projects && g.state.life.projects.pier_lights) drawPierLights(g, ctx, t, G);
  drawPierLighthouseTower(g, ctx, G);
  const m = g.motion, Lo = g.L;
  // gentle water shimmer so the sea is alive (cheap: a few drifting glints)
  if (m >= 1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const u = (i * 0.618) % 1, x = (u * 1.3 - 0.15) * Lo.W + Math.sin(t * 0.3 + i) * 18, y = Lo.H * (0.2 + 0.42 * ((i * 0.37) % 1)), a = Math.max(0, Math.sin(t * 1.1 + i * 2.1));
      ctx.fillStyle = 'rgba(255,255,255,' + 0.35 * a + ')'; ctx.fillRect(x - 8 * a, y, 16 * a, 2);
    }
    ctx.restore();
  }
  drawPierLife(g, ctx, t, G);
}
// r12: the sea has things in it — fish shadows drifting under the surface (one of them comes for your float), a sailboat on the horizon,
// a gull now and then, and the odd fish jumping far out. All stateless functions of t: nothing to save, cheap to draw.
function fishShadow(ctx, x, y, ang, len, a, t = 0) {      // a soft dark fish under the surface: foreshortened (flatten THEN rotate), fuzzy edge, tail sways
  ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.55); ctx.rotate(ang);
  const sway = Math.sin(t * 6 + x * 0.05) * 0.22;
  for (const [k, al] of [[1.12, 0.22], [1.0, 0.5], [0.84, 0.75]]) {   // IGS-3b: tighter halo + blue-green tint + small tail: reads as a fish under water, not a dark bird
    ctx.fillStyle = 'rgba(14,58,74,' + a * al + ')'; const L = len * k * 1.25, Wd = len * 0.25 * k;
    ctx.beginPath(); ctx.moveTo(L * 0.5, 0);
    ctx.bezierCurveTo(L * 0.42, -Wd, -L * 0.1, -Wd * 1.05, -L * 0.36, -Wd * 0.3);
    ctx.lineTo(-L * 0.58, -Wd * 0.62 + sway * L * 0.12); ctx.lineTo(-L * 0.52, sway * L * 0.12); ctx.lineTo(-L * 0.58, Wd * 0.62 + sway * L * 0.12); ctx.lineTo(-L * 0.36, Wd * 0.3);
    ctx.bezierCurveTo(-L * 0.1, Wd * 1.05, L * 0.42, Wd, L * 0.5, 0); ctx.fill();
  }
  ctx.restore();
}
export function pierShadows(g, t) {        // [{x, y, ang, len, a}] — exported for tests
  const G = pierGeom(g), bob = G.bob, fish = g.fish, out = [], m = g.motion >= 1 ? 1 : 0.25;
  const Lo = g.L, wanderers = [[0.21, 150, 0.7, 66, 0.30, -230], [-0.16, 120, 2.9, 54, 0.68, -120], [0.12, 150, 4.4, 76, 0.55, -250]];   // [speed, radius, phase, length, cx (of W), dy from the float]
  wanderers.forEach(([w, R, ph, len, fx, dy]) => {
    const a0 = t * w * m + ph, x = Lo.W * fx + Math.cos(a0) * R, y = bob.y + dy + Math.sin(a0) * R * 0.36;
    const vx = -Math.sin(a0) * w, vy = Math.cos(a0) * w * 0.36; out.push({ x, y, ang: Math.atan2(vy, vx), len: len * Math.max(0.6, Math.min(1, 0.5 + 0.75 * y / Lo.H)), a: 0.30 });   // farther out = smaller
  });
  if (fish && (fish.phase === 'waiting' || fish.phase === 'bite')) {          // the one that's interested in your float
    const p = fish.phase === 'bite' ? 1 : Math.min(1, fish.t / Math.max(0.5, fish.biteAt)), R = 170 * (1 - Math.pow(p, 1.3)) + 14;
    const a0 = t * 0.9 * m + 1.3, x = bob.x + Math.cos(a0) * R, y = bob.y + 22 + Math.sin(a0) * R * 0.36;
    out.push({ x, y, ang: Math.atan2(Math.cos(a0) * 0.36, -Math.sin(a0)), len: 74, a: 0.36 + 0.2 * p });
  }
  return out;
}
function drawPierLife(g, ctx, t, G) {
  const Lo = g.L, m = g.motion >= 1;
  for (const sh of pierShadows(g, t)) fishShadow(ctx, sh.x, sh.y, sh.ang, sh.len, sh.a, t);
  const hy = G.oy + PIER.horizon * G.s;
  // a little sailboat drifting along the horizon (one crossing every ~90 s)
  { const u = ((t / 90) + 0.35) % 1, x = -60 + u * (Lo.W + 120), y = hy + 6 + Math.sin(t * 0.8) * 1.2, k = 0.9;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(90,70,60,.75)'; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.lineTo(11, 5); ctx.lineTo(-11, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,252,240,.92)'; ctx.beginPath(); ctx.moveTo(-1, -2); ctx.lineTo(-1, -30); ctx.lineTo(13, -3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(246,236,214,.85)'; ctx.beginPath(); ctx.moveTo(-3, -2); ctx.lineTo(-3, -24); ctx.lineTo(-13, -3); ctx.closePath(); ctx.fill();
    ctx.restore(); }
  if (!m) return;
  // a gull gliding across the sky every ~16 s (wings: two soft arcs that flap, then glide) — daytime only
  if (!g.day || g.day.night < 0.3) { const per = 16, k = (t % per) / per, n = Math.floor(t / per); if (k < 0.55) { const u = k / 0.55, dir = n % 2 ? -1 : 1, x = dir > 0 ? -40 + u * (Lo.W + 80) : Lo.W + 40 - u * (Lo.W + 80), y = Lo.H * (0.1 + 0.05 * ((n * 0.37) % 1)) + Math.sin(u * 7) * 10;
    const flap = (u * 8) % 1 < 0.5 ? Math.sin(t * 9) : 0.25, w = 22;
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = 'rgba(70,80,90,.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w, -flap * 8); ctx.quadraticCurveTo(-w * 0.45, -10 - flap * 6, 0, 0); ctx.quadraticCurveTo(w * 0.45, -10 - flap * 6, w, -flap * 8); ctx.stroke(); ctx.restore(); } }
  // a fish jumps far out now and then: a tiny arc + a ring where it lands
  { const per = 11, k = (t % per) / per, n = Math.floor(t / per), jx = Lo.W * (0.18 + 0.64 * ((n * 0.61) % 1)), jy = hy + 60 + 160 * ((n * 0.29) % 1);
    if (k < 0.06) { const u = k / 0.06, x = jx + u * 26, y = jy - Math.sin(u * Math.PI) * 22; ctx.save(); ctx.translate(x, y); ctx.rotate(-0.8 + u * 1.6); ctx.fillStyle = 'rgba(120,150,165,.9)'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 3, 0, 0, 7); ctx.fill(); ctx.restore(); }
    else if (k < 0.2) { const u = (k - 0.06) / 0.14; ctx.strokeStyle = 'rgba(240,250,255,' + (0.6 * (1 - u)) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(jx + 26, jy, 6 + u * 26, (6 + u * 26) * 0.3, 0, 0, 7); ctx.stroke(); } }
}

// The hero sits on the dock edge (painted seated pose with the rod gripped in both hands). One pose per phase; the rod is part of the sprite,
// and its painted tip (tx,ty) is where the line leaves from, so the rod can never float beside her.
const PIER_SEAT = [446, 958];            // pier-image coords of the seat point (the hip) on the plank edge
export function pierPose(g, t) {
  const G = pierGeom(g), hero = g.state.hero || 'girl', A = ATLAS_R11.fishPose[hero], img = g.img[hero === 'boy' ? 'fishBoy' : 'fishGirl'];
  if (!A || !img) return null;
  const fish = g.fish, ph = fish.phase, m = g.motion;
  let i = 0; if (ph === 'casting' && fish.t < 0.4) i = 1; else if (ph === 'bite') i = 2; else if (ph === 'reeling' || ph === 'catch') i = 3;
  const fr = A.frames[i], sc = G.s * 1.32, seat = G.P(...PIER_SEAT);
  let dx = 0, dy = 0, rot = 0;
  if (m >= 1) {
    if (ph === 'waiting' || ph === 'ready' || ph === 'miss') { dy = Math.sin(t * 1.6) * 1.6; rot = Math.sin(t * 0.9) * 0.008; }          // idle breathing, rod barely sways
    else if (ph === 'bite') { dx = Math.sin(t * 38) * 2.2; dy = Math.sin(t * 30) * 1.6; }                                                  // yanked
    else if (ph === 'reeling') { rot = -0.02 + Math.sin(t * 16) * 0.01; }
  }
  const x = seat.x + dx, y = seat.y + dy;
  // tip in screen space (rotation about the seat)
  const lx = (fr.tx * fr.w - fr.ax) * sc, ly = (fr.ty * fr.h - fr.ay) * sc, c = Math.cos(rot), s = Math.sin(rot);
  return { img, fr, x, y, sc, rot, tip: { x: x + lx * c - ly * s, y: y + lx * s + ly * c }, seat };
}
export function drawPierHero(g, ctx, t) {
  const P = pierPose(g, t); if (!P) return;
  const { fr, x, y, sc } = P;
  ctx.save(); ctx.fillStyle = 'rgba(40,28,14,.20)'; ctx.beginPath(); ctx.ellipse(x - 6 * sc, y + 4 * sc, 62 * sc, 12 * sc, -0.12, 0, 7); ctx.fill(); ctx.restore();   // she sits ON the planks: a soft contact shadow under her
  ctx.save(); ctx.translate(x, y); ctx.rotate(P.rot); ctx.scale(sc, sc);
  ctx.drawImage(P.img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore();
}

// line + bobber + ripples, drawn over the pier hero. The float flies out on an arc when you cast, nibbles (small dips) before the real bite,
// is dragged under on the bite, and on a catch the fish leaps out of the water toward the camera (then the catch card takes over).
export function bobberPos(g, t) {
  const G = pierGeom(g), P = pierPose(g, t), fish = g.fish, ph = fish.phase, m = g.motion; if (!P) return null;
  let x = G.bob.x, y = G.bob.y, under = 0, fly = 1;
  if (ph === 'casting') { fly = clamp((fish.t - 0.12) / 0.4, 0, 1); const e = 1 - (1 - fly) * (1 - fly); x = P.tip.x + (G.bob.x - P.tip.x) * e; y = P.tip.y + (G.bob.y - P.tip.y) * e - Math.sin(e * Math.PI) * 150; }
  else if (ph === 'waiting') { y += Math.sin(t * 3.2) * 3 * m; for (const n of nibbleTimes(fish)) { const d = fish.t - n; if (d > 0 && d < 0.32) y += Math.sin(d / 0.32 * Math.PI) * 9; } }
  else if (ph === 'bite') { y += 12 + Math.sin(t * 22) * 7 * Math.max(0.3, m); under = 0.6; }
  return { x, y, under, fly, tip: P.tip };
}
export function nibbleTimes(fish) {      // two little tugs before the real bite (only when the wait is long enough)
  const b = fish.biteAt || 0, out = []; if (b > 2.4) out.push(b - 1.9); if (b > 1.3) out.push(b - 0.85); return out;
}
export function drawFishingScene(g, ctx, t) {
  if (!g.fishing || !g.atPier) return;
  const fish = g.fish, m = g.motion, phase = fish.phase, B = bobberPos(g, t); if (!B) return;
  const tipX = B.tip.x, tipY = B.tip.y, bobX = B.x, bobY = B.y;
  const lineOut = phase === 'waiting' || phase === 'bite' || (phase === 'casting' && fish.t > 0.12);
  ctx.save(); ctx.lineCap = 'round';
  if (lineOut) {
    const sag = phase === 'bite' ? 4 : phase === 'casting' ? 10 : 46;
    ctx.strokeStyle = 'rgba(245,252,255,0.85)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.quadraticCurveTo((tipX + bobX) / 2, Math.max(tipY, bobY) + sag, bobX, bobY - 6); ctx.stroke();
    if (phase !== 'casting') {
      const nRip = phase === 'bite' ? 3 : 2;
      for (let i = 0; i < nRip; i++) { const rr = 14 + i * 16 + ((m >= 1 ? t : 0) * 20 + i * 10) % 18; ctx.strokeStyle = 'rgba(235,248,255,' + (phase === 'bite' ? 0.55 : 0.3) + ')'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(bobX, bobY + 6, rr, rr * 0.32, 0, 0, 7); ctx.stroke(); }
    }
    ctx.save(); if (B.under) { ctx.beginPath(); ctx.rect(bobX - 20, bobY - 30, 40, 30 + 4); ctx.clip(); }       // dragged under: only the red cap shows above the water
    ctx.fillStyle = '#e8483b'; ctx.beginPath(); ctx.arc(bobX, bobY, 10, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(bobX, bobY, 10, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,40,.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(bobX, bobY, 10, 0, 7); ctx.stroke(); ctx.restore();
    if (phase === 'bite') { const pulse = 0.5 + 0.5 * Math.sin(t * 16); ctx.strokeStyle = 'rgba(255,240,160,' + (0.65 * pulse) + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(bobX, bobY, 24 + 10 * pulse, 0, 7); ctx.stroke(); }
  }
  // the leap: during the reel the fish comes out of the water on an arc toward the card position, spinning, flinging drops
  if (phase === 'reeling' && g.fish.fishId) {
    const F = CONFIG.fishing, u = clamp(fish.t / F.reelSec, 0, 1), Lo = g.L, G = pierGeom(g), sx = G.bob.x, sy = G.bob.y, ex = Lo.W / 2, ey = Lo.H * 0.4;
    const e = ease.inOut(u), x = sx + (ex - sx) * e, y = sy + (ey - sy) * e - Math.sin(u * Math.PI) * 180, k = 0.35 + 0.65 * e;
    // taut line from the rod tip to the fish
    ctx.strokeStyle = 'rgba(245,252,255,0.8)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(x, y); ctx.stroke();
    const fic = iconFor(g, g.fish.fishId);
    if (fic) { const fr = fic.fr, kk = 330 / Math.max(fr.w, fr.h * 1.6) * k; ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5 + u * 0.42 + (m >= 1 ? Math.sin(t * 30) * 0.08 * (1 - u) : 0)); ctx.drawImage(fic.img, fr.x, fr.y, fr.w, fr.h, -fr.w * kk / 2, -fr.h * kk / 2, fr.w * kk, fr.h * kk); ctx.restore(); }
    if (m >= 1) for (let i = 0; i < 7; i++) { const dd = (u * 1.6 + i * 0.13) % 1, px = sx + (x - sx) * dd + Math.sin(i * 3.1) * 30, py = sy + (y - sy) * dd + Math.sin(dd * Math.PI) * 30; ctx.fillStyle = 'rgba(240,250,255,' + (0.8 * (1 - dd)) + ')'; ctx.beginPath(); ctx.arc(px, py, 3 + (i % 3), 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

// the catch card: a painted "fish log" card — watercolour sea band, the fish big, its name, its size (with your record), rarity, worth.
// No clip-art sunburst: a soft glow and a few twinkles. Tap anywhere to put it away.
function star4(ctx, x, y, r, a) { ctx.save(); ctx.translate(x, y); ctx.globalAlpha *= a; ctx.fillStyle = '#fffbe6'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0); ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r); ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0); ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r); ctx.fill(); ctx.restore(); }
export function fishCardGeom(g) { const Lo = g.L, w = Math.min(600, Lo.W - 90), h = 560, y = Lo.coin.y + Lo.coin.h + 36; const k = Lo.H < 1450 ? 0.86 : 1; return { x: (Lo.W - w) / 2, y, w, h, k, cx: Lo.W / 2, fishY: y + 175 * k }; }   // high on screen: the hero below stays visible
export function drawFishCard(g, ctx, t) {
  const C = g.fishCard; if (!C) return;
  const Lo = g.L, f = FISH_BY_ID[C.id]; if (!f) return;
  const u = Math.min(1, C.t / 0.32), out = C.t > C.dur - 0.25 ? Math.max(0, (C.dur - C.t) / 0.25) : 1, a = Math.min(u * 1.4, 1) * out;
  if (a <= 0.01) return;
  const K = fishCardGeom(g), s = (u < 1 ? ease.backOut(u) : 1) * (0.94 + 0.06 * out), cx = K.cx, cy = K.y + K.h / 2;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(16,40,60,0.28)'; ctx.fillRect(0, 0, Lo.W, Lo.H);
  ctx.translate(cx, K.y); ctx.scale(K.k, K.k); ctx.translate(-cx, -K.y);   // a little smaller on short phones so her face stays clear
  ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
  // card: cream paper, soft drop shadow, watercolour sea band on top
  ctx.save(); ctx.shadowColor = 'rgba(10,30,45,.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; rr2(ctx, K.x, K.y, K.w, K.h, 34, '#fffaf0'); ctx.restore();
  ctx.save(); rrPath(ctx, K.x, K.y, K.w, K.h, 34); ctx.clip();
  const band = ctx.createLinearGradient(0, K.y, 0, K.y + 330); band.addColorStop(0, '#bfe3ef'); band.addColorStop(0.7, '#9fd0e2'); band.addColorStop(1, '#d9eef3'); ctx.fillStyle = band; ctx.fillRect(K.x, K.y, K.w, 330);
  ctx.fillStyle = 'rgba(255,255,255,.45)'; for (let i = 0; i < 3; i++) { ctx.beginPath(); const yy = K.y + 250 + i * 22; ctx.moveTo(K.x, yy); for (let x = 0; x <= K.w; x += 20) ctx.lineTo(K.x + x, yy + Math.sin(x * 0.03 + i * 2 + (g.motion >= 1 ? t * 1.5 : 0)) * 5); ctx.lineTo(K.x + K.w, yy + 8); ctx.lineTo(K.x, yy + 8); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.moveTo(K.x, K.y + 318); for (let x = 0; x <= K.w; x += 16) ctx.lineTo(K.x + x, K.y + 318 + Math.sin(x * 0.045) * 6); ctx.lineTo(K.x + K.w, K.y + K.h); ctx.lineTo(K.x, K.y + K.h); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,90,60,.35)'; ctx.lineWidth = 3; rrPath(ctx, K.x + 10, K.y + 10, K.w - 20, K.h - 20, 26); ctx.stroke();
  // glow + twinkles behind the fish
  const fy = K.y + 175, gr = ctx.createRadialGradient(cx, fy, 0, cx, fy, 210); gr.addColorStop(0, 'rgba(255,250,225,0.95)'); gr.addColorStop(1, 'rgba(255,250,225,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, fy, 210, 0, 7); ctx.fill();
  for (let i = 0; i < 6; i++) { const ang = i * 1.05 + 0.4, R = 150 + (i % 2) * 40, tw = g.motion >= 1 ? 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7) : 0.8; star4(ctx, cx + Math.cos(ang) * R, fy + Math.sin(ang) * R * 0.55, 9 + (i % 3) * 4, tw); }
  const fic = iconFor(g, C.id);
  if (fic) { const fr = fic.fr, k = 360 / Math.max(fr.w, fr.h * 1.6), wig = g.motion >= 1 ? Math.sin(C.t * 14) * 0.07 * Math.max(0, 1 - C.t / 0.9) : 0;
    ctx.save(); ctx.translate(cx, fy); ctx.rotate(wig - 0.06);
    if (C.id === 'squid') {                                   // 夜光鱿鱼 really glows: a soft pulsing cyan bloom around it
      const pu = g.motion >= 1 ? 0.75 + 0.25 * Math.sin(t * 2.6) : 0.85; ctx.save(); ctx.shadowColor = 'rgba(110,235,255,' + 0.95 * pu + ')'; ctx.shadowBlur = 42;
      ctx.drawImage(fic.img, fr.x, fr.y, fr.w, fr.h, -fr.w * k / 2, -fr.h * k / 2, fr.w * k, fr.h * k); ctx.restore(); }
    ctx.drawImage(fic.img, fr.x, fr.y, fr.w, fr.h, -fr.w * k / 2, -fr.h * k / 2, fr.w * k, fr.h * k);
    if (C.id === 'squid') { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18; ctx.drawImage(fic.img, fr.x, fr.y, fr.w, fr.h, -fr.w * k / 2, -fr.h * k / 2, fr.w * k, fr.h * k); }
    ctx.restore(); }
  // ribbon (first catch / new record)
  const tag = C.first ? '第一次钓到！' : C.record ? '新纪录！' : null;
  if (tag) { const tw = 40 + tag.length * 26; rr2(ctx, K.x + 26, K.y + 26, tw, 46, 23, C.first ? '#f0a63c' : '#e8603c'); textC(ctx, tag, K.x + 26 + tw / 2, K.y + 49, 25, '#fff'); }
  // rarity stars (top-right)
  const nStar = f.rarity === 'rare' ? 3 : f.rarity === 'uncommon' ? 2 : 1;
  for (let i = 0; i < 3; i++) drawStar5(ctx, K.x + K.w - 44 - (2 - i) * 34, K.y + 50, 14, i < nStar ? '#f2b53c' : 'rgba(120,100,80,.25)');
  // text block
  const ty = K.y + 372;
  textC(ctx, f.name, cx, ty, 54, '#3c2c1e');
  const sz = C.cm ? C.cm.toFixed(1) + ' 厘米' : '';
  if (sz) textC(ctx, sz, cx, ty + 62, 34, '#2f6a8a');
  const best = C.best && !C.record && !C.first ? '　（最大 ' + C.best.toFixed(1) + '）' : '';
  textC(ctx, '已放进仓库 · 能卖 ' + f.sell + ' 金币' + best, cx, ty + 116, 25, '#7a6a58');
  textC(ctx, '点一下继续', cx, K.y + K.h - 30, 22, '#a8957e');   // inside the card, never on the hero
  ctx.restore();
}
function rrPath(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function drawStar5(ctx, x, y, r, fill) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
function rr2(ctx, x, y, w, h, r, fill) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
function textC(ctx, s, x, y, size, fill, stroke, sw) { text(ctx, s, x, y, { size, fill, stroke, strokeW: sw, align: 'center' }); }
