# IGS-3e: board rows inside the slate; crops behind the board are drawn behind it; scroll chevron in its own strip below the list
p='src/render/scene.js'; s=open(p).read()
old="const fw = B.w, fh = B.h * 0.72, fx = -fw / 2, fy = -fh * 0.55;"
assert old in s; s=s.replace(old,"const fw = B.w, fh = B.h * 0.8, fx = -fw / 2, fy = -fh * 0.55;   // IGS-3e: taller slate so a tall 2nd-row icon (eggplant) never sits on the rail")
old="const yy = fy + 64 + i * 40, have"
assert old in s; s=s.replace(old,"const yy = fy + 62 + i * 40, have")
old="    else drawIcon(g, ctx, o.cropId, -36, yy, 36, 1);"
assert old in s; s=s.replace(old,"    else drawIcon(g, ctx, o.cropId, -36, yy, 34, 1);")
open(p,'w').write(s)
p='src/game/game.js'; s=open(p).read()
old="      drawOrderBoard(this, ctx, t);\n"
assert old in s
s=s.replace(old,"""      // IGS-3e: crops whose foot is above the board's foot are FARTHER away than the board - draw them before it, so a top-row plant never covers the slate
      const bFoot = Lo.board ? Lo.board.y + Lo.board.h * 0.48 : -1e9, farOfBoard = P => P.y + CONFIG.plots.cropBaseDy - this.camY < bFoot && P.x < Lo.board.x + Lo.board.w * 0.75;
      { const hs0 = this.heroScreen(); ctx.save(); ctx.beginPath(); ctx.rect(0, Lo.coin.y + 4, Lo.W, Lo.lawn.bot + 12 - (Lo.coin.y + 4)); ctx.clip(); ctx.translate(0, -this.camY); globalThis.__textLayer = 'field';
        drawPlots(this, ctx, t, 'crops', P => farOfBoard(P) && (P.y + CONFIG.plots.cropBaseDy <= hs0.wy || !!this.pa[P.i].harv)); ctx.restore(); globalThis.__textLayer = 'world'; }
      drawOrderBoard(this, ctx, t);
""",1)
old="cropPass(P => P.y + baseDy <= hs.wy || !!this.pa[P.i].harv, false);"
assert old in s; s=s.replace(old,"cropPass(P => !farOfBoard(P) && (P.y + baseDy <= hs.wy || !!this.pa[P.i].harv), false);")
open(p,'w').write(s)
p='src/render/ui.js'; s=open(p).read()
old="  const pn = g.panel, view = bottom - top, max = Math.max(0, Math.ceil(contentH - view));"
assert old in s; s=s.replace(old,"  if (contentH > bottom - top) bottom -= 46;   // IGS-3e: a scrollable list gives up a strip under it for the 'more' chevron, so the chevron never covers a row\n"+old)
old="cy = bottom - 18 + bob;"
assert old in s; s=s.replace(old,"cy = bottom + 22 + bob;")
old="    off: -pn.scroll,\n"
assert old in s; s=s.replace(old,"    off: -pn.scroll, bottom,\n")
for o,n in [("if (by2 >= top && by2 + bh <= bottom) {","if (by2 >= top && by2 + bh <= sc.bottom) {"),("if (by < top || by + bh > bottom) { if (owned) {} }","if (by < top || by + bh > sc.bottom) { if (owned) {} }")]:
    assert o in s; s=s.replace(o,n)
open(p,'w').write(s)
print('ok')
