"""Quick pier-only check (r11b): both heroes, fishing phases + night/rain, with the text-overlap check.  python3 tests/pier_shots.py [--size 393x852] [--out DIR]"""
import sys, os, argparse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
ap = argparse.ArgumentParser(); ap.add_argument('--size', default='393x852'); ap.add_argument('--out', default='screenshots-review/r11b-pier'); ap.add_argument('--heroes', default='girl,boy'); a = ap.parse_args()
w, h = map(int, a.size.split('x')); bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for hero in a.heroes.split(','):
        d = os.path.join(a.out, f'{a.size}-{hero}'); os.makedirs(d, exist_ok=True)
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page(); pg.add_init_script('globalThis.__textLog = [];')
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1&hour=12'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        def hit(id):
            xy = pg.evaluate('(id)=>__game.hitCss(id)', id); assert xy, 'no hit ' + id; pg.mouse.click(xy[0], xy[1])
        wt = pg.wait_for_timeout; n = [0]
        def shot(nm):
            n[0] += 1; r = pg.evaluate(OVERLAP_JS); pg.screenshot(path=os.path.join(d, f'{n[0]:02d}-{nm}.png'))
            if r['overlaps'] or r['clipped'] or r['island']: bad.append((hero, nm, r))
        hit('hero:' + hero); wt(450); hit('start') if pg.evaluate('!!__game.hitCss("start")') else None; wt(1200)
        pg.evaluate('__game.state.tutorial.boardSeen=true'); 
        if pg.evaluate('!!__game.panel'): hit('close'); wt(400)
        hit('btn:fish'); wt(2200); shot('pier-ready')
        hit('fish:action'); wt(150); shot('casting'); wt(900); shot('waiting')
        pg.evaluate('__game.fish.phase="waiting"; __game.fish.t=__game.fish.biteAt'); wt(250); shot('bite')
        hit('fish:action'); wt(450); shot('reeling'); wt(700); shot('catch'); wt(2600); shot('after-catch')
        pg.evaluate('__game.setHour(21.5)'); wt(500); shot('night-waiting')
        pg.evaluate('__game.setWeather("rain"); __game.setHour(14)'); wt(1200); shot('rain-ready')
        print(hero, 'errors', errs)
    b.close()
print('issues', bad); sys.exit(1 if bad else 0)
