// Pure layout maths: viewport (CSS px) -> design units. iPhone portrait first (Dynamic Island + home indicator).
// Farm-first: the painted background is a big open lawn; the tilled field is a single organic patch laid on it
// (world space, scrolls vertically with camY); hedge / trees / path are drawn OVER it so the field passes behind them.
// Hero + cat stand on the path in SCREEN space.
import { CONFIG } from '../config.js';
import { ATLAS } from '../game/atlas.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.max(0, Math.min(1, v));

export function bgBox(W, H) {
  const sq = (CONFIG.bg && CONFIG.bg.xSqueeze) || 1;
  const ky = Math.max(H / ATLAS.bg.h, W / ATLAS.bg.w), kx = Math.max(W / ATLAS.bg.w, ky * sq);
  const w = ATLAS.bg.w * kx, h = ATLAS.bg.h * ky;
  return { x: (W - w) / 2, y: 0, w, h };
}

// Closed organic outline around the field: rounded corners + gentle low-frequency wobble.
function buildOutline(Lx, Rx, bot, r, amp) {
  const pts = [], step = 24;
  const chain = (a, b, f) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let i = 0; i < n; i++) pts.push(f(i / n)); };
  const bez = (A, C, B) => { for (let i = 0; i < 7; i++) { const t = i / 7, u = 1 - t; pts.push({ x: u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], y: u * u * A[1] + 2 * u * t * C[1] + t * t * B[1] }); } };
  const x0 = Lx(0), x1 = Rx(0), xb0 = Lx(bot), xb1 = Rx(bot);
  chain([x0 + r, 0], [x1 - r, 0], t => ({ x: lerp(x0 + r, x1 - r, t), y: 0 }));                       // top (far edge)
  bez([x1 - r, 0], [x1, 0], [Rx(r), r]);
  chain([0, r], [0, bot - r], t => { const y = lerp(r, bot - r, t); return { x: Rx(y), y }; });          // right
  bez([Rx(bot - r), bot - r], [xb1, bot], [xb1 - r, bot]);
  chain([0, 0], [1, 0], t => ({ x: lerp(xb1 - r, xb0 + r, t), y: bot }));                              // bottom (near edge)
  bez([xb0 + r, bot], [xb0, bot], [Lx(bot - r), bot - r]);
  chain([0, bot - r], [0, r], t => { const y = lerp(bot - r, r, t); return { x: Lx(y), y }; });          // left
  bez([Lx(r), r], [x0, 0], [x0 + r, 0]);
  // wobble along the outward normal (clockwise polygon, y down: n = (ty, -tx))
  let s = 0; const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], c = pts[i];
    const tx = b.x - a.x, ty = b.y - a.y, len = Math.hypot(tx, ty) || 1;
    s += Math.hypot(c.x - a.x, c.y - a.y) * 0.5;
    const w = amp * (0.75 * Math.sin(s * 0.013 + 0.7) + 0.4 * Math.sin(s * 0.031 + 2.1) + 0.3 * Math.sin(s * 0.09 + 4.0) + 0.12 * Math.sin(s * 0.23 + 1.0)) + amp * 0.45 + 3.2 * Math.sin(i * 12.9898 + 3.1) * Math.sin(i * 4.1414);
    out.push({ x: c.x + (ty / len) * w, y: c.y + (-tx / len) * w });
  }
  return out;
}

