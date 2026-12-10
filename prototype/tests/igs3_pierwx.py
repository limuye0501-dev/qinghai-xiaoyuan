"""IGS-3e: weather at the pier + snowy yard. python3 tests/igs3_pierwx.py OUTDIR"""
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(375, 667, 'boy'), (393, 852, 'girl')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1]); return True
            return False
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("""(()=>{const g=__game,s=g.state,now=g.now(); for(const i of [3,4,5,6,7,8]){ s.plots[i].crop='cabbage'; s.plots[i].plantedAt=now-60e3; s.plots[i].wateredAt=now; } g.toastObj=null; g.toastQ=[];})()""")
        ev("__game.setWeather('snow')"); wt(2500); ev("__game.toastObj=null"); pg.screenshot(path=os.path.join(out, f'yard-snow-day-{w}x{h}.png'))
        ev("__game.setHour(21)"); wt(800); pg.screenshot(path=os.path.join(out, f'yard-snow-night-{w}x{h}.png'))
        ev("__game.setHour(11)")
        hit('btn:fish'); wt(2500)
        print(hero, 'atPier', ev('!!__game.atPier'), 'mode', ev('__game.mode'), 'snow n', ev('__game.snowSim.list.length'))
        ev("__game.toastObj=null"); pg.screenshot(path=os.path.join(out, f'pier-snow-day-{w}x{h}.png'))
        ev("__game.setHour(21.5)"); wt(800); ev("__game.toastObj=null"); pg.screenshot(path=os.path.join(out, f'pier-snow-night-{w}x{h}.png'))
        ev("__game.setHour(14); __game.setWeather('rain')"); wt(2500); ev("__game.toastObj=null"); pg.screenshot(path=os.path.join(out, f'pier-rain-{w}x{h}.png'))
        hit('fish:exit'); wt(3000); print(hero, 'back home', not ev('!!__game.atPier'))
        ev("__game.toastObj=null"); pg.screenshot(path=os.path.join(out, f'yard-rain-{w}x{h}.png'))
        print(hero, 'errors', errs); pg.context.close()
    b.close()
