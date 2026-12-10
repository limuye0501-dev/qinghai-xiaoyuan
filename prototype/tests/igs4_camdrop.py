"""IGS-4: how far does the field drop below its rest view for each top-row job? python3 tests/igs4_camdrop.py"""
import sys, json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(375, 667, 'boy'), (393, 852, 'girl'), (375, 667, 'girl'), (393, 852, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(500)
        ev = pg.evaluate
        xy = ev("()=>__game.hitCss('hero:%s')" % hero); pg.mouse.click(*xy); pg.wait_for_timeout(400); xy = ev("()=>__game.hitCss('start')"); pg.mouse.click(*xy); pg.wait_for_timeout(2500)
        r = ev("""(()=>{const g=__game, out=[]; for (let i=0;i<9;i++){ const cam=g.camToShow(i) ?? g.camY; 
          const wp=g.waterPose? g.waterPose(i):null; const hs=g.harvestStand(i);
          const cw = wp ? g.camClearOfBoard(wp, 'water', cam) : cam, ch = g.camClearOfBoard(hs, 'harvest', cam);
          out.push([i, Math.round(g.L.camMin - Math.min(cw, cam)), Math.round(g.L.camMin - Math.min(ch, cam))]); } return out; })()""")
        print(w, h, hero, 'plot,[water drop],[harvest drop] (px below rest, <=0 = none):', r)
        pg.context.close()
    b.close()
