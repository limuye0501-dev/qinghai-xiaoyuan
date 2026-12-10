"""IGS-2: play several in-game days like a player (real taps where it matters), clock skewed forward between sessions.
python3 tests/days_play.py [--size 393x852] [--hero girl] [--days 4]"""
import sys, os, argparse, json
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
from hero_sampler import install as hs_install, report as hs_report   # IGS-3m: per-frame hero position check
ap = argparse.ArgumentParser(); ap.add_argument('--size', default='393x852'); ap.add_argument('--hero', default='girl'); ap.add_argument('--days', type=int, default=4); ap.add_argument('--out', default='screenshots-review/igs2-days'); a = ap.parse_args()
w, h = map(int, a.size.split('x')); d = os.path.join(a.out, f'{a.size}-{a.hero}'); os.makedirs(d, exist_ok=True); bad = []; log = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page(); pg.add_init_script('globalThis.__textLog = [];')
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout; n = [0]
    def has(id): return ev('(id)=>!!__game.hitCss(id)', id)
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id)
        if not xy: return False
        pg.mouse.click(xy[0], xy[1]); return True
    def close():
        if has('close'): hit('close')
        wt(450)
    def shot(nm):
        n[0] += 1; r = ev(OVERLAP_JS); pg.screenshot(path=os.path.join(d, f'{n[0]:02d}-{nm}.png'))
        if r['overlaps'] or r['clipped'] or r['island']: bad.append((nm, r))
    def tap_plot(i):
        ev('(i)=>__game.focusPlot(i)', i); wt(80); xy = ev('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1]); wt(500)
    ev("__game._off = 0; const w0 = __game.p.wall.bind(__game.p); __game.p.wall = () => w0() + __game._off;")
    hit('hero:' + a.hero); wt(450); hit('start'); wt(3500); hs_install(ev)
    for day in range(1, a.days + 1):
        if day > 1:
            ev('__game._off += 20 * 3600e3'); wt(300); ev('document.dispatchEvent(new Event("visibilitychange"))'); wt(2500)
        st = json.loads(ev('JSON.stringify({c:__game.state.coins, w:__game.weather.kind, plots:__game.state.plots.filter(p=>p.unlocked).length, full:!!(__game.state.ent&&__game.state.ent.full)})'))
        log.append(('day', day, st)); shot(f'd{day}-morning')
        if day == 2 and not st['full']:
            hit('btn:shop'); wt(700)
            ev("__game.openPanel('iap')"); wt(800); shot(f'd{day}-paywall'); hit('iap:buy'); wt(2500); close(); close()
        # harvest anything ripe
        for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&p.crop&&__game.status(i).kind==="ripe").map(x=>x[1])'):
            tap_plot(i); wt(2600)
        # unlock a plot if rich
        if ev('__game.nextUnlockPlot()') >= 0 and ev('__game.state.coins') >= ev('__game.nextUnlockCost()') + 200:   # a player keeps seed money
            nx = ev('__game.nextUnlockPlot()')
            if nx is not None and nx >= 0: tap_plot(nx); wt(400); hit('dlg:yes') if has('dlg:yes') else close(); wt(800)
        # plant every empty plot (seed sheet: prefer a crop an order asks for)
        ev('(async()=>{const m=await import("/src/game/state.js"); window.__CROPS=m.CROP_BY_ID})()'); wt(200)   # IGS-3q: only pick a seed the player can afford
        empties = ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&!p.crop).map(x=>x[1])')
        for i in empties:
            tap_plot(i)
            want = ev('(()=>{const o=(__game.state.orders.list||[]).map(o=>o.cropId); const ids=__game.hits.filter(h=>h.id.startsWith("seed:")).map(h=>h.id.slice(5)); const aff=ids.filter(x=>{const c=(window.__CROPS||{})[x]; return !c || c.seedCost == null || __game.state.coins >= c.seedCost}); return aff.find(x=>o.includes(x))||aff[0]||null})()')
            if want: hit('seed:' + want); wt(1800)
            else: close()
        if day == 1: shot(f'd{day}-planted')
        if has('btn:water'): hit('btn:water'); wt(4000)
        shot(f'd{day}-growing')
        # a while later: everything ripe
        ev('__game._off += 15 * 60e3'); wt(1500); shot(f'd{day}-ripe')
        for i in ev('__game.state.plots.map((p,i)=>[p,i]).filter(([p,i])=>p.unlocked&&p.crop&&__game.status(i).kind==="ripe").map(x=>x[1])'):
            tap_plot(i); wt(2600)
        # orders
        hit('board'); wt(800); shot(f'd{day}-orders')
        for _ in range(3):
            ids = ev('__game.hits.filter(h=>h.id.startsWith("order:")).map(h=>h.id)')
            if not ids: break
            hit(ids[0]); wt(1600)
        wt(700); shot(f'd{day}-orders-after'); close()
        # cook one dish if possible
        hit('btn:pot'); wt(800); shot(f'd{day}-cook')
        rid = ev('(()=>{const h=__game.hits.find(h=>h.id.startsWith("recipe:")&&__game.canCookRecipe(h.id.slice(7))); return h?h.id:null})()')
        if rid:
            hit(rid); wt(600)
            for _ in range(40):
                if has('cook:step'): hit('cook:step'); wt(320)
                elif has('cook:done'): hit('cook:done'); wt(800); break
                else: wt(300)
            shot(f'd{day}-cooked')
        close(); close()
        # IGS-3: sell like a player — keep what open orders need, sell the rest at the pantry
        hit('btn:pot'); wt(800); hit('stove:pantry'); wt(700)
        for sid in ev('(()=>{const need=(__game.state.orders.list||[]).map(o=>o.cropId); return __game.hits.filter(h=>h.id.startsWith("sellall:")&&!need.includes(h.id.slice(8))).map(h=>h.id)})()'):
            if has(sid): hit(sid); wt(700)
        shot(f'd{day}-sold'); close(); close()
        # mail
        if ev('!!__game.mailReady') and has('mailbox'): hit('mailbox'); wt(900); shot(f'd{day}-mail')
        # pier: beach finds + 2 casts
        hit('btn:fish'); wt(2400); shot(f'd{day}-pier')
        for fid in ev('__game.hits.filter(h=>h.id.startsWith("find:")).map(h=>h.id)'): hit(fid); wt(900)
        for c in range(2):
            hit('fish:action'); wt(1100); ev('__game.fish.phase="waiting"; __game.fish.t=__game.fish.biteAt'); wt(250); hit('fish:action'); wt(1400)
            if c == 0: shot(f'd{day}-catch')
            wt(2600)
            if has('fish:card'): hit('fish:card'); wt(500)
        if has('fish:exit'): hit('fish:exit')
        else: ev('__game.exitFishing()')
        wt(2200)
        # sell some at the pantry
        hit('btn:shop'); wt(700); shot(f'd{day}-shop')
        # IGS-3d: a player with spare coins helps the village (keeps ~250 for seeds)
        wish = ev("(()=>{const L=__game.state.life||{}, d=(L.projects||{}); const P=[['pier_lights',600],['fish_net',1200],['market',2400],['lighthouse',3000],['festival',4800]].find(([id])=>!d[id]); return P && __game.state.coins >= P[1] + 250 ? P[0] : null})()")
        if wish:
            ev('(()=>{__game.panel.scroll = 99999})()'); wt(400)
            if hit('project:' + wish): wt(1200); shot(f'd{day}-wish-{wish}')
            else: close()
        else: close()
        if ev('!!__game.panel'): close()
        hit('btn:book'); wt(800); shot(f'd{day}-book')
        if has('book:claim'): hit('book:claim'); wt(900); shot(f'd{day}-book-claim')
        close()
        st = json.loads(ev('JSON.stringify({c:__game.state.coins, inv:__game.state.inventory, found:__game.state.stats.found, gifts:__game.state.life.catGifts, friends:__game.state.life.friends, wishes:__game.state.life.projects, book:__game.state.life.bookClaimed, harvested:__game.state.stats.harvested})'))
        log.append(('eod', day, st)); print('EOD', day, json.dumps({k: st[k] for k in ('c', 'harvested', 'wishes', 'friends', 'book')}, ensure_ascii=False), flush=True)
    hr = hs_report(ev); print('hero frames', hr['n'], 'drawn', hr['drawn'], 'bad', len(hr['bad']), hr['err'])
    if hr['bad'] or hr['err']: bad.append(('hero-position', hr['bad'][:5], hr['err']))
    print('errors', errs)
    for l in log: print(l)
    b.close()
print('issues', bad); sys.exit(1 if bad or errs else 0)
