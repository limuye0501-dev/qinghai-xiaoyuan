"""Round-5 stills: dawn/day/golden/night (uniform grade) + the settings sheet.
Writes screenshots-review/r5-girl/ and a review grid under review-tmp/ (project folder, not /tmp).
Run: python3 -m http.server 8765 & ; python3 tests/r5_stills.py
"""
import os
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'screenshots-review', 'r5-girl')
REV = os.path.join(ROOT, 'review-tmp')
os.makedirs(OUT, exist_ok=True); os.makedirs(REV, exist_ok=True)
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1&hero=girl&hour=12')
    pg.wait_for_function('window.__game')
    pg.evaluate('()=>{for(let k=0;k<220;k++)__game.tick(1/24)}')   # first-launch breath + cat greet settle
    names = []
    for h, name in [(6.3, '04-dawn'), (12, '05-day'), (17.9, '06-golden-hour'), (22.5, '07-night')]:
        pg.evaluate('(h)=>{__game.setHour(h);for(let k=0;k<16;k++)__game.tick(1/24)}', h)
        path = os.path.join(OUT, name + '.png'); pg.screenshot(path=path); names.append((name, path))
    pg.evaluate('()=>{__game.setHour(12);for(let k=0;k<8;k++)__game.tick(1/24)}')
    # open settings
    xy = pg.evaluate("()=>__game.hitCss('btn:settings')"); assert xy, errs
    pg.mouse.click(xy[0], xy[1])
    pg.evaluate('()=>{for(let k=0;k<14;k++)__game.tick(1/24)}')
    pg.screenshot(path=os.path.join(OUT, '20-settings-sheet.png'))
    print('errors', errs); b.close()
# grids for review
def load(n, box=(0, 0, 860, 1300), size=(430, 650)):
    return Image.open(os.path.join(OUT, n + '.png')).convert('RGB').crop(box).resize(size)
ims = [load(n) for n in ('04-dawn', '05-day', '06-golden-hour', '07-night')]
W = Image.new('RGB', (860, 1300));
[W.paste(im, ((i % 2) * 430, (i // 2) * 650)) for i, im in enumerate(ims)]
W.save(os.path.join(REV, 'r5-day-grid.png'))
# also a taller full-phone strip of the four times + settings
full = [Image.open(os.path.join(OUT, n + '.png')).convert('RGB').resize((430, 932)) for n in ('04-dawn', '05-day', '06-golden-hour', '07-night', '20-settings-sheet')]
S = Image.new('RGB', (430 * 5, 932));
[S.paste(im, (430 * i, 0)) for i, im in enumerate(full)]
S.save(os.path.join(REV, 'r5-review-strip.png'))
print('wrote', OUT)
