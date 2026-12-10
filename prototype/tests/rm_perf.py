"""Reduced-motion smoke test + rough frame-time probe (headless software rendering, so numbers are pessimistic)."""
import sys
from playwright.sync_api import sync_playwright
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1&rm=1'); pg.wait_for_function('window.__game')
    assert pg.evaluate('__game.motion') < 1
    def tick(n):
        pg.evaluate('(n)=>{for(let i=0;i<n;i++)__game.tick(1/60)}', n)
    def hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id); pg.mouse.click(xy[0], xy[1])
    def plot(i):
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    tick(3); hit('hero:girl'); tick(5); hit('start'); tick(60)
    pg.evaluate('__game.debugCoins(600)')
    for i, c in [(3, 'carrot'), (4, 'tomato'), (5, 'cabbage'), (6, 'strawberry'), (7, 'eggplant'), (8, 'pumpkin')]:
        plot(i); tick(10); hit('seed:' + c); tick(10)
    tick(120); hit('btn:water'); tick(120)
    pg.evaluate('__game.debugFF(90e3, true)'); tick(60); pg.evaluate('__game.debugFF(1200e3, true)'); tick(60)
    # perf: 6 ripe plants + particles
    ms = pg.evaluate('''()=>{const g=__game; const t0=performance.now(); for(let i=0;i<120;i++) g.tick(1/60); return (performance.now()-t0)/120}''')
    for i in (3, 4, 5, 6, 7, 8): plot(i); tick(5)
    ms2 = pg.evaluate('''()=>{const g=__game; const t0=performance.now(); for(let i=0;i<30;i++) g.tick(1/60); return (performance.now()-t0)/30}''')
    tick(120)
    st = pg.evaluate('JSON.stringify(__game.state.inventory)')
    print('reduced motion ok; inventory', st, '| ms/frame idle(6 ripe)=%.1f  harvesting(all 6)=%.1f' % (ms, ms2), '| errors', errs)
    b.close()
sys.exit(1 if errs else 0)
