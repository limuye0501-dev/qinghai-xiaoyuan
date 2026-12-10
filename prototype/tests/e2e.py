"""Headless playthrough: select hero -> plant -> water -> ripen -> harvest, with screenshots.
Run:  python3 -m http.server 8765 &   then   python3 tests/e2e.py"""
import sys, json, os
from playwright.sync_api import sync_playwright
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'screenshots-review')
os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
errs = []; log = []; overlaps = []
def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name + '.png')); log.append(name)
    r = pg.evaluate(OVERLAP_JS)                                    # r11: no two labels may overlap, nothing clipped, nothing under the Dynamic Island
    if r['overlaps'] or r['clipped'] or r['island']: overlaps.append((name, r['overlaps'], r['clipped'], r['island']))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2)
    pg = ctx.new_page()
    pg.add_init_script('globalThis.__textLog = [];')
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    URL = 'http://localhost:8765/index.html?fresh=1&hour=12'   # fixed midday light so screenshots compare across runs (day cycle has its own stills)
    pg.goto(URL); pg.wait_for_function('window.__game'); pg.wait_for_timeout(700)
    def click_hit(id):
        xy = pg.evaluate('(id)=>__game.hitCss(id)', id); assert xy, 'no hit ' + id
        pg.mouse.click(xy[0], xy[1]); return xy
    def click_plot(i):
        pg.wait_for_function('!__game.cine.zooming', timeout=20000)      # while the harvest close-up is zoomed in, screen taps map through the zoom (a player taps what they see); tests tap unzoomed positions
        xy = pg.evaluate('(i)=>__game.plotCss(i)', i); pg.mouse.click(xy[0], xy[1])
    def until(js, ms=40000):
        try: pg.wait_for_function(js, timeout=ms, polling=30)
        except Exception:
            print('TIMEOUT waiting for', js, pg.evaluate('JSON.stringify({s:__game.hero.state,q:__game.hero.queue.length,h:__game.pa.map(p=>p.harv),k:__game.pa.map(p=>p.kind),act:__game.heroAct})')); raise
    HERO_FREE = "(()=>{const h=__game.hero;return h.queue.length===0&&h.state!=='toTask'&&h.state!=='work'})()"
    def state(): return pg.evaluate('JSON.parse(JSON.stringify({c:__game.state.coins,inv:__game.state.inventory,hero:__game.state.hero,plots:__game.state.plots.map(p=>p.crop?[p.crop,!!p.wateredAt]:null),mode:__game.mode}))')
    shot(pg, '00-character-select')
    click_hit('hero:boy'); pg.wait_for_timeout(500); shot(pg, '01-character-selected')
    click_hit('start'); pg.wait_for_timeout(1900); shot(pg, '02-empty-garden')
    assert state()['mode'] == 'play' and state()['hero'] == 'boy'
    # plant tomato in the middle plot of row 3 (indices 3-8 are unlocked; 0-2 are coin-locked wasteland)
    click_plot(7); pg.wait_for_timeout(600); shot(pg, '03-seed-sheet')
    click_hit('seed:tomato'); pg.wait_for_timeout(450); shot(pg, '04w-hero-walks-to-plot')
    until('__game.pa[7].sow && __game.pa[7].sow.t>=0.14'); shot(pg, '04a-sow-dig')
    until('!__game.pa[7].sow||__game.pa[7].sow.t>=0.5'); shot(pg, '04b-sow-seeds-arc')
    until('!__game.pa[7].sow||__game.pa[7].sow.t>=0.8'); shot(pg, '04c-sow-pat')
    until('!__game.pa[7].hideCrop'); pg.wait_for_timeout(250); shot(pg, '04-plant-pop'); pg.wait_for_timeout(500)
    for i, c in [(3, 'carrot'), (4, 'strawberry'), (5, 'cabbage'), (6, 'eggplant'), (8, 'pumpkin')]:
        click_plot(i); pg.wait_for_timeout(450); click_hit('seed:' + c); pg.wait_for_timeout(300)
    until('__game.pa.every(p=>!p.hideCrop)'); pg.wait_for_timeout(1700); shot(pg, '05-planted-thirsty')   # hero finishes the queue and walks home
    st = state(); assert sum(1 for x in st['plots'] if x) == 6, st
    click_hit('btn:water'); until("__game.heroAct&&__game.heroAct.kind==='water'"); pg.wait_for_timeout(200); shot(pg, '06a-watering-pour'); pg.wait_for_timeout(250); shot(pg, '06-watering-droplets')
    until(HERO_FREE); pg.wait_for_timeout(1500); shot(pg, '07-growing-wet')
    assert all(x[1] for x in state()['plots'] if x)
    click_plot(7); pg.wait_for_timeout(500); shot(pg, '08-info-bubble'); pg.mouse.click(215, 120); pg.wait_for_timeout(400)
    # fast-forward: ~35% of 2-5min crops -> stage change
    pg.evaluate('__game.debugFF(90e3, true)'); pg.wait_for_timeout(260); shot(pg, '09a-growth-pop'); pg.wait_for_timeout(500); shot(pg, '09-growing-stage-up')
    pg.evaluate('__game.debugFF(1200e3, true)'); pg.wait_for_timeout(900); shot(pg, '10-ripe')
    coins0 = state()['c']
    click_plot(7); assert pg.evaluate("__game.cine.kind==='full'"), 'first harvest of a crop type gets the full close-up'; pg.wait_for_timeout(500); shot(pg, '11w-closeup-zooming-in'); until('!__game.pa[7].harv||__game.pa[7].harv.t>=0.1'); shot(pg, '11a-harvest-anticipate'); until('!__game.pa[7].harv||__game.pa[7].harv.t>=0.3'); shot(pg, '11b-harvest-pull'); until('!__game.pa[7].harv||__game.pa[7].harv.t>=0.44'); shot(pg, '11c-harvest-pop'); pg.wait_for_timeout(260); shot(pg, '11-harvest-moment-produce-flying'); pg.wait_for_timeout(300); shot(pg, '11d-harvest-landing')
    bad = pg.evaluate('''()=>new Promise(res=>{const bad=[];const f=()=>{const g=__game,T=g.toastObj;if(!g.cine.active)return res(bad);
      if(g.cine.kind==='full'&&g.cine.p>0.3&&T&&!T.leaving&&T.a.v>0.05)bad.push(T.text);requestAnimationFrame(f)};f()})''')
    assert not bad, ('a toast showed over the close-up', bad[:3])
    pg.wait_for_function('!__game.cine.active', timeout=12000)
    pg.wait_for_timeout(900); shot(pg, '12-after-harvest')
    st = state(); print('coins', coins0, '->', st['c'], 'inv', st['inv']); assert st['c'] == coins0, 'harvest must not pay coins'; assert st['inv'].get('tomato') == 3
    # tap-through while zoomed: during a full close-up, a tap on another ripe plot (where the player SEES it, through the zoom)
    # skips the close-up AND harvests that plot
    pg.wait_for_timeout(8600)                                              # past the "rapid repeat" window, so the first carrot gets the full close-up
    click_plot(3); assert pg.evaluate("__game.cine.kind==='full'"), 'first carrot: full close-up'
    until("__game.cine.state==='hold'", 8000)
    tgt = pg.evaluate('''(()=>{const g=__game,v=g.cineView(),s=g.L.scale;for(const j of [4,5,6,8]){const P=g.plotScreen(j),m=g.cine.map(v,P.x,P.y);const x=m.x*s,y=m.y*s;if(x>20&&x<410&&y>140&&y<760)return [j,x,y];}return null})()''')
    assert tgt, 'no ripe neighbour visible while zoomed'
    j = tgt[0]; pg.mouse.click(tgt[1], tgt[2]); pg.wait_for_timeout(60)
    tt = pg.evaluate('(j)=>({st:__game.cine.state,crop:__game.state.plots[j].crop,q:__game.hero.queue.map(t=>t.plot)})', j)
    assert tt['crop'] is None and tt['st'] in ('out', 'idle'), ('tap-through while zoomed', j, tt); print('tap-through while zoomed OK: plot', j, tt)
    shot(pg, '11x-tap-through-while-zoomed')
    for i in (4, 5, 6, 8):
        if i != j: click_plot(i); pg.wait_for_timeout(120)
    until('__game.pa.every(p=>!p.harv)'); pg.wait_for_timeout(900)
    st = state(); assert st['c'] == coins0 and sum(st['inv'].values()) == 3 + 2 + 4 + 2 + 3 + 2, st
    click_hit('btn:pot'); pg.wait_for_timeout(500); shot(pg, '13a-stove'); click_hit('stove:pantry'); pg.wait_for_timeout(600); shot(pg, '13-pantry-counts')
    click_hit('sellall:strawberry'); pg.wait_for_timeout(260); shot(pg, '13b-sell-moment-coins-flying'); pg.wait_for_timeout(1100)
    st = state(); assert st['c'] == coins0 + 80 and 'strawberry' not in st['inv'], st
    click_hit('sell1:tomato'); pg.wait_for_timeout(900); st = state(); assert st['c'] == coins0 + 80 + 15 and st['inv']['tomato'] == 2, st
    hl = pg.evaluate('__game.hapticLog'); print('haptics', sorted(set(hl)))
    for need in ('dig:rigid', 'water:soft', 'grip:soft', 'pop:medium', 'coin:light', 'basket:soft'): assert need in hl, ('haptic tier missing', need)
    shot(pg, '13c-pantry-after-sell'); click_hit('close'); pg.wait_for_timeout(400)
    # order board: plant a known slip, deliver from pantry (tomato left after sell1)
    pg.evaluate('''()=>{const s=__game.state;s.orders.list=[{id:99,cropId:'tomato',qty:1,payout:20,who:'小海',note:'试吃'}];s.orders.nextId=100;}''')
    click_hit('board'); pg.wait_for_timeout(450); shot(pg, '13d-orders-sheet')
    assert pg.evaluate("__game.panel&&__game.panel.type==='orders'")
    coins1 = state()['c']; click_hit('order:99'); pg.wait_for_timeout(1200)
    st = state(); assert st['c'] == coins1 + 20 and st['inv'].get('tomato', 0) == 1, ('deliver', st, coins1)
    shot(pg, '13e-order-delivered'); 
    if pg.evaluate("__game.panel"): click_hit('close'); pg.wait_for_timeout(300)
    click_hit('btn:shop'); pg.wait_for_timeout(600); shot(pg, '14a-shop-decor'); click_hit('shop:iap'); pg.wait_for_timeout(500); shot(pg, '14-full-version-sheet'); click_hit('iap:buy'); pg.wait_for_timeout(1500); shot(pg, '15-full-version-unlocked'); click_hit('close'); pg.wait_for_timeout(400)
    pg.evaluate('__game.focusPlot(13)'); pg.wait_for_timeout(300); shot(pg, '19-panned-down'); pg.evaluate('__game.state.coins = Math.max(__game.state.coins, __game.nextUnlockCost() + 50)'); nx = pg.evaluate('__game.nextUnlockPlot()'); pg.evaluate(f'__game.focusPlot({nx})'); pg.wait_for_timeout(250); click_plot(nx); pg.wait_for_timeout(500); shot(pg, '16-unlock-plot-dialog'); click_hit('dlg:yes'); pg.wait_for_timeout(900); shot(pg, '17-plot-unlocked'); assert pg.evaluate('__game.state.plots.filter(p=>p.unlocked).length') == 9, 'a whole row (3 plots) is dug at once'
    # persistence: reload (no fresh) keeps hero, coins, plots
    before = state(); pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(900)
    after = state(); assert before['c'] == after['c'] and before['hero'] == after['hero'] and before['plots'] == after['plots'], (before, after)
    shot(pg, '18-after-reload')
    print('save/reload OK')
    # settings sheet: gear in the top-right, persists close-up / sfx / haptics / volume
    click_hit('btn:settings'); pg.wait_for_timeout(500); shot(pg, '20-settings-sheet')
    assert pg.evaluate("__game.panel && __game.panel.type==='settings'")
    click_hit('set:haptics'); pg.wait_for_timeout(200)
    assert pg.evaluate('__game.settings.v.haptics') is False
    click_hit('set:haptics'); pg.wait_for_timeout(150)
    assert pg.evaluate('__game.settings.v.haptics') is True
    click_hit('close'); pg.wait_for_timeout(300)
    print('screens:', log); print('console errors:', errs); print('text overlaps:', overlaps)
    b.close()
sys.exit(1 if errs or overlaps else 0)
