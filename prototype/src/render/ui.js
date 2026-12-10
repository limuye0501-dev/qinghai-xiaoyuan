// Immediate-mode UI: HUD, sheets, dialogs, toasts, character select. Every interactive element
// registers a hit rect with g.hit(); taps resolve on touch-up (press feedback on touch-down).
import { drawIcon, iconFor, r13Sprite } from './icons.js';
import { CONFIG } from '../config.js';
import { ATLAS } from '../game/atlas.js';
import { CROPS, CROP_BY_ID, FISH, FISH_BY_ID, DISHES, DISH_BY_ID, cropGated, plotStatus, nextUnlockCost, nextUnlockRow, formatDuration, formatCoins, hasFull, inventoryTotal, stockOf, isFish, isDish, itemDef, FINDS } from '../game/state.js';
import { bookRewardState } from '../game/extras.js';
import { cookMethod, methodBeats } from '../game/cooking.js';
import { faceOf, friendHearts, maxHearts, dishLearned, teacherOf } from '../game/orders.js';
import { PROJECTS, projectDone } from '../game/extras.js';
import { DECOR, canBuy, isPlaced, shopList } from '../game/decor.js';
import { ease, clamp } from './tween.js';
import { text, textWidth, tabularText, tabularWidth, paper, button, rr, coin, drop, lock, star4, diamondPath, logOccluder } from './draw.js';
import { drawFrame } from './scene.js';
import { ATLAS_R12 } from '../game/atlas_r12.js';

const C = CONFIG.colors;
const noop = () => {};

// ---------------------------------------------------------------------------------- HUD
export function drawHud(g, ctx, t) {
  const L = g.L, S = g.state;
  drawCoinPill(g, ctx, t, false);

  // four round wooden buttons (water / fish / pot / shop)
  const thirsty = g.thirstyCount(), A0 = ctx.globalAlpha;      // A0: the HUD's own alpha (dims during the close-up); every button multiplies it, never resets it
  L.buttons.forEach((b, k) => {
    // shop stays on HUD as 院子装扮 entry (完整版 lives inside the shop sheet)
    const fr = ATLAS.ui.buttons.frames[k], d = b.r * 2, s = d / fr.w;
    const pressed = g.isPressed('btn:' + b.id);
    let sc = pressed ? 0.96 : 1;
    if (b.id === 'water' && thirsty > 0) sc *= 1 + 0.035 * Math.max(0, Math.sin(t * 3.4));
    if (b.id === 'pot' && g.potPulse.v > 1) sc *= g.potPulse.v;
    g.hit('btn:' + b.id, { cx: b.x, cy: b.y, r: b.r + 8 }, () => g.buttonTap(b.id));
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(30,50,40,.25)'; ctx.beginPath(); ctx.ellipse(0, b.r * 0.92, b.r * 0.85, b.r * 0.2, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = A0;
    ctx.drawImage(g.img.buttons, fr.x, fr.y, fr.w, fr.h, -d / 2, -d / 2 * (fr.h / fr.w), d, d * (fr.h / fr.w));
    if (pressed) { ctx.beginPath(); ctx.arc(0, 0, b.r * 0.98, 0, 7); ctx.fillStyle = 'rgba(40,20,0,.16)'; ctx.fill(); }
    ctx.restore();
    const badge = (n, col) => { const bx = b.x + b.r * 0.72, by = b.y - b.r * 0.72; ctx.beginPath(); ctx.arc(bx, by, 17, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (n) text(ctx, String(n), bx, by + 1, { size: 21, fill: '#fff', align: 'center' }); };
    if (b.id === 'water' && thirsty > 0) badge(thirsty, C.tomato);
    if (b.id === 'pot' && g.potNew) badge(0, C.tomato);
    text(ctx, { water: '浇水', fish: '钓鱼', pot: '灶台', shop: '小店' }[b.id], b.x, b.y + b.r + 18, { size: 21, fill: '#fff', stroke: 'rgba(30,60,50,.85)', strokeW: 5, align: 'center' });
    ctx.globalAlpha = A0;
  });


  // 收集册: a little cloth-bound book left of the cog (same wooden button language)
  { const G0 = L.gear, bx = G0.x - G0.r * 2 - 18, by = G0.y, pr = g.isPressed('btn:book'), r = G0.r;
    g.hit('btn:book', { cx: bx, cy: by, r: r + 10 }, () => g.buttonTap('book'));
    ctx.save(); ctx.translate(bx, by); const s0 = pr ? 0.96 : 1; ctx.scale(s0, s0);
    ctx.fillStyle = 'rgba(30,50,40,.22)'; ctx.beginPath(); ctx.ellipse(0, r * 0.72, r * 0.72, r * 0.18, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = '#5b3a1e'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#2f1c0c'; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r - 5, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#8e6232'; ctx.stroke();
    rr(ctx, -13, -15, 26, 30, 4); ctx.fillStyle = '#e9785a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff6d8'; ctx.stroke();
    ctx.fillStyle = '#fff6d8'; ctx.fillRect(-13, -15, 5, 30); ctx.beginPath(); ctx.arc(3, -1, 5, 0, 7); ctx.fill();
    if (pr) { ctx.beginPath(); ctx.arc(0, 0, r * 0.98, 0, 7); ctx.fillStyle = 'rgba(40,20,0,.16)'; ctx.fill(); }
    ctx.restore();
    if (g.bookNew) { ctx.beginPath(); ctx.arc(bx + r * 0.7, by - r * 0.7, 9, 0, 7); ctx.fillStyle = C.tomato; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke(); } }
  // quiet settings cog, top-right, same row as the coin pill (icon only; the sheet is titled 设置)
  const G = L.gear, pressedG = g.isPressed('btn:settings');
  g.hit('btn:settings', { cx: G.x, cy: G.y, r: G.r + 10 }, () => g.buttonTap('settings'));
  ctx.save(); ctx.translate(G.x, G.y); const gsc = pressedG ? 0.96 : 1; ctx.scale(gsc, gsc);
  ctx.fillStyle = 'rgba(30,50,40,.22)'; ctx.beginPath(); ctx.ellipse(0, G.r * 0.72, G.r * 0.72, G.r * 0.18, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, G.r, 0, 7); ctx.fillStyle = '#5b3a1e'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#2f1c0c'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, G.r - 5, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#8e6232'; ctx.stroke();
  drawCog(ctx, 0, 0, G.r * 0.58, '#fff6d8');
  if (pressedG) { ctx.beginPath(); ctx.arc(0, 0, G.r * 0.98, 0, 7); ctx.fillStyle = 'rgba(40,20,0,.16)'; ctx.fill(); }
  ctx.restore();

  if (g.settings.v.debug) drawDebug(g, ctx);
}

// coin counter (top-left, under the Dynamic Island row). overlay=true redraws it above an open sheet so selling is visible.
export function drawCoinPill(g, ctx, t, overlay) {
  const L = g.L;
  const label = formatCoins(g.displayCoins());
  const w = Math.max(190, 96 + tabularWidth(ctx, label, 40));
  const cx = L.coin.x, cy = L.coin.y, h = L.coin.h; const bump = g.coinBump.v;
  if (!overlay) g.hit('coin', { x: cx, y: cy, w, h }, () => g.coinTap());
  ctx.save(); ctx.translate(cx + w / 2, cy + h / 2); const bs = bump * (!overlay && g.isPressed('coin') ? 0.97 : 1); ctx.scale(bs, bs); ctx.translate(-w / 2, -h / 2);
  rr(ctx, 0, 4, w, h, h / 2); ctx.fillStyle = 'rgba(40,24,10,.35)'; ctx.fill();
  rr(ctx, 0, 0, w, h, h / 2); ctx.fillStyle = '#5b3a1e'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#2f1c0c'; ctx.stroke();
  rr(ctx, 5, 5, w - 10, h - 10, (h - 10) / 2); ctx.lineWidth = 2; ctx.strokeStyle = '#8e6232'; ctx.stroke();
  coin(ctx, 38, h / 2, 27);
  tabularText(ctx, label, 82, h / 2 + 2, { size: 40, fill: '#fff6d8', stroke: '#2f1c0c', strokeW: 6 });
  ctx.restore();
}

function drawDebug(g, ctx) {
  const L = g.L, y0 = L.coin.y + L.coin.h + 16;
  const chips = [['+1分', () => g.debugFF(60e3)], ['+5分', () => g.debugFF(300e3)], ['全熟', () => g.debugFF(3600e3)], ['+500金', () => g.debugCoins(500)], ['时辰', () => g.debugHour()], ['天气', () => g.debugWeather()], ['重置', () => g.debugReset()]];
  chips.forEach(([lab, fn], k) => {
    const x = 20 + k * 120, w = 100, h = 48, id = 'dbg:' + lab; g.hit(id, { x, y: y0, w, h }, fn);
    rr(ctx, x, y0, w, h, 14); ctx.fillStyle = g.isPressed(id) ? '#1c2a26' : 'rgba(30,44,40,.82)'; ctx.fill();
    text(ctx, lab, x + w / 2, y0 + h / 2 + 1, { size: 24, fill: '#d6f5c6', align: 'center' });
  });
  text(ctx, 'DEBUG · 游戏时间偏移 ' + Math.round(g.state.skewMs / 1000) + 's · 光照 ' + g.day.name + ' ' + g.day.hour.toFixed(1) + 'h' + (g.hourOverride == null ? '' : '(固定)'), 28, y0 + 74, { size: 20, fill: '#fff', stroke: 'rgba(0,0,0,.6)', strokeW: 4 });
  // safe-area guides: Dynamic Island + home indicator
  const sc = L.scale; ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#000';
  rr(ctx, L.W / 2 - 62, 11 / sc, 124, 36 / sc, 18 / sc); ctx.fill();
  rr(ctx, L.W / 2 - 68, L.H - 13 / sc, 136, 5 / sc, 3); ctx.fill(); ctx.restore();
}

// ---------------------------------------------------------------------------------- toast & hint
export function drawToast(g, ctx) {
  const T = g.toastObj; if (!T) return;
  if (g.fishCard && !T.summary) return;                             // IGS-3: never over the catch card (it resumes after the card)
  const a = T.a.v; if (a < 0.01) return;
  if (T.summary) return drawSummary(g, ctx, T, a);
  if (T.note) return drawNote(g, ctx, T, a);
  const w = Math.min(g.L.W - 40, textWidth(ctx, T.text, 30) + 64), h = 64, x = (g.L.W - w) / 2, y = toastBaseY(g, h, true) + (1 - a) * -14;
  ctx.save(); ctx.globalAlpha *= a;                                  // multiply: the caller may already be fading it (close-up) rr(ctx, x, y + 4, w, h, h / 2); ctx.fillStyle = 'rgba(30,50,44,.25)'; ctx.fill();
  rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = C.paper; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
  text(ctx, T.text, g.L.W / 2, y + h / 2 + 1, { size: 30, fill: C.ink, align: 'center' }); ctx.restore();
}

// r13 note card: a villager's face + their words (thank-you, today's letter), or the cat with its present. Same paper/wood tokens as toasts.
function wrapLines(ctx, str, maxW, size, weight = 600) {
  const out = []; let cur = '';
  for (const ch of str) { if (textWidth(ctx, cur + ch, size, weight) > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; }
  if (cur) out.push(cur);
  // IGS-3d: no orphans - a last line of <=3 characters (or one that starts with punctuation) is re-balanced: first try breaking the line above after its
  // last comma/full stop (a natural phrase break), otherwise borrow characters one by one until the last line has 4
  const P = '，。！？、：；）」』…';
  const core = a => a.filter(c => !P.includes(c)).length;
  // phrase break: a 2-line text whose first line ends mid-phrase ("…这点零 / 钱…") breaks after that line's last comma/stop instead, when the rest still fits
  if (out.length === 2) { const a0 = [...out[0]]; if (!P.includes(a0[a0.length - 1])) for (let j = a0.length - 2; j >= Math.ceil(a0.length * 0.3); j--) if (P.includes(a0[j])) {
    const rest = a0.slice(j + 1).join('') + out[1]; if (textWidth(ctx, rest, size, weight) <= maxW) { out[0] = a0.slice(0, j + 1).join(''); out[1] = rest; } break; } }
  for (let guard = 0; out.length > 1 && guard < 6; guard++) {
    const k = out.length - 1, last = [...out[k]], prev = [...out[k - 1]];
    if (!((core(last) <= 3 && prev.length > 6) || P.includes(last[0]))) break;
    let cut = -1; for (let j = prev.length - 2; j >= Math.ceil(prev.length * 0.45); j--) if (P.includes(prev[j]) && core(prev.slice(j + 1)) + core(last) >= 4) { cut = j + 1; break; }
    const moved = cut > 0 ? prev.slice(cut).join('') + out[k] : prev[prev.length - 1] + out[k];
    if (cut > 0 && textWidth(ctx, moved, size, weight) <= maxW) { out[k] = moved; out[k - 1] = prev.slice(0, cut).join(''); break; }
    if (textWidth(ctx, prev[prev.length - 1] + out[k], size, weight) > maxW) break;
    out[k] = prev.pop() + out[k]; out[k - 1] = prev.join('');
  }
  if (globalThis.__wrapLog) globalThis.__wrapLog.push({ str, maxW, size, out: out.slice() });   // test hook (tests/igs3_wrap.py)
  return out;
}
export function heart(ctx, x, y, r, fill, stroke) {   // IGS-3c: a small painted heart (centre x,y; r ~ half width)
  ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.7, y - r * 1.3, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.5, y - r * 0.1, x, y + r * 0.9); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); }
}
function drawNote(g, ctx, T, a) {
  const N = T.note, L = g.L, w = Math.min(L.W - 48, 660), h = 184, x = (L.W - w) / 2, y = toastBaseY(g, h) + (1 - a) * -14;
  ctx.save(); ctx.globalAlpha *= a;
  rr(ctx, x, y + 5, w, h, 30); ctx.fillStyle = 'rgba(30,50,44,.22)'; ctx.fill();
  rr(ctx, x, y, w, h, 30); ctx.fillStyle = C.paper; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
  // portrait in a round-cornered frame (sky wash behind the face), or the gift itself for the cat. IGS-3b: no portrait AND no icon
  // (an unnamed sender) = no frame at all; the text takes the whole card instead of sitting beside an empty box
  const pw = 132, ph = 152, px = x + 16, py = y + 16;
  const sp = N.face ? r13Sprite(g, 'villagers', N.face) : null, pic = sp || N.icon;
  if (pic) {
    ctx.save(); rr(ctx, px, py, pw, ph, 22); ctx.clip();
    const bg = ctx.createLinearGradient(0, py, 0, py + ph); bg.addColorStop(0, sp ? '#cfe8f2' : '#f6e7c8'); bg.addColorStop(1, sp ? '#eef6e6' : '#fbf3e2'); ctx.fillStyle = bg; ctx.fillRect(px, py, pw, ph);
    if (sp) { const fr = sp.fr, k = Math.max(pw / fr.w, (ph + 6) / fr.h) * 1.02; ctx.drawImage(sp.img, fr.x, fr.y, fr.w, fr.h, px + pw / 2 - fr.w * k / 2, py + ph + 4 - fr.h * k, fr.w * k, fr.h * k); }
    else drawIcon(g, ctx, N.icon, px + pw / 2, py + ph / 2, 104);
    ctx.restore();
    rr(ctx, px, py, pw, ph, 22); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(120,90,60,.45)'; ctx.stroke();
  }
  const tx = pic ? px + pw + 22 : x + 36, tw = x + w - 24 - tx;
  const HN = N.maxHearts || 3;   // IGS-4: 5 hearts with 完整版
  fitText(ctx, N.who, tx, y + 40, tw - 120 - (N.hearts ? 26 * HN : 0), { size: 28, fill: C.ink });
  if (N.hearts) { const hx = tx + Math.min(textWidth(ctx, N.who, 28, 700), tw - 120 - 26 * HN) + 22; for (let k = 0; k < HN; k++) heart(ctx, hx + k * 26, y + 40, 10, k < N.hearts ? '#f0708a' : 'rgba(240,112,138,.18)', k < N.hearts ? '#b84a62' : 'rgba(184,74,98,.45)'); }
  const lines = wrapLines(ctx, N.line, tw, 26).slice(0, 3);
  lines.forEach((ln, k) => text(ctx, ln, tx, y + 84 + k * 34, { size: 26, fill: C.inkSoft, weight: 600 }));
  if (N.coins || N.item) {                      // the enclosed gift, top-right
    const gx = x + w - 26, gy = y + 40;
    if (N.coins) { const s = '+' + N.coins, sw = textWidth(ctx, s, 28, 800); coin(ctx, gx - sw - 22, gy, 14); tabularText(ctx, s, gx - sw, gy + 1, { size: 28, fill: C.ink }); }
    else { drawIcon(g, ctx, N.item, gx - 58, gy, 46); text(ctx, '+1', gx - 30, gy + 2, { size: 26, fill: C.ink }); }
  }
  ctx.restore();
}

