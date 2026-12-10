"""Motion capture (r12): records a real headless playthrough as video and cuts signature moments into gifs.
python3 tests/motion_capture.py --hero girl --out screenshots-review/r12-motion/TAG"""
import sys, os, time, json, argparse, subprocess, glob
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('--hero', default='girl'); ap.add_argument('--size', default='393x852'); ap.add_argument('--out', required=True); ap.add_argument('--only', default='')
a = ap.parse_args(); w, h = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True)
segs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, record_video_dir=a.out, record_video_size={'width': w, 'height': h})
    pg = ctx.new_page(); t0 = time.time(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&hour=11'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(500)
    def hit(id, must=True):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id)
        if not xy:
            if must: raise AssertionError('no hit ' + id + ' ' + str(pg.evaluate('__game.hits.map(h=>h.id)')))
            return False
        pg.mouse.click(xy[0], xy[1]); return True
    def plot(i):
        pg.wait_for_function('!__game.cine.zooming', timeout=20000); pg.evaluate('(i)=>__game.focusPlot(i)', i); pg.wait_for_timeout(60)
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    def until(js, ms=30000): pg.wait_for_function(js, timeout=ms, polling=30)
    FREE = "(()=>{const h=__game.hero;return h.queue.length===0&&h.state!=='toTask'&&h.state!=='work'})()"
    wt = pg.wait_for_timeout
    class seg:
        def __init__(s, n): s.n = n
        def __enter__(s): s.a = time.time() - t0
        def __exit__(s, *x): segs.append((s.n, s.a, time.time() - t0))
    with seg('01-select-enter'):
        wt(800); hit('hero:' + a.hero); wt(700); hit('start'); wt(2600)
    if pg.evaluate('!!__game.panel'): hit('close'); wt(400)
    pg.evaluate('__game.camY=__game.L.camDefault')
    with seg('02-first-plant'):
        plot(7); wt(700); hit('seed:tomato'); until('!__game.pa[7].hideCrop'); wt(900)
    for i, c in [(3, 'carrot'), (4, 'strawberry'), (5, 'cabbage'), (6, 'carrot'), (8, 'tomato')]:
        plot(i); wt(420); hit('seed:' + c); wt(250)
    until('__game.pa.every(p=>!p.hideCrop)'); wt(600)
    with seg('03-water'):
        hit('btn:water'); wt(300); until(FREE); wt(1200)
    pg.evaluate('__game.debugFF(2400e3, true)'); wt(1500); pg.evaluate('__game.camY=__game.L.camDefault'); wt(200)
    with seg('04-harvest-closeup'):
        plot(7); wt(300); pg.wait_for_function('!__game.cine.active', timeout=15000); wt(1200)
    with seg('05-harvest-rest'):
        for i in (3, 4, 5, 6, 8): plot(i); wt(180)
        until('__game.pa.every(p=>!p.harv)'); pg.wait_for_function('!__game.cine.active', timeout=20000); wt(1000)
    with seg('06-sell'):
        hit('btn:pot'); wt(500); hit('stove:pantry'); wt(700); hit('sellall:strawberry'); wt(1600); hit('close'); wt(2600)
    pg.evaluate('''()=>{const s=__game.state;s.orders.list=[{id:99,cropId:'tomato',qty:2,payout:40,who:'邮局阿姨',note:'招待客人'},{id:98,cropId:'cabbage',qty:3,payout:120,who:'船上的叔叔',note:'船上带点新鲜的'}];}''')
    with seg('07-order'):
        hit('board'); wt(900); hit('order:99', False); wt(2200)
        if pg.evaluate('!!__game.panel'): hit('close'); wt(500)
    with seg('08-fishing'):
        hit('btn:fish'); wt(2000); hit('fish:action'); wt(2200)
        pg.evaluate('__game.fish.phase="waiting"; __game.fish.t=__game.fish.biteAt'); wt(700)
        hit('fish:action'); wt(3000); hit('fish:card', False); wt(700)
    with seg('09-fish-miss'):
        pg.wait_for_function('!!__game.hitCss("fish:action")', timeout=8000); hit('fish:action'); wt(1600); pg.evaluate('__game.fish.t=__game.fish.biteAt'); wt(2600)
    hit('fish:exit'); wt(2200)
    pg.evaluate('''()=>{const s=__game.state;Object.assign(s.inventory,{tomato:4,carrot:3,cabbage:2,sardine:3,mackerel:2,snapper:1});}''')
    with seg('10-cooking'):
        hit('btn:pot'); wt(800); hit('recipe:harbor_soup'); wt(1300)
        for k in range(3): hit('cook:step'); wt(1500)
        wt(800); hit('cook:done'); wt(1500); hit('close'); wt(600)
    pg.evaluate('__game.state.coins += 900')
    with seg('11-decor'):
        hit('btn:shop'); wt(900); hit('decor:lantern'); wt(700); hit('decor:flower_pot'); wt(700); hit('close'); wt(1800)
    with seg('12-day-cycle'):
        for hr in (6.3, 9, 12, 15, 17.9, 19.5, 22): pg.evaluate(f'__game.setHour({hr})'); wt(900)
    with seg('13-rain-snow'):
        pg.evaluate('__game.setWeather("rain"); __game.setHour(13)'); wt(2600); pg.evaluate('__game.setWeather("snow")'); wt(2600); pg.evaluate('__game.setWeather("clear")'); wt(600)
    with seg('14-cat'):
        pg.evaluate('__game.setHour(11)'); xy = pg.evaluate('__game.hitCss("cat")'); 
        if xy: pg.mouse.click(xy[0], xy[1])
        wt(4000)
    vid = pg.video.path(); ctx.close(); b.close()
print('errors', errs)
json.dump(segs, open(os.path.join(a.out, 'segments.json'), 'w'), indent=1)
for n, s, e in segs:
    if a.only and a.only not in n: continue
    out = os.path.join(a.out, n + '.gif')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', f'{max(0, s - 0.1):.2f}', '-t', f'{e - s + 0.2:.2f}', '-i', vid, '-vf', 'fps=15,scale=300:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer', out])
os.replace(vid, os.path.join(a.out, 'full.webm')); print('segments', [(n, round(e - s, 1)) for n, s, e in segs])
