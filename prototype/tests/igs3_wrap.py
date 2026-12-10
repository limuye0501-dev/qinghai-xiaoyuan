"""IGS-3d: every note / thank-you / letter / friend / cat / wish string through the REAL card renderer; flag short last lines. python3 tests/igs3_wrap.py OUTDIR"""
import sys, os, json
from playwright.sync_api import sync_playwright
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
P = '，。！？、：；）」』…'
bad = []; total = 0; multi = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h) in [(393, 852), (375, 667)]:
        pg = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2).new_page()
        pg.goto('http://localhost:8765/index.html?fresh=1'); pg.wait_for_function('window.__game'); pg.wait_for_timeout(600)
        xy = pg.evaluate("__game.hitCss('hero:girl')"); pg.mouse.click(*xy); pg.wait_for_timeout(400)
        xy = pg.evaluate("__game.hitCss('start')"); pg.mouse.click(*xy); pg.wait_for_timeout(3000)
        lines = pg.evaluate("""async () => { const C = (await import('/src/config.js')).CONFIG, X = await import('/src/game/extras.js'); const L = [];
          for (const v of C.orders.people) { for (const k of ['thanks','friendLines']) (v[k]||[]).forEach(s => L.push([v.face, s])); }
          (X.CAT_GIFTS||[]).forEach(c => L.push([null, c.line]));
          for (const p of Object.values(X.PROJECTS || {})) { if (p.thanks) L.push([p.face||null, p.thanks]); }
          return L; }""")
        src = open('src/game/extras.js').read()
        import re
        blk = src[src.index('const LETTERS'):src.index('};', src.index('const LETTERS'))]
        for face, body in re.findall(r"(\w+): \[([^\]]*)\]", blk):
            for s in re.findall(r"'([^']*)'", body): lines.append([face, s])
        pg.evaluate("globalThis.__wrapLog = []")
        for face, s in lines:
            pg.evaluate("([f,s]) => { const g = __game; g.toastObj = null; g.toastQ = []; g.note({ face: f, who: '测试', line: s }, 2); }", [face, s]); pg.wait_for_timeout(90)
        # wishes: open the shop and scroll to the bottom
        pg.evaluate("(()=>{ const g=__game; g.toastObj=null; g.toastQ=[]; g.state.coins = 5000; })()")
        xy = pg.evaluate("__game.hitCss('btn:shop')")
        if xy: pg.mouse.click(*xy); pg.wait_for_timeout(600)
        pg.evaluate("(()=>{ const g=__game; if (g.panel) { g.panel.scroll = 99999; } })()"); pg.wait_for_timeout(500)
        log = pg.evaluate("globalThis.__wrapLog")
        seen = set()
        for e in log:
            key = (e['str'], e['maxW'])
            if key in seen: continue
            seen.add(key); total += 1
            o = e['out']
            if len(o) > 1:
                multi.append((w, e['maxW'], o))
                last = o[-1]; core = len([c for c in last if c not in P])
                if core <= 3 or last[0] in P: bad.append((w, e['str'], o))
        print(w, h, 'strings checked', len(seen), 'shop desc seen', sum(1 for e in seen if e[1] < 400))
        pg.context.close()
    b.close()
json.dump({'total': total, 'bad': bad, 'multi': multi}, open(os.path.join(out, 'wrap-audit.json'), 'w'), ensure_ascii=False, indent=1)
print('bad', len(bad)); [print(x) for x in bad]

sys.exit(1 if bad else 0)
