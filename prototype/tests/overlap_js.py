"""Shared text-overlap / clip / Dynamic-Island check (needs globalThis.__textLog set before load)."""
OVERLAP_JS = r'''() => {
  const g = __game, L = g.L, k = L.dpr, W = window.innerWidth, H = window.innerHeight;
  const LOG = globalThis.__textLog || [], sc = L.scale;
  const inLawn = (cx, cy) => { const x = cx / sc, y = cy / sc; return y >= L.lawn.topAt(x) - 4 && y <= L.lawn.bot + 8; };
  const raw = [], hidden = [];
  LOG.forEach((b, i) => {
    if (b.occ || !(b.a > 0.18) || b.x1 - b.x0 <= 2) return;
    const o = { s: b.s, x0: b.x0 / k, y0: b.y0 / k, x1: b.x1 / k, y1: b.y1 / k, a: b.a, layer: b.layer }, cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
    if (b.layer === 'field' && !g.cine.active && !inLawn(cx, cy)) return;                 // behind the painted foreground / outside the field clip
    if (b.layer === 'field' && (cy < 0 || cy > H)) return;
    for (let j = i + 1; j < LOG.length; j++) { const c = LOG[j]; if (c.occ && cx * k >= c.x0 && cx * k <= c.x1 && cy * k >= c.y0 && cy * k <= c.y1) {
      if (c.kind === 'button' && c.layer === b.layer && b.layer !== 'world' && b.layer !== 'field') hidden.push(b.s);   // same sheet: a label hidden under a button = a layout bug
      return; } }   // covered by a later panel
    raw.push(o);
  });
  // de-dupe double-drawn labels (stroke pass + fill pass of the same string at ~ the same spot)
  const T = []; for (const b of raw) if (!T.some(o => o.s === b.s && Math.abs(o.x0 - b.x0) < 4 && Math.abs(o.y0 - b.y0) < 4)) T.push(b);
  const out = { overlaps: [], clipped: [], island: [], count: T.length };
  hidden.forEach(s => out.overlaps.push({ a: s, b: '[button]', r: 1, at: [0, 0] }));
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const a = T[i], b = T[j];
    if ((a.layer === 'toast' && b.layer === 'field') || (b.layer === 'toast' && a.layer === 'field')) continue;   // a transient toast passing over a plot price tag while the camera pans is fine (the board/HUD/sheets are still checked)
    if (g.panel && ((a.layer === 'toast' && (b.layer === 'world' || b.layer === 'field')) || (b.layer === 'toast' && (a.layer === 'world' || a.layer === 'field')))) continue;   // a sheet is up: the yard behind it is backdrop, a toast parked above the sheet may cover it
    if (g.cine.active && (a.layer === 'world' || a.layer === 'field' || b.layer === 'world' || b.layer === 'field') && a.layer !== b.layer) continue;   // zooming world under the dimmed HUD
    const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ix <= 1 || iy <= 1) continue;
    const small = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
    const r = (ix * iy) / Math.max(1, small); if (r < 0.12) continue;
    out.overlaps.push({ a: a.s + '@' + a.layer, b: b.s + '@' + b.layer, r: +r.toFixed(2), at: [Math.round(Math.max(a.x0, b.x0)), Math.round(Math.max(a.y0, b.y0))] });
  }
  for (const b of T) {
    if (g.cine.active && (b.layer === 'world' || b.layer === 'field')) continue;          // the close-up zoom pushes world labels off-screen on purpose
    if (b.layer !== 'field' && (b.x0 < -1 || b.x1 > W + 1 || b.y0 < -1 || b.y1 > H + 1)) out.clipped.push({ s: b.s, box: [b.x0, b.y0, b.x1, b.y1].map(Math.round) });
    if (L.safeTop > 0 && b.y0 < 48 && b.x1 > W / 2 - 64 && b.x0 < W / 2 + 64) out.island.push(b.s);
  }
  return out;
}'''
