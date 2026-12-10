import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 375, 'height': 667}, device_scale_factor=2).new_page()
    pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id)
        if xy: pg.mouse.click(xy[0], xy[1])
    ev("__game.setHour(11)"); hit('hero:boy'); wt(450); hit('start'); wt(3500)
    ev("""(()=>{const g=__game,s=g.state,now=g.now(); for(let i=0;i<12;i++) s.plots[i].unlocked=true;
      for(const i of [3,4,5,6,7,8]){ s.plots[i].crop='eggplant'; s.plots[i].plantedAt=now-1e9; s.plots[i].wateredAt=now-1e9; }
      for(const i of [0,1,2]){ s.plots[i].crop='tomato'; s.plots[i].plantedAt=now; s.plots[i].wateredAt=0; g.pa[i].kind='thirsty'; g.pa[i].stage=0; } g.toastObj=null; g.toastQ=[];})()""")
    wt(600); hit('btn:water')
    for k in range(70):
        m = ev("""(()=>{const g=__game,a=g.heroAct,sp=g.spout(); return {t:+(g.t.toFixed(2)), mv:!!g.hero.moving, st:g.hero.state, k:a&&a.kind, at:a&&+a.t.toFixed(2), plot:a&&a.plot, face:a&&a.face, sx:Math.round(sp.x), sy:Math.round(sp.y), hx:Math.round(g.heroScreen().x), px:a&&a.plot!=null?Math.round(g.plotScreen(a.plot).x):null, py:a&&a.plot!=null?Math.round(g.plotScreen(a.plot).y):null, fx:g.fx.list?g.fx.list.length:null}})()""")
        print(json.dumps(m))
        if k in (8, 12, 16, 20, 30, 45): pg.screenshot(path=os.path.join(out, f'dbg-{k}.png'))
        wt(100)
    b.close()
