"""Plating timeline for every recipe: python3 tests/plating_shots.py OUTDIR [--size 393x852]"""
import sys, os, argparse
from PIL import Image
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--size', default='393x852'); a = ap.parse_args(); w, h = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True)
PR = [0.12, 0.22, 0.32, 0.42, 0.52, 0.7]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&hour=11&weather=clear&reduceMotion=0'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(500)
    ev = pg.evaluate
    xy = ev('__game.hitCss("hero:girl")'); pg.mouse.click(*xy); pg.wait_for_timeout(300)
    if ev('!!__game.hitCss("start")'): pg.mouse.click(*ev('__game.hitCss("start")'))
    pg.wait_for_timeout(1500)
    ids = ev('(async()=>{const m=await import("/src/config.js");return m.CONFIG.dishes.map(d=>d.id)})()')
    for did in ids:
        ev(f'(()=>{{const G=__game;G.cook.reset();G.cook.start("{did}");G.cook.step=2;G.cook._beginStep(1);G.openPanel("cooking");}})()'); pg.wait_for_timeout(300)
        frames = []
        for pr in PR:
            ev(f'(()=>{{const c=__game.cook;c.t={pr}*c.dur;c.waitingTap=false;c.update=()=>({{}});}})()'); pg.wait_for_timeout(120)
            path = os.path.join(a.out, f'_{did}_{pr}.png'); pg.screenshot(path=path, clip={'x': 0, 'y': h * 0.36, 'width': w, 'height': h * 0.42}); frames.append(path)
        ims = [Image.open(f) for f in frames]; W0, H0 = ims[0].size; o = Image.new('RGB', (W0 * len(ims), H0))
        for k, im in enumerate(ims): o.paste(im, (W0 * k, 0))
        o.save(os.path.join(a.out, f'plate-{did}.png')); [os.remove(f) for f in frames]
        ev('__game.cook.update = Object.getPrototypeOf(__game.cook).update; __game.cook.reset(); __game.closePanel && __game.closePanel(); __game.toastObj=null'); pg.wait_for_timeout(300)
    print('errors', errs, 'dishes', len(ids)); b.close()
