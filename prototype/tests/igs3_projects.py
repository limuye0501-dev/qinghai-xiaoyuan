"""IGS-3d proofs: shop sell bar, 村里的心愿 cards, funding note, pier string lights (day + night), fish icon on the board, butterflies only rest on spots.
python3 tests/igs3_projects.py OUTDIR"""
import sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
out = sys.argv[1]; os.makedirs(out, exist_ok=True); bad = []; fails = []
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
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("__game.toastObj=null; __game.toastQ=[]; __game.state.coins=3000")
        hit('btn:shop'); wt(800); shot('shop-top')
        if not hit('shop:sell'): fails.append('no shop:sell')
        wt(800); 
        if ev("__game.panel && __game.panel.type") != 'pantry': fails.append('sell bar did not open pantry')
        shot('shop-sell-opens-pantry'); hit('close'); wt(500)
        hit('btn:shop'); wt(800); ev("__game.panel.scroll = 99999"); wt(400); shot('shop-wishes')
        if not hit('project:pier_lights'): fails.append('no project button')
        wt(1400); shot('wish-funded-note')
        if not ev("__game.state.life.projects.pier_lights"): fails.append('not funded')
        ev("__game.toastObj=null; __game.toastQ=[]"); ev("__game.setHour(11)"); hit('btn:fish'); wt(2600); shot('pier-lights-day')
        # night: skew the clock to 21:00 local
        ev("__game.setHour(21)"); wt(1500); shot('pier-lights-night')
        hit('fish:exit'); wt(2000)
        ev("""(()=>{const s=__game.state; s.orders.list=[{id:951,cropId:'sardine',qty:1,payout:25,who:'邻居奶奶',note:'想给老伴煎条鱼',face:'granny',kind:'fish'},{id:952,cropId:'tomato',qty:2,payout:40,who:'阿福',note:'小饭馆要用',face:'cafe',kind:'crop'}];})()""")
        wt(600); shot('board-fish-icon')
        # butterflies: sample; every resting one must sit on a spot (flower / plant top), never bare soil
        ev("__game.setHour(11)"); wt(1200)
        bad_rest = ev("""(async()=>{let bad=0, rest=0; for(let k=0;k<300;k++){ await new Promise(r=>setTimeout(r,100)); const sp=__game._spots||[];
            for(const b of __game.flyers.list){ if(b.kind!=='butterfly'||!(b.rest>0)) continue; rest++; if(!sp.some(s=>Math.abs(s.x-b.x)<26&&Math.abs(s.y-b.y)<26)) bad++; } } return [bad, rest];})()""")
        print(w, h, 'butterfly rests off-spot / total rest samples', bad_rest)
        if bad_rest[0]: fails.append('butterfly resting off spot')
        print(w, h, 'errors', errs)
        pg.context.close()
    b.close()
print('issues', bad); print('fails', fails); sys.exit(1 if (bad or fails) else 0)
