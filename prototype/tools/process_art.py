#!/usr/bin/env python3
"""Turn raw AI-generated sheets in art-src/ into game assets in assets/.
Chroma-key the flat magenta background, split sheets into sprites, write
assets + src/game/atlas.js.  Re-runnable:  python3 tools/process_art.py"""
import json, os, sys
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art-src')
OUT = os.path.join(ROOT, 'assets')
CROPS = ['tomato', 'cabbage', 'carrot', 'strawberry', 'pumpkin', 'eggplant', 'corn', 'watermelon']

def key(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = im.shape
    border = np.concatenate([im[:10].reshape(-1, 3), im[-10:].reshape(-1, 3),
                             im[:, :10].reshape(-1, 3), im[:, -10:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    d = np.sqrt(((im - bg) ** 2).sum(-1))
    d = ndi.gaussian_filter(d, 0.6)
    t0, t1 = 22.0, 70.0
    lab, n = ndi.label(d < t1)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    reach = np.isin(lab, list(edge))
    # contaminated 1px ring just inside the sprite
    ring = ndi.binary_dilation(reach, iterations=2) & ~reach
    alpha = np.ones((h, w), np.float32)
    a_in = np.clip((d - t0) / (t1 - t0), 0, 1)
    alpha[reach] = a_in[reach]
    alpha[ring & (d < 120)] *= 0.55
    # enclosed magenta pockets (between leaves, arm gaps): hue test, not flood fill
    mag = (im[..., 2] - im[..., 1] > 30) & (im[..., 0] - im[..., 1] > 55) & (d < 85) & ~reach
    mag = ndi.binary_opening(mag, iterations=1) | (mag & (d < 40))
    alpha[mag] = 0
    ring2 = ndi.binary_dilation(mag, iterations=2) & ~mag
    alpha[ring2 & (d < 120)] *= 0.6
    reach = reach | mag
    alpha = ndi.gaussian_filter(alpha, 0.5)
    alpha[reach & (d < t0)] = 0
    # un-premultiply the bg colour out of semi-transparent pixels
    a3 = np.clip(alpha, 1e-3, 1)[..., None]
    mixed = (alpha < 0.98) & (alpha > 0)
    col = im.copy()
    col[mixed] = np.clip((im[mixed] - (1 - a3[mixed]) * bg) / a3[mixed], 0, 255)
    # kill remaining magenta spill on fringe pixels
    fr = ndi.binary_dilation(reach, iterations=4) & ~reach
    spill = fr & (col[..., 0] > col[..., 1] + 40) & (col[..., 2] > col[..., 1] + 25) & (col[..., 0] < 250)
    col[spill, 2] = np.minimum(col[spill, 2], col[spill, 1] + 10)
    rgba = np.dstack([col, alpha * 255]).clip(0, 255).astype(np.uint8)
    return rgba

def split(rgba, count, merge=28):
    a = rgba[..., 3] > 40
    m = ndi.binary_dilation(a, iterations=merge)
    lab, n = ndi.label(m)
    objs = ndi.find_objects(lab)
    comps = []
    for i, sl in enumerate(objs):
        area = (a[sl] & (lab[sl] == i + 1)).sum()
        if area > 800:
            comps.append((sl, area))
    comps.sort(key=lambda c: c[0][1].start)
    if len(comps) != count:
        raise SystemExit('expected %d comps, got %d' % (count, len(comps)))
    out = []
    for sl, _ in comps:
        sub = rgba[sl].copy()
        out.append(trim(sub))
    return out

def trim(sub, pad=2):
    ys, xs = np.where(sub[..., 3] > 6)
    y0, y1, x0, x1 = max(ys.min() - pad, 0), ys.max() + pad + 1, max(xs.min() - pad, 0), xs.max() + pad + 1
    return sub[y0:y1, x0:x1]

def scale(rgba, s):
    if s == 1: return Image.fromarray(rgba)
    f = rgba.astype(np.float32)
    f[..., :3] *= f[..., 3:4] / 255.0
    h, w = rgba.shape[:2]
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    chans = [np.asarray(Image.fromarray(f[..., i]).resize((nw, nh), Image.LANCZOS)) for i in range(4)]
    r = np.dstack(chans)
    al = np.clip(r[..., 3:4], 1e-3, 255)
    r[..., :3] = r[..., :3] * 255.0 / al
    return Image.fromarray(r.clip(0, 255).astype(np.uint8))

def save_png(im, path, quant=True):
    if quant:
        q = im.quantize(colors=256, method=Image.FASTOCTREE, dither=Image.NONE)
        q.save(path, optimize=True)
    else:
        im.save(path, optimize=True)

def strip(images, path, quant=True):
    pad = 2
    W = sum(i.width for i in images) + pad * (len(images) + 1)
    H = max(i.height for i in images)
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    frames, x = [], pad
    for im in images:
        sheet.alpha_composite(im, (x, H - im.height))
        frames.append(dict(x=x, y=H - im.height, w=im.width, h=im.height, ax=round(im.width / 2), ay=im.height - 3))
        x += im.width + pad
    save_png(sheet, path, quant)
    return frames

def main():
    atlas = {'crops': {}, 'chars': {}, 'ui': {}}
    CS = 1.0                    # full sheet res so large in-game crops stay sharp
    for c in CROPS:
        rgba = key(os.path.join(SRC, 'crop_%s_raw.jpg' % c))
        imgs = [scale(s, CS) for s in split(rgba, 4, merge=10)]
        f = strip(imgs, os.path.join(OUT, 'crops', c + '.png'))
        atlas['crops'][c] = dict(file='assets/crops/%s.png' % c, frames=f)
        print(c, [(i['w'], i['h']) for i in f])
    # plot (one image; locked variant = dimmed)
    p = trim(key(os.path.join(SRC, 'plot_raw.jpg')))
    pim = scale(p, 0.85)
    save_png(pim, os.path.join(OUT, 'ui', 'plot.png'))
    atlas['ui']['plot'] = dict(file='assets/ui/plot.png', w=pim.width, h=pim.height)
    arr = np.asarray(pim).astype(np.float32)
    g = arr[..., :3].mean(-1, keepdims=True)
    arr[..., :3] = (arr[..., :3] * 0.55 + g * 0.45) * 0.78
    lim = Image.fromarray(arr.clip(0, 255).astype(np.uint8))
    save_png(lim, os.path.join(OUT, 'ui', 'plot_locked.png'))
    atlas['ui']['plot_locked'] = dict(file='assets/ui/plot_locked.png', w=lim.width, h=lim.height)
    print('plot', pim.size)
    # characters
    g = split(key(os.path.join(SRC, 'girl_raw.jpg')), 2)
    gi = [scale(s, 0.62) for s in g]
    f = strip(gi, os.path.join(OUT, 'chars', 'girl.png'))
    atlas['chars']['girl'] = dict(file='assets/chars/girl.png', frames=f, names=['idle', 'water'])
    print('girl', [(i['w'], i['h']) for i in f])
    b = split(key(os.path.join(SRC, 'boy_raw.jpg')), 2)
    bo = [scale(x, 0.62) for x in b]
    f = strip(bo, os.path.join(OUT, 'chars', 'boy.png'))
    atlas['chars']['boy'] = dict(file='assets/chars/boy.png', frames=f, names=['idle', 'water'])
    print('boy', [(i['w'], i['h']) for i in f])
    ct = split(key(os.path.join(SRC, 'cat_raw.jpg')), 2)
    ci = [scale(s, 0.36) for s in ct]
    f = strip(ci, os.path.join(OUT, 'chars', 'cat.png'))
    atlas['chars']['cat'] = dict(file='assets/chars/cat.png', frames=f, names=['sit', 'sleep'])
    print('cat', [(i['w'], i['h']) for i in f])
    # buttons
    bt = split(key(os.path.join(SRC, 'buttons_raw.jpg')), 4, merge=8)
    bi = [scale(s, 0.8) for s in bt]
    f = strip(bi, os.path.join(OUT, 'ui', 'buttons.png'))
    atlas['ui']['buttons'] = dict(file='assets/ui/buttons.png', frames=f, names=['water', 'fish', 'pot', 'shop'])
    print('buttons', [(i['w'], i['h']) for i in f])
    # background
    bg = Image.open(os.path.join(SRC, 'farm_bg_raw.jpg')).convert('RGB').resize((750, 1334), Image.LANCZOS)
    bg = ImageEnhance.Color(bg).enhance(1.08)
    bg = ImageEnhance.Contrast(bg).enhance(1.05)
    bg = ImageEnhance.Brightness(bg).enhance(1.03)
    bg.save(os.path.join(OUT, 'bg.jpg'), quality=86, optimize=True)
    atlas['bg'] = dict(file='assets/bg.jpg', w=750, h=1334)
    with open(os.path.join(ROOT, 'src', 'game', 'atlas.js'), 'w') as fh:
        fh.write('// GENERATED by tools/process_art.py - do not edit\nexport const ATLAS = %s;\n' % json.dumps(atlas, indent=1))
    tot = 0
    for dp, _, fs in os.walk(OUT):
        for fn in fs: tot += os.path.getsize(os.path.join(dp, fn))
    print('assets total KB', tot // 1024)

    # field textures (continuous farmland) — patches atlas.js with field keys
    import subprocess
    subprocess.check_call([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'process_field.py')])
    subprocess.check_call([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'process_poses.py')])

if __name__ == '__main__':
    main()
