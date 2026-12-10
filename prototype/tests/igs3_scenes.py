"""IGS-3 look stills: day field, snow, night, night+snow. python3 tests/igs3_scenes.py OUTDIR [--size 393x852] [--hero girl] [--only day,snow,night,nightsnow]"""
import sys, os, argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--size', default='393x852'); ap.add_argument('--hero', default='girl'); ap.add_argument('--only', default='day,snow,night,nightsnow'); ap.add_argument('--tag', default=''); ap.add_argument('--unlock', default='')
a = ap.parse_args(); w, h = map(int, a.size.split('x')); os.makedirs(a.out, exist_ok=True)
SC = {'day': (11, 'clear'), 'snow': (11, 'snow'), 'night': (21.5, 'clear'), 'nightsnow': (21.5, 'snow'), 'dusk': (18.6, 'clear')}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&hour=11&weather=clear'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(500)
    ev = pg.evaluate
    def hit(id):
        xy = ev('(id)=>__game.hitCss(id)', id); assert xy, id; pg.mouse.click(xy[0], xy[1])
    hit('hero:' + a.hero); pg.wait_for_timeout(300)
    if ev('!!__game.hitCss("start")'): hit('start')
    pg.wait_for_timeout(1800)
    ev("""(()=>{const G=__game,S=G.state,now=G.now();S.tutorial.boardSeen=true;S.coins=400;
      const un=S.plots.map((p,i)=>p.unlocked?i:-1).filter(i=>i>=0);
      [['tomato',1e9],['carrot',1e9],['pepper',1e9],['strawberry',60]].forEach(([c,age],k)=>{const i=un[k];if(i==null)return;const p=S.plots[i];p.crop=c;p.plantedAt=now-age*1000;p.wateredAt=now-age*1000;p.quick=false;});
      if(G.panel)G.closePanel&&G.closePanel();})()""")
    for i in [int(v) for v in a.unlock.split(',') if v]: ev(f'__game.state.plots[{i}].unlocked=true')
    for nm in a.only.split(','):
        hr, wx = SC[nm]
        ev(f'__game.setHour({hr}); __game.setWeather("{wx}")'); pg.wait_for_timeout(2600)
        ev('__game.toasts && (__game.toasts.length=0)')
        pg.screenshot(path=os.path.join(a.out, f'{nm}{a.tag}-{a.size}-{a.hero}.png'))
    print('errors', errs); b.close()
