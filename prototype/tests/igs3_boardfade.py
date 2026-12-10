"""IGS-3q: she stands still under the screen-fixed order board (player scrolled mid-job) -> board goes see-through. python3 tests/igs3_boardfade.py OUT"""
import sys, os
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True); bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, hero) in [(393, 852, 'girl'), (375, 667, 'boy')]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        ev = pg.evaluate; wt = pg.wait_for_timeout
        def hit(id):
            xy = ev('(id)=>__game.hitCss(id)', id)
            if xy: pg.mouse.click(xy[0], xy[1])
            return bool(xy)
        ev("__game.setHour(11)"); hit('hero:' + hero); wt(450); hit('start'); wt(3500)
        # idle her at plot 0's stand, then scroll the field so that stand sits under the board
        ev("()=>{const g=__game; g.toastObj=null; g.state.tutorial=g.state.tutorial||{}; g.state.tutorial.panned=true; const st=g.standOf(0); g.hero.pos={x:st.x,y:st.y}; g.hero.at=null; g.hero.state='idle'; g.hero.queue=[]; g.hero.moving=false;}")
        found = ev("()=>{const g=__game; for(let c=g.L.camMin;c<=g.L.camMax;c+=4){g.camY=c; if(g.heroOnBoard()) return c;} return null}")
        ev("(c)=>{const g=__game; if(c!=null) g.camY=c; g.camVel=0;}", found); wt(600)
        st = ev("({fade:__game.boardFade, want:__game.boardFadeWant, on:__game.heroOnBoard(), cam:__game.camY})")
        pg.screenshot(path=f'{out}/boardfade-{w}x{h}-{hero}.png')
        ev("()=>{const g=__game; g.camY=g.L.camDefault; const st=g.standOf(2); g.hero.pos={x:st.x,y:st.y};}"); wt(600); st2 = ev("({fade:__game.boardFade})")   # IGS-3r: then she stands clear (plot 2) -> board back
        print(hero, w, h, 'cam', found, st, 'after', st2, 'errs', errs)
        if found is None or st['fade'] < 0.9 or st2['fade'] > 0.1 or errs: bad.append((hero, st, st2, errs))
    b.close()
print('FAILS', bad); sys.exit(1 if bad else 0)
