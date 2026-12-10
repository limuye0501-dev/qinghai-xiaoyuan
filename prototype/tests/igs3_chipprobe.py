"""IGS-3l: the board's '+N' chip is fully readable (day / night / snow, every size + hero). python3 tests/igs3_chipprobe.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
from PIL import Image
out = sys.argv[1]; os.makedirs(out, exist_ok=True); errs_all = []; tiles = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (393, 852, 'boy'), (375, 667, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("""()=>{const s=__game.state; s.orders.list=[{id:1,cropId:'tomato',qty:3,payout:60,who:'邻居奶奶',note:'x'},{id:2,cropId:'eggplant',qty:2,payout:80,who:'阿福',note:'y'},{id:3,cropId:'carrot',qty:2,payout:50,who:'邮局阿姨',note:'z'}]; s.inventory.tomato=5; __game.toastObj=null; __game.toastQ=[];}""")
        for tag, js in [('day', "__game.setWeather('clear'); __game.setHour(11)"), ('night', "__game.setHour(21.5)"), ('snow', "__game.setHour(11); __game.setWeather('snow')")]:
            ev(js); wt(900); f = f'{out}/{hero}-{w}x{h}-{tag}.png'; pg.screenshot(path=f)
            bb = ev("(()=>{const B=__game.L.board,k=__game.L.scale||1;return [B.x,B.y,B.w,B.h]})()")
            im = Image.open(f); W = im.width; sc = W / ev('__game.L.W')
            x, y, bw, bh = [v * sc for v in bb]
            tiles.append(im.crop((int(x - bw * 0.7), int(y - bh * 0.75), int(x + bw * 0.75), int(y + bh * 0.65))))
        errs_all += errs
S = Image.new('RGB', (len(tiles) * 160, 200), 'white')
for i, t in enumerate(tiles): t = t.resize((160, int(t.height * 160 / t.width))); S.paste(t, (i * 160, 0))
S.save(f'{out}/chip-sheet.png'); print('errs', errs_all); sys.exit(1 if errs_all else 0)
