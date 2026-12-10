"""Quick day-cycle stills (dawn / day / golden / night) for tuning the light. Writes review-tmp/day-*.png and a grid."""
import os
from playwright.sync_api import sync_playwright
from PIL import Image
O = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'review-tmp'); os.makedirs(O, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2).new_page()
    pg.goto('http://localhost:8765/index.html?fresh=1&manual=1&hero=girl'); pg.wait_for_function('window.__game')
    pg.evaluate('()=>{for(let k=0;k<200;k++)__game.tick(1/24)}')
    names = []
    for h in (6.3, 12, 17.9, 22.5):
        pg.evaluate('(h)=>{__game.setHour(h);for(let k=0;k<10;k++)__game.tick(1/24)}', h); f = os.path.join(O, 'day-%s.png' % h); pg.screenshot(path=f); names.append(f)
    b.close()
ims = [Image.open(n).convert('RGB').crop((0, 0, 860, 1300)).resize((430, 650)) for n in names]
W = Image.new('RGB', (860, 1300)); [W.paste(im, ((i % 2) * 430, (i // 2) * 650)) for i, im in enumerate(ims)]; W.save(os.path.join(O, 'day-grid.png'))
