import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for old in (True, False):
        pg = b.new_context(viewport={'width': 375, 'height': 667}, device_scale_factor=2).new_page()
        if old: pg.add_init_script('globalThis.__noHeroCull = true;')
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id); 
            if xy: pg.mouse.click(xy[0], xy[1])
        ev("__game.setHour(11)"); hit('hero:boy'); wt(450); hit('start'); wt(3500)
        ev("""()=>{const s=__game.state; s.ent=s.ent||{}; s.ent.full=true; s.plots.forEach((p,i)=>{ if(i<9) p.unlocked=true; }); __game.toastObj=null;}""")
        for i in range(9):
            ev('(i)=>__game.focusPlot(i)', i); wt(60); xy = ev('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1]); wt(400)
            ids = ev('__game.hits.filter(h=>h.id.startsWith("seed:")).map(h=>h.id.slice(5))')
            if ids: hit('seed:' + ids[0]); wt(600)
        wt(2500); ev('__game.focusPlot(8)'); ev('__game.waterPlots([1])')
        for k in range(60):
            wt(100)
            if ev('(()=>{const a=__game.heroAct,h=__game.hero;return !!(a&&a.kind==="water"&&!h.moving&&a.t>0.3)})()'): break
        pg.screenshot(path=f'screenshots-review/igs3-heropos/{"OLD" if old else "IGS3N"}-boy-375-water-row0-scrolled.png')
        pg.context.close()
