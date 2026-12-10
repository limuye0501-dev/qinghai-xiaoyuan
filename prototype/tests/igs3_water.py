"""IGS-3d: mid-pour frames for both heroes (single plot + water-all chain). python3 tests/igs3_water.py OUTDIR"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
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
            return bool(xy)
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("(()=>{const g=__game,s=g.state,now=g.now(); for(const i of [3,4,5,6,7,8]){ s.plots[i].crop='tomato'; s.plots[i].plantedAt=now; s.plots[i].wateredAt=0; g.pa[i].kind='thirsty'; g.pa[i].stage=0; } g.toastObj=null; g.toastQ=[];})()")
        wt(500)
        ev("__game.waterPlots([7])")
        for k in range(14):
            wt(110)
            if ev("!!(__game.heroAct && __game.heroAct.kind==='water')"):
                wt(350); pg.screenshot(path=os.path.join(out, f'{hero}-single-midpour-{w}x{h}.png')); break
        wt(2500)
        ev("__game.waterPlots([3,4,5,6,8])")
        n = 0
        for k in range(120):
            wt(60)
            if ev("!!(__game.heroAct && __game.heroAct.kind==='water' && __game.heroAct.t>0.35 && __game.heroAct.t<0.55)"):
                pg.screenshot(path=os.path.join(out, f'{hero}-chain{n}-midpour-{w}x{h}.png')); n += 1; wt(500)
                if n >= 3: break
        print(hero, 'frames', n, 'errors', errs)
        pg.context.close()
    b.close()
