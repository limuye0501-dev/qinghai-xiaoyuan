"""Round-4 capture (deterministic, ?manual=1): first-launch greet, ambient life, the harvest close-up, day-cycle stills,
the selling moment and the welcome-back pan. Outputs screenshots-review/r4-<hero>/ (frames go to r4-<hero>/frames, rebuilt each run).
Run: python3 -m http.server 8765 & ; python3 tests/clip_r4.py [girl|boy]"""
import sys, os, shutil
from playwright.sync_api import sync_playwright
from PIL import Image
HERO = sys.argv[1] if len(sys.argv) > 1 else 'girl'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'screenshots-review', 'r4-' + HERO)
FR = os.path.join(ROOT, 'frames'); shutil.rmtree(FR, ignore_errors=True); os.makedirs(FR)
FPS = 24; DT = 1 / FPS
seq = {'life': [], 'sell': [], 'ret': []}; errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1&hour=15.5'); pg.wait_for_function('window.__game')
    def tick(n=1, cap=None):
        for k in range(n):
            pg.evaluate('(dt)=>__game.tick(dt)', DT)
            if cap is not None:
                f = os.path.join(FR, '%s-%04d.png' % (cap, len(seq[cap]))); pg.screenshot(path=f); seq[cap].append(f)
    def still(name): pg.screenshot(path=os.path.join(ROOT, name + '.png'))
    def click_hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id); pg.mouse.click(xy[0], xy[1])
    def click_plot(i):
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    def run_until(js, maxs=15, cap=None):
        n = 0
        while not pg.evaluate(js) and n < maxs * FPS: tick(1, cap); n += 1
    tick(3); click_hit('hero:' + HERO); tick(8); click_hit('start')
    tick(int(5.2 * FPS), 'life')                                                  # the garden breathes, the cat trots over and says hello, then the first hint
    click_plot(7); tick(10); click_hit('seed:tomato'); run_until('!__game.pa[7].hideCrop', 8)
    click_plot(7); run_until("__game.hero.state==='home'", 12)
    for i, c in [(6, 'carrot'), (8, 'cabbage'), (4, 'strawberry')]: click_plot(i); tick(10); click_hit('seed:' + c); tick(4)
    run_until('__game.pa.every(p=>!p.hideCrop)', 15); click_hit('btn:water'); run_until("__game.hero.state==='home'", 20)
    pg.evaluate('__game.debugFF(50e3, true)'); tick(int(1.5 * FPS))              # the quick first tomato is ripe, the others mid-growth
    pg.evaluate('__game.gust.trigger()'); tick(int(3.0 * FPS), 'life')            # idle: butterflies, a gust through the crops, the bird at the well
    click_plot(7); tick(1, 'life')
    n = 0; popped = False; held = False
    while n < 14 * FPS:
        tick(1, 'life'); n += 1
        s = pg.evaluate("(()=>{const c=__game.cine,h=__game.pa[7].harv;return {act:c.active,pop:!!(h&&h.popped),p:c.p,st:c.state,look:!!(__game.heroAct&&__game.heroAct.t>1.0&&__game.heroAct.t<1.1)}})()")
        if s['pop'] and not popped: popped = True; still('02b-closeup-pop')
        if s['st'] == 'hold' and not held: held = True; still('02a-closeup-hold')
        if s['look']: still('02c-closeup-look-at-fruit')
        if popped and not s['act']: break
    tick(int(3.2 * FPS), 'life'); still('03-after-closeup-cat-glance')
    for h, name in [(6.3, '04-dawn'), (12, '05-day'), (17.9, '06-golden-hour'), (22.5, '07-night')]:
        pg.evaluate('(h)=>__game.setHour(h)', h); tick(int(1.2 * FPS)); still(name)
    pg.evaluate('__game.setHour(15.5)')
    click_hit('btn:pot'); tick(int(0.5 * FPS))
    click_hit('sellall:tomato'); tick(int(1.8 * FPS), 'sell')
    for k, name in [(7, '08a-sell-produce-hops-to-basket'), (17, '08b-sell-coins-arc-to-counter'), (26, '08c-sell-counter-rolls')]: shutil.copy(seq['sell'][k], os.path.join(ROOT, name + '.png'))
    click_hit('close'); tick(int(0.9 * FPS), 'sell'); still('08d-sell-summary'); tick(int(1.5 * FPS), 'sell')
    run_until("!__game.toastObj", 6)
    pg.evaluate('__game.camY=__game.L.camMax'); tick(int(0.6 * FPS), 'ret'); still('09a-return-before')
    pg.evaluate('__game.simulateReturn(600e3)'); tick(int(3.4 * FPS), 'ret'); still('09c-return-welcome')
    print('errors', errs); b.close()
def mp4(name, frames):
    lst = os.path.join(FR, name + '.txt')
    with open(lst, 'w') as f:
        for fr in frames: f.write("file '%s'\nduration %f\n" % (os.path.abspath(fr), DT))
    os.system('ffmpeg -y -loglevel error -f concat -safe 0 -i %s -r %d -c:v libx264 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" %s' % (lst, FPS, os.path.join(ROOT, name + '.mp4')))
mp4('closeup-and-life', seq['life']); mp4('sell-and-return', seq['sell'] + seq['ret'])
r = seq['ret']; shutil.copy(r[min(len(r) - 1, int(0.6 * FPS) + int(0.9 * FPS))], os.path.join(ROOT, '09b-return-panning.png'))
def strip(name, frames, idx, box=(0, 0, 860, 1864)):
    sel = [Image.open(frames[min(i, len(frames) - 1)]).convert('RGB').crop(box).resize((430, 932)) for i in idx]
    sh = Image.new('RGB', (430 * len(sel), 932), 'white')
    for k, im in enumerate(sel): sh.paste(im, (430 * k, 0))
    sh.save(os.path.join(ROOT, name + '.png'))
strip('strip-return-pan', r, [int(0.5 * FPS), int(1.0 * FPS), int(1.5 * FPS), int(2.0 * FPS), len(r) - 1])
strip('strip-sell', seq['sell'], [4, 9, 14, 19, 26, 34])
strip('strip-first-launch', seq['life'], [6, 30, 55, 80, 105, 124])
print({k: len(v) for k, v in seq.items()})