// toast y: under the order board on the farm; above an open sheet (never over its title); under the title chip while fishing
function toastBaseY(g, h, avoid = false) {   // avoid: one-line hints dodge the hero + plants; note cards keep their reading spot
  const L = g.L, minY = L.coin.y + L.coin.h + 12;
  let y = g.fishing ? L.safeTop + 84 : L.toastY + (g.settings.v.debug ? 90 : 0);
  if (g.panel && g.sheetTop != null) y = Math.min(y, g.sheetTop - h - 14);
  y = Math.max(minY, y);
  // IGS-3f/3j: never over the hero or a plant - try the usual spot, then just below / above each blocker, nearest first (eased)
  if (avoid && !g.fishing && !g.atPier && g.mode === 'play' && !g.panel && g.toastAvoid) {
    const R = g.toastAvoid(), w = Math.min(L.W - 40, 560), x0 = (L.W - w) / 2, x1 = x0 + w, maxY = L.lawn.bot - h - 8;
    const free = yy => yy >= minY && yy <= maxY && !R.some(r => r.x1 > x0 && r.x0 < x1 && r.y1 > yy && r.y0 < yy + h);
    if (!free(y)) { const cands = [y]; for (const r of R) cands.push(r.y1 + 6, r.y0 - h - 6); cands.push(maxY);
      const ok = cands.filter(free).sort((a, b) => Math.abs(a - y) - Math.abs(b - y)); if (ok.length) y = ok[0]; }
  }
  const key = '_toastY' + h, prev = g[key], T = g.toastObj;   // eased per frame; a new toast snaps to its spot
  g[key] = prev == null || prev.T !== T || Math.abs(prev.y - y) < 0.5 ? { y, T } : { y: prev.y + (y - prev.y) * 0.18, T };
  return g[key].y;
}
// "今天卖出了这些": a short, soft summary card (kinds, counts, money), shown after the first or a bigger sale
function drawSummary(g, ctx, T, a) {
  const S = T.summary, n = S.items.length, cell = 92, w = Math.max(360, n * cell + 64), h = 168, x = (g.L.W - w) / 2, y = toastBaseY(g, h) + (1 - a) * -14;
  ctx.save(); ctx.globalAlpha *= a; rr(ctx, x, y + 5, w, h, 34); ctx.fillStyle = 'rgba(30,50,44,.22)'; ctx.fill();
  rr(ctx, x, y, w, h, 34); ctx.fillStyle = C.paper; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
  text(ctx, '今天卖出了这些', x + 30, y + 36, { size: 26, fill: C.inkSoft, weight: 600 });
  coin(ctx, x + w - 112, y + 36, 14); tabularText(ctx, '+' + S.coins, x + w - 92, y + 37, { size: 30, fill: C.ink });
  S.items.forEach((it, k) => { const cx = x + (w - n * cell) / 2 + cell / 2 + k * cell - 12, cy = y + 104;
    drawIcon(g, ctx, it.id, cx, cy - 6, 58);
    text(ctx, '×' + it.n, cx + 24, cy + 22, { size: 24, fill: C.ink, stroke: '#fff', strokeW: 5 }); });
  ctx.restore();
}

// ---------------------------------------------------------------------------------- sheets
function scrim(g, ctx, a, alpha = 0.3) {
  ctx.fillStyle = 'rgba(18,40,52,' + alpha * a + ')'; ctx.fillRect(0, 0, g.L.W, g.L.H);
  g.hit('scrim', { x: 0, y: 0, w: g.L.W, h: g.L.H }, () => g.closePanel(), { press: false });
}
function sheet(g, ctx, title, a, bodyH) {
  const L = g.L; scrim(g, ctx, a);
  bodyH = Math.min(bodyH, L.H - L.safeBottom - (L.coin.y + L.coin.h + 96));      // always leave a toast lane under the coin pill (never a toast over the sheet title)
  const h = bodyH + L.safeBottom, y = L.H - h * a; g.sheetTop = L.H - h;
  g.hit('sheet', { x: 0, y, w: L.W, h: h + 60 }, noop, { press: false });
  paper(ctx, 12, y, L.W - 24, h + 80, 40);
  text(ctx, title, 52, y + 56, { size: 40, fill: C.ink });
  // close
  const cx = L.W - 66, cy = y + 56; g.hit('close', { cx, cy, r: 36 }, () => g.closePanel());
  ctx.beginPath(); ctx.arc(cx, cy, 27, 0, 7); ctx.fillStyle = g.isPressed('close') ? '#c9d9c0' : C.paperEdge; ctx.fill();
  ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.strokeStyle = C.inkSoft; ctx.beginPath(); ctx.moveTo(cx - 9, cy - 9); ctx.lineTo(cx + 9, cy + 9); ctx.moveTo(cx + 9, cy - 9); ctx.lineTo(cx - 9, cy + 9); ctx.stroke();
  return { y, h };
}

// ---- scrolling sheet body: content taller than the screen scrolls by drag (never cut off). Hits only exist where visible.
function scrollBegin(g, ctx, top, bottom, contentH) {
  if (contentH > bottom - top) bottom -= 46;   // IGS-3e: a scrollable list gives up a strip under it for the 'more' chevron, so the chevron never covers a row
  const pn = g.panel, view = bottom - top, max = Math.max(0, Math.ceil(contentH - view));
  pn.scrollMax = max; pn.scrollArea = { top, bottom };
  pn.scroll = Math.max(0, Math.min(max, pn.scroll || 0));
  ctx.save(); ctx.beginPath(); ctx.rect(0, top, g.L.W, view); ctx.clip();
  const m = ctx.getTransform(); if (globalThis.__textLog) globalThis.__textClip = [m.d * top + m.f, m.d * bottom + m.f];
  const hit0 = g.hit;
  g.hit = (id, sh, tap, o) => { const cy = sh.cy != null ? sh.cy : sh.y + sh.h / 2; if (cy < top + 6 || cy > bottom - 6) return; return hit0.call(g, id, sh, tap, o); };
  return {
    off: -pn.scroll, bottom,
    end() {
      delete g.hit; ctx.restore(); globalThis.__textClip = null;
      if (max <= 0) return;
      // soft paper fades at the cut edges + a thin thumb, so it reads as "there is more"
      const fadeH = 64;   // IGS-3b: a deeper fade + a chevron, so a half-visible next row reads as 'scroll for more', not as broken cards
      if (pn.scroll > 2) { const gr = ctx.createLinearGradient(0, top, 0, top + fadeH); gr.addColorStop(0, C.paper); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(24, top, g.L.W - 48, fadeH); }
      if (pn.scroll < max - 2) { const gr = ctx.createLinearGradient(0, bottom - fadeH, 0, bottom); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, C.paper); ctx.fillStyle = gr; ctx.fillRect(24, bottom - fadeH, g.L.W - 48, fadeH);
        const bob = Math.sin((g.t || 0) * 3) * 3, cx = g.L.W / 2, cy = bottom + 22 + bob; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.fillStyle = 'rgba(255,250,238,.95)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(120,90,60,.45)'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - 8, cy - 3); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 8, cy - 3); ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#8a5a2b'; ctx.stroke(); }
      const th = Math.max(60, view * view / contentH), ty = top + (view - th) * (pn.scroll / max);
      rr(ctx, g.L.W - 26, ty, 6, th, 3); ctx.fillStyle = 'rgba(80,100,90,.28)'; ctx.fill();
    },
  };
}
// a label that must fit a width: shrinks a little, then ellipsizes (never runs into a neighbour)
function fitText(ctx, str, x, y, maxW, o) {
  let size = o.size, s = String(str); const min = Math.max(16, Math.round(o.size * 0.8));
  while (size > min && textWidth(ctx, s, size, o.weight || 700) > maxW) size -= 1;
  if (textWidth(ctx, s, size, o.weight || 700) > maxW) { while (s.length > 1 && textWidth(ctx, s + '…', size, o.weight || 700) > maxW) s = s.slice(0, -1); s += '…'; }
  text(ctx, s, x, y, { ...o, size });
}

function cropIcon(g, ctx, id, cx, cy, box, alpha = 1) {      // harvested-produce icon (not the plant)
  const ic = iconFor(g, id); if (!ic) return; const fr = ic.fr, s = Math.min(box / fr.w, box / fr.h);
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.drawImage(ic.img, fr.x, fr.y, fr.w, fr.h, -fr.w / 2, -fr.h / 2, fr.w, fr.h); ctx.restore();
}

function drawSeedSheet(g, ctx, a) {
  const L = g.L, S = g.state, rows = Math.ceil(CROPS.length / 4); const bodyH = 96 + rows * 250 + (rows - 1) * 16 + 30;
  const { y } = sheet(g, ctx, '选种子', a, bodyH);
  const cw = (L.W - 24 - 36 - 3 * 14) / 4, ch = 250;
  CROPS.forEach((c, k) => {
    const col = k % 4, row = Math.floor(k / 4), x = 30 + col * (cw + 14), cy = y + 96 + row * (ch + 16);
    const gated = cropGated(S, c.id), afford = S.coins >= c.seedCost, id = 'seed:' + c.id, pressed = g.isPressed(id);
    g.hit(id, { x, y: cy, w: cw, h: ch }, () => g.pickSeed(c.id));
    ctx.save(); ctx.translate(x + cw / 2, cy + ch / 2); const sc = pressed ? 0.96 : 1; ctx.scale(sc, sc); ctx.translate(-cw / 2, -ch / 2);
    rr(ctx, 0, 0, cw, ch, 24); ctx.fillStyle = pressed ? '#e6f0dd' : '#fbfdf8'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = afford && !gated ? '#b9d3a8' : '#d3ddcc'; ctx.stroke();
    ctx.restore();
    const dim = (afford && !gated) ? 1 : 0.5;
    cropIcon(g, ctx, c.id, x + cw / 2, cy + 84, 118, dim);
    text(ctx, c.name, x + cw / 2, cy + 160, { size: 27, fill: C.ink, align: 'center' });
    ctx.globalAlpha = dim; coin(ctx, x + cw / 2 - 28, cy + 194, 13); text(ctx, String(c.seedCost), x + cw / 2 - 10, cy + 195, { size: 26, fill: afford ? C.ink : C.tomato });
    ctx.globalAlpha = 1;
    text(ctx, Math.round(c.growSec / 60) + '分钟 · 收' + c.yield + '个', x + cw / 2, cy + 230, { size: 19, fill: C.inkSoft, weight: 600, align: 'center' });
    if (gated) { rr(ctx, x + cw - 82, cy + 8, 74, 28, 14); ctx.fillStyle = '#3f7a8a'; ctx.fill(); text(ctx, '完整版', x + cw - 45, cy + 23, { size: 17, fill: '#fff', align: 'center' }); }
  });
}

