"""IGS-4 late game as a player sees it: festival Saturday (day + night), float lamp, 5-heart friend note, 家传菜 on the stove,
new dishes cooked (plating), bottle letter, book, wishes, paywall. python3 tests/igs4_late.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
out = sys.argv[1]; os.makedirs(out, exist_ok=True); issues = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(375, 667, 'boy'), (393, 852, 'girl')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1]); return True
            return False
        def shot(nm, chk=True):
            fn = f'{out}/{hero}-{nm}-{w}x{h}.png'; pg.screenshot(path=fn)
            if chk:
                r = ev(OVERLAP_JS)
                if r['overlaps'] or r['clipped']: issues.append((nm, w, r['overlaps'][:2], r['clipped'][:2]))
        def scroll_to(id, tries=8):
            for _ in range(tries):
                if ev('(id)=>!!__game.hitCss(id)', id): return True
                pg.mouse.move(w / 2, h * 0.85); pg.mouse.down(); [pg.mouse.move(w / 2, h * 0.85 - 30 * k) for k in range(1, 9)]; pg.mouse.up(); wt(450)
            return False
        # a Saturday: shift the wall clock so dayKey lands on the next Saturday
        ev("""(()=>{const g=__game; const d=new Date(g.p.wall()); const add=((6-d.getDay())+7)%7; g._off=add*864e5; const w0=g.p.wall.bind(g.p); g.p.wall=()=>w0()+g._off;})()""")
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3000)
        ev("""(()=>{const g=__game,s=g.state; s.ent={full:true}; s.coins=8000; s.life.projects={pier_lights:true,fish_net:true,market:true,lighthouse:true,festival:true};
          s.decor.placed.float_lamp=true; s.decor.placed.bunting=true; s.decor.placed.lantern=true; const now=g.now(); for(const i of [3,4,5,6,7,8]){ s.plots[i].crop='pumpkin'; s.plots[i].plantedAt=now-60e3; s.plots[i].wateredAt=now-120e3; }
          g.toastObj=null; g.toastQ=[]; s.life.festSeen=null; g.festivalCheck(); })()""")
        wt(3200); shot('festival-note', False); ev("__game.toastObj=null; __game.toastQ=[]"); wt(300); shot('festival-day')
        ev("__game.setHour(19.2)"); wt(900); shot('festival-dusk'); ev("__game.setHour(21.5)"); wt(900); shot('festival-night')
        ev("__game.setHour(11)"); wt(500)
        # friendship: 5th heart note (+ the 4th with its recipe)
        ev("""(()=>{const g=__game,s=g.state; s.life.friends={'邻居奶奶':12,'阿福':17}; s.life.hearts={'邻居奶奶':3,'阿福':4}; s.inventory={tomato:9,carrot:9}; s.orders.list=[{id:901,cropId:'tomato',qty:1,payout:30,who:'邻居奶奶',note:'给孙子做汤',face:'granny',kind:'crop'},{id:902,cropId:'carrot',qty:1,payout:25,who:'阿福',note:'小饭馆要用',face:'cafe',kind:'crop'}]; g.toastObj=null; g.toastQ=[];})()""")
        hit('board'); wt(800); shot('orders-5hearts')
        hit('order:901'); wt(1800); shot('heart4-granny-recipe', False); wt(4000)
        if not hit('order:902'): hit('board'); wt(700); hit('order:902')
        wt(2200); shot('heart5-cafe', False); wt(5200)
        ev("__game.toastObj=null; __game.toastQ=[]")
        # stove: 家传菜 learned / not learned, new free recipes
        ev("""(()=>{const s=__game.state; Object.assign(s.inventory,{pumpkin:9,carrot:9,strawberry:9,bream:3,eggplant:9,moonfish:2,kinme:2,potato:9,cabbage:9,pepper:3,corn:3});})()""")
        hit('btn:pot'); wt(600); scroll_to('recipe:pumpkin_soup'); shot('stove-new')
        scroll_to('recipe:cabbage_roll', 12); shot('stove-heirloom')
        hit('close'); wt(500)
        for rid in ['pumpkin_soup', 'berry_ice', 'eggplant_bream', 'veg_skewer']:
            ev("__game.toastObj=null; __game.toastQ=[]"); hit('btn:pot'); wt(500)
            if not scroll_to('recipe:' + rid, 14): issues.append(('no recipe', rid, w)); hit('close'); wt(400); continue
            hit('recipe:' + rid); wt(1000); hit('cook:step'); wt(700); hit('cook:step'); wt(450); hit('cook:step'); wt(900); shot('cook-' + rid + '-plated', False)
            hit('cook:done'); wt(700); hit('close'); wt(600)
        # bottle letter from the pier
        ev("__game.toastObj=null; __game.toastQ=[]"); hit('btn:fish'); wt(2600)
        found = ev("""(async()=>{const X=await import('/src/game/extras.js'); const g=__game; const b=X.beachToday(g.state, g.dayKey()); return b.map(x=>x.id)})()""")
        ev("""(async()=>{const X=await import('/src/game/extras.js'); const g=__game; const C=(await import('/src/config.js')).CONFIG; const f=C.finds.find(x=>x.id==='bottle'); const orig=X.beachToday; g.state.life.beachTaken=[]; })()""")
        r = ev("""(()=>{const g=__game; const s=g.state; s.stats.found.bottle=(s.stats.found.bottle||0); const st=g.state.life; return 1})()""")
        # force: pick up any find, then show the bottle letter path directly
        ev("""(async()=>{const g=__game; const X=await import('/src/game/extras.js'); g.state.inventory.bottle=(g.state.inventory.bottle||0)+1; g.state.stats.found.bottle=(g.state.stats.found.bottle||0)+1; g.note({icon:'bottle', who:'漂流瓶里的信', line:X.BOTTLE_LETTERS[0]}, 5.0);})()""")
        wt(900); shot('bottle-letter', False); ev("__game.toastObj=null; __game.toastQ=[]")
        hit('fish:exit'); wt(2800)
        # book, wishes, paywall
        ev("__game.toastObj=null; __game.toastQ=[]"); hit('btn:book'); wt(800); shot('book-top')
        scroll_to('nonexistent', 6); shot('book-bottom'); hit('close'); wt(500)
        hit('btn:shop'); wt(700); scroll_to('project:festival', 12); shot('wishes'); hit('close'); wt(500)
        ev("__game.state.ent={full:false}"); ev("__game.openPanel('iap')"); wt(900); shot('paywall'); hit('close'); wt(400)
        ev("__game.state.ent={full:false}; __game.state.life.projects.festival=false"); hit('btn:shop'); wt(700); scroll_to('project:festival', 12); shot('wishes-free'); hit('close'); wt(500)
        print(hero, w, 'errs', errs); issues += [('err', e) for e in errs]
        pg.context.close()
    b.close()
print('issues', issues); sys.exit(1 if issues else 0)
