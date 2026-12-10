# IGS-3m: per-frame hero-position sampler (rAF). install(ev) after the game starts; report(ev) -> anomalies.
# Reads what drawHero actually drew this frame (g._heroDrawn: feet x/y, scale, visibility) and flags a hero that is VISIBLE while
#  - 'sky':      her feet are above the lawn's top edge (drawn over the village / hedge - the 30-d3-ripe bug)
#  - 'cut-top':  her head is cut by the top of the screen      - 'cut-side': her body is cut by the screen side
#  - 'nan':      broken coordinates
#  - 'on-board': standing still (pouring / harvesting / idle) in front of the screen-fixed order board (covers the list)
SAMPLER_JS = r"""(()=>{ if (window.__hs) return; const ring=[]; window.__hs={bad:[], n:0, ring, drawn:0};
  const tick=()=>{ try { const g=__game, d=g&&g._heroDrawn; window.__hs.n++;
    if (g && d && g.mode==='play' && !g.atPier && !g.fishing && !g.pierFade && g.hero && g.hero.pos && d.vis > 0.01) {
      window.__hs.drawn++;
      const L=g.L, top=L.lawn.topAt(d.x), headY=d.y-400*d.s, a=g.heroAct;
      const rec={box:d.box&&[d.box.x0,d.box.x1,d.box.y0,d.box.y1].map(v=>Math.round(v)), fade:+(g.boardFade||0).toFixed(2), t:+performance.now().toFixed(0), x:+d.x.toFixed(1), y:+d.y.toFixed(1), vis:+d.vis.toFixed(2), lawnTop:+top.toFixed(1), cam:+g.camY.toFixed(1), camDef:L.camDefault, st:g.hero.state, mv:g.hero.moving,
        at:g.hero.at&&{r:g.hero.at.row,c:g.hero.at.col}, act:a&&{k:a.kind,p:a.plot,t:+(a.t||0).toFixed(2)}, panel:g.panel&&g.panel.type||null, cine:g.cine&&g.cine.active?g.cine.kind:null};
      ring.push(rec); if (ring.length>40) ring.shift();
      const why=[]; if (d.y < top) why.push('sky'); if (headY < 0 && d.vis > 0.5 && Math.abs(g.camY-L.camDefault) < 1) why.push('cut-top'); if (d.x < 30 || d.x > L.W-30) why.push('cut-side');
      if (!isFinite(d.x) || !isFinite(d.y)) why.push('nan');
      /* IGS-3r: 'on-board' = she is STOPPED (pour / harvest / idle / any pose) and what drawHero actually drew (d.box: opaque sprite extent, can + hat included)
         touches the board's slate, and the board is not actually faded (boardFade < 0.9). 0.25 s grace for the camera glide that moves her clear. */
      const R=g.boardSlate&&g.boardSlate(), bx=d.box, stopped=!g.hero.moving && g.hero.state!=='toTask' && g.hero.state!=='toHome' && !(g.cine&&g.cine.active&&g.cine.kind==='full');
      const hitB = !!(R && bx && stopped && d.vis>0.5 && bx.x1 > R.x0-4 && bx.x0 < R.x1+4 && bx.y1 > R.y0-4 && bx.y0 < R.y1+4) && (g.boardFade||0) < 0.9;
      const nowT=performance.now(); if (hitB) { window.__hs.ob0 = window.__hs.ob0 || nowT; if (nowT - window.__hs.ob0 > 250) why.push('on-board'); } else window.__hs.ob0 = 0;
      if (R && bx && stopped && d.vis>0.5 && bx.x1 > R.x0-4 && bx.x0 < R.x1+4 && bx.y1 > R.y0-4 && bx.y0 < R.y1+4) window.__hs.onb=(window.__hs.onb||0)+1;
      const kc=window.__hs.kc=window.__hs.kc||{}; if (why.length && why.some(w=>(kc[w]||0) < 10)) { why.forEach(w=>kc[w]=(kc[w]||0)+1); } else if (why.length) why.length=0;
      if (why.length && window.__hs.bad.length < 40) window.__hs.bad.push({why, rec, prev: ring.slice(-8, -1)});
    } if (g) g._heroDrawn = null; } catch(e) { window.__hs.err = String(e); }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick); })()"""
def install(ev): ev(SAMPLER_JS)
def report(ev): return ev('({bad: window.__hs.bad, n: window.__hs.n, drawn: window.__hs.drawn, onb: window.__hs.onb||0, err: window.__hs.err||null})')
