import re,sys
R='/workspace/seaside-town/src/'
def sub(path, old, new, n=1):
    s=open(R+path).read(); c=s.count(old)
    if c!=n: sys.exit(f'{path}: expected {n} got {c} for {old[:60]!r}')
    open(R+path,'w').write(s.replace(old,new))
# 1 water: stand a step back (beside the mound, not in front of it) so the can's rose hangs ABOVE the sprout and the water falls onto it
sub('game/game.js',
"""    const off = s * (fr.tx * fr.w - fr.ax) + 6, left = P.x - off, body = 46 * s;
    return left - body < F.innerX(st.y, -1) + 4 ? { x: P.x + off, face: -1 } : { x: left, face: 1 };
  }
  waterStand(i) { const st = this.standOf(i), w = this.waterPose(i); return { ...st, x: w.x, via: { x: w.x, y: st.via.y } }; }""",
"""    const off = s * (fr.tx * fr.w - fr.ax) + 6, left = P.x - off, body = 46 * s;
    // IGS-3f: the rose must hang clearly ABOVE the sprout (it used to sit at sprout height, in front of it, so the water seemed to hit the bare mound):
    // lift the stand so the rose is ~44 above the plant's foot - she then stands beside the mound, just below its lower edge
    const base = P.y + CONFIG.plots.cropBaseDy, roseY = st.y + s * (fr.ty * fr.h - fr.ay) + 4, lift = Math.max(0, Math.min(30, roseY - (base - 44)));
    const y = st.y - lift;
    return left - body < F.innerX(y, -1) + 4 ? { x: P.x + off, face: -1, y } : { x: left, face: 1, y };
  }
  waterStand(i) { const st = this.standOf(i), w = this.waterPose(i); return { ...st, x: w.x, y: w.y, via: { x: w.x, y: st.via.y } }; }""")
# 2 snow: a sprout's painted soil mound turns snow-covered (it showed as a bare brown disc punched through the snow)
sub('render/scene.js',
"""  x.globalAlpha = 0.92; x.drawImage(m, 0, -1); x.globalAlpha = 0.5; x.drawImage(m, 0, -Math.round(d * 0.5)); x.globalAlpha = 1;
  return (cache[key] = c);""",
"""  x.globalAlpha = 0.92; x.drawImage(m, 0, -1); x.globalAlpha = 0.5; x.drawImage(m, 0, -Math.round(d * 0.5)); x.globalAlpha = 1;
  if (soil) {   // IGS-3f: seedling frames carry a painted soil mound - snow it over (keeps the painted light/shade) so the sprout pokes through a snowy hummock
    try { x.globalCompositeOperation = 'source-over'; const id = x.getImageData(0, 0, w, h), D = id.data;
      for (let p = 0; p < D.length; p += 4) { const r = D[p], gg = D[p + 1], b = D[p + 2], a = D[p + 3]; if (a < 8) continue;
        const brown = r > gg + 6 && r > b + 18 && gg >= b - 4, row = (p >> 2) / w | 0; if (!brown || row < h * 0.3) continue;
        const L = (0.3 * r + 0.59 * gg + 0.11 * b) / 255, v = Math.min(1, Math.max(0, (row - 0.3 * h) / (0.7 * h))), sh = Math.min(1.05, (0.99 + 0.16 * (L - 0.35)) * (1.03 - 0.12 * v)), k = 0.94;   // lit from above, the painted clods kept as soft relief
        D[p] = r + (236 * sh - r) * k; D[p + 1] = gg + (242 * sh - gg) * k; D[p + 2] = b + (252 * Math.min(1.01, sh) - b) * k; }
      x.putImageData(id, 0, 0); } catch (e) { /* tainted canvas: keep the dusted frame */ }
  }
  return (cache[key] = c);""")
sub('render/scene.js', "function snowDusted(g, cid, img, fr) {\n  const cache = g.snowCropC || (g.snowCropC = {}), key = cid + ':' + fr.x + ':' + fr.y;",
    "function snowDusted(g, cid, img, fr, soil) {\n  const cache = g.snowCropC || (g.snowCropC = {}), key = cid + ':' + fr.x + ':' + fr.y + (soil ? ':s' : '');")
sub('render/scene.js', "ctx.drawImage(snowDusted(g, p.crop, cr, frame), -frame.ax",
    "ctx.drawImage(snowDusted(g, p.crop, cr, frame, frame === atl.frames[0]), -frame.ax")
# 3 snow field rim: blend into the snowfield (wide, faint shading + a wider feather) - furrows untouched
sub('render/scene.js',
"""    borderPath(); for (const [lw, al] of [[34, 0.10], [18, 0.14], [7, 0.20]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(96,122,172,' + al + ')'; x.stroke(); }   // soft sunken edge (dug ground meets snowy grass)
    outlinePath(x, pts); for (const [lw, al] of [[34, 0.07], [18, 0.10], [7, 0.14]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(96,122,172,' + al + ')'; x.stroke(); }""",
"""    borderPath(); for (const [lw, al] of [[56, 0.035], [34, 0.045], [18, 0.05]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(110,136,186,' + al + ')'; x.stroke(); }   // IGS-3f: a faint, wide dip where the beds meet the snowy grass (the old tight blue band read as a rim)
    outlinePath(x, pts); for (const [lw, al] of [[56, 0.025], [30, 0.035]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(110,136,186,' + al + ')'; x.stroke(); }""")
sub('render/scene.js',
"""    borderPath(); for (const [lw, al] of [[14, 0.3], [6, 0.4]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(0,0,0,' + al + ')'; x.stroke(); }
    outlinePath(x, pts); for (const [lw, al] of [[14, 0.3], [6, 0.4]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(0,0,0,' + al + ')'; x.stroke(); }""",
"""    for (const path of [borderPath, () => outlinePath(x, pts)]) { path(); for (const [lw, al] of [[40, 0.18], [24, 0.25], [12, 0.35], [5, 0.5]]) { x.lineWidth = lw; x.strokeStyle = 'rgba(0,0,0,' + al + ')'; x.stroke(); } }   // IGS-3f: wider feather""")
print('ok')