let ICON_G = null;                // the game, so sprite icons can be drawn from helpers that only get ctx
function drawFishIcon(ctx, id, cx, cy, box, alpha = 1) {
  const f = FISH_BY_ID[id]; if (!f) return;
  if (ICON_G && drawIcon(ICON_G, ctx, id, cx, cy, box * 1.15, alpha)) return;
  ctx.save(); ctx.translate(cx, cy); ctx.globalAlpha = alpha;
  const s = box / 70;
  ctx.scale(s, s);
  ctx.fillStyle = f.color; ctx.beginPath(); ctx.ellipse(0, 0, 28, 14, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(38, -10); ctx.lineTo(38, 10); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(-10, -3, 3.2, 0, 7); ctx.fill();
  ctx.fillStyle = '#2c3a36'; ctx.beginPath(); ctx.arc(-9, -3, 1.4, 0, 7); ctx.fill();
  ctx.restore();
}

function drawDishIcon(ctx, id, cx, cy, box, alpha = 1) {
  const d = DISH_BY_ID[id]; if (!d) return;
  if (ICON_G && drawIcon(ICON_G, ctx, id, cx, cy, box * 1.1, alpha)) return;
  ctx.save(); ctx.translate(cx, cy); ctx.globalAlpha = alpha;
  const sc = box / 70; ctx.scale(sc, sc);
  ctx.fillStyle = '#f4f0e4'; ctx.beginPath(); ctx.ellipse(0, 8, 30, 12, 0, 0, 7); ctx.fill();
  ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(0, 2, 26, 14, 0, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = '#8a5527'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 8, 30, 12, 0, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-8, -2, 8, 4, -0.4, 0, 7); ctx.fill();
  ctx.restore();
}
function drawItemIcon(g, ctx, id, cx, cy, box, alpha = 1) {
  if (CROP_BY_ID[id]) return cropIcon(g, ctx, id, cx, cy, box, alpha);
  if (FISH_BY_ID[id]) return drawFishIcon(ctx, id, cx, cy, box, alpha);
  if (DISH_BY_ID[id]) return drawDishIcon(ctx, id, cx, cy, box, alpha);
  return drawIcon(g, ctx, id, cx, cy, box, alpha);      // r13 beach finds + anything else with a sprite
}

function drawPantry(g, ctx, a) {
  // Only what you actually have (like every farming game's bag): empty crop rows were noise and pushed real items off-screen.
  const L = g.L, S = g.state, rowH = 104, gap = 10;
  const groups = [['菜园里收的', CROPS], ['海里钓的', FISH], ['灶台做好的', DISHES], ['海边捡的', FINDS]]
    .map(([title, list]) => [title, list.filter(c => stockOf(S, c.id) > 0 || (g.rowPop[c.id] && g.sellSession && g.sellSession.items[c.id]))]).filter(([, l]) => l.length);
  const nRows = groups.reduce((n, [, l]) => n + l.length, 0);
  const contentH = groups.length ? groups.length * 44 + nRows * (rowH + gap) + 64 : 260;
  const bodyH = Math.min(Math.floor(L.H * 0.78), 104 + contentH);
  const { y } = sheet(g, ctx, '仓库', a, bodyH);
  const total = inventoryTotal(S), x = 30, w = L.W - 60;
  const bk = g.basket = { x: L.W - 150, y: y + 52 };
  drawBasket(ctx, bk.x, bk.y, g.basketBump.v, g.basketFill);
  text(ctx, total ? '共 ' + total + ' 个' : g.sellSession ? '都卖完啦' : '还是空的', bk.x - 76, y + 58, { size: 24, fill: C.inkSoft, weight: 600, align: 'right' });
  if (!groups.length) {
    text(ctx, g.sellSession ? '都卖掉啦，金币已经到账' : '仓库还是空的', L.W / 2, y + 170, { size: 28, fill: C.ink, align: 'center' });
    text(ctx, '收菜、钓鱼、做菜，东西都会先放到这里。', L.W / 2, y + 220, { size: 23, fill: C.inkSoft, weight: 600, align: 'center' });
    return;
  }
  const top = y + 96, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH);
  let cy = top + sc.off;
  const drawRow = (c, cy) => {
    if (cy > bottom || cy + rowH < top) return;
    const n = stockOf(S, c.id), val = n * c.sell, pop = g.rowPop[c.id] ? g.rowPop[c.id].v : 1;
    rr(ctx, x, cy, w, rowH, 26); ctx.fillStyle = n ? '#fbfdf8' : '#eef3ea'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = n ? '#b9d3a8' : '#dbe4d5'; ctx.stroke();
    drawItemIcon(g, ctx, c.id, x + 62, cy + rowH / 2 + (1 - pop) * 10, 78 * pop, n ? 1 : 0.28);
    fitText(ctx, c.name, x + 122, cy + 38, 150, { size: 30, fill: n ? C.ink : C.inkSoft });
    coin(ctx, x + 134, cy + 76, 12); text(ctx, '每个 ' + c.sell, x + 152, cy + 77, { size: 22, fill: C.inkSoft, weight: 600 });
    tabularText(ctx, '×' + n, x + 306, cy + rowH / 2 + 2, { size: 40, fill: n ? C.ink : C.inkSoft, align: 'center' });
    const bh = 66, by = cy + (rowH - bh) / 2, wa = 170, w1 = 110, xa = x + w - 16 - wa, x1 = xa - 12 - w1;
    for (const [id, bx, bw, label, qty] of [['sell1:' + c.id, x1, w1, '卖1个', 1], ['sellall:' + c.id, xa, wa, (val ? '全卖 +' + val : '全卖'), 'all']]) {
      if (n > 0) g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.sellProduce(c.id, qty, bx + bw / 2, by + bh / 2, x + 62, cy + rowH / 2));
      button(ctx, bx, by, bw, bh, label, { pressed: n > 0 && g.isPressed(id), disabled: n === 0, size: 27, fill: qty === 'all' ? '#f0a63c' : '#7fb85a', lip: qty === 'all' ? '#b36b14' : '#4f8a34' });
    }
  };
  for (const [title, list] of groups) {
    text(ctx, title, x + 8, cy + 22, { size: 24, fill: C.inkSoft, weight: 600 }); cy += 44;
    for (const c of list) { drawRow(c, cy); cy += rowH + gap; }
  }
  text(ctx, '东西都先放进仓库，卖出以后才变成金币。', L.W / 2, cy + 30, { size: 22, fill: C.inkSoft, weight: 600, align: 'center' });
  sc.end();
}

