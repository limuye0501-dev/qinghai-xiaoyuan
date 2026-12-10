"""Phase-1 order board capture. Writes screenshots-review/r6-orders/.
Run: python3 -m http.server 8765 & ; python3 tests/clip_orders.py
"""
import os, shutil
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'screenshots-review', 'r6-orders')
REV = os.path.join(ROOT, 'review-tmp')
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); os.makedirs(REV, exist_ok=True)
FPS = 24; DT = 1/FPS; errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1&hero=girl&hour=12')
    pg.wait_for_function('window.__game')
    def tick(n=1):
        for _ in range(n): pg.evaluate('(dt)=>__game.tick(dt)', DT)
    def still(name): pg.screenshot(path=os.path.join(OUT, name + '.png'))
    def click_hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id); assert xy, ('no hit', id, errs); pg.mouse.click(xy[0], xy[1])
    def click_plot(i):
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    def run_until(js, maxs=20):
        n = 0
        while not pg.evaluate(js) and n < maxs * FPS: tick(1); n += 1
        assert pg.evaluate(js), ('timeout', js, errs)
    # ?hero=girl skips the character select; just settle the first-launch breath + cat greet
    tick(int(6.0 * FPS))
    # force a known tomato order (and maybe a carrot) so the capture is deterministic
    pg.evaluate('''()=>{
      const s=__game.state, O=s.orders;
      O.list=[{id:1,cropId:'tomato',qty:3,payout:60,who:'邻居奶奶',note:'给孙子做汤'},
              {id:2,cropId:'carrot',qty:2,payout:40,who:'小海',note:'晚饭差一样'}];
      O.nextId=3; O.dayKey='capture';
    }''')
    still('01-board-in-scene')
    # grow & harvest tomato (first crop is quick, but we FF anyway)
    click_plot(7); tick(10); click_hit('seed:tomato'); run_until('!__game.pa[7].hideCrop')
    click_hit('btn:water'); run_until("__game.hero.state==='home'")
    pg.evaluate('__game.debugFF(60e3, true)'); tick(int(1.2 * FPS))
    click_plot(7); run_until('!__game.cine.active', 18); tick(int(1.5 * FPS))
    assert pg.evaluate("__game.state.inventory.tomato===3")
    still('02-after-harvest-board-badge')
    click_hit('board'); tick(int(0.55 * FPS)); still('03-orders-sheet')
    # deliver tomato
    click_hit('order:1'); tick(int(0.35 * FPS)); still('04-deliver-produce-to-board')
    tick(int(0.55 * FPS)); still('05-deliver-thanks-coins')
    tick(int(1.4 * FPS)); still('06-after-deliver')
    # night check
    pg.evaluate('()=>{__game.setHour(22.5); for(let k=0;k<12;k++)__game.tick(1/24)}')
    still('07-night-with-board')
    # day still for triangle check (empty field mid)
    pg.evaluate('()=>{__game.setHour(12); for(let k=0;k<8;k++)__game.tick(1/24); __game.closePanel && __game.panel && __game.closePanel()}')
    tick(int(0.8 * FPS)); still('08-day-no-stray-triangle')
    print('orders', pg.evaluate('JSON.stringify({list:__game.state.orders.list,coins:__game.state.coins,inv:__game.state.inventory,happy:__game.boardHappy})'))
    print('errors', errs); b.close()
# contact strip
names = ['01-board-in-scene','03-orders-sheet','04-deliver-produce-to-board','05-deliver-thanks-coins','07-night-with-board']
ims = [Image.open(os.path.join(OUT, n + '.png')).convert('RGB').resize((344, 746)) for n in names]
W = Image.new('RGB', (344 * len(ims), 746))
for i, im in enumerate(ims): W.paste(im, (344 * i, 0))
W.save(os.path.join(REV, 'r6-orders-strip.png'))
print('wrote', OUT)
