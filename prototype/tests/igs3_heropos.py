"""IGS-3m regression: the hero is never drawn in the sky / cut by the screen while in the yard.
Per-frame sampler (tests/hero_sampler.py) through water / harvest / time-skip / day-change sequences, with the field scrolled down
(the 30-d3-ripe bug: field scrolled one row, she watered a top-row plot hidden behind the hedge and was drawn over the village).
Both heroes x both sizes. First pass with the old behaviour (__noHeroCull) must FAIL ('sky') - proves the check sees the bug; the real pass must be clean.
python3 tests/igs3_heropos.py OUT"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hero_sampler import install, report
SAMPLER_ERR = [None]
out = sys.argv[1]; os.makedirs(out, exist_ok=True); fails = []; summary = []
def run(b, w, h, hero, old):
    pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    if old: pg.add_init_script('globalThis.__noHeroCull = true;')
    pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout
    def has(id): return ev('(id)=>!!__game.hitCss(id)', id)
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id)
        if not xy: return False
        pg.mouse.click(xy[0], xy[1]); return True
    def tap_plot(i, focus=True):
        if focus: ev('(i)=>__game.focusPlot(i)', i); wt(80)
        xy = ev('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1]); wt(450)
    ev("__game._off = 0; const w0 = __game.p.wall.bind(__game.p); __game.p.wall = () => w0() + __game._off;")
    ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
    ev("""()=>{const s=__game.state; s.ent=s.ent||{}; s.ent.full=true; s.plots.forEach((p,i)=>{ if(i<9) p.unlocked=true; }); s.coins=2000; __game.toastObj=null;}""")
    n = ev('__game.state.plots.filter(p=>p.unlocked).length'); install(ev); tag = f'{hero}-{w}x{h}' + ('-OLD' if old else '')
    shots = []
    def snap(nm):
        f = f'{out}/{tag}-{nm}.png'; pg.screenshot(path=f); shots.append(f)
    def plant_all():
        for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&!p.crop).map(x=>x[1])'):
            tap_plot(i); ids = ev('__game.hits.filter(h=>h.id.startsWith("seed:")).map(h=>h.id.slice(5))')
            if ids: hit('seed:' + ids[0]); wt(700)
            elif has('close'): hit('close'); wt(300)
    scrolled = "__game.focusPlot(__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked).pop()[1])"
    # 1. water everything with the field scrolled down (top row behind the hedge) - snap while she works the top row
    plant_all(); ev(scrolled); wt(200); hit('btn:water')
    for k in range(10):
        wt(500); r = ev('(()=>{const a=__game.heroAct,h=__game.hero;return {row:h.at&&h.at.row, w:!!(a&&a.kind==="water"&&!h.moving)}})()')
        if r['row'] == 0 and r['w']: snap('water-toprow-scrolled'); break
    wt(3500)
    # 2. time skip mid-pour (crops turn ripe under her)
    ev(scrolled); hit('btn:water') if has('btn:water') else None; wt(900); ev('__game._off += 15 * 60e3'); wt(1800)
    # 3. harvest everything ripe, field scrolled (camera stays where the player left it)
    for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&p.crop&&__game.status(i).kind==="ripe").map(x=>x[1])'):
        ev(scrolled); wt(60); xy = ev('(i)=>__game.plotCss(i)', i)
        if 60 < xy[1] < h - 140: pg.mouse.click(xy[0], xy[1]); wt(1400)
    wt(2500)
    # 4. replant + water, then a day change (next morning) while she is out walking
    plant_all(); hit('btn:water') if has('btn:water') else None; wt(700)
    ev('__game._off += 20 * 3600e3'); wt(300); ev('document.dispatchEvent(new Event("visibilitychange"))'); wt(3500)
    # 5. default camera: water + harvest a full round (nothing may be cut at the top edge)
    ev('__game.camY = __game.L.camDefault'); hit('btn:water') if has('btn:water') else None; wt(5000); ev('__game._off += 15 * 60e3'); wt(1500)
    for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&p.crop&&__game.status(i).kind==="ripe").map(x=>x[1])'): tap_plot(i, False); wt(1300)
    wt(3000)
    r = report(ev); bad = r['bad']; SAMPLER_ERR[0] = r['err']
    kinds = sorted({w for x in bad for w in x['why']})
    summary.append((tag, n, r['n'], r['drawn'], len(bad), kinds, errs))
    print(tag, 'plots', n, 'frames', r['n'], 'drawn', r['drawn'], 'bad', len(bad), kinds, 'errs', errs, flush=True)
    for x in bad[:3]: print('  BAD', json.dumps(x)[:600])
    pg.context.close()
    return bad, errs
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # control: the old behaviour must be caught at the short size (field scrolls there)
    if os.environ.get('ONLY'):
        bad, errs = run(b, 393, 852, 'girl', False); sys.exit(0)
    bad, _ = run(b, 375, 667, 'boy', True)
    if not any('sky' in x['why'] for x in bad): fails.append('control: old behaviour NOT detected - the check is blind')
    for (w, h, hero) in [(393, 852, 'girl'), (393, 852, 'boy'), (375, 667, 'girl'), (375, 667, 'boy')]:
        bad, errs = run(b, w, h, hero, False)
        if bad: fails.append(f'{hero}-{w}x{h}: {len(bad)} bad frames')
        if SAMPLER_ERR[0]: fails.append(f'{hero}-{w}x{h}: sampler error {SAMPLER_ERR[0]}')
        if errs: fails.append(f'{hero}-{w}x{h}: page errors {errs}')
print('FAILS', fails); sys.exit(1 if fails else 0)
