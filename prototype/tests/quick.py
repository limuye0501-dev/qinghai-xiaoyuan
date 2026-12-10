"""Quick still: python3 tests/quick.py OUT.png [--hero girl] [--size 393x852] [--js 'code;...'] [--wait ms] [--steps 'hit:btn:fish,wait:2000,js:...']"""
import argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--hero', default='girl'); ap.add_argument('--size', default='393x852'); ap.add_argument('--steps', default=''); ap.add_argument('--q', default='hour=11')
a = ap.parse_args(); w, h = map(int, a.size.split('x'))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&' + a.q); pg.wait_for_function('window.__game'); pg.wait_for_timeout(400)
    def hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id)
        if not xy: raise SystemExit('no hit ' + id + ' ' + str(pg.evaluate('__game.hits.map(h=>h.id)')))
        pg.mouse.click(xy[0], xy[1])
    hit('hero:' + a.hero); pg.wait_for_timeout(300); hit('start'); pg.wait_for_timeout(2200)
    n = 0
    for st in [x for x in a.steps.split('|') if x]:
        k, v = st.split(':', 1)
        if k == 'hit': hit(v)
        elif k == 'wait': pg.wait_for_timeout(int(v))
        elif k == 'js': pg.evaluate(v)
        elif k == 'print': print(pg.evaluate(v))
        elif k == 'plot': pg.evaluate('(i)=>__game.focusPlot(i)', int(v)); pg.wait_for_timeout(60); xy = pg.evaluate('(i)=>__game.plotCss(i)', int(v)); pg.mouse.click(xy[0], xy[1])
        elif k == 'shot': pg.screenshot(path=a.out.replace('.png', '-' + v + '.png')); n += 1
    pg.screenshot(path=a.out); print('errors', errs); b.close()
