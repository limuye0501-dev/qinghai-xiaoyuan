p='/workspace/seaside-town/src/game/game.js'; s=open(p).read()
o="      this.fx.floatText(name + ' +' + items, lx, ly, { size: 50, dur: 2.0, rise: 60, icon: { img: pic.img, fr: pf }, pill: true });"
n="""      { const e = this.fx.floatText(name + ' +' + items, lx, ly, { size: 50, dur: 2.0, rise: 60, icon: { img: pic.img, fr: pf }, pill: true }), inCine = this.cine.active, d0 = e.draw;
        // IGS-3k: the label lives in screen space - as the close-up zooms back out the world shrinks under it and it ended up over her head, so it fades with the zoom-out
        if (inCine) e.draw = ctx => { const k = !this.cine.active ? 0 : this.cine.state === 'out' ? Math.max(0, this.cine.p * 1.6 - 0.6) : 1; if (k <= 0.02) return; ctx.save(); ctx.globalAlpha *= k; d0(ctx); ctx.restore(); }; }"""
assert s.count(o)==1; open(p,'w').write(s.replace(o,n)); print('ok')
