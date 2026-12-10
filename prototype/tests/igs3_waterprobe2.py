"""IGS-3i probe: pouring on a seedling between tall ripe plants of the same row - hero must stay in front. python3 tests/igs3_waterprobe2.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        for tgt in (0, 1, 2, 4):
            ev("""(t)=>{const g=__game,s=g.state,now=g.now(); s.coins=2800; s.ent={full:true};
              for(let i=0;i<9;i++){ s.plots[i].unlocked=true; s.plots[i].crop='tomato'; s.plots[i].plantedAt=now-1e9; s.plots[i].wateredAt=now-1e9; g.pa[i].kind='ripe'; }
              s.plots[t].plantedAt=now; s.plots[t].wateredAt=0; g.pa[t].kind='thirsty'; g.pa[t].stage=0; g.toastObj=null; g.toastQ=[];}""", tgt)
            wt(400); ev("(t)=>__game.waterPlots([t])", tgt); wt(1900)
            pg.screenshot(path=f'{out}/{hero}-t{tgt}-{w}x{h}.png'); wt(1500)
        print(hero, 'errs', errs)
