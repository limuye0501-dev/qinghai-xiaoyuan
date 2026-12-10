"""IGS-3f probe: is the watered sprout drawn mid-pour? python3 tests/igs3_waterprobe.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 375, 'height': 667}, device_scale_factor=2).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id)
        if xy: pg.mouse.click(xy[0], xy[1])
    ev("__game.setHour(11)"); hit('hero:boy'); wt(450); hit('start'); wt(3500)
    ev("""(()=>{const g=__game,s=g.state,now=g.now(); s.coins=2800; s.ent={full:true};
      for(let i=0;i<12;i++){ s.plots[i].unlocked=true; }
      for(const i of [0,1,2]){ s.plots[i].crop='tomato'; s.plots[i].plantedAt=now; s.plots[i].wateredAt=0; g.pa[i].kind='thirsty'; g.pa[i].stage=0; }
      g.toastObj=null; g.toastQ=[];})()""")
    wt(600); pg.screenshot(path=f'{out}/p0-before.png')
    print('before', ev("(()=>{const g=__game;return [JSON.stringify(g.status(0)), JSON.stringify({k:g.pa[0].kind,s:g.pa[0].stage,h:g.pa[0].hideCrop,pk:g.pa[0].popKind,pt:g.pa[0].popT})]})()"))
    hit('btn:water')
    for ms in (500, 800, 1100, 1500, 2200):
        wt(ms - (0 if ms == 500 else prev)); prev = ms
        pg.screenshot(path=f'{out}/p0-{ms}.png')
        print(ms, ev("(()=>{const g=__game,a=g.heroAct,CONFIG_BASE=12;return [JSON.stringify(g.status(0)), g.pa[0].hideCrop, g.pa[0].popKind, +g.pa[0].popT.toFixed(2), a&&a.kind, a&&a.plot, JSON.stringify(g.spout()), JSON.stringify(g.plotScreen(0)), JSON.stringify({b:g.L.board&&[g.L.board.x,g.L.board.w], p0:[g.L.plots[0].x,g.L.plots[0].y], wy:g.heroScreen().wy, camY:g.camY, base:CONFIG_BASE})]})()"))
    print('errs', errs)
