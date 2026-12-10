"""IGS-3b proof stills: no-face thanks card, dig dialog with remaining coins, seed sheet target cue. python3 tests/igs3_fix4.py OUTDIR"""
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
        ev("__game.toastObj=null; __game.toastQ=[]")
        ev("__game.note({face:null, icon:'tomato', who:'小海', line:'谢谢你！'}, 6)"); wt(600); shot('note-noface-icon')
        ev("__game.toastObj=null; __game.toastQ=[]")
        ev("__game.note({face:null, who:'小海', line:'谢谢你！'}, 6)"); wt(600); shot('note-noface-noicon')
        ev("__game.toastObj=null; __game.toastQ=[]; __game.state.coins = 500"); wt(200)
        nx = ev('__game.nextUnlockPlot()'); ev(f'__game.focusPlot({nx})'); wt(200); xy = ev(f'__game.plotCss({nx})'); pg.mouse.click(xy[0], xy[1]); wt(700); shot('dig-dialog')
        hit('dlg:no'); wt(500); ev('__game.focusPlot(4)'); wt(200); xy = ev('__game.plotCss(4)'); pg.mouse.click(xy[0], xy[1]); wt(800); shot('seed-target')
        print(w, h, 'errors', errs)
        pg.context.close()
    b.close()
print('issues', bad); sys.exit(1 if bad else 0)