export function drawBasket(ctx, x, y, bump = 1, fill = null) {
  ctx.save(); ctx.translate(x, y + 26); ctx.scale(1 + (1 - bump) * 0.8, bump); ctx.translate(0, -26);
  ctx.fillStyle = 'rgba(60,40,20,.18)'; ctx.beginPath(); ctx.ellipse(0, 30, 50, 8, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#8a5a2b'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.ellipse(0, -2, 34, 34, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();   // handle
  if (fill && fill.length) fill.slice(-4).forEach((f, k) => { const s = Math.min(40 / f.fr.w, 40 / f.fr.h); ctx.drawImage(f.img, f.fr.x, f.fr.y, f.fr.w, f.fr.h, -26 + k * 16 - f.fr.w * s / 2 + 8, -2 - (k % 2) * 6 - f.fr.h * s / 2, f.fr.w * s, f.fr.h * s); });
  ctx.beginPath(); ctx.moveTo(-44, 0); ctx.lineTo(44, 0); ctx.lineTo(34, 28); ctx.quadraticCurveTo(0, 34, -34, 28); ctx.closePath();
  ctx.fillStyle = '#c98f4e'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#7a4a1f'; ctx.stroke();
  ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(122,74,31,.55)'; ctx.lineWidth = 2;
  for (let k = -5; k <= 5; k++) { ctx.beginPath(); ctx.moveTo(k * 9, 0); ctx.lineTo(k * 9 + 4, 32); ctx.stroke(); }
  for (let r = 1; r < 3; r++) { ctx.beginPath(); ctx.moveTo(-44, r * 10); ctx.lineTo(44, r * 10); ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(46, 0); ctx.lineWidth = 7; ctx.strokeStyle = '#a86f35'; ctx.stroke();     // rim
  ctx.restore();
}

function drawIap(g, ctx, a) {
  // r12: show what you get (the painted things themselves), not a bullet list.
  const L = g.L, S = g.state, full = hasFull(S), bodyH = full ? 900 : 1080;
  const { y, h } = sheet(g, ctx, '完整版', a, bodyH);
  const top = y + 92, sub = full ? '已解锁，谢谢支持！下面这些都是你的了' : '让小院再大一点、再热闹一点';
  text(ctx, sub, L.W / 2, top, { size: 26, fill: full ? C.leaf : C.inkSoft, weight: 600, align: 'center' });
  // r13: the preview IS the real full set (every tile below exists in the game and is gated by hasFull)
  const items = CONFIG.iap.preview;   // IGS-4: 20 tiles, every one exists in the game and is gated (tests/logic.test.mjs)
  const TAG = { 作物: '#7fb85a', 鱼: '#4f9ac4', 菜: '#f0a63c', 摆件: '#b585c9', 冬季: '#7fa8d8', 小院: '#b07a46', 故事: '#e0708a', 活动: '#d0603a' };
  const x0 = 30, gw = L.W - 60, cols = 5, nr = Math.ceil(items.length / cols), gap = 10, tw = (gw - gap * (cols - 1)) / cols, gy = top + 28;
  const foot = full ? 70 : 300, avail = (y + h - L.safeBottom - foot) - gy, tileH = Math.max(112, Math.min(160, (avail - gap * (nr - 1)) / nr));
  items.forEach(([id, name, tag], k) => {
    const tx = x0 + (k % cols) * (tw + gap), ty = gy + Math.floor(k / cols) * (tileH + gap);
    rr(ctx, tx, ty, tw, tileH, 20); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ecd9b8'; ctx.stroke();
    const gr = ctx.createRadialGradient(tx + tw / 2, ty + tileH * 0.45, 0, tx + tw / 2, ty + tileH * 0.45, tw * 0.5); gr.addColorStop(0, 'rgba(255,226,160,.5)'); gr.addColorStop(1, 'rgba(255,226,160,0)'); ctx.fillStyle = gr; ctx.fillRect(tx, ty, tw, tileH);
    const icon = Math.min(tw - 46, tileH - 64);
    if (id === 'plots') {
      for (let i = 0; i < 5; i++) { const bw = Math.min(30, (tw - 22) / 5 - 4), bh = 34, bx = tx + tw / 2 - (5 * bw + 4 * 4) / 2 + i * (bw + 4), by = ty + tileH * 0.46 - bh / 2 + (i % 2) * 6;
        rr(ctx, bx, by, bw, bh, 7); ctx.fillStyle = '#b07a46'; ctx.fill(); ctx.strokeStyle = 'rgba(70,40,20,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx + 5, by + 12); ctx.lineTo(bx + bw - 5, by + 12); ctx.moveTo(bx + 5, by + 23); ctx.lineTo(bx + bw - 5, by + 23); ctx.stroke(); }
    } else if (id === 'hearts') {   // villager stories to 5 hearts: two faces + a row of 5 hearts
      ['granny', 'fisher'].forEach((f, j) => { const sp = r13Sprite(g, 'villagers', f); if (!sp) return; const R = icon * 0.3, cx2 = tx + tw / 2 + (j ? R * 0.9 : -R * 0.9), cy2 = ty + tileH * 0.40, k2 = R * 2.3 / sp.fr.w;
        ctx.save(); ctx.beginPath(); ctx.arc(cx2, cy2, R, 0, 7); ctx.fillStyle = '#e4f2f6'; ctx.fill(); ctx.clip(); ctx.drawImage(sp.img, sp.fr.x, sp.fr.y, sp.fr.w, sp.fr.h, cx2 - sp.fr.w * k2 / 2, cy2 - R * 0.92, sp.fr.w * k2, sp.fr.h * k2); ctx.restore();
        ctx.beginPath(); ctx.arc(cx2, cy2, R, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(120,90,60,.45)'; ctx.stroke(); });
      for (let k = 0; k < 5; k++) heart(ctx, tx + tw / 2 - 36 + k * 18, ty + tileH * 0.40 + icon * 0.36, 6.5, k < 3 ? 'rgba(240,112,138,.35)' : '#f0708a', '#b84a62');
    } else drawItemIcon(g, ctx, id, tx + tw / 2, ty + tileH * 0.47, icon, 1);
    fitText(ctx, name, tx + tw / 2, ty + tileH - 18, tw - 12, { size: 21, fill: C.ink, align: 'center' });
    const tgw = textWidth(ctx, tag, 16) + 16; rr(ctx, tx + 7, ty + 7, tgw, 26, 13); ctx.fillStyle = TAG[tag]; ctx.fill();
    text(ctx, tag, tx + 7 + tgw / 2, ty + 20, { size: 16, fill: '#fff', align: 'center' });
  });
  const py = gy + nr * (tileH + gap) - gap;
  fitText(ctx, '村里人的故事继续到 5 颗心，学会 5 道家传菜 · 小院扩到 17 块地', L.W / 2, py + 34, gw, { size: 21, fill: C.inkSoft, weight: 600, align: 'center' });
  if (full) return;
  const ly = py + 84;
  text(ctx, '一次购买，永久拥有 · 没有广告 · 没有体力', L.W / 2, ly, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
  const bw = L.W - 140, by = ly + 34; g.hit('iap:buy', { x: 70, y: by, w: bw, h: 92 }, () => g.buyFull());
  button(ctx, 70, by, bw, 92, g.iapBusy ? '处理中…' : '解锁完整版 ' + CONFIG.iap.priceLabel, { pressed: g.isPressed('iap:buy'), disabled: g.iapBusy, fill: '#f0a63c', lip: '#b36b14', size: 38 });
  g.hit('iap:restore', { x: L.W / 2 - 130, y: by + 104, w: 260, h: 56 }, () => g.restoreFull());
  text(ctx, '恢复购买', L.W / 2, by + 132, { size: 26, fill: g.isPressed('iap:restore') ? C.ink : C.inkSoft, weight: 600, align: 'center' });
  ctx.fillStyle = C.inkSoft; ctx.fillRect(L.W / 2 - textWidth(ctx, '恢复购买', 26) / 2, by + 149, textWidth(ctx, '恢复购买', 26), 2);
  text(ctx, '原型：模拟购买，不会扣费', L.W / 2, by + 176, { size: 20, fill: C.inkSoft, weight: 600, align: 'center' });
}

// ---------------------------------------------------------------------------------- dialogs & bubbles
function drawUnlock(g, ctx, a) {
  const L = g.L, S = g.state, i = g.panel.plot, cost = nextUnlockCost(S), afford = S.coins >= cost;
  scrim(g, ctx, a, 0.38);
  const w = 580, h = 360, x = (L.W - w) / 2, y = L.H / 2 - h / 2 - 40 + (1 - a) * 18;
  ctx.save(); ctx.globalAlpha = a; ctx.translate(L.W / 2, L.H / 2 - 40); const s = 0.95 + 0.05 * a; ctx.scale(s, s); ctx.translate(-L.W / 2, -(L.H / 2 - 40));
  g.hit('dialog', { x, y, w, h }, noop, { press: false });
  paper(ctx, x, y, w, h, 36);
  const nRow = Math.max(1, nextUnlockRow(S).length);
  text(ctx, '开垦新的一排地', L.W / 2, y + 68, { size: 42, fill: C.ink, align: 'center' });
  text(ctx, '清掉杂草，田里多出 ' + nRow + ' 块地。', L.W / 2, y + 128, { size: 28, fill: C.inkSoft, weight: 600, align: 'center' });
  const lw = tabularWidth(ctx, String(cost), 46) + 60; coin(ctx, L.W / 2 - lw / 2 + 20, y + 190, 22); tabularText(ctx, String(cost), L.W / 2 - lw / 2 + 52, y + 192, { size: 46, fill: afford ? C.ink : C.tomato });
  if (afford) text(ctx, '开垦后还剩 ' + (S.coins - cost) + ' 金币', L.W / 2, y + 232, { size: 22, fill: C.inkSoft, weight: 600, align: 'center' });   // IGS-3b: so a row purchase never silently empties the seed money
  const bw = 240, by = y + 252;
  g.hit('dlg:no', { x: x + 36, y: by, w: bw, h: 80 }, () => g.closePanel());
  button(ctx, x + 36, by, bw, 80, '再想想', { pressed: g.isPressed('dlg:no'), fill: '#8fa59b', lip: '#617a6f', size: 32 });
  g.hit('dlg:yes', { x: x + w - 36 - bw, y: by, w: bw, h: 80 }, () => g.confirmUnlock());
  button(ctx, x + w - 36 - bw, by, bw, 80, afford ? '开垦' : '金币不足', { pressed: g.isPressed('dlg:yes'), disabled: !afford, size: 32 });
  ctx.restore();
}

function drawInfoBubble(g, ctx, a) {
  const L = g.L, S = g.state, i = g.panel.plot, P = g.plotScreen(i), p = S.plots[i], st = g.status(i);
  g.hit('scrim', { x: 0, y: 0, w: L.W, h: L.H }, () => g.closePanel(), { press: false });
  if (!p.crop) return;
  const c = CROP_BY_ID[p.crop], fh = ATLAS.crops[p.crop].frames[st.stage].h * c.scale;
  const w = 360, h = 150; let x = clamp(P.x - w / 2, 20, L.W - w - 20), y = P.y - fh - h - 40 + (1 - a) * 10;
  if (y < L.safeTop + 100) y = P.y + L.plotH / 2 + 30;
  ctx.save(); ctx.globalAlpha = a;
  paper(ctx, x, y, w, h, 30);
  text(ctx, c.name, x + 32, y + 42, { size: 32, fill: C.ink });
  const label = st.kind === 'ripe' ? '成熟了' : st.kind === 'thirsty' ? '等你浇水' : '还剩 ' + formatDuration(st.remainingMs);
  tabularText(ctx, label, x + w - 32, y + 42, { size: 28, fill: C.inkSoft, align: 'right', weight: 700 });
  const bx = x + 32, bw = w - 64, by = y + 84;
  rr(ctx, bx, by, bw, 28, 14); ctx.fillStyle = '#dfe9d8'; ctx.fill();
  if (st.progress > 0.005) { rr(ctx, bx, by, Math.max(28, bw * st.progress), 28, 14); ctx.fillStyle = '#7fd04f'; ctx.fill(); }
  rr(ctx, bx, by, bw, 28, 14); ctx.lineWidth = 3; ctx.strokeStyle = C.woodDark; ctx.stroke();
  ctx.restore();
}


function drawCog(ctx, x, y, r, fill) {
  const teeth = 6, inner = r * 0.62, hole = r * 0.28, step = Math.PI * 2 / teeth, half = step * 0.32;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * step - step / 2;
    ctx.lineTo(x + Math.cos(a + half * 0.35) * inner, y + Math.sin(a + half * 0.35) * inner);
    ctx.lineTo(x + Math.cos(a + half) * r, y + Math.sin(a + half) * r);
    ctx.lineTo(x + Math.cos(a + step - half) * r, y + Math.sin(a + step - half) * r);
    ctx.lineTo(x + Math.cos(a + step - half * 0.35) * inner, y + Math.sin(a + step - half * 0.35) * inner);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, hole, 0, 7); ctx.fillStyle = '#5b3a1e'; ctx.fill();
}

function drawSettings(g, ctx, a) {
  // Token plan: the same paper sheet + wood + leaf green as the pantry. Dense, familiar, instant toggles. No sparkle, no emoji.
  const L = g.L, S = g.settings.v, rowH = 92, bodyH = 118 + 4 * rowH + 70;
  const { y } = sheet(g, ctx, '设置', a, bodyH);
  const x = 36, w = L.W - 72;
  const row = (i) => y + 118 + i * rowH;

  // 环境与音乐 — volume slider (0–100). Instant, no entrance animation.
  const y0 = row(0);
  text(ctx, '环境与音乐', x, y0 + 28, { size: 30, fill: C.ink });
  tabularText(ctx, String(Math.round(S.volume * 100)), x + w, y0 + 28, { size: 30, fill: C.inkSoft, align: 'right' });
  const tx = x, ty = y0 + 46, tw = w, th = 28, knob = 32, vol = Math.max(0, Math.min(1, S.volume));
  const setV = (px) => g.setPref('volume', Math.max(0, Math.min(1, (px - tx) / tw)));
  g.hit('set:volume', { x: tx - 16, y: ty - 16, w: tw + 32, h: th + 40 }, () => {}, { drag: (px) => setV(px) });
  rr(ctx, tx, ty + 10, tw, 22, 11); ctx.fillStyle = 'rgba(40,24,10,.18)'; ctx.fill();
  rr(ctx, tx, ty + 6, tw, 22, 11); ctx.fillStyle = '#d7e3d0'; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
  if (vol > 0.02) { rr(ctx, tx, ty + 6, Math.max(22, tw * vol), 22, 11); ctx.fillStyle = '#7fb85a'; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = '#4f8a34'; ctx.stroke(); }
  const kx = tx + vol * tw, ky = ty + 17, pressedV = g.isPressed('set:volume');
  ctx.beginPath(); ctx.arc(kx, ky + 3, knob / 2, 0, 7); ctx.fillStyle = 'rgba(40,24,10,.22)'; ctx.fill();
  ctx.beginPath(); ctx.arc(kx, ky, knob / 2, 0, 7); ctx.fillStyle = pressedV ? '#e9a84e' : C.woodLight; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();

  const tog = (i, key, label, sub) => {
    const yy = row(i), on = !!S[key], id = 'set:' + key, pressed = g.isPressed(id);
    g.hit(id, { x, y: yy, w, h: rowH - 8 }, () => g.setPref(key, !S[key]));
    text(ctx, label, x, yy + (sub ? 34 : rowH / 2), { size: 30, fill: C.ink });
    if (sub) text(ctx, sub, x, yy + 62, { size: 22, fill: C.inkSoft, weight: 600 });
    const bw = 108, bh = 56, bx = x + w - bw, by = yy + (rowH - bh) / 2 - 4;
    rr(ctx, bx, by + 5, bw, bh, bh / 2); ctx.fillStyle = on ? '#4f8a34' : '#8e9a93'; ctx.fill();   // wood/leaf lip, same language as the pantry buttons
    rr(ctx, bx, by + (pressed ? 2 : 0), bw, bh, bh / 2); ctx.fillStyle = on ? '#7fb85a' : '#d5ddd0'; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = C.woodDark; ctx.stroke();
    const kr = 20, kx2 = on ? bx + bw - 28 : bx + 28;
    ctx.beginPath(); ctx.arc(kx2, by + bh / 2 + (pressed ? 1 : 0), kr, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = C.woodDark; ctx.stroke();
  };
  tog(1, 'sound', '音效');
  tog(2, 'haptics', '触感');
  tog(3, 'closeUp', '收获特写', '收成时镜头会轻轻拉近');
}


// r12b: 收集册 — everything you've grown, caught and cooked; what you haven't found yet is a silhouette (the 完整版 ones say so).
// A reason to come back (complete the book, beat your fish records) like the album in 旅行青蛙 / the museum in 动森.
function silhouette(g, id, sz) {
  const key = 'sil/' + id + '/' + Math.round(sz); g.searCache = g.searCache || new Map(); let c = g.searCache.get(key);
  if (!c) { const W = Math.ceil(sz * 1.25); c = g.p.makeCanvas(W, W); const x = c.getContext('2d'); drawItemIcon(g, x, id, W / 2, W / 2, sz, 1);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#b9c6b4'; x.fillRect(0, 0, W, W); if (g.searCache.size > 80) g.searCache.clear(); g.searCache.set(key, c); }
  return c;
}
export function bookEntries(S) {
  const st = S.stats || {}, got = st.cropsGot || {}, best = st.fishBest || {}, made = st.dishesMade || {}, found = st.found || {}, inv = S.inventory || {};
  return [
    ['菜园', CROPS.map(c => ({ id: c.id, name: c.name, full: !!c.full || CONFIG.iap.gatedCrops.includes(c.id), have: (got[c.id] || 0) > 0 || (inv[c.id] || 0) > 0, sub: got[c.id] ? '收过 ' + got[c.id] + ' 次' : '' }))],
    ['海里', FISH.map(f => ({ id: f.id, name: f.name, full: !!f.full, hint: f.hint || '', have: !!best[f.id] || (inv[f.id] || 0) > 0, sub: best[f.id] ? '最大 ' + (+best[f.id]).toFixed(1) + ' 厘米' : '' }))],
    ['灶台', DISHES.map(d => ({ id: d.id, name: d.name, full: !!d.full, have: (made[d.id] || 0) > 0, sub: made[d.id] ? '做过 ' + made[d.id] + ' 次' : '' }))],
    ['海边', FINDS.map(f => ({ id: f.id, name: f.name, full: false, hint: '码头上捡', have: (found[f.id] || 0) > 0 || (inv[f.id] || 0) > 0, sub: found[f.id] ? '捡到 ' + found[f.id] + ' 个' : '' }))],
  ];
}
function drawBook(g, ctx, a) {
  const L = g.L, S = g.state, groups = bookEntries(S), all = groups.flatMap(([, l]) => l), n = all.filter(e => e.have).length;
  const cols = 4, gap = 12, cw = (L.W - 60 - (cols - 1) * gap) / cols, ch = 178, headH = 54;
  const contentH = groups.reduce((h, [, l]) => h + headH + Math.ceil(l.length / cols) * (ch + gap), 0) + 10;
  const { y } = sheet(g, ctx, '收集册', a, 186 + contentH);
  g.bookNew = false;
  text(ctx, '已收集 ' + n + ' / ' + all.length, L.W - 120, y + 58, { size: 24, fill: C.inkSoft, weight: 600, align: 'right' });
  // r13 reward strip: the next milestone (or a 领取 button when one is ready)
  { const R = bookRewardState(S, n), ready = R.find(m => m.ready), next = ready || R.find(m => !m.claimed), sx = 30, sw = L.W - 60, sy = y + 92, sh = 70;
    rr(ctx, sx, sy, sw, sh, 20); ctx.fillStyle = ready ? '#fff4d8' : '#f3f6ee'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = ready ? '#f0a63c' : '#d6e4cd'; ctx.stroke();
    if (!next) text(ctx, '奖励都领完啦，谢谢你把小院收集得这么满', L.W / 2, sy + sh / 2 + 1, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
    else {
      if (next.decor) drawIcon(g, ctx, next.decor, sx + 40, sy + sh / 2, 52); else { coin(ctx, sx + 40, sy + sh / 2, 18); }
      const bw = 132, bx = sx + sw - bw - 12, label = ready ? '集齐 ' + next.at + ' 种 · ' + next.label : '集齐 ' + next.at + ' 种送 ' + next.label;
      fitText(ctx, label, sx + 76, sy + 26, bx - sx - 88, { size: 24, fill: C.ink });
      const pw = bx - sx - 92, px = sx + 76, py = sy + 46, u = Math.min(1, n / next.at);
      rr(ctx, px, py, pw, 12, 6); ctx.fillStyle = '#dfe8d8'; ctx.fill(); if (u > 0) { rr(ctx, px, py, Math.max(12, pw * u), 12, 6); ctx.fillStyle = ready ? '#f0a63c' : '#7fb85a'; ctx.fill(); }
      if (ready) { g.hit('book:claim', { x: bx, y: sy + 9, w: bw, h: sh - 18 }, () => g.claimBookReward(ready.k)); button(ctx, bx, sy + 9, bw, sh - 18, '领取', { pressed: g.isPressed('book:claim'), size: 26, fill: '#f0a63c', lip: '#b36b14' }); }
      else text(ctx, n + ' / ' + next.at, bx + bw / 2, sy + sh / 2 + 1, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
    } }
  const top = y + 176, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH);
  let cy = top + sc.off;
  for (const [title, list] of groups) {
    const k = list.filter(e => e.have).length;
    text(ctx, title, 36, cy + 30, { size: 28, fill: C.ink }); text(ctx, k + '/' + list.length, 36 + textWidth(ctx, title, 28) + 14, cy + 31, { size: 22, fill: C.inkSoft, weight: 600 });
    cy += headH;
    list.forEach((e, i) => {
      const col = i % cols, row = Math.floor(i / cols), x = 30 + col * (cw + gap), yy = cy + row * (ch + gap);
      if (yy > bottom || yy + ch < top) return;
      rr(ctx, x, yy, cw, ch, 22); ctx.fillStyle = e.have ? '#fbfdf8' : '#eef2ea'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = e.have ? '#b9d3a8' : '#dbe3d4'; ctx.stroke();
      if (e.have) drawItemIcon(g, ctx, e.id, x + cw / 2, yy + 66, 96, 1);
      else { const c = silhouette(g, e.id, 96); ctx.drawImage(c, x + cw / 2 - c.width / 2, yy + 66 - c.height / 2); }
      fitText(ctx, e.have ? e.name : '？？？', x + cw / 2, yy + 132, cw - 16, { size: 24, fill: e.have ? C.ink : C.inkSoft, align: 'center' });
      if (e.have && e.sub) fitText(ctx, e.sub, x + cw / 2, yy + 160, cw - 14, { size: 18, fill: C.inkSoft, weight: 600, align: 'center' });
      else if (!e.have && e.full && !hasFull(S)) { rr(ctx, x + cw / 2 - 40, yy + 148, 80, 26, 13); ctx.fillStyle = '#3f7a8a'; ctx.fill(); text(ctx, '完整版', x + cw / 2, yy + 162, { size: 16, fill: '#fff', align: 'center' }); }
      else if (!e.have && e.hint) fitText(ctx, e.hint, x + cw / 2, yy + 160, cw - 14, { size: 17, fill: '#5a8aa8', weight: 600, align: 'center' });
    });
    cy += Math.ceil(list.length / cols) * (ch + gap);
  }
  sc.end();
}

function drawOrders(g, ctx, a) {
  // Token plan: same paper sheet + wood + chalk-green accent. Dense slips, one clear CTA per row. No sparkle.
  const L = g.L, S = g.state, list = (S.orders && S.orders.list) || [], rowH = 136, gap = 12;
  const empty = !list.length;
  const contentH = list.length * (rowH + gap) + 60;
  const bodyH = empty ? 280 : Math.min(Math.floor(L.H * 0.78), 132 + contentH);
  const { y } = sheet(g, ctx, '村里的订单', a, bodyH);
  if (empty) {
    text(ctx, '今天的订单都送完啦', L.W / 2, y + 150, { size: 28, fill: C.ink, align: 'center' });
    text(ctx, '过一会儿村里人还会来订，先去种地、钓鱼吧。', L.W / 2, y + 200, { size: 23, fill: C.inkSoft, weight: 600, align: 'center' });
    return;
  }
  const TH = g.panel && g.panel.thanks, thA = TH ? Math.max(0, Math.min(1, (g.t - TH.t0) / 0.2, (TH.t0 + 3.4 - g.t) / 0.4)) : 0;
  if (thA > 0.01) {   // IGS-3b: the thank-you lives INSIDE the sheet it came from (a strip under the title), never as a second card over the yard
    ctx.save(); ctx.globalAlpha *= thA; const sx = 30, sw = L.W - 60, sy = y + 80, sh = 44;
    rr(ctx, sx, sy, sw, sh, 22); ctx.fillStyle = '#fff6d8'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(190,150,80,.55)'; ctx.stroke();
    const fsp = TH.face ? r13Sprite(g, 'villagers', TH.face) : null, fx = sx + 26, fy = sy + sh / 2, R = 18;
    if (fsp) { const fr = fsp.fr, k = (R * 2.2) / fr.w; ctx.save(); ctx.beginPath(); ctx.arc(fx, fy, R, 0, 7); ctx.fillStyle = '#e4f2f6'; ctx.fill(); ctx.clip(); ctx.drawImage(fsp.img, fr.x, fr.y, fr.w, fr.h, fx - fr.w * k / 2, fy - R * 0.92, fr.w * k, fr.h * k); ctx.restore(); }
    fitText(ctx, TH.who + '：' + TH.line, sx + (fsp ? 54 : 20), fy + 1, sw - (fsp ? 54 : 20) - 16, { size: 22, fill: C.ink, weight: 600 });
    ctx.restore();
  } else text(ctx, '仓库里备齐了，就能送过去', L.W / 2, y + 104, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
  const x = 30, w = L.W - 60, top = y + 124, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH);
  list.forEach((o, k) => {
    const c = itemDef(o.cropId), have = stockOf(S, o.cropId), ok = have >= o.qty;
    const cy = top + sc.off + k * (rowH + gap);
    if (cy > bottom || cy + rowH < top) return;
    rr(ctx, x, cy, w, rowH, 26); ctx.fillStyle = ok ? '#fbfdf8' : '#eef3ea'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = ok ? '#b9d3a8' : '#dbe4d5'; ctx.stroke();
    rr(ctx, x + 10, cy + 14, 8, rowH - 28, 4); ctx.fillStyle = ok ? '#7fb85a' : '#b7c4b4'; ctx.fill();      // chalk slip accent
    const bw = 150, bh = 64, bx = x + w - 16 - bw, by = cy + rowH - bh - 12, textW = bx - 16 - (x + 130);
    const face = faceOf(o), fsp = face ? r13Sprite(g, 'villagers', face) : null;
    if (fsp) {   // IGS-3: the PERSON asking is the hero of the slip — a clear portrait on the left; what they want sits inline by the title
      const fr = fsp.fr, R = 46, fx = x + 76, fy = cy + rowH / 2, k = (R * 2.2) / fr.w;
      ctx.save(); ctx.beginPath(); ctx.arc(fx, fy, R, 0, 7); const bgc = ctx.createLinearGradient(0, fy - R, 0, fy + R); bgc.addColorStop(0, '#e4f2f6'); bgc.addColorStop(1, '#cfe6d4'); ctx.fillStyle = bgc; ctx.fill(); ctx.clip();
      ctx.drawImage(fsp.img, fr.x, fr.y, fr.w, fr.h, fx - fr.w * k / 2, fy - R * 0.92, fr.w * k, fr.h * k); ctx.restore();
      ctx.beginPath(); ctx.arc(fx, fy, R, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = ok ? '#8fbf6e' : 'rgba(120,90,60,.45)'; ctx.stroke();
      { const hn = friendHearts(S, o.who), HN = maxHearts(S), pw2 = 22 * HN + 14; rr(ctx, fx - pw2 / 2, fy + R - 12, pw2, 24, 12); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(184,74,98,.35)'; ctx.stroke();   // IGS-3c: how well you know them
        for (let k = 0; k < HN; k++) heart(ctx, fx - (HN - 1) * 11 + k * 22, fy + R, 7.5, k < hn ? '#f0708a' : 'rgba(240,112,138,.16)', k < hn ? '#b84a62' : 'rgba(184,74,98,.4)'); }
      drawItemIcon(g, ctx, o.cropId, x + 150, cy + 38, 46, ok ? 1 : 0.55);
      fitText(ctx, (c ? c.name : o.cropId) + ' ×' + o.qty, x + 180, cy + 40, textW - 160, { size: 30, fill: ok ? C.ink : C.inkSoft });
      fitText(ctx, o.who + (o.note ? '：' + o.note : ''), x + 130, cy + 74, textW, { size: 22, fill: C.inkSoft, weight: 600 });
    } else {
      drawItemIcon(g, ctx, o.cropId, x + 78, cy + rowH / 2, 78, ok ? 1 : 0.45);
      fitText(ctx, (c ? c.name : o.cropId) + ' ×' + o.qty, x + 130, cy + 40, textW - 110, { size: 30, fill: ok ? C.ink : C.inkSoft });
      fitText(ctx, o.who + (o.note ? '：' + o.note : ''), x + 130, cy + 74, textW, { size: 22, fill: C.inkSoft, weight: 600 });
    }
    text(ctx, '仓库里有 ' + have + '/' + o.qty, x + 130, cy + 104, { size: 22, fill: ok ? C.leaf : C.tomato, weight: 600 });
    // reward sits top-right, clear of the button
    const pay = '+' + (Number.isFinite(o.payout) ? o.payout : (Number.isFinite(o.coins) ? o.coins : 0)), pw = textWidth(ctx, pay, 28, 800);   // IGS-3e: never '+undefined' (old / hand-made saves)
    coin(ctx, x + w - 24 - pw - 22, cy + 30, 14); tabularText(ctx, pay, x + w - 24 - pw, cy + 31, { size: 28, fill: C.ink });
    const id = 'order:' + o.id;
    if (ok) g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.deliverOrder(o.id));
    button(ctx, bx, by, bw, bh, ok ? '送过去' : ('还差' + (o.qty - have)), {
      pressed: ok && g.isPressed(id), disabled: !ok, size: 28,
      fill: ok ? '#7fb85a' : '#b9c4bd', lip: ok ? '#4f8a34' : '#8e9a93',
    });
  });
  text(ctx, '送订单比直接卖给收购站多赚一些。', L.W / 2, top + sc.off + list.length * (rowH + gap) + 26, { size: 22, fill: C.inkSoft, weight: 600, align: 'center' });
  sc.end();
}

function drawStove(g, ctx, a) {
  const L = g.L, S = g.state, rowH = 132, gap = 12, n = DISHES.length;
  const contentH = n * (rowH + gap) + 20;
  const bodyH = Math.min(Math.floor(L.H * 0.78), 138 + contentH);
  const { y } = sheet(g, ctx, '灶台', a, bodyH);
  const pw = 150, ph = 52, px = L.W - 112 - pw, py = y + 30;       // pantry chip
  g.hit('stove:pantry', { x: px, y: py, w: pw, h: ph }, () => g.openPanel('pantry'));
  button(ctx, px, py, pw, ph, '仓库', { pressed: g.isPressed('stove:pantry'), size: 24, fill: '#8e9a93', lip: '#5c6661' });
  text(ctx, '选一道菜，用仓库里的食材做出来', L.W / 2, y + 108, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
  const x = 30, w = L.W - 60, top = y + 130, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH);
  DISHES.forEach((d, k) => {
    const cy = top + sc.off + k * (rowH + gap);
    if (cy > bottom || cy + rowH < top) return;
    const ok = g.canCookRecipe(d.id), id = 'recipe:' + d.id;
    rr(ctx, x, cy, w, rowH, 26); ctx.fillStyle = ok ? '#fbfdf8' : '#eef3ea'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = ok ? '#b9d3a8' : '#dbe4d5'; ctx.stroke();
    drawDishIcon(ctx, d.id, x + 62, cy + rowH / 2, 84, ok ? 1 : 0.45);
    const bw = 150, bh = 66, bx = x + w - 16 - bw, by = cy + (rowH - bh) / 2, maxX = bx - 14;
    text(ctx, d.name, x + 120, cy + 38, { size: 30, fill: ok ? C.ink : C.inkSoft });
    const nw = textWidth(ctx, d.name, 30);
    const learned = dishLearned(S, d), tch = d.teach ? teacherOf(d.teach) : null;
    if (!learned && tch && hasFull(S)) fitText(ctx, (tch.short || tch.name) + ' ♥4 教你', x + 120 + nw + 16, cy + 39, maxX - (x + 120 + nw + 16), { size: 21, fill: '#b84a62', weight: 600 });   // IGS-4 家传菜
    else if (x + 120 + nw + 110 < maxX) { coin(ctx, x + 120 + nw + 26, cy + 38, 11); text(ctx, '卖' + d.sell, x + 120 + nw + 42, cy + 39, { size: 22, fill: C.inkSoft, weight: 600 }); }
    // ingredients: icon + have/need chips that always fit left of the button
    const ents = Object.entries(d.ingredients), chipW = Math.min(124, (maxX - (x + 120)) / ents.length);
    ents.forEach(([iid, nNeed], i) => {
      const have = stockOf(S, iid), ix = x + 120 + i * chipW, enough = have >= nNeed;
      rr(ctx, ix, cy + 68, chipW - 10, 44, 22); ctx.fillStyle = enough ? '#e6f2dc' : '#f7e3dc'; ctx.fill();
      drawItemIcon(g, ctx, iid, ix + 24, cy + 90, 34, 1);
      text(ctx, have + '/' + nNeed, ix + 46, cy + 91, { size: 22, fill: enough ? C.leaf : C.tomato, weight: 700 });
    });
    if (d.full && !hasFull(S)) { g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.openPanel('iap')); button(ctx, bx, by, bw, bh, '完整版', { pressed: g.isPressed(id), size: 26, fill: '#3f7a8a', lip: '#24525e' }); return; }
    if (!learned) { button(ctx, bx, by, bw, bh, '还没学会', { disabled: true, size: 24, fill: '#b0bab4', lip: '#6e7772' }); return; }
    g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.startCooking(d.id));
    button(ctx, bx, by, bw, bh, ok ? '开始做' : '缺食材', { pressed: ok && g.isPressed(id), disabled: !ok, size: 26, fill: ok ? '#f0a63c' : '#b0bab4', lip: ok ? '#b36b14' : '#6e7772' });
  });
  sc.end();
}

// r12: cooking happens in a painted kitchen (full screen), not on a white sheet. Common-sense order of things:
// 切菜 on a wooden board in front of the stove (knife chops, the ingredients split), 翻炒 in the pan over the flame (pieces swirl, steam,
// sizzle), 装盘 — the food arcs from the pan into the dish, which fills in front of you. Done: the dish on the counter with a warm glow.
const kitchenKey = g => { const d = g.cook && DISH_BY_ID[g.cook.recipeId], m = cookMethod(d); return m === 'stew' ? 'kitchenPot' : m === 'ice' ? 'kitchenIce' : 'kitchen'; };
export function kitchenGeom(g) {
  const L = g.L, K = ATLAS_R12[kitchenKey(g)] || ATLAS_R12.kitchen, s = Math.max(L.W / K.w, L.H / K.h), iw = K.w * s, ih = K.h * s;
  const ox = Math.max(L.W - iw, Math.min(0, L.W / 2 - K.pan[0] * iw)), oy = Math.max(L.H - ih, Math.min(0, L.H * 0.56 - K.pan[1] * ih));
  const pan = { x: ox + K.pan[0] * iw, y: oy + K.pan[1] * ih, rx: K.panR * iw, ry: K.panR * iw * 0.42 };
  const panelH = 300, panelTop = L.H - L.safeBottom - panelH;
  const front = { x: L.W / 2, y: Math.min(pan.y + pan.ry + 150, panelTop - 70) };
  const vs = Math.max(0.68, Math.min(1, (front.y - pan.y - pan.ry * 0.2) / 170));   // IGS-3b: vessel scale — room between the pan and the counter edge
  return { s, ox, oy, iw, ih, pan, front, panelTop, panelH, vs };
}
function cookBoard(ctx, x, y, w, h, a) {
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = 'rgba(40,24,10,.28)'; ctx.beginPath(); ctx.ellipse(x, y + h * 0.5 + 8, w * 0.52, 16, 0, 0, 7); ctx.fill();
  rr(ctx, x - w / 2, y - h / 2, w, h, 22); ctx.fillStyle = '#a8743c'; ctx.fill();
  rr(ctx, x - w / 2, y - h / 2 - 8, w, h, 22); ctx.fillStyle = '#dcae72'; ctx.fill();
  ctx.strokeStyle = 'rgba(150,100,50,.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { const yy = y - h / 2 + 18 + i * (h - 36) / 3; ctx.beginPath(); ctx.moveTo(x - w / 2 + 26, yy); ctx.bezierCurveTo(x - w * 0.1, yy - 5, x + w * 0.1, yy + 5, x + w / 2 - 26, yy); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,240,210,.35)'; rr(ctx, x - w / 2 + 10, y - h / 2 - 4, w - 20, 10, 5); ctx.fill();
  ctx.restore();
}
function placemat(ctx, x, y, rx, ry, a = 1) {      // gingham cloth like the kitchen curtains: the dish sits on the counter, not in the pan
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = 'rgba(40,24,10,.22)'; ctx.beginPath(); ctx.ellipse(x, y + 8, rx * 1.02, ry * 1.05, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fillStyle = '#fff6e6'; ctx.fill(); ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(236,150,70,.32)'; for (let k = -10; k <= 10; k++) { ctx.fillRect(x + k * 26 - 6, y - ry, 12, ry * 2); ctx.fillRect(x - rx, y + k * 14 - 3, rx * 2, 6); }
  ctx.restore(); ctx.strokeStyle = 'rgba(200,120,60,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.stroke();
  ctx.restore();
}
function knife(ctx, x, y, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(1.35, 1.35);
  ctx.fillStyle = 'rgba(30,20,10,.18)'; ctx.beginPath(); ctx.ellipse(10, 70, 60, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#6b4424'; rr(ctx, 38, -10, 70, 22, 9); ctx.fill(); ctx.fillStyle = '#d9c9a8'; ctx.beginPath(); ctx.arc(56, 1, 3, 0, 7); ctx.arc(86, 1, 3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(40, -12); ctx.lineTo(-74, -12); ctx.quadraticCurveTo(-92, 10, -70, 22); ctx.lineTo(40, 14); ctx.closePath();
  const gr = ctx.createLinearGradient(0, -12, 0, 22); gr.addColorStop(0, '#f2f5f7'); gr.addColorStop(0.6, '#c9d1d6'); gr.addColorStop(1, '#9aa5ad'); ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = 'rgba(70,80,90,.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}
function iconCanvas(g, id, sz, seared) {   // whole ingredient icon rendered once (raw or seared) so it can be cut into chunks
  const key = 'c/' + id + '/' + Math.round(sz) + (seared ? 's' : 'r'); g.searCache = g.searCache || new Map();
  let c = g.searCache.get(key);
  if (!c) { const W = Math.ceil(sz * 1.1); c = g.p.makeCanvas(W, W); const x = c.getContext('2d'); drawItemIcon(g, x, id, W / 2, W / 2, sz, 1);
    if (seared) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(140,70,16,0.55)'; x.fillRect(0, 0, W, W); x.fillStyle = 'rgba(255,205,110,0.22)'; x.fillRect(0, 0, W, W * 0.4); }
    if (g.searCache.size > 60) g.searCache.clear(); g.searCache.set(key, c); }
  return c;
}
// chopped pieces in the pan: the icon cut into 3x2 chunks, each tumbling on its own; sear = 0..1 cross-fades raw -> golden
function drawChunks(g, ctx, id, cx, cy, sz, spread, sear, t, m, seed) {
  const raw = iconCanvas(g, id, sz, false), sr = iconCanvas(g, id, sz, true), W = raw.width, cw = W / 3, ch = W / 2;
  for (let k = 0; k < 6; k++) { const col = k % 3, row = (k / 3) | 0, ang = seed + k * 1.05 + (m >= 1 ? t * 2.6 : 0), rad = spread * (0.35 + 0.65 * ((k * 0.37 + seed) % 1));
    const x = cx + Math.cos(ang) * rad, y = cy + Math.sin(ang) * rad * 0.45;
    ctx.save(); ctx.translate(x, y); ctx.rotate((m >= 1 ? Math.sin(t * 5 + k + seed) * 0.5 : 0) + k);
    if (sear < 1) ctx.drawImage(raw, col * cw, row * ch, cw, ch, -cw / 2, -ch / 2, cw, ch);
    if (sear > 0) { ctx.globalAlpha *= sear; ctx.drawImage(sr, col * cw, row * ch, cw, ch, -cw / 2, -ch / 2, cw, ch); }
    ctx.restore(); }
}
function drawChunk1(g, ctx, id, x, y, sz, k, t, m) {      // one seared chunk (k picks which piece of the 3x2 cut)
  const sr = iconCanvas(g, id, sz, true), W = sr.width, cw = W / 3, ch = W / 2, col = k % 3, row = ((k / 3) | 0) % 2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(k + (m >= 1 ? Math.sin(t * 5 + k) * 0.4 : 0)); ctx.drawImage(sr, col * cw, row * ch, cw, ch, -cw / 2, -ch / 2, cw, ch); ctx.restore();
}
function emptyPlate(ctx, x, y, rx, ry, a) {      // a plain white ceramic plate with a blue rim line, sitting on the placemat
  if (a <= 0.01) return; ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = 'rgba(40,24,10,.18)'; ctx.beginPath(); ctx.ellipse(x, y + 10, rx * 1.02, ry * 1.05, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fillStyle = '#fbfaf5'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#c9cfd6'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y, rx * 0.9, ry * 0.86, 0, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = '#6f9fc8'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y + 4, rx * 0.62, ry * 0.56, 0, 0, 7); ctx.fillStyle = '#eeece4'; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.ellipse(x - rx * 0.5, y - ry * 0.45, rx * 0.18, ry * 0.12, -0.3, 0, 7); ctx.fill();
  ctx.restore();
}
// r13: real painted cut pieces (tomato wedge, carrot coin, fish fillet, squid ring…) instead of slicing the whole-item icon into polygons
const PIECE_OF = { sardine: 'fish', mackerel: 'fish', bream: 'fish', snapper: 'fish', moonfish: 'fish', puffer: 'fish', seabass: 'fish', squid: 'squid', flyingfish: 'fish', kinme: 'fish', octopus: 'squid' };
const pieceId = iid => PIECE_OF[iid] || iid;
function pieceCanvas(g, pid, sz, seared) {
  const key = 'p/' + pid + '/' + Math.round(sz) + (seared ? 's' : 'r'); g.searCache = g.searCache || new Map(); let c = g.searCache.get(key);
  if (c !== undefined) return c;
  const sp = r13Sprite(g, 'pieces', pid); if (!sp) { g.searCache.set(key, null); return null; }
  const fr = sp.fr, k = sz / Math.max(fr.w, fr.h), W = Math.ceil(fr.w * k) + 4, H = Math.ceil(fr.h * k) + 4; c = g.p.makeCanvas(W, H); const x = c.getContext('2d');
  x.drawImage(sp.img, fr.x, fr.y, fr.w, fr.h, 2, 2, fr.w * k, fr.h * k);
  if (seared) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(150,80,20,0.30)'; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(255,220,140,0.18)'; x.fillRect(0, 0, W, H * 0.45); }
  if (g.searCache.size > 80) g.searCache.clear(); g.searCache.set(key, c); return c;
}
// one painted piece; sear 0..1 cross-fades raw -> golden. Falls back to the old icon chunk if there is no painted piece.
function drawPiece(g, ctx, iid, x, y, sz, rot, sear, k = 0) {
  const pid = pieceId(iid), raw = pieceCanvas(g, pid, sz, false);
  if (!raw) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const c = iconCanvas(g, iid, sz * 2.2, sear > 0.5), W = c.width, cw = W / 3, ch = W / 2, col = k % 3, row = ((k / 3) | 0) % 2; ctx.drawImage(c, col * cw, row * ch, cw, ch, -cw / 2, -ch / 2, cw, ch); ctx.restore(); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  if (sear < 1) ctx.drawImage(raw, -raw.width / 2, -raw.height / 2);
  if (sear > 0) { const sr = pieceCanvas(g, pid, sz, true); ctx.globalAlpha *= sear; ctx.drawImage(sr, -sr.width / 2, -sr.height / 2); }
  ctx.restore();
}
// the serving vessel that matches the dish: soups/stews in a bowl, grilled things on a wooden plate, the rest on a plate (glass = none)
const VESSEL_SPRITE = { plate: 'plate', bowl: 'bowl', board: 'board' };
function drawVessel(g, ctx, kind, x, y, w, a) {
  const sp = r13Sprite(g, 'pieces', VESSEL_SPRITE[kind] || 'plate'); if (!sp || a <= 0.01) return null;
  const fr = sp.fr, k = w / fr.w, h = fr.h * k; ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = 'rgba(40,24,10,.16)'; ctx.beginPath(); ctx.ellipse(x, y + h * 0.42, w * 0.46, h * 0.16, 0, 0, 7); ctx.fill();
  ctx.drawImage(sp.img, fr.x, fr.y, fr.w, fr.h, x - w / 2, y - h / 2, w, h); ctx.restore();
  // where pieces land: the plate's well, or the bowl's mouth (upper ellipse)
  return kind === 'bowl' ? { x, y: y - h * 0.24, rx: w * 0.36, ry: h * 0.14, bowl: true } : { x, y: y - h * 0.04, rx: w * 0.3, ry: h * 0.2, bowl: false };
}
function splitIcon(g, ctx, id, x, y, sz, gap) {      // the ingredient cut in two: left / right halves pushed apart
  for (const side of [-1, 1]) { ctx.save(); ctx.beginPath(); ctx.rect(side < 0 ? x - sz : x, y - sz, sz, sz * 2); ctx.clip(); ctx.translate(side * gap, 0); drawItemIcon(g, ctx, id, x, y, sz, 1); ctx.restore(); }
}
function drawCooking(g, ctx, a) {
  const L = g.L, cook = g.cook, d = DISH_BY_ID[cook.recipeId]; if (!d) return;
  const K = kitchenGeom(g), meth = cookMethod(d), img = g.img[kitchenKey(g)] || g.img.kitchen, t = g.t, m = g.motion, step = cook.step, pr = cook.progress, ings = Object.keys(d.ingredients), n = ings.length;
  g.hit('sheet', { x: 0, y: 0, w: L.W, h: L.H }, noop, { press: false });
  if (globalThis.__textLog) logOccluder(ctx, 0, 0, L.W, L.H);      // the kitchen covers the yard: farm labels under it are hidden, not overlapping
  ctx.save(); ctx.globalAlpha *= a;
  if (img) ctx.drawImage(img, K.ox, K.oy, K.iw, K.ih); else { ctx.fillStyle = '#e8d8bc'; ctx.fillRect(0, 0, L.W, L.H); }
  const P = K.pan, F = K.front, isz = Math.min(150, P.rx * 0.7) * (n > 2 ? 0.8 : 1);
  // flame glow under the pan while cooking (the painted burner is lit), stronger when stirring
  if (!cook.done && meth !== 'ice') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const fl = 0.8 + 0.2 * Math.sin(t * 13) * (m >= 1 ? 1 : 0), gr = ctx.createRadialGradient(P.x, P.y + P.ry * 1.4, 0, P.x, P.y + P.ry * 1.4, P.rx * 0.9);
    gr.addColorStop(0, 'rgba(90,150,255,' + (0.22 * fl * (step === 1 ? 1.4 : 0.8)) + ')'); gr.addColorStop(1, 'rgba(90,150,255,0)'); ctx.fillStyle = gr; ctx.fillRect(P.x - P.rx, P.y, P.rx * 2, P.ry * 3); ctx.restore(); }
  const boardPos = i => ({ x: F.x + (i - (n - 1) / 2) * (isz * 1.15), y: F.y - 18 });
  const panPos = (i, sw) => { const ang = t * (m >= 1 ? 3.2 : 0) + i * (6.283 / n) + sw; return { x: P.x + Math.cos(ang) * P.rx * 0.42, y: P.y - 6 + Math.sin(ang) * P.ry * 0.42 }; };
  if (!cook.done) {
    if (step === 0) {                                       // 切菜: on the board, the knife comes down, each one splits
      const enter = Math.min(1, pr / 0.18); cookBoard(ctx, F.x, F.y + 20 * (1 - enter), Math.max(320, n * isz * 1.2 + 90), 140, enter);
      const chop = m >= 1 ? Math.abs(Math.sin(t * 8.5)) : 0.5, cut = Math.min(n, Math.floor(pr * (n + 0.6)));
      ings.forEach((iid, i) => { const q = boardPos(i), hop = i === Math.min(cut, n - 1) ? -Math.max(0, 0.3 - chop) * 20 : 0;
        if (i < cut) { for (let j = 0; j < 4; j++) drawPiece(g, ctx, iid, q.x + (j - 1.5) * isz * 0.26, q.y + ((j % 2) ? 8 : -6), isz * 0.5, j * 0.9 - 0.5, 0, j); }   // chopped: a neat row of cut pieces
        else drawItemIcon(g, ctx, iid, q.x, q.y + hop, isz, 1); });
      const ki = Math.min(cut, n - 1), kq = boardPos(ki); knife(ctx, kq.x + isz * 0.25, kq.y - 70 - chop * 50, -0.18 + chop * 0.12);
    } else if (step === 1) {                                 // 翻炒: pieces fly from the board into the pan, then swirl with steam + sizzle
      const fly = Math.min(1, pr / 0.25);
      if (fly < 1) cookBoard(ctx, F.x, F.y + 40 * fly, Math.max(320, n * isz * 1.2 + 90), 140, 1 - fly);
      const sear = Math.max(0, Math.min(1, (pr - 0.3) / 0.6)) * (meth === 'stir' || meth === 'grill' ? 1 : meth === 'stew' ? 0.35 : 0);        // seared golden in the pan; soft in the broth; raw in the ice
      ings.forEach((iid, i) => { const b = boardPos(i), e = ease.inOut(fly), tx = P.x + (i - (n - 1) / 2) * P.rx * 0.35, ty = P.y - 4;
        if (fly < 1) { for (let j = 0; j < 4; j++) { const x = b.x + (j - 1.5) * isz * 0.26 * (1 - e) + (tx - b.x) * e, y = b.y + (ty - b.y) * e - Math.sin(e * Math.PI) * (110 + j * 12); drawPiece(g, ctx, iid, x, y, isz * 0.5, j * 0.9 - 0.5 + e * 3, 0, j); } }
        else for (let j = 0; j < 5; j++) { const ang = i * 2.1 + j * 1.26 + (m >= 1 ? t * 2.6 : 0), rad = P.rx * 0.5 * (0.3 + 0.7 * ((j * 0.37 + i * 0.21) % 1)), hop = m >= 1 ? Math.max(0, Math.sin(t * 6 + j * 1.7 + i)) * 16 : 0;
          drawPiece(g, ctx, iid, P.x + Math.cos(ang) * rad, P.y - 4 + Math.sin(ang) * rad * 0.45 - hop, isz * 0.5, j + (m >= 1 ? Math.sin(t * 5 + j + i) * 0.5 : 0), sear, j); } });
      if (m >= 1 && meth !== 'ice') { for (let i = 0; i < 6; i++) { const k = ((t * 0.55 + i / 6) % 1), x = P.x + Math.sin(i * 2.1 + t) * P.rx * 0.4, y = P.y - 20 - k * 230; ctx.fillStyle = 'rgba(255,255,255,' + (0.28 * (1 - k) * Math.min(1, pr * 3)) + ')'; ctx.beginPath(); ctx.arc(x + Math.sin(k * 6 + i) * 18, y, 14 + k * 30, 0, 7); ctx.fill(); }
        for (let i = 0; i < 8; i++) { const k = ((t * 2.4 + i * 0.37) % 1), x = P.x + Math.cos(i * 2.6) * P.rx * 0.6, y = P.y - Math.sin(k * Math.PI) * 30; ctx.fillStyle = 'rgba(255,250,230,' + 0.8 * (1 - k) + ')'; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); } }
    } else {                                                 // 装盘: an empty plate waits on the placemat on the counter; the seared pieces are tipped
      // out of the pan in a stream and land on it one after another, then the plated dish settles in (the empty plate fades under it)
      // the vessel matches the dish (soup → bowl, grilled → wooden plate, glass drinks: straight into the glass)
      const plateIn = Math.min(1, pr / 0.12), fill = clamp((pr - 0.5) / 0.4), vk = d.vessel || 'plate', glass = vk === 'glass', vs = K.vs;   // vs: smaller vessel on short screens so it sits on the counter in front of the pan, not inside it
      placemat(ctx, F.x, F.y + 22, 200 * vs, 58 * vs, plateIn);
      const V = glass ? { x: F.x, y: F.y - 60 * vs, rx: 40 * vs, ry: 12 * vs, bowl: true } : drawVessel(g, ctx, vk, F.x, F.y - (vk === 'bowl' ? 34 : 18) * vs, (vk === 'bowl' ? 230 : 250) * vs, plateIn * (1 - fill * 0.85));
      if (glass) { ctx.save(); ctx.globalAlpha *= Math.max(plateIn * 0.35, fill); drawDishIcon(ctx, d.id, F.x, F.y - 40 * vs, 250 * vs * (0.92 + 0.08 * fill)); ctx.restore(); }
      // IGS-3b: plating reads as tipping the pan — pieces slide out one after another on a SHORT low arc (2-3 in the air at most), drop INTO
      // the vessel (clipped to its mouth while they sink in), land with a little squash and pile up there until the plated dish settles in.
      const N = n * 4;
      for (let j = 0; j < N; j++) { const iid = ings[j % n], st = 0.08 + (j / N) * 0.34, u = clamp((pr - st) / 0.13);
        const sx = P.x + Math.cos(j * 2.3) * P.rx * 0.35, sy = P.y - 4 + Math.sin(j * 2.3) * P.ry * 0.35;
        const hj = (j * 0.618) % 1, tx = V ? V.x + (hj - 0.5) * V.rx * 1.1 : F.x, ty = V ? V.y + Math.sin(j * 1.7) * V.ry * 0.35 - (j / N) * 12 : F.y - 14;   // a little heap
        if (u <= 0) { if (m >= 1 || j < n * 2) drawPiece(g, ctx, iid, sx, sy, isz * 0.5, j, 1, j); continue; }      // still in the pan
        if (fill > 0.6) continue;
        const e = u < 1 ? ease.inQuad(u) : 1, x = sx + (tx - sx) * (u < 1 ? ease.outCubic(u) : 1), y = sy + (ty - sy) * e - Math.sin(Math.min(1, u) * Math.PI) * 42;
        const land = u >= 1 ? clamp((pr - st - 0.13) / 0.05) : 0, sq = u >= 1 && land < 1 ? Math.sin(land * Math.PI) * 0.18 : 0;
        ctx.save(); ctx.globalAlpha *= 1 - clamp((fill - 0.2) / 0.4);
        if (V && V.bowl && u > 0.6) { ctx.beginPath(); ctx.rect(V.x - V.rx * 2, V.y - 400, V.rx * 4, 400); ctx.ellipse(V.x, V.y, V.rx * 1.08, V.ry * 1.25, 0, 0, Math.PI); ctx.clip(); }   // sinks into the bowl: hidden below its front rim
        ctx.translate(x, y + (u >= 1 && V && V.bowl ? 6 : 0)); ctx.scale(1 + sq, 1 - sq);
        drawPiece(g, ctx, iid, 0, 0, isz * 0.5 * (1 - (1 - vs) * Math.min(1, u)), j * 1.3 + Math.min(1, u) * 1.6, 1, j); ctx.restore(); }
      if (fill > 0 && !glass) { ctx.save(); ctx.globalAlpha *= fill; drawDishIcon(ctx, d.id, F.x, F.y - 40 * vs, 250 * vs * (0.92 + 0.08 * fill)); ctx.restore(); }
    }
  } else {                                                   // done: the dish, big, on the counter, glowing
    const u = Math.min(1, (t - (g.cookRevealT || t - 1)) / 0.45), sc = u < 1 ? ease.backOut(u) : 1;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(F.x, F.y - 40, 0, F.x, F.y - 40, 260); gr.addColorStop(0, 'rgba(255,230,170,.55)'); gr.addColorStop(1, 'rgba(255,230,170,0)'); ctx.fillStyle = gr; ctx.fillRect(F.x - 260, F.y - 300, 520, 520); ctx.restore();
    placemat(ctx, F.x, F.y + 22, 200, 58);
    drawDishIcon(ctx, d.id, F.x, F.y - 40 - 10 * (1 - sc), 270 * sc + 1);
    if (m >= 1 && meth !== 'ice') for (let i = 0; i < 5; i++) { const k = ((t * 0.45 + i / 5) % 1), x = F.x - 60 + i * 30 + Math.sin(k * 5 + i) * 14; ctx.fillStyle = 'rgba(255,255,255,' + 0.32 * (1 - k) + ')'; ctx.beginPath(); ctx.arc(x, F.y - 140 - k * 160, 10 + k * 20, 0, 7); ctx.fill(); }
  }
  // title sign (dish name) + close
  const tw = textWidth(ctx, d.name, 40) + 70, ty = L.safeTop + 96;
  rr(ctx, (L.W - tw) / 2, ty - 34, tw, 68, 34); ctx.fillStyle = 'rgba(92,60,30,.88)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,236,200,.5)'; ctx.stroke();
  text(ctx, d.name, L.W / 2, ty + 1, { size: 40, fill: '#fff6e0', align: 'center' });
  const cx = L.W - 66, cy = ty; g.hit('close', { cx, cy, r: 36 }, () => g.closePanel());
  ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 7); ctx.fillStyle = g.isPressed('close') ? 'rgba(255,240,220,.95)' : 'rgba(255,248,235,.9)'; ctx.fill();
  ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.strokeStyle = C.inkSoft; ctx.beginPath(); ctx.moveTo(cx - 9, cy - 9); ctx.lineTo(cx + 9, cy + 9); ctx.moveTo(cx + 9, cy - 9); ctx.lineTo(cx - 9, cy + 9); ctx.stroke();
  // bottom panel: status, steps, progress, CTA
  const y = K.panelTop; paper(ctx, 12, y, L.W - 24, K.panelH + L.safeBottom + 60, 40);
  text(ctx, cook.done ? '做好啦！能卖 ' + d.sell + ' 金币' : ('正在' + cook.label + '…'), L.W / 2, y + 44, { size: 30, fill: C.ink, align: 'center', weight: 700 });
  methodBeats(d).map(b => b[0]).forEach((lab, i) => {
    const x = L.W / 2 + (i - 1) * 150, on = i === cook.step && !cook.done, dn = i < cook.step || cook.done;
    if (i < 2) { ctx.fillStyle = dn ? '#f0a63c' : '#d9dccf'; ctx.fillRect(x + 18, y + 86, 114, 5); }
    ctx.beginPath(); ctx.arc(x, y + 88, on ? 16 : 13, 0, 7); ctx.fillStyle = dn || on ? '#f0a63c' : '#c5d0c0'; ctx.fill();
    if (dn) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 6, y + 88); ctx.lineTo(x - 1, y + 94); ctx.lineTo(x + 7, y + 82); ctx.stroke(); }
    text(ctx, lab, x, y + 122, { size: 23, fill: on ? C.ink : C.inkSoft, align: 'center', weight: 600 });
  });
  const bw = L.W - 160, bx = 80, by = y + 148;
  rr(ctx, bx, by, bw, 14, 7); ctx.fillStyle = '#e2e8da'; ctx.fill();
  rr(ctx, bx, by, Math.max(14, bw * (cook.done ? 1 : pr)), 14, 7); ctx.fillStyle = '#7fb85a'; ctx.fill();
  const ctaW = 360, ctaH = 88, ctaX = (L.W - ctaW) / 2, ctaY = y + 182;
  if (cook.done) {
    g.hit('cook:done', { x: ctaX, y: ctaY, w: ctaW, h: ctaH }, () => g.finishCookingUI());
    button(ctx, ctaX, ctaY, ctaW, ctaH, '放入仓库', { pressed: g.isPressed('cook:done'), size: 34, fill: '#7fb85a', lip: '#4f8a34' });
  } else {
    const en = cook.canAdvance;
    g.hit('cook:step', { x: ctaX, y: ctaY, w: ctaW, h: ctaH }, () => g.cookAdvance());
    button(ctx, ctaX, ctaY, ctaW, ctaH, en ? cook.cta : cook.label + '中', { pressed: en && g.isPressed('cook:step'), disabled: !en, size: 34, fill: en ? '#f0a63c' : '#c9b9a0', lip: en ? '#b36b14' : '#8e7c62' });
  }
  ctx.restore();
}


// ---- 商店：yard decor catalog (wood/paper). One orange CTA; 完整版 chip when locked.
function drawShop(g, ctx, a) {
  // 2-column catalog with the real painted props, like a furniture catalog: you see what you buy.
  const L = g.L, S = g.state, LIST = shopList(S, new Date(g.p.wall()).getMonth()), n = LIST.length, cols = 2, cardH = 250, gap = 14, rows = Math.ceil(n / cols);
  const contentH = rows * (cardH + gap) + 16;
  const bodyH = Math.floor(L.H * 0.78);
  const { y } = sheet(g, ctx, '院子小店', a, bodyH);
  if (!hasFull(S)) {
    const pw = 150, ph = 52, px = L.W - 112 - pw, py = y + 30;
    g.hit('shop:iap', { x: px, y: py, w: pw, h: ph }, () => g.openPanel('iap'));
    button(ctx, px, py, pw, ph, '完整版', { pressed: g.isPressed('shop:iap'), size: 24, fill: '#f0a63c', lip: '#b36b14' });
  }
  // IGS-3d: selling lives in the 仓库, but a first-time player looks for it in the 小店 - so the shop says where, with one tap
  { const bx = 30, bw = L.W - 60, by = y + 86, bh = 60;
    rr(ctx, bx, by, bw, bh, 20); ctx.fillStyle = '#f4f8ee'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#cfe0c4'; ctx.stroke();
    drawIcon(g, ctx, 'tomato', bx + 36, by + bh / 2, 40, 1);
    fitText(ctx, '收的菜、钓的鱼，在仓库里卖', bx + 66, by + bh / 2 + 1, bw - 66 - 150, { size: 23, fill: C.ink, weight: 600 });
    const sw = 128, sx = bx + bw - sw - 10; g.hit('shop:sell', { x: sx, y: by + 8, w: sw, h: bh - 16 }, () => g.openPanel('pantry'));
    button(ctx, sx, by + 8, sw, bh - 16, '去卖东西', { pressed: g.isPressed('shop:sell'), size: 22, fill: '#7fb85a', lip: '#4f8a34' }); }
  const PJ = PROJECTS, pjH = 150, hdr = 44, decorH = rows * (cardH + gap);
  const x = 30, w = L.W - 60, cw = (w - gap) / cols, top = y + 160, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH + hdr * 2 + PJ.length * (pjH + gap));
  text(ctx, '院子摆件 · 买下就自动摆好', x + 6, top + sc.off + hdr / 2, { size: 23, fill: C.inkSoft, weight: 700 });
  { const y0 = top + sc.off + hdr + decorH + 8;   // 村里的心愿: pay once, the village changes
    text(ctx, '村里的心愿 · 出钱帮村里办件事', x + 6, y0 + hdr / 2, { size: 23, fill: C.inkSoft, weight: 700 });
    PJ.forEach((p, k) => { const cy = y0 + hdr + k * (pjH + gap); if (cy > bottom || cy + pjH < top) return;
      const done = projectDone(S, p.id), ok = !done && S.coins >= p.price, id = 'project:' + p.id;
      rr(ctx, x, cy, w, pjH, 24); ctx.fillStyle = done ? '#eef3ea' : '#fffaf0'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = done ? '#cfe0c4' : '#e6d3a8'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x + 62, cy + pjH / 2, 44, 0, 7); ctx.fillStyle = '#f3ead4'; ctx.fill(); drawIcon(g, ctx, p.icon, x + 62, cy + pjH / 2, 70, 1);
      const bw = 168, bh = 58, bx2 = x + w - bw - 16, by2 = cy + pjH - bh - 16, tw = bx2 - 16 - (x + 124);
      fitText(ctx, p.name, x + 124, cy + 38, tw, { size: 28, fill: done ? C.inkSoft : C.ink });
      const ls = wrapLines(ctx, p.desc, tw, 21).slice(0, 2); ls.forEach((ln, j) => text(ctx, ln, x + 124, cy + 78 + j * 28, { size: 21, fill: C.inkSoft, weight: 600 }));
      if (done) { rr(ctx, bx2, cy + pjH / 2 - 20, bw, 40, 20); ctx.fillStyle = '#7fb85a'; ctx.fill(); text(ctx, '已经办好', bx2 + bw / 2, cy + pjH / 2, { size: 22, fill: '#fff', align: 'center' }); }
      else { const pw = textWidth(ctx, String(p.price), 26); coin(ctx, x + w - 22 - pw - 20, cy + 34, 12); text(ctx, String(p.price), x + w - 20 - pw, cy + 35, { size: 26, fill: S.coins >= p.price ? C.ink : C.tomato });
        if (p.full && !hasFull(S)) { if (by2 >= top && by2 + bh <= sc.bottom) { g.hit(id, { x: bx2, y: by2, w: bw, h: bh }, () => g.openPanel('iap')); button(ctx, bx2, by2, bw, bh, '完整版', { pressed: g.isPressed(id), size: 24, fill: '#3f7a8a', lip: '#24525e' }); } }
        else if (by2 >= top && by2 + bh <= sc.bottom) { g.hit(id, { x: bx2, y: by2, w: bw, h: bh }, () => g.fundProject(p.id));
        button(ctx, bx2, by2, bw, bh, ok ? '出钱帮忙' : '金币不够', { pressed: ok && g.isPressed(id), disabled: !ok, size: 24, fill: ok ? '#f0a63c' : '#b0bab4', lip: ok ? '#b36b14' : '#6e7772' }); } }
    }); }
  LIST.forEach((d, k) => {
    const cx = x + (k % cols) * (cw + gap), cy = top + sc.off + hdr + Math.floor(k / cols) * (cardH + gap);
    if (cy > bottom || cy + cardH < top) return;
    const owned = isPlaced(S, d.id), ok = !owned && S.coins >= d.price, id = 'decor:' + d.id;
    rr(ctx, cx, cy, cw, cardH, 24); ctx.fillStyle = owned ? '#eef3ea' : '#fbfdf8'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = owned ? '#cfe0c4' : '#b9d3a8'; ctx.stroke();
    ctx.fillStyle = 'rgba(40,60,40,.10)'; ctx.beginPath(); ctx.ellipse(cx + cw / 2, cy + 128, 70, 12, 0, 0, 7); ctx.fill();
    drawIcon(g, ctx, d.id, cx + cw / 2, cy + 72, 118, 1);
    if (owned) { rr(ctx, cx + cw - 96, cy + 10, 86, 30, 15); ctx.fillStyle = '#7fb85a'; ctx.fill(); text(ctx, '已摆好', cx + cw - 53, cy + 25, { size: 18, fill: '#fff', align: 'center' }); }
    else if (d.months) { rr(ctx, cx + 10, cy + 10, 96, 30, 15); ctx.fillStyle = '#6aa0c8'; ctx.fill(); text(ctx, '冬季限定', cx + 58, cy + 25, { size: 18, fill: '#fff', align: 'center' }); }
    fitText(ctx, d.name, cx + 20, cy + 158, cw - 120, { size: 27, fill: owned ? C.inkSoft : C.ink });
    if (!owned) { const pw = textWidth(ctx, String(d.price), 26); coin(ctx, cx + cw - 22 - pw - 20, cy + 158, 12); text(ctx, String(d.price), cx + cw - 20 - pw, cy + 159, { size: 26, fill: S.coins >= d.price ? C.ink : C.tomato }); }
    const bw = cw - 28, bh = 58, bx = cx + 14, by = cy + cardH - bh - 14;
    if (by < top || by + bh > sc.bottom) { if (owned) {} }
    else if (owned) fitText(ctx, d.desc || '已经摆在院子里', cx + 20, by + bh / 2, cw - 40, { size: 20, fill: C.leaf, weight: 600 });
    else if (d.full && !hasFull(S)) {
      g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.openPanel('iap'));
      button(ctx, bx, by, bw, bh, '完整版专享', { pressed: g.isPressed(id), size: 26, fill: '#3f7a8a', lip: '#24525e' });
    } else {
      g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.buyYardDecor(d.id));
      button(ctx, bx, by, bw, bh, ok ? '买下摆好' : '金币不够', { pressed: ok && g.isPressed(id), disabled: !ok, size: 26, fill: ok ? '#f0a63c' : '#b0bab4', lip: ok ? '#b36b14' : '#6e7772' });
    }
  });
  sc.end();
}

export function drawPanel(g, ctx, t) {
  ICON_G = g; g.sheetTop = null;
  const pn = g.panel; if (!pn) return;
  const a = pn.a.v; if (a <= 0.002 && pn.closing) return;
  if (pn.closing) { /* hits ignored while closing */ }
  switch (pn.type) {
    case 'seed': drawSeedSheet(g, ctx, a); break;
    case 'pantry': drawPantry(g, ctx, a); break;
    case 'stove': drawStove(g, ctx, a); break;
    case 'cooking': drawCooking(g, ctx, a); break;
    case 'shop': drawShop(g, ctx, a); break;
    case 'iap': drawIap(g, ctx, a); break;
    case 'settings': drawSettings(g, ctx, a); break;
    case 'book': drawBook(g, ctx, a); break;
    case 'orders': drawOrders(g, ctx, a); break;
    case 'unlock': drawUnlock(g, ctx, a); break;
    case 'info': drawInfoBubble(g, ctx, a); break;
    default: break;
  }
}

// ---------------------------------------------------------------------------------- character select
export function drawSelect(g, ctx, t) {
  const L = g.L, S = g.state, W = L.W, H = L.H;
  ctx.fillStyle = 'rgba(210,238,255,.18)'; ctx.fillRect(0, 0, W, H);
  // title
  const ty = L.safeTop + 150;
  text(ctx, CONFIG.title, W / 2, ty, { size: 118, fill: '#ffffff', stroke: '#2c8fb8', strokeW: 18, align: 'center' });
  text(ctx, CONFIG.title, W / 2, ty - 3, { size: 118, fill: '#ffffff', align: 'center' });
  text(ctx, '选一位小主人，开始种地吧', W / 2, ty + 92, { size: 34, fill: '#fff', stroke: 'rgba(30,80,100,.8)', strokeW: 7, align: 'center' });
  const cw = 316, ch = 560, gap = 28, x0 = (W - cw * 2 - gap) / 2, y0 = H * 0.5 - ch / 2 + 40;
  CONFIG.heroes.forEach((hd, k) => {
    const x = x0 + k * (cw + gap), sel = g.pick === hd.id, id = 'hero:' + hd.id, pressed = g.isPressed(id);
    const lift = g.heroCard[hd.id].v;       // 0..1 selection anim
    g.hit(id, { x, y: y0, w: cw, h: ch }, () => g.selectHero(hd.id));
    ctx.save(); ctx.translate(x + cw / 2, y0 + ch / 2); const s = (pressed ? 0.97 : 1) * (1 + 0.035 * lift); ctx.scale(s, s); ctx.translate(-cw / 2, -ch / 2 - 12 * lift);
    paper(ctx, 0, 0, cw, ch, 40, { fill: sel ? '#f6fbe9' : C.paper });
    if (sel) { rr(ctx, -2, -2, cw + 4, ch + 4, 42); ctx.lineWidth = 8; ctx.strokeStyle = '#7fd04f'; ctx.stroke(); }
    // grass patch + character
    ctx.fillStyle = '#9ad06a'; ctx.beginPath(); ctx.ellipse(cw / 2, 400, 118, 26, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7fbc52'; ctx.beginPath(); ctx.ellipse(cw / 2, 404, 96, 18, 0, 0, 7); ctx.fill();
    const atl = ATLAS.chars[hd.id], fr = atl.frames[sel ? 1 : 0], br = Math.sin(t * 2 + k) * 0.012;
    drawFrame(ctx, g.img[hd.id], fr, cw / 2 - (sel ? 22 : 0), 410, 1.05 * (1 - br), 1.05 * (1 + br));
    text(ctx, hd.name, cw / 2, 478, { size: 44, fill: C.ink, align: 'center' });
    text(ctx, hd.id === 'girl' ? '女孩' : '男孩', cw / 2, 526, { size: 26, fill: C.inkSoft, weight: 600, align: 'center' });
    ctx.restore();
  });
  const bw = 440, bh = 100, bx = (W - bw) / 2, by = y0 + ch + 56;
  const ok = !!g.pick; g.hit('start', { x: bx, y: by, w: bw, h: bh }, () => g.startGameFromSelect());
  button(ctx, bx, by, bw, bh, ok ? '开始' : '先选一位', { pressed: ok && g.isPressed('start'), disabled: !ok, size: 44, fill: '#f0a63c', lip: '#b36b14' });
}

// Fishing HUD: quiet wood/sea tokens — one primary cast/reel CTA, one exit. No glass, no emoji.
export function drawFishingHud(g, ctx, t) {
  const L = g.L, fish = g.fish, A0 = ctx.globalAlpha;
  drawCoinPill(g, ctx, t, false);
  // title chip
  const title = '码头钓鱼';
  const tw = textWidth(ctx, title, 28) + 48;
  rr(ctx, (L.W - tw) / 2, L.safeTop + 14, tw, 48, 24);
  ctx.fillStyle = 'rgba(40, 70, 90, 0.55)'; ctx.fill();
  text(ctx, title, L.W / 2, L.safeTop + 40, { size: 28, fill: '#fff', align: 'center', weight: 700 });

  // primary CTA + exit (hidden while the line flies out, the fish is coming up, or the catch card is up: nothing to press, so no dead "…" slab)
  const bw = 360, bh = 96, bx = (L.W - bw) / 2, by = L.H - L.safeBottom - 150;
  const canCast = fish.canCast, canReel = fish.canReel, waiting = fish.phase === 'waiting';
  const busy = !!g.fishCard || fish.phase === 'casting' || fish.phase === 'reeling' || fish.phase === 'catch';
  // prompt: a soft pill just above the button (never floating in the middle of the sea)
  const note = g.fishNote && g.t < g.fishNote.until ? g.fishNote : null, prompt = g.fishCard ? null : (note ? note.s : fish.prompt);
  if (prompt) {
    const biting = fish.phase === 'bite' && !note, size = biting ? 34 : 27, pw = textWidth(ctx, prompt, size) + 56, ph = biting ? 62 : 54, py = by - ph - 26 + (biting ? Math.sin(t * 14) * 3 : 0);
    rr(ctx, (L.W - pw) / 2, py, pw, ph, ph / 2); ctx.fillStyle = biting ? 'rgba(214,120,30,.92)' : 'rgba(22,58,78,.62)'; ctx.fill();
    text(ctx, prompt, L.W / 2, py + ph / 2 + 1, { size, fill: '#fff', align: 'center', weight: 700 });
  }
  if (!busy) {
    let label = '抛竿', fill = '#5aa0c8', lip = '#2f6a8a';
    if (canReel) { label = '收竿！'; fill = '#f0a63c'; lip = '#b36b14'; }
    else if (waiting) { label = '收竿'; fill = '#8ab4c6'; lip = '#557d8e'; }          // live, calm: an early tap just says "too early"
    const id = 'fish:action';
    g.hit(id, { x: bx, y: by, w: bw, h: bh }, () => g.fishAction());
    button(ctx, bx, by, bw, bh, label, { pressed: g.isPressed(id), size: 36, fill, lip });
    if (canReel) {
      const p = fish.bitePulse();
      ctx.save(); ctx.strokeStyle = 'rgba(255,220,120,' + (0.35 + 0.4 * p) + ')'; ctx.lineWidth = 5;
      rr(ctx, bx - 6, by - 6, bw + 12, bh + 12, 28); ctx.stroke(); ctx.restore();
    }
    const ew = 200, eh = 64, ex = (L.W - ew) / 2, ey = by + bh + 18;
    g.hit('fish:exit', { x: ex, y: ey, w: ew, h: eh }, () => g.exitFishing());
    button(ctx, ex, ey, ew, eh, '回院子', { pressed: g.isPressed('fish:exit'), size: 26, fill: '#8e9a93', lip: '#5c6661' });
  } else if (g.fishCard) g.hit('fish:card', { x: 0, y: 0, w: L.W, h: L.H }, () => g.fishAction());

  // settings cog (same as farm HUD)
  const G = L.gear, pressedG = g.isPressed('btn:settings');
  g.hit('btn:settings', { cx: G.x, cy: G.y, r: G.r + 10 }, () => g.buttonTap('settings'));
  ctx.save(); ctx.translate(G.x, G.y); const gsc = pressedG ? 0.96 : 1; ctx.scale(gsc, gsc);
  ctx.fillStyle = 'rgba(30,50,40,.22)'; ctx.beginPath(); ctx.ellipse(0, G.r * 0.72, G.r * 0.72, G.r * 0.18, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, G.r, 0, 7); ctx.fillStyle = '#5b3a1e'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#2f1c0c'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, G.r - 5, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#8e6232'; ctx.stroke();
  drawCog(ctx, 0, 0, G.r * 0.58, '#fff6d8');
  if (pressedG) { ctx.beginPath(); ctx.arc(0, 0, G.r * 0.98, 0, 7); ctx.fillStyle = 'rgba(40,20,0,.16)'; ctx.fill(); }
  ctx.restore();
  if (g.settings.v.debug) drawDebug(g, ctx);
  ctx.globalAlpha = A0;
}
