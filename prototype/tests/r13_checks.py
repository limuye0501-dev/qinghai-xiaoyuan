"""r13 feature walk: new crops ripe + harvest, beach finds, cat gift, book reward, villager slips, new fish card, mailbox.
python3 tests/r13_checks.py [--size 393x852] [--hero girl]"""
import sys, os, argparse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from overlap_js import OVERLAP_JS
ap = argparse.ArgumentParser(); ap.add_argument('--size', default='393x852'); ap.add_argument('--hero', default='girl'); ap.add_argument('--out', default='screenshots-review/r13/checks'); a = ap.parse_args()
w, h = map(int, a.size.split('x')); d = os.path.join(a.out, f'{a.size}-{a.hero}'); os.makedirs(d, exist_ok=True); bad = []; log = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page(); pg.add_init_script('globalThis.__textLog = [];')
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&hour=11&weather=clear'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
    ev = pg.evaluate; wt = pg.wait_for_timeout; n = [0]
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id); assert xy, 'no hit ' + id + ' ' + str(ev('__game.hits.map(h=>h.id)')); pg.mouse.click(xy[0], xy[1])
    def close():
        if ev('!!__game.hitCss("close")'): hit('close')
        wt(500)
    def shot(nm, check=True):
        n[0] += 1; r = ev(OVERLAP_JS); pg.screenshot(path=os.path.join(d, f'{n[0]:02d}-{nm}.png'))
        if check and (r['overlaps'] or r['clipped'] or r['island']): bad.append((nm, r))
    hit('hero:' + a.hero); wt(450); hit('start') if ev('!!__game.hitCss("start")') else None; wt(1500)
    ev('__game.state.tutorial.boardSeen=true; __game.state.ent={full:true}; __game.state.coins=900; __game.state.stats.harvested=5')
    if ev('!!__game.panel'): close()
    # 1. potato + pepper ripe in the beds
    ev("""(()=>{const S=__game.state,now=__game.now();[[3,'potato'],[4,'pepper'],[5,'corn']].forEach(([i,c])=>{const p=S.plots[i];p.crop=c;p.plantedAt=now-1e9;p.wateredAt=now-1e9;p.quick=false;});})()""")
    wt(1200); shot('ripe-potato-pepper')
    ev('(i)=>__game.focusPlot(i)', 3); wt(60); xy = ev('(i)=>__game.plotCss(i)', 3); pg.mouse.click(xy[0], xy[1]); wt(900); shot('harvest-potato-mid'); wt(2600); shot('harvest-potato-after')
    log.append(('inv potato', ev('__game.state.inventory && __game.state.inventory.potato')))
    # 2. orders slip with villager faces
    if ev('!!__game.panel'): hit('scrim') if ev('!!__game.hitCss("scrim")') else None; wt(400)
    hit('board'); wt(700); shot('orders-faces'); close()
    # 3. cat gift (forced due)
    ev('__game.state.life.catGiftAt = __game.now() - 1e9'); wt(9000); shot('cat-gift')
    log.append(('catGifts', ev('__game.state.life.catGifts')))
    wt(4000)
    # 4. book reward strip (have >= 6 entries)
    if ev('!!__game.panel'): close()
    hit('btn:book'); wt(800); shot('book')
    ev('__game.panel.scroll = __game.panel.scrollMax'); wt(400); shot('book-bottom'); ev('__game.panel.scroll = 0'); wt(300)
    if ev('!!__game.hitCss("book:claim")'): hit('book:claim'); wt(900); shot('book-claimed')
    log.append(('bookClaimed', ev('JSON.stringify(__game.state.life.bookClaimed)')))
    close()
    # 5. mailbox letter
    ev("if(!__game.state.decor)__game.state.decor={placed:{}}; __game.state.decor.placed.mailbox=true; __game.state.life.mailDay=null")
    wt(2500); shot('mailbox-flag')
    if ev('!!__game.hitCss("mailbox")'): hit('mailbox'); wt(700); shot('mail-note', False)
    log.append(('mail', ev('JSON.stringify([__game.mailReady, __game.state.life.mailDay])')))
    wt(4500)
    # 6. pier: beach finds + new fish card (night squid)
    hit('btn:fish'); wt(2400); shot('pier-finds')
    nf = ev('__game.hits.filter(h=>h.id.startsWith("find:")).map(h=>h.id)'); log.append(('finds', nf))
    if nf: hit(nf[0]); wt(1200); shot('find-picked', False)
    ev('__game.setHour(21.5)'); wt(800)
    hit('fish:action'); wt(1000)
    ev('__game.fish.phase="waiting"; __game.fish.t=__game.fish.biteAt; __game.fish.fish = (window.__CONFIG_FISH||null) || __game.fish.fish')
    ev("(()=>{const F=__game.fish; const id='squid'; if(F.fish) F.fish = Object.assign({}, F.fish, {id}); F.fishId=id; })()")
    wt(250); hit('fish:action'); wt(1200); shot('catch-night'); wt(2500); shot('after-night')
    log.append(('fishBest', ev('JSON.stringify(__game.state.stats.fishBest)')))
    print('errors', errs); print('log', log)
    b.close()
print('issues', bad); sys.exit(1 if bad or errs else 0)
