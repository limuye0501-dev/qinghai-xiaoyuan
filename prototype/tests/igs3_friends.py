"""IGS-3c proof stills: orders sheet with friendship hearts + a fish order, the new-heart note, the 3rd-heart yard gift. python3 tests/igs3_friends.py OUTDIR"""
import sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
out = sys.argv[1]; os.makedirs(out, exist_ok=True); bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page(); pg.add_init_script('globalThis.__textLog = [];')
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
            return bool(xy)
        def shot(nm):
            r = ev(OVERLAP_JS); pg.screenshot(path=os.path.join(out, f'{nm}-{w}x{h}.png'))
            if r['overlaps'] or r['clipped'] or r['island']: bad.append((nm, w, r))
        hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("""(()=>{const s=__game.state; __game.toastObj=null; __game.toastQ=[]; s.life.friends={'阿福':4,'邻居奶奶':1,'船上的叔叔':8};
          s.orders.list=[{id:901,cropId:'tomato',qty:1,payout:20,who:'阿福',note:'小饭馆要用',face:'cafe',kind:'crop'},
                         {id:902,cropId:'sardine',qty:1,payout:25,who:'邻居奶奶',note:'想给老伴煎条鱼',face:'granny',kind:'fish'},
                         {id:903,cropId:'tomato',qty:2,payout:40,who:'船上的叔叔',note:'船上做饭用',face:'fisher',kind:'crop'}];
          s.orders.nextId=904; s.inventory.tomato=3; s.inventory.sardine=1;})()""")
        wt(300); hit('board'); wt(900); shot('orders-hearts')
        hit('order:901'); wt(2600); shot('friend-heart2-note')
        ev("__game.toastObj=null; __game.toastQ=[]"); wt(300)
        if not ev("__game.panel"): hit('board'); wt(900)
        hit('order:903'); wt(2600); shot('friend-heart3-note'); wt(5200); shot('friend-heart3-decor')
        print(w, h, 'errors', errs)
        pg.context.close()
    b.close()
print('issues', bad); sys.exit(1 if bad else 0)
