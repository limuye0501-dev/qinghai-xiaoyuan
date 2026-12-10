"""IGS-3e fresh consumer pass: both heroes, rain / night / snow, board+pantry+orders+wish+water. python3 tests/igs3_consumer.py OUTDIR"""
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
issues = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1]); return True
            return False
        def shot(n):
            pg.screenshot(path=os.path.join(out, f'{hero}-{n}-{w}x{h}.png'))
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        # seed economy + unlocks + crops
        ev("""(()=>{const g=__game,s=g.state,now=g.now(); s.coins=2800; s.ent={full:true};
          for(let i=0;i<12;i++){ s.plots[i].unlocked=true; }
          for(const i of [3,4,5,6,7,8]){ s.plots[i].crop='eggplant'; s.plots[i].plantedAt=now-1e9; s.plots[i].wateredAt=now-1e9; }
          for(const i of [0,1,2]){ s.plots[i].crop='tomato'; s.plots[i].plantedAt=now; s.plots[i].wateredAt=0; g.pa[i].kind='thirsty'; g.pa[i].stage=0; }
          s.orders.list=[{id:'t1',cropId:'eggplant',qty:3,who:'阿福',face:'cafe',note:'明天进货不够',payout:120},{id:'t2',cropId:'tomato',qty:2,who:'邻居奶奶',face:'granny',note:'给孙子做汤',payout:80}];
          s.inventory.eggplant=5; s.inventory.tomato=4; s.inventory.cabbage=2; s.inventory.sardine=2; s.inventory.driftwood=3; s.inventory.conch=2;
          g.toastObj=null; g.toastQ=[];})()""")
        wt(600); shot('01-clear-field')
        # board + water mid-pour
        hit('btn:water'); wt(900); shot('02-watering')
        wt(2500)
        # rain
        ev("__game.setHour(14); __game.setWeather('rain')"); wt(2600); ev("__game.toastObj=null"); wt(200); shot('03-rain')
        # orders sheet
        hit('board'); wt(900); shot('04-orders'); hit('close'); wt(400)
        # pantry
        ev("__game.openPanel('pantry')")
        wt(900); shot('05-pantry'); hit('close'); wt(400)
        # shop + wish
        hit('btn:shop'); wt(800); ev("__game.panel.scroll=99999"); wt(500); shot('06-shop-wishes')
        # fund pier lights if available
        if hit('project:pier_lights'): wt(1200); shot('07-wish-funded')
        hit('close'); wt(400)
        # night pier with lights (rain stops first)
        ev("__game.setWeather('clear')"); wt(300)
        ev("""(()=>{const g=__game; const L=g.state.life||(g.state.life={}); (L.projects||(L.projects={})).pier_lights=true; g.setHour(21);})()""")
        hit('btn:fish'); wt(2500)
        if not ev("!!__game.atPier"): issues.append((hero, 'could not reach pier'))
        ev("__game.toastObj=null"); wt(200); shot('08-night-pier')
        ev("__game.setWeather('snow')"); wt(2600); ev("__game.toastObj=null"); wt(200); shot('08b-pier-snow-night')
        ev("__game.setHour(14); __game.setWeather('rain')"); wt(2600); ev("__game.toastObj=null"); wt(200); shot('08c-pier-rain')
        hit('fish:exit'); wt(3000)
        if ev("!!__game.atPier"): issues.append((hero, 'could not leave pier'))
        ev("__game.setWeather('snow'); __game.setHour(10)"); wt(2600); ev("__game.toastObj=null; __game.toastQ=[]"); wt(200); shot('09-snow-yard')
        ev("__game.setHour(21)"); wt(800); shot('09b-snow-yard-night')
        ev("__game.setHour(11)"); wt(300)
        # friend note
        ev("""(()=>{const g=__game; g.note({face:'granny',who:'邻居奶奶 和你更熟了',hearts:2,line:'你常来送菜，奶奶心里记着呢。这点零钱拿去买种子。',coins:60},4);})()""")
        wt(700); shot('10-friend-note')
        print(hero, w, 'errors', errs)
        if errs: issues.append((hero, errs))
        pg.context.close()
    b.close()
print('issues', issues)

sys.exit(1 if issues else 0)
