#!/usr/bin/env python3
"""r11 art: cat walk cycle, fish / dish / decor item sheets, pier background.
Raw sheets live in art-src/*_raw.jpg (flat magenta bg). Writes assets + src/game/atlas_r11.js.  Re-runnable."""
import os, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from process_art import key, trim, scale, strip, save_png, SRC, OUT, ROOT

def comps(rgba, merge, min_area=1500):
    a = rgba[..., 3] > 40
    lab, n = ndi.label(ndi.binary_dilation(a, iterations=merge))
    out = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        if (a[sl] & (lab[sl] == i + 1)).sum() > min_area:
            sub = rgba[sl].copy(); sub[..., 3] = np.where(lab[sl] == i + 1, sub[..., 3], 0); out.append((sl, trim(sub)))
    return out

def rows_then_x(cs, nrows):
    cs = sorted(cs, key=lambda c: c[0][0].start)
    if nrows == 1: return sorted(cs, key=lambda c: c[0][1].start)
    per = len(cs) // nrows; res = []
    for r in range(nrows): res += sorted(cs[r * per:(r + 1) * per], key=lambda c: c[0][1].start)
    return res

def desteam(rgba):   # steam wisps pick up the magenta key colour: make them soft white
    r, g, b, a = [rgba[..., i].astype(np.int32) for i in range(4)]
    m = ((r - g > 25) & (b - g > 5) & (a < 250)) | ((r - g > 18) & (g > 90) & (a < 170))
    rgba[m, 0] = 255; rgba[m, 1] = 250; rgba[m, 2] = 244; rgba[m, 3] = (a[m] * 0.75).astype(np.uint8)
    return rgba

def sheet(name, raw, count, merge, nrows, target, sub='ui', fix=None):
    rg = key(os.path.join(SRC, raw)); rg = fix(rg) if fix else rg
    cs = rows_then_x(comps(rg, merge), nrows)
    if len(cs) != count: raise SystemExit(f'{name}: expected {count}, got {len(cs)} ' + str([c[1].shape for c in cs]))
    ims = []
    for _, im in cs:
        s = target / max(im.shape[0], im.shape[1]) if target else 1
        ims.append(scale(im, s))
    f = strip(ims, os.path.join(OUT, sub, name + '.png'))
    print(name, [(i['w'], i['h']) for i in f]); return f

def cat_walk():
    cs = rows_then_x(comps(key(os.path.join(SRC, 'cat_walk_raw.jpg')), 8), 1)
    if len(cs) != 4: raise SystemExit('cat walk: got %d' % len(cs))
    ims = [scale(im, 0.9) for _, im in cs]
    # common baseline + same canvas so frames don't jitter: pad every frame to the max box, feet on the bottom, centred on the body
    W = max(i.width for i in ims); H = max(i.height for i in ims)
    out = []
    for im in ims:
        c = Image.new('RGBA', (W, H), (0, 0, 0, 0)); c.alpha_composite(im, ((W - im.width) // 2, H - im.height)); out.append(c)
    f = strip(out, os.path.join(OUT, 'chars', 'cat_walk.png'), quant=False)
    print('cat_walk', [(i['w'], i['h']) for i in f]); return f

def pier():
    im = Image.open(os.path.join(SRC, 'pier_bg_raw.jpg')).convert('RGB')
    w = 750; h = round(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS); im.save(os.path.join(OUT, 'pier.jpg'), quality=88)
    print('pier', im.size); return dict(file='assets/pier.jpg', w=w, h=h)

def fish_pose(hero, raw, target=300, mult=(1, 1, 1, 1)):
    """Seated fishing poses (waiting, cast, bite, reel): rod held in both hands as painted. Frames share one canvas aligned at the seat,
    and each frame records the rod tip (tx,ty as fractions of the frame) so the line can leave from it."""
    cs = rows_then_x(comps(key(os.path.join(SRC, raw)), 10), 1)
    if len(cs) != 4: raise SystemExit('fish pose %s: got %d' % (hero, len(cs)))
    def body_h(im):      # hair top -> sandals: the rod must not decide how big she is
        a = im[..., 3] > 150; dark = a & (im[..., :3].astype(int).sum(-1) < 190); ys = np.nonzero(dark.any(1))[0]
        return im.shape[0] - ys.min()
    ims = [scale(im, target * 0.84 / body_h(im) * m) for (_, im), m in zip(cs, mult)]       # body (hair->feet) = 0.84*target for every pose
    W = max(i.width for i in ims); H = max(i.height for i in ims)
    out, tips = [], []
    for im in ims:
        a = np.asarray(im)[..., 3] > 110
        ys, xs = np.nonzero(a); xm = xs.max(); ty = ys[xs >= xm - 1].min()
        if len(out) == 1 and hero == 'boy': ty = ys.min(); xm = xs[ys <= ty + 1].max()       # his cast frame swings the rod back over the shoulder: tip is the top
        c = Image.new('RGBA', (W, H), (0, 0, 0, 0)); c.alpha_composite(im, (0, H - im.height)); out.append(c)
        tips.append((xm / W, (ty + H - im.height) / H))
    f = strip(out, os.path.join(OUT, 'chars', hero + '_fish.png'), quant=False)
    for fr, (tx, ty) in zip(f, tips):
        fr['tx'] = round(tx, 4); fr['ty'] = round(ty, 4); fr['ax'] = round(W * 0.34); fr['ay'] = round(H * 0.56)    # seat point (hip), the pier edge
    print(hero + '_fish', [(i['w'], i['h']) for i in f], tips); return dict(file='assets/chars/%s_fish.png' % hero, frames=f)

def main():
    A = {}
    A['catWalk'] = dict(file='assets/chars/cat_walk.png', frames=cat_walk())
    A['fish'] = dict(file='assets/ui/fish.png', ids=['sardine', 'mackerel', 'bream', 'snapper', 'moonfish'], frames=sheet('fish', 'fish_raw.jpg', 5, 10, 1, 150))
    A['dishes'] = dict(file='assets/ui/dishes.png', ids=['tomato_stir', 'carrot_soup', 'garden_stew', 'grill_sardine', 'harbor_soup', 'bream_bowl'], frames=sheet('dishes', 'dishes_raw.jpg', 6, 7, 1, 150, fix=desteam))
    A['decor'] = dict(file='assets/ui/decor.png', ids=['flower_pot', 'stool', 'path_stones', 'well_flowers', 'lantern', 'fence', 'cat_bed', 'bunting'], frames=sheet('decor', 'decor_raw.jpg', 8, 14, 2, 180))
    A['pier'] = pier()
    A['fishPose'] = {h: fish_pose(h, h + '_fish_raw.jpg', mult=(1, 1.15, 1, 1.15) if h == 'boy' else (1, 1, 1, 1)) for h in ('girl', 'boy') if os.path.exists(os.path.join(SRC, h + '_fish_raw.jpg'))}
    js = '// generated by tools/process_r11.py — do not edit\nexport const ATLAS_R11 = ' + json.dumps(A, indent=1) + ';\n'
    open(os.path.join(ROOT, 'src', 'game', 'atlas_r11.js'), 'w').write(js); print('atlas_r11.js written')

if __name__ == '__main__': main()
