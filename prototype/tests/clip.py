"""Deterministic plant-to-harvest capture: steps the game with fixed dt (?manual=1) and screenshots each frame.
Outputs screenshots-review/clip/*.png, plant-to-harvest.gif (+ .mp4 if ffmpeg) and key-beat stills.
Run: python3 -m http.server 8765 & ; python3 tests/clip.py [boy|girl]"""
import sys, os, shutil
from playwright.sync_api import sync_playwright
from PIL import Image
HERO = sys.argv[1] if len(sys.argv) > 1 else 'girl'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'screenshots-review')
CLIP = os.path.join(ROOT, 'clip'); shutil.rmtree(CLIP, ignore_errors=True); os.makedirs(CLIP)
FPS = 24; DT = 1 / FPS
frames = []; marks = {}
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1'); pg.wait_for_function('window.__game')
    def tick(n=1, cap=False, tag=None):
        for k in range(n):
            pg.evaluate('(dt)=>__game.tick(dt)', DT)
            if cap:
                f = os.path.join(CLIP, '%04d.png' % len(frames)); pg.screenshot(path=f); frames.append(f)
                if tag and k == 0: marks[tag] = len(frames) - 1
    def click_hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id); pg.mouse.click(xy[0], xy[1])
    def click_plot(i):
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    tick(3); click_hit('hero:' + HERO); tick(6); click_hit('start'); tick(60)
    ht_done = lambda s: s['ht'] < 0
    def cap_until(js, tag=None, maxs=12, after=0):
        """capture one frame per tick until js is true (marks the first true frame as tag), then `after` seconds more"""
        n = 0
        while not pg.evaluate(js) and n < maxs * FPS: tick(1, True); n += 1
        if tag: marks[tag] = len(frames)
        tick(max(1, int(after * FPS)), True)
    def run_until(js, maxs=12):
        n = 0
        while not pg.evaluate(js) and n < maxs * FPS: tick(1); n += 1
    click_plot(7); tick(12); click_hit('seed:tomato'); marks['walk'] = len(frames)
    cap_until('__game.pa[7].sow && __game.pa[7].sow.t>=0', 'sow')                  # hero walks from the path to the plot along the ridge
    cap_until('!__game.pa[7].hideCrop', None, 6, 0.7)                                   # dig, seeds, pat, sprout
    click_hit('btn:water'); cap_until("__game.heroAct&&__game.heroAct.kind==='water'", 'water', 8); cap_until("__game.heroAct&&__game.heroAct.kind==='water'&&__game.heroAct.t>0.8", None, 6, 0.3)
    run_until("__game.hero.state==='home'")
    pg.evaluate('__game.debugFF(90e3, true)'); tick(int(1.2 * FPS), True, 'growth')
    pg.evaluate('__game.debugFF(1200e3, true)'); tick(int(1.6 * FPS), True, 'ripe')
    click_plot(7); tick(2); marks['harvestwalk'] = len(frames)
    n = 0
    while n < 20 * FPS:                                   # the whole close-up: zoom in while the hero walks over, pull, pop (slow-mo), look at the fruit, ease out
        tick(1, True); n += 1
        s = pg.evaluate("(()=>{const c=__game.cine,h=__game.pa[7].harv;return {st:c.state,p:c.p,act:c.active,pop:!!(h&&h.popped),ht:h?h.t:-1,hs:__game.hero.state}})()")
        f = len(frames) - 1
        if s['ht'] >= 0 and 'harvest' not in marks: marks['harvest'] = f
        if s['p'] >= 0.62 and s['st'] in ('in', 'hold') and 'zin' not in marks: marks['zin'] = f
        if s['pop'] and 'pop' not in marks: marks['pop'] = f
        if s['st'] == 'out' and s['p'] <= 0.5 and 'zout' not in marks: marks['zout'] = f
        if 'pop' in marks and not s['act'] and s['hs'] != 'work' and ht_done(s): break
    tick(int(0.8 * FPS), True)
    print('errors', errs)
    b.close()
ims = [Image.open(f).convert('RGB') for f in frames]
box = (0, 560, 860, 1760); sm = [im.crop(box).resize((344, 480), Image.LANCZOS) for im in ims[::2]]       # field + hero, 12 fps: small GIF
sm[0].save(os.path.join(ROOT, 'plant-to-harvest.gif'), save_all=True, append_images=sm[1:], duration=int(2000 / FPS), loop=0, optimize=True)
os.system('ffmpeg -y -loglevel error -framerate %d -i %s/%%04d.png -c:v libx264 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" %s/plant-to-harvest.mp4' % (FPS, CLIP, ROOT))
print(marks, len(frames))
# contact sheets for each beat: 3x2 grid of crops around plot 7 + the hero
def strip(tag, start, n, step, box=(0, 800, 860, 1600)):
    sel = [ims[min(start + k * step, len(ims) - 1)].crop(box) for k in range(n)]
    w, h = sel[0].size; cols = 3; rows = (n + cols - 1) // cols; sheet = Image.new('RGB', (w * cols, h * rows), 'white')
    for k, im in enumerate(sel): sheet.paste(im, ((k % cols) * w, (k // cols) * h))
    sheet.save(os.path.join(ROOT, 'strip-%s.png' % tag)); print('strip', tag)
strip('walk', marks['walk'], 6, 7, (0, 560, 860, 1760)); strip('harvestwalk', marks['harvestwalk'], 6, 6, (0, 560, 860, 1760)); strip('sow', marks['sow'], 6, 5); strip('water', marks['water'], 6, 4); strip('growth', marks['growth'], 6, 3); strip('harvest', marks['harvest'], 6, 4); strip('closeup', marks['zin'], 6, 7, (0, 0, 860, 1864))

# full-resolution stills of the key beats (frame offsets are at 24 fps)
for name, tag, off in [('walk-to-plot', 'walk', 14), ('walk-to-pick', 'harvestwalk', 14), ('sow-dig-trowel', 'sow', 6), ('sow-seeds-arc', 'sow', 12), ('sow-pat', 'sow', 17), ('sow-sprout', 'sow', 23), ('water-pour', 'water', 9),
                       ('growth-pop', 'growth', 6), ('ripe-glow', 'ripe', 18), ('harvest-anticipate', 'harvest', 5), ('harvest-pull', 'harvest', 8), ('harvest-pop', 'harvest', 10), ('harvest-fly', 'harvest', 14)]:
    shutil.copy(frames[min(marks[tag] + off, len(frames) - 1)], os.path.join(ROOT, 'beat-%s.png' % name))

for name, tag, off in [('closeup-zoom-in', 'zin', 0), ('closeup-pop', 'pop', 3), ('closeup-zoom-out', 'zout', 0)]:
    shutil.copy(frames[min(marks[tag] + off, len(frames) - 1)], os.path.join(ROOT, 'beat-%s.png' % name))
