"""Consumer-audit playthrough (r11). Plays the whole loop like a first-time player at phone sizes and screenshots
every screen / sheet / toast. Each shot also runs a text-layout check (overlapping labels, clipped labels, labels
under the Dynamic Island) using the canvas text log (globalThis.__textLog, see draw.js).

  python3 -m http.server 8765 &   python3 tests/audit_play.py [--sizes 393x852,375x667] [--heroes girl,boy] [--out DIR]
Exit code 1 if any page error or P0 text overlap is found.
"""
import sys, os, json, argparse
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--sizes', default='393x852,375x667')
ap.add_argument('--heroes', default='girl,boy')
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'screenshots-review', 'r11-audit'))
ap.add_argument('--base', default='http://localhost:8765/index.html')
args = ap.parse_args()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS


report = {'shots': [], 'errors': []}

def run(size, hero):
    w, h = map(int, size.split('x'))
    tag = f'{size}-{hero}'
    d = os.path.join(args.out, tag); os.makedirs(d, exist_ok=True)
    n = [0]
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2)
        pg = ctx.new_page()
        pg.add_init_script('globalThis.__textLog = [];')
        errs = []
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.goto(args.base + '?fresh=1&hour=11'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(700)
        def shot(name):
            n[0] += 1; fn = f'{n[0]:02d}-{name}.png'
            pg.wait_for_timeout(16)
            lay = pg.evaluate(OVERLAP_JS)
            toasts = pg.evaluate('(()=>{const T=__game.toastObj;return T&&T.a.v>0.05?T.text||"[summary]":null})()')
            pg.screenshot(path=os.path.join(d, fn))
            report['shots'].append({'run': tag, 'file': f'{tag}/{fn}', 'toast': toasts, **{k: lay[k] for k in ('overlaps', 'clipped', 'island')}})
        def drag_sheet(dy):                                   # a real finger drag on the sheet body (tests sheet scrolling)
            x = w / 2; y0 = h * 0.82 if dy < 0 else h * 0.55
            pg.mouse.move(x, y0); pg.mouse.down()
            for k in range(1, 9): pg.mouse.move(x, y0 + dy * k / 8); pg.wait_for_timeout(16)
            pg.mouse.up(); pg.wait_for_timeout(350)
        def hit(id, must=True):
            xy = pg.evaluate('(id)=>__game.hitCss(id)', id)
            for dy in ([-h * 0.28] * 6 + [h * 0.28] * 8) if not xy and pg.evaluate('!!(__game.panel&&__game.panel.scrollMax>0)') else []:
                drag_sheet(dy); xy = pg.evaluate('(id)=>__game.hitCss(id)', id)
                if xy: break
            if not xy:
                if must: raise AssertionError(f'[{tag}] no hit {id}; have ' + str(pg.evaluate('__game.hits.map(h=>h.id)')))
                return False
            pg.mouse.click(xy[0], xy[1]); return True
        def plot(i):
            pg.wait_for_function('!__game.cine.zooming', timeout=20000)
            pg.evaluate('(i)=>__game.focusPlot(i)', i); pg.wait_for_timeout(60)
            xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
        def until(js, ms=30000): pg.wait_for_function(js, timeout=ms, polling=30)
        FREE = "(()=>{const h=__game.hero;return h.queue.length===0&&h.state!=='toTask'&&h.state!=='work'})()"
        wt = pg.wait_for_timeout

        shot('select')
        hit('hero:' + hero); wt(450); shot('select-picked')
        hit('start'); wt(400); shot('enter-garden-fade'); wt(1500); shot('garden-first')
        wt(2500); shot('garden-first-hint-later')
        pg.evaluate('__game.camY=__game.L.camDefault')
        plot(7); wt(550); shot('seed-sheet')
        hit('seed:tomato'); wt(400); shot('hero-walks')
        until('!__game.pa[7].hideCrop'); wt(250); shot('planted')
        for i, c in [(3, 'carrot'), (4, 'strawberry'), (5, 'cabbage'), (6, 'carrot'), (8, 'tomato')]:
            plot(i); wt(420); hit('seed:' + c); wt(250)
        until('__game.pa.every(p=>!p.hideCrop)'); wt(1500); shot('all-planted-thirsty')
        hit('btn:water'); wt(500); shot('watering'); until(FREE); wt(1300); shot('watered')
        plot(7); wt(450); shot('info-bubble'); pg.mouse.click(w / 2, 130); wt(300)
        pg.evaluate('__game.debugFF(2400e3, true)'); wt(1000); shot('ripe-all')
        pg.evaluate('__game.camY=__game.L.camDefault'); wt(100)
        plot(7); wt(500); shot('closeup-in'); wt(500); shot('closeup-pop')
        pg.wait_for_function('!__game.cine.active', timeout=15000); wt(700); shot('after-first-harvest')
        for i in (3, 4, 5, 6, 8):
            plot(i); wt(160)
        until('__game.pa.every(p=>!p.harv)'); pg.wait_for_function('!__game.cine.active', timeout=20000); wt(1200); shot('after-all-harvest')
        hit('btn:pot'); wt(500); shot('stove-sheet')
        hit('stove:pantry'); wt(500); shot('pantry')
        hit('sellall:strawberry'); wt(250); shot('sell-coins-flying'); wt(1200); shot('pantry-after-sell')
        hit('close'); wt(500); shot('sell-summary-toast'); wt(3500)
        pg.evaluate('''()=>{const s=__game.state;s.orders.list=[{id:99,cropId:'tomato',qty:2,payout:40,who:'邮局阿姨',note:'招待客人'},{id:98,cropId:'cabbage',qty:3,payout:120,who:'船上的叔叔',note:'船上带点新鲜的'},{id:97,cropId:'harbor_soup',kind:'dish',qty:1,payout:70,who:'花店妹妹',note:'晚上请朋友吃饭'}];}''')
        hit('board'); wt(500); shot('orders-sheet')
        hit('order:99', False); wt(400); shot('order-delivering'); wt(1200); shot('order-delivered')
        if pg.evaluate('!!__game.panel'): hit('close'); wt(500)
        # fishing
        hit('btn:fish'); wt(500); shot('fish-walk'); wt(2500); shot('fish-pier-ready')
        hit('fish:action'); wt(300); shot('fish-casting'); wt(700); shot('fish-waiting')
        hit('fish:action'); wt(200); shot('fish-tap-too-early')
        pg.evaluate('__game.fish.phase="waiting"; __game.fish.t=__game.fish.biteAt'); wt(200); shot('fish-bite')
        hit('fish:action'); wt(500); shot('fish-reeling'); wt(600); shot('fish-catch'); wt(900); shot('fish-catch-late')
        shot('fish-card'); pg.wait_for_function('!__game.cine.active', timeout=15000); wt(300)
        hit('fish:card', False); wt(600)
        pg.wait_for_function('!!__game.hitCss("fish:action")', timeout=8000)
        hit('fish:action'); wt(900); pg.evaluate('__game.fish.t=__game.fish.biteAt'); wt(200 + 1300); shot('fish-miss-toast')
        pg.evaluate('__game.setWeather("snow")'); wt(1500); shot('fish-snow')
        pg.evaluate('__game.setHour(21.5)'); wt(400); shot('fish-snow-night')
        pg.evaluate('__game.setWeather("clear"); __game.setHour(11)'); wt(600)
        hit('fish:exit'); wt(400); shot('fish-exit'); wt(2500); shot('back-yard')
        # cooking
        pg.evaluate('''()=>{const s=__game.state;Object.assign(s.inventory,{tomato:4,carrot:3,cabbage:2,sardine:3,mackerel:2,snapper:1});}''')
        hit('btn:pot'); wt(500); shot('stove-recipes')
        hit('recipe:harbor_soup'); wt(300); shot('cook-chop'); wt(700)
        hit('cook:step'); wt(300); shot('cook-stir'); wt(900)
        hit('cook:step'); wt(300); shot('cook-plate'); wt(800)
        hit('cook:step'); wt(400); shot('cook-done'); wt(800)
        hit('cook:done'); wt(600); shot('cook-into-pantry'); hit('close'); wt(500)
        # shop / decor
        pg.evaluate('__game.state.coins += 900')
        hit('btn:shop'); wt(550); shot('shop')
        hit('decor:lantern'); wt(250); shot('decor-buy-pop'); hit('decor:flower_pot'); wt(250); hit('decor:path_stones'); wt(250)
        hit('decor:stool'); wt(250); hit('decor:cat_bed'); wt(250); hit('decor:fence'); wt(250); hit('decor:well_flowers'); wt(250); hit('decor:bunting', False); wt(400); shot('shop-owned')
        hit('close'); wt(800); shot('decor-day')
        hit('btn:book'); wt(500); shot('book'); hit('close'); wt(400)
        hit('btn:settings'); wt(500); shot('settings'); hit('close'); wt(400)
        # absence
        plot(7); wt(400)
        if pg.evaluate('__game.panel&&__game.panel.type==="seed"'): hit('seed:carrot'); wt(200)
        until('__game.pa.every(p=>!p.hideCrop)'); hit('btn:water', False); until(FREE); wt(800)
        pg.evaluate('__game.simulateReturn(3*3600e3)'); wt(500); shot('return-pan'); wt(1800); shot('return-welcome')
        wt(3000)
        # unlock + iap
        plot(1); wt(500); shot('unlock-dialog'); hit('dlg:no', False); wt(400)
        if pg.evaluate('!!__game.panel'): hit('close', False); wt(300)
        # times & weather
        for hr, nm in ((6.3, 'dawn'), (17.9, 'golden'), (22, 'night')):
            pg.evaluate(f'__game.setHour({hr})'); wt(500); shot(nm)
        pg.evaluate('__game.setWeather("rain"); __game.setHour(14)'); wt(1300); shot('rain-day'); wt(2600); shot('rain-day-later')
        pg.evaluate('__game.setHour(22)'); wt(500); shot('rain-night')
        pg.evaluate('__game.setWeather("snow"); __game.setHour(13)'); wt(1300); shot('snow-day')
        pg.evaluate('__game.setHour(21)'); wt(500); shot('snow-night')
        hit('board'); wt(500); shot('orders-snow-night'); hit('close'); wt(400)
        pg.evaluate('__game.setWeather("clear"); __game.setHour(22)'); wt(1200); shot('clear-night-cat')
        pg.evaluate('__game.setHour(11)'); wt(4000); shot('cat-wander')
        report['errors'] += [f'[{tag}] ' + e for e in errs]
        b.close()

for s in args.sizes.split(','):
    for hro in args.heroes.split(','):
        try: run(s, hro)
        except Exception as e:
            report['errors'].append(f'[{s}-{hro}] EXC {e}')
            print('EXC', s, hro, e)
os.makedirs(args.out, exist_ok=True)
json.dump(report, open(os.path.join(args.out, 'layout-report.json'), 'w'), ensure_ascii=False, indent=1)
bad = [x for x in report['shots'] if x['overlaps'] or x['clipped'] or x['island']]
print('shots', len(report['shots']), 'with layout issues', len(bad), 'errors', len(report['errors']))
for x in bad: print(' ', x['file'], 'OV', x['overlaps'][:3], 'CLIP', x['clipped'][:2], 'ISL', x['island'][:2])
for e in report['errors'][:20]: print(' ERR', e)
sys.exit(1 if report['errors'] or any(x['overlaps'] for x in report['shots']) else 0)
