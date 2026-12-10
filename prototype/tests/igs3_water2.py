"""IGS-3d: mid-pour for every plot position, both heroes. Reports spout-vs-plant offsets and whether the hero stands inside the field. python3 tests/igs3_water2.py OUTDIR"""
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rows = []; bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("""(()=>{const g=__game,s=g.state,now=g.now(); for(let i=0;i<17;i++){ s.plots[i].unlocked=true; s.plots[i].crop='tomato'; s.plots[i].plantedAt=now; s.plots[i].wateredAt=0; g.pa[i].kind='thirsty'; g.pa[i].stage=0; } g.toastObj=null; g.toastQ=[]; g.settings.v.tips=false;})()""")
        wt(500)
        for i in [3, 4, 5, 0, 2, 7, 9, 12, 14, 16]:
            ev("(i)=>{const g=__game; g.toastObj=null; g.toastQ=[]; g.focusPlot(i); g.waterPlots([i]);}", i)
            got = None
            for k in range(160):
                wt(50)
                m = ev("""(i)=>{const g=__game,a=g.heroAct; if(!(a&&a.kind==='water'&&a.t>0.4&&a.t<0.6&&!g.hero.moving)) return null; const sp=g.spout(), P=g.plotScreen(i), hs=g.heroScreen(), F=g.L.field; return {sx:sp.x,sy:sp.y,px:P.x,py:P.y,hx:hs.x,hy:hs.y,face:a.face||1,L:F.innerX(hs.y+g.camY,-1),R:F.innerX(hs.y+g.camY,1),camY:g.camY}}""", i)
                if m: got = m; break
            if not got: bad.append((hero, w, i, 'no pour')); continue
            pg.screenshot(path=os.path.join(out, f'{hero}-plot{i}-{w}x{h}.png'))
            dx = got['sx'] - got['px']; dy = got['py'] + 12 - got['sy']
            inside = got['L'] <= got['hx'] <= got['R']
            rows.append((hero, w, i, round(dx), round(dy), got['face'], inside))
            if abs(dx) > 40 or dy < 20 or not inside: bad.append((hero, w, i, 'dx', round(dx), 'dy', round(dy), 'inside', inside))
            wt(1200)
        print(hero, 'errors', errs); pg.context.close()
    b.close()
for r in rows: print(r)
print('bad', bad)

sys.exit(1 if bad else 0)