export function computeLayout(vp) {
  const D = CONFIG.design, P = CONFIG.plots, B = CONFIG.bg;
  const scale = Math.min(vp.width / D.width, vp.height / D.minHeight);
  const W = vp.width / scale, H = vp.height / scale;
  const safeTop = vp.safe.top / scale, safeBottom = vp.safe.bottom / scale;

  const btnD = 116, btnY = H - safeBottom - 22 - btnD / 2;
  const buttons = ['water', 'fish', 'pot', 'shop'].map((id, k) => ({ id, x: W / 2 + (k - 1.5) * 160, y: btnY, r: btnD / 2 }));
  const coinH = 68, coin = { x: 24, y: safeTop + 10, w: 230, h: coinH };
  const gearR = 32, gear = { x: W - 24 - gearR, y: coin.y + coinH / 2, r: gearR };  // quiet settings cog, top-right, aligns with the coin pill
  const gardenBot = btnY - btnD / 2 - 16;

  // ---- painted lawn (design coords) ------------------------------------------------------------
  const box = bgBox(W, H);
  const poly = B.lawn.map(([fx, fy]) => [box.x + fx * box.w, box.y + fy * box.h]);
  const topChain = poly.slice(0, poly.findIndex(p => p[0] > box.x + box.w) + 1);
  const lawnTopAt = x => {
    for (let i = 0; i < topChain.length - 1; i++) { const a = topChain[i], b = topChain[i + 1]; if (x >= a[0] && x <= b[0]) return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1)); }
    return x < topChain[0][0] ? topChain[0][1] : topChain[topChain.length - 1][1];
  };
  const lawnBot = Math.max(...poly.map(p => p[1]));
  const lawnTop = Math.min(...topChain.map(p => p[1]));
  const gardenTop = lawnTop + 12;

  // ---- the field: perspective rows (far = small, near = big), one organic outline ------------------
  const rows = P.rows, nRows = rows.length, nCols = Math.max(...rows);
  const border = P.fieldBorder, ridge = P.fieldRidge;
  const rowTop = [], rowBot = [], rowH = []; let y = border;
  for (let r = 0; r < nRows; r++) { const h = P.rowH0 * Math.pow(P.rowGrow, r); rowH.push(h); rowTop.push(y); y += h; rowBot.push(y); }
  const fieldBot = y + border;
  const T = rowBot[Math.min(2, nRows - 1)];                 // taper is complete after the opening three rows
  const Lx = yy => lerp(150, 100, clamp01(yy / T)), Rx = yy => lerp(622, 654, clamp01(yy / T));
  const innerX = (yy, side) => side < 0 ? Lx(yy) + border : Rx(yy) - border;
  const cellQuad = (r, c) => {
    const y0 = rowTop[r], y1 = rowBot[r];
    const l0 = innerX(y0, -1), r0 = innerX(y0, 1), l1 = innerX(y1, -1), r1 = innerX(y1, 1);
    return { tl: { x: lerp(l0, r0, c / nCols), y: y0 }, tr: { x: lerp(l0, r0, (c + 1) / nCols), y: y0 }, br: { x: lerp(l1, r1, (c + 1) / nCols), y: y1 }, bl: { x: lerp(l1, r1, c / nCols), y: y1 } };
  };
  // ridge geometry shared by the renderer (drawRidges) and the hero's walking routes
  const RPH = [0.8, 3.1, 5.0, 1.7], RSL = Array.from({ length: nRows }, (_, r) => 0.017 * Math.sin(r * 2.7 + 1.0));
  const ridgeX = (c, yy) => c <= 0 ? innerX(yy, -1) : c >= nCols ? innerX(yy, 1) : lerp(innerX(yy, -1), innerX(yy, 1), c / nCols) + 7 * Math.sin(yy * 0.0045 + RPH[c % 4]) + 3 * Math.sin(yy * 0.013 + c);
  const ridgeY = (r, x) => rowTop[r] + (x - 375) * RSL[r] + 3 * Math.sin(x * 0.011 + r);
  const plots = []; let idx = 0;
  rows.forEach((n, r) => {
    for (let c = 0; c < n; c++) {
      const q = cellQuad(r, c);
      plots.push({ i: idx++, row: r, col: c, quad: q, x: (q.tl.x + q.tr.x + q.br.x + q.bl.x) / 4, y: (q.tl.y + q.bl.y) / 2 + rowH[r] * 0.12 });
    }
  });
  const outline = buildOutline(Lx, Rx, fieldBot, 84, 28);
  const field = { ridgeX, ridgeY, top: 0, bot: fieldBot, rowTop, rowBot, rowH, nRows, nCols, border, ridge, Lx, Rx, innerX, cellQuad, outline, box: { x: 0, y: -40, w: W, h: fieldBot + 80 } };

  // ---- hero + cat stand on the path, in screen space ---------------------------------------------
  const hero = { x: B.stand.heroX, y: box.y + B.stand.fy * box.h };
  const cat = { x: W - B.stand.catDx, y: box.y + B.stand.catFy * box.h };
  // order chalkboard: screen space, just right of the well on the grass / fence line (painted foreground, doesn't scroll)
  const board = { x: box.x + 0.25 * box.w, y: box.y + 0.205 * box.h, w: 150, h: 172 };
  // pier stand: overlooking the harbour strip (screen space; world = screen + camY when the hero walks there)
  const Pf = (CONFIG.fishing && CONFIG.fishing.pier) || { fx: 0.38, fy: 0.148 };
  const pier = { x: box.x + Pf.fx * box.w, y: box.y + Pf.fy * box.h };

  // ---- camera: opening view shows the first 3 rows; pan down for the rest --------------------------
  const camDefault = -P.fieldTopY, camMin = camDefault;
  const camMax = Math.max(camMin, fieldBot - (lawnBot - 10));

  return {
    W, H, scale, safeTop, safeBottom, dpr: vp.dpr, plotW: (Rx(T) - Lx(T) - 2 * border) / nCols, plotH: P.rowH0 * P.rowGrow, stepY: P.rowH0 * P.rowGrow,
    plots, buttons, coin, gear, gardenTop, gardenBot, lawn: { poly, box, top: lawnTop, bot: lawnBot, topAt: lawnTopAt },
    camMin, camMax, camDefault, hero, cat, board, pier, field, toastY: Math.max(coin.y + coinH + 48, board.y + board.h * 0.45 + 22),   // under the order board: a toast never hides the board it talks about
  };
}
