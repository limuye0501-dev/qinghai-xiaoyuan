// Canvas2D drawing helpers. Only basic Canvas API so it also runs in the WeChat runtime.
import { CONFIG } from '../config.js';
const C = CONFIG.colors;
export const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC",sans-serif';

export function rr(ctx, x, y, w, h, r) {            // rounded-rect path (no ctx.roundRect: not in every runtime)
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function text(ctx, str, x, y, o = {}) {
  const size = o.size || 28;
  ctx.font = (o.weight || 700) + ' ' + size + 'px ' + FONT;
  ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
  ctx.lineJoin = 'round';
  if (o.stroke) { ctx.lineWidth = o.strokeW || Math.max(3, size * 0.16); ctx.strokeStyle = o.stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = o.fill || C.ink; ctx.fillText(str, x, y);
  if (globalThis.__textLog && !o.nolog && str) logText(ctx, String(str), x, y, size, o);
}
// Layout audit (tests only): when globalThis.__textLog is an array, every label's screen-space box is recorded per frame
// so a test can find overlapping / clipped text. Off by default; zero cost in play.
// an opaque panel: any label drawn BEFORE it inside its rect is hidden (the audit drops those)
export function logOccluder(ctx, x, y, w, h, kind = 'panel') {
  const LOG = globalThis.__textLog; if (!LOG || ctx.globalAlpha < 0.6) return;
  const m = ctx.getTransform(); LOG.push({ occ: true, kind, layer: globalThis.__textLayer || '', x0: m.a * x + m.e, y0: m.d * y + m.f, x1: m.a * (x + w) + m.e, y1: m.d * (y + h) + m.f });
}
function logText(ctx, str, x, y, size, o) {
  const w = ctx.measureText(str).width, al = o.align || 'left';
  const x0 = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x, y0 = y - size * 0.5, x1 = x0 + w, y1 = y + size * 0.5;
  const m = ctx.getTransform(), pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([px, py]) => [m.a * px + m.c * py + m.e, m.b * px + m.d * py + m.f]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  let y0d = Math.min(...ys), y1d = Math.max(...ys); const cl = globalThis.__textClip;
  if (cl) { if ((y0d + y1d) / 2 < cl[0] || (y0d + y1d) / 2 > cl[1]) return; y0d = Math.max(y0d, cl[0]); y1d = Math.min(y1d, cl[1]); }   // scrolled out of a sheet = not visible
  globalThis.__textLog.push({ s: str, x0: Math.min(...xs), y0: y0d, x1: Math.max(...xs), y1: y1d, a: ctx.globalAlpha, layer: globalThis.__textLayer || '' });
}
export function textWidth(ctx, str, size, weight = 700) { ctx.font = weight + ' ' + size + 'px ' + FONT; return ctx.measureText(str).width; }

// tabular digits: every digit gets the same advance so the counter never jitters
export function tabularText(ctx, str, x, y, o) {
  const size = o.size; ctx.font = (o.weight || 800) + ' ' + size + 'px ' + FONT;
  const dw = ctx.measureText('0').width;
  const widths = [...str].map(ch => (ch >= '0' && ch <= '9') ? dw : ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x;
  const sx = cx; [...str].forEach((ch, i) => { text(ctx, ch, cx + widths[i] / 2, y, { ...o, align: 'center', nolog: true }); cx += widths[i]; });
  if (globalThis.__textLog && str) logText(ctx, str, sx, y, size, { ...o, align: 'left' });
  return total;
}
export function tabularWidth(ctx, str, size, weight = 800) {
  ctx.font = weight + ' ' + size + 'px ' + FONT; const dw = ctx.measureText('0').width;
  return [...str].reduce((a, ch) => a + ((ch >= '0' && ch <= '9') ? dw : ctx.measureText(ch).width), 0);
}

export function coin(ctx, x, y, r, squash = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(squash, 1);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = C.coinDark; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -r * 0.04, r * 0.86, 0, 7); ctx.fillStyle = C.coin; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, 7); ctx.lineWidth = Math.max(1.2, r * 0.1); ctx.strokeStyle = '#d9981b'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.7, Math.PI * 1.05, Math.PI * 1.45); ctx.lineWidth = Math.max(1.5, r * 0.14);
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.fillStyle = '#d9981b'; rr(ctx, -r * 0.09, -r * 0.34, r * 0.18, r * 0.68, r * 0.08); ctx.fill();
  ctx.restore();
}
export function drop(ctx, x, y, s, fill = C.water, alpha = 1) {   // water-drop glyph, tip up
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha *= alpha;
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(8, -2, 10, 3, 10, 6); ctx.arc(0, 6, 10, 0, Math.PI, false);
  ctx.bezierCurveTo(-10, 3, -8, -2, 0, -12); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#2f86b8'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-3.5, 5, 2.2, 3.6, 0.3, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fill();
  ctx.restore();
}
export function lock(ctx, x, y, s, alpha = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha *= alpha;
  ctx.lineWidth = 6; ctx.strokeStyle = '#4b4f4c'; ctx.beginPath(); ctx.arc(0, -4, 11, Math.PI, 0); ctx.lineTo(11, 2); ctx.moveTo(-11, -4); ctx.lineTo(-11, 2); ctx.stroke();
  rr(ctx, -17, 0, 34, 26, 7); ctx.fillStyle = '#e9b04a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#6b4416'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 11, 3.6, 0, 7); ctx.fillStyle = '#6b4416'; ctx.fill(); ctx.fillRect(-1.6, 12, 3.2, 7);
  ctx.restore();
}
export function star4(ctx, x, y, r, rot = 0, fill = '#fff') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rad = i % 2 ? r * 0.28 : r; ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
export function diamondPath(ctx, cx, cy, hw, hh) {
  ctx.beginPath(); ctx.moveTo(cx, cy - hh); ctx.lineTo(cx + hw, cy); ctx.lineTo(cx, cy + hh); ctx.lineTo(cx - hw, cy); ctx.closePath();
}
// painted paper panel with a wood outline (no glass, no generic shadow)
export function paper(ctx, x, y, w, h, r = 28, o = {}) {
  logOccluder(ctx, x, y, w, h);
  ctx.save();
  rr(ctx, x, y + 6, w, h, r); ctx.fillStyle = 'rgba(35,60,50,.22)'; ctx.fill();
  rr(ctx, x, y, w, h, r); ctx.fillStyle = o.fill || C.paper; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = C.woodDark; ctx.stroke();
  rr(ctx, x + 6, y + 6, w - 12, h - 12, Math.max(4, r - 6)); ctx.lineWidth = 2; ctx.strokeStyle = C.paperEdge; ctx.stroke();
  ctx.restore();
}
// chunky button: face + darker lip, presses down 0.96 with a brightness cue
export function button(ctx, x, y, w, h, label, o = {}) {
  const pressed = o.pressed, disabled = o.disabled;
  const fill = disabled ? '#b9c4bd' : (o.fill || C.leaf), lip = disabled ? '#8e9a93' : (o.lip || '#2f7a2c');
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); const s = pressed ? 0.965 : 1; ctx.scale(s, s); ctx.translate(-w / 2, -h / 2);
  if (globalThis.__textLog) logOccluder(ctx, 0, 0, w, h + 5, 'button');      // a label drawn earlier under a button is HIDDEN: the audit reports it
  rr(ctx, 0, 5, w, h, h * 0.36); ctx.fillStyle = lip; ctx.fill();
  rr(ctx, 0, pressed ? 3 : 0, w, h, h * 0.36); ctx.fillStyle = fill; ctx.fill();
  if (pressed) { rr(ctx, 0, 3, w, h, h * 0.36); ctx.fillStyle = 'rgba(0,0,0,.10)'; ctx.fill(); }
  rr(ctx, 0, pressed ? 3 : 0, w, h, h * 0.36); ctx.lineWidth = 3; ctx.strokeStyle = C.woodDark; ctx.stroke();
  text(ctx, label, w / 2, h / 2 + (pressed ? 3 : 0), { size: o.size || 30, fill: disabled ? '#eef2ee' : '#fff', stroke: disabled ? null : lip, strokeW: 5, align: 'center' });
  ctx.restore();
}

export function quadPath(ctx, q) {
  ctx.beginPath();
  ctx.moveTo(q.tl.x, q.tl.y); ctx.lineTo(q.tr.x, q.tr.y);
  ctx.lineTo(q.br.x, q.br.y); ctx.lineTo(q.bl.x, q.bl.y);
  ctx.closePath();
}
function pointInTri(px, py, a, b, c) {
  const v0x = c.x - a.x, v0y = c.y - a.y, v1x = b.x - a.x, v1y = b.y - a.y, v2x = px - a.x, v2y = py - a.y;
  const dot00 = v0x * v0x + v0y * v0y, dot01 = v0x * v1x + v0y * v1y, dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y, dot12 = v1x * v2x + v1y * v2y;
  const den = dot00 * dot11 - dot01 * dot01; if (Math.abs(den) < 1e-8) return false;
  const u = (dot11 * dot02 - dot01 * dot12) / den, v = (dot00 * dot12 - dot01 * dot02) / den;
  return u >= 0 && v >= 0 && u + v <= 1;
}
export function pointInQuad(px, py, q) {
  return pointInTri(px, py, q.tl, q.tr, q.br) || pointInTri(px, py, q.tl, q.br, q.bl);
}
