"""IGS-4: the three painted pier variants (rain / snow / night) + combos + lighthouse. python3 tests/igs4_pier.py OUTDIR"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True); bad = []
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
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3000)
        ev("__game.setWeather('clear')"); hit('btn:fish'); wt(2500)
        def shot(nm): ev("__game.toastObj=null; __game.toastQ=[]"); wt(150); pg.screenshot(path=os.path.join(out, f'{nm}-{w}x{h}.png'))
        for (wx, hr, nm) in [('clear', 11, 'clear-day'), ('rain', 14, 'rain-day'), ('snow', 11, 'snow-day'), ('clear', 21.5, 'clear-night'), ('rain', 21.5, 'rain-night'), ('snow', 21.5, 'snow-night')]:
            ev(f"__game.setHour({hr}); __game.setWeather('{wx}')"); wt(2600); shot('pier-' + nm)
        ev("__game.state.life.projects.lighthouse = true; __game.setHour(21.5); __game.setWeather('clear')"); wt(2000); shot('pier-lighthouse-night')
        for (wx, hr, nm) in [('clear', 11, 'lh-clear-day'), ('rain', 14, 'lh-rain-day'), ('snow', 11, 'lh-snow-day'), ('snow', 21.5, 'lh-snow-night')]:   # IGS-4b: tower over every variant
            ev(f"__game.setHour({hr}); __game.setWeather('{wx}')"); wt(2600); shot('pier-' + nm)
        ev("__game.state.life.projects.lighthouse = false; __game.setHour(11); __game.setWeather('clear')"); wt(2600); shot('pier-unfunded-clear-day')
        if errs: bad.append((hero, errs))
        print(hero, 'errors', errs); pg.context.close()
    b.close()
print('BAD', bad); sys.exit(1 if bad else 0)
