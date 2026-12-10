"""IGS-3j: every cooking method uses the right vessel + beat names. python3 tests/igs3_cookprobe.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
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
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        for rid in ['harbor_soup', 'carrot_soup', 'melon_slush', 'grill_sardine', 'tomato_stir']:
            ev("""()=>{const s=__game.state; s.ent={full:true}; Object.assign(s.inventory,{tomato:9,carrot:9,cabbage:9,sardine:9,mackerel:9,snapper:9,watermelon:9,strawberry:9}); __game.toastObj=null; __game.toastQ=[];}""")
            hit('btn:pot'); wt(500)
            for _ in range(6):
                if hit('recipe:' + rid): break
                pg.mouse.move(w / 2, h * 0.85); pg.mouse.down(); [pg.mouse.move(w / 2, h * 0.85 - 30 * k) for k in range(1, 9)]; pg.mouse.up(); wt(500)
            else: issues.append(('no recipe button', rid, w)); hit('close'); wt(400); continue
            wt(1000); hit('cook:step'); wt(700); pg.screenshot(path=f'{out}/{hero}-{rid}-1-{w}x{h}.png')
            wt(600); hit('cook:step'); wt(450); pg.screenshot(path=f'{out}/{hero}-{rid}-2-{w}x{h}.png')
            wt(500); hit('cook:step'); wt(700); pg.screenshot(path=f'{out}/{hero}-{rid}-3-{w}x{h}.png')
            hit('cook:done'); wt(600); hit('close'); wt(600)
        print(hero, 'errs', errs); issues += [('err', e) for e in errs]
print('issues', issues); sys.exit(1 if issues else 0)
