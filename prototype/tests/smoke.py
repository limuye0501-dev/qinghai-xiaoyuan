import sys, json
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    ctx=b.new_context(viewport={'width':430,'height':932},device_scale_factor=2,has_touch=False)
    pg=ctx.new_page()
    pg.on('console',lambda m: errs.append(m.type+': '+m.text) if m.type in('error','warning') else None)
    pg.on('pageerror',lambda e: errs.append('pageerror: '+str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&debug=1')
    pg.wait_for_function('window.__game')
    pg.wait_for_timeout(800)
    pg.screenshot(path='/tmp/s1.png')
    print(errs)
    b.close()
