"""IGS-3m: hunt the 'hero floats above the field' frame (seen once in days375 30-d3-ripe). Samples every 40ms through water / time-skip / harvest cycles.
python3 tests/igs3_floatprobe.py OUT [size] [hero] [cycles]"""
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; size = sys.argv[2] if len(sys.argv) > 2 else '375x667'; hero = sys.argv[3] if len(sys.argv) > 3 else 'boy'; cyc = int(sys.argv[4]) if len(sys.argv) > 4 else 6
w, h = map(int, size.split('x')); os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout
    def has(id): return ev('(id)=>!!__game.hitCss(id)', id)
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id)
        if not xy: return False
        pg.mouse.click(xy[0], xy[1]); return True
    def tap_plot(i):
        ev('(i)=>__game.focusPlot(i)', i); wt(80); xy = ev('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1]); wt(500)
    ev("__game._off = 0; const w0 = __game.p.wall.bind(__game.p); __game.p.wall = () => w0() + __game._off;")
    hit('hero:' + hero); wt(450); hit('start'); wt(3500)
    ev("""window.__float=[]; setInterval(()=>{const g=__game; if(g.atPier||g.fishing||!g.hero.pos) return; const hs=g.heroScreen(), top=g.L.field.rowTop[0]-g.camY;
      if (hs.y < top - 40) window.__float.push({t:performance.now()|0, hs, top, cam:g.camY, st:g.hero.state, at:g.hero.at&&{x:g.hero.at.x,y:g.hero.at.y,row:g.hero.at.row,col:g.hero.at.col}, pos:{...g.hero.pos}, act:g.heroAct&&g.heroAct.kind});},40);""")
    shots = 0
    for c in range(cyc):
        for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&!p.crop).map(x=>x[1])'):
            tap_plot(i); ids = ev('__game.hits.filter(h=>h.id.startsWith("seed:")).map(h=>h.id.slice(5))')
            if ids: hit('seed:' + ids[c % len(ids)]); wt(900)
            else: hit('close') if has('close') else None
        if has('btn:water'): hit('btn:water')
        for k in range(4):
            wt(1000 if k else 400 + c * 300); n = ev('window.__float.length')
            if n and shots < 6: shots += 1; pg.screenshot(path=f'{out}/float-{c}-{k}.png')
        ev('__game._off += 15 * 60e3'); wt(1500)
        if ev('window.__float.length') and shots < 6: shots += 1; pg.screenshot(path=f'{out}/float-{c}-ripe.png')
        for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&p.crop&&__game.status(i).kind==="ripe").map(x=>x[1])'):
            tap_plot(i); wt(1500)
        ev("__game.state.coins += 400")
        if ev('__game.nextUnlockPlot()') >= 0:
            nx = ev('__game.nextUnlockPlot()'); tap_plot(nx); wt(400); hit('dlg:yes') if has('dlg:yes') else (hit('close') if has('close') else None); wt(800)
    f = ev('window.__float'); print('float frames', len(f)); [print(json.dumps(x)) for x in f[:12]]; print('errs', errs)
    sys.exit(1 if f or errs else 0)
