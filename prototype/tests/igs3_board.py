"""IGS-3e proofs: order board with a tall 2nd-row icon; ripe top-row crops behind the board when scrolled; pantry chevron below the list. python3 tests/igs3_board.py OUTDIR"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(375, 667, 'boy'), (393, 852, 'girl')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
            return bool(xy)
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        ev("""(()=>{const g=__game,s=g.state; s.orders.list=[{cropId:'tomato',qty:1,who:'邮局阿姨',face:'postwoman',coins:75},{cropId:'eggplant',qty:5,who:'阿福',face:'cafe',coins:225}];
              const now=g.now(); for(let i=0;i<12;i++){ s.plots[i].unlocked=true; s.plots[i].crop='eggplant'; s.plots[i].plantedAt=now-1e9; s.plots[i].wateredAt=now-1e9; } g.toastObj=null; g.toastQ=[];})()""")
        wt(800); pg.screenshot(path=os.path.join(out, f'board-{w}x{h}.png'))
        for cy in [200, 320, 450]:
            ev(f"(()=>{{const g=__game; g.camY=g.clampCam({cy});}})()"); wt(400); pg.screenshot(path=os.path.join(out, f'board-scrolled{cy}-{w}x{h}.png'))
        ev("(()=>{const g=__game; g.camY=g.L.camDefault; const s=g.state; for (const k of ['cabbage','strawberry','eggplant']) s.inventory[k]=3; for (const k of ['sardine','bream','conch','driftwood','scallop','seaglass']) s.inventory[k]=1; g.openPanel('pantry');})()")
        wt(900); pg.screenshot(path=os.path.join(out, f'pantry-{w}x{h}.png'))
        print(w, 'errors', errs); pg.context.close()
    b.close()
