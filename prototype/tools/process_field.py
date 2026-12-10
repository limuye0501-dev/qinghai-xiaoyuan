#!/usr/bin/env python3
"""Field textures + sprites (soil, wet soil, wasteland, grass tufts, stones). Patches atlas.js ('field' key).
Safe to re-run (called at the end of process_art.py)."""
import json, os, re
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art-src', 'field')
OUT = os.path.join(ROOT, 'assets', 'ui')
os.makedirs(OUT, exist_ok=True)

def key(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = im.shape
    border = np.concatenate([im[:10].reshape(-1, 3), im[-10:].reshape(-1, 3), im[:, :10].reshape(-1, 3), im[:, -10:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    d = ndi.gaussian_filter(np.sqrt(((im - bg) ** 2).sum(-1)), 0.6)
    t0, t1 = 22.0, 70.0
    lab, _ = ndi.label(d < t1)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    reach = np.isin(lab, list(edge))
    alpha = np.ones((h, w), np.float32)
    alpha[reach] = np.clip((d - t0) / (t1 - t0), 0, 1)[reach]
    mag = (im[..., 2] - im[..., 1] > 30) & (im[..., 0] - im[..., 1] > 55) & (d < 85) & ~reach
    alpha[mag] = 0
    reach = reach | mag
    alpha = ndi.gaussian_filter(alpha, 0.5)
    alpha[reach & (d < t0)] = 0
    a3 = np.clip(alpha, 1e-3, 1)[..., None]
    mixed = (alpha < 0.98) & (alpha > 0)
    col = im.copy()
    col[mixed] = np.clip((im[mixed] - (1 - a3[mixed]) * bg) / a3[mixed], 0, 255)
    return np.dstack([col, alpha * 255]).clip(0, 255).astype(np.uint8)

def sprites(rgba, min_area, sort_key):
    mask = rgba[..., 3] > 50
    lab, n = ndi.label(mask)
    comps = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        area = int((mask[sl] & (lab[sl] == i + 1)).sum())
        if area >= min_area: comps.append((sl, area, i + 1))
    comps.sort(key=sort_key)
    out = []
    for sl, area, idx in comps:
        piece = rgba[sl].copy(); piece[lab[sl] != idx, 3] = 0
        ys, xs = np.where(piece[..., 3] > 6)
        out.append(Image.fromarray(piece[max(ys.min() - 2, 0):ys.max() + 3, max(xs.min() - 2, 0):xs.max() + 3]))
    return out

def strip(images, path):
    pad = 2; W = sum(i.width for i in images) + pad * (len(images) + 1); H = max(i.height for i in images)
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); frames, x = [], pad
    for im in images:
        sheet.alpha_composite(im, (x, H - im.height))
        frames.append(dict(x=x, y=H - im.height, w=im.width, h=im.height, ax=round(im.width / 2), ay=im.height - 3)); x += im.width + pad
    sheet.save(path, optimize=True); return frames

def seamless(im, blend=96):
    a = np.asarray(im.convert('RGB')).astype(np.float32); h, w = a.shape[:2]; out = a.copy()
    for i in range(blend):
        wgt = 0.5 - 0.5 * np.cos((1 - (i + 0.5) / blend) * np.pi)
        out[:, i] = out[:, i] * (1 - wgt) + a[:, w - blend + i] * wgt
        out[:, w - blend + i] = out[:, w - blend + i] * (1 - wgt) + a[:, i] * wgt
    b = out.copy()
    for i in range(blend):
        wgt = 0.5 - 0.5 * np.cos((1 - (i + 0.5) / blend) * np.pi)
        b[i] = b[i] * (1 - wgt) + out[h - blend + i] * wgt
        b[h - blend + i] = b[h - blend + i] * (1 - wgt) + out[i] * wgt
    return Image.fromarray(b.clip(0, 255).astype(np.uint8))

tex = {}
for name, src in [('soilDry', 'soil_dry_raw.jpg'), ('soilWet', 'soil_wet_raw.jpg'), ('soilWaste', 'wasteland_raw.jpg')]:
    im = seamless(Image.open(os.path.join(SRC, src)))
    fn = {'soilDry': 'soil_dry.png', 'soilWet': 'soil_wet.png', 'soilWaste': 'soil_waste.png'}[name]
    im.save(os.path.join(OUT, fn), optimize=True); tex[name] = dict(file='assets/ui/' + fn, w=im.width, h=im.height)

tufts = sprites(key(os.path.join(SRC, 'grass_tufts_raw.jpg')), 180, lambda c: (c[0][0].start > 400, c[0][1].start))
tufts = [t for t in tufts if t.width < 300]          # drop merged clumps
tex['tufts'] = dict(file='assets/ui/grass_tufts.png', frames=strip(tufts, os.path.join(OUT, 'grass_tufts.png')))
stones = sprites(key(os.path.join(SRC, 'stones_raw.jpg')), 150, lambda c: (c[0][0].start // 200, c[0][1].start))
tex['stones'] = dict(file='assets/ui/stones.png', frames=strip(stones, os.path.join(OUT, 'stones.png')))
print('tufts', len(tufts), 'stones', len(stones), [(s.width, s.height) for s in stones])

# harvested produce icons (one per crop, same order as config crops) -> atlas.produce
IDS = ['tomato', 'carrot', 'cabbage', 'strawberry', 'eggplant', 'pumpkin', 'corn', 'watermelon']
prod = sprites(key(os.path.join(SRC, 'produce_raw.jpg')), 800, lambda c: (c[0][0].start // 288, c[0][1].start))
assert len(prod) == 8, len(prod)
norm = []
for im in prod:
    k = min(190 / (im.width * im.height) ** 0.5, 230 / max(im.size))
    norm.append(im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS))
pf = strip(norm, os.path.join(OUT, 'produce.png'))
tex['produce'] = dict(file='assets/ui/produce.png', frames={i: f for i, f in zip(IDS, pf)})
print('produce', [(i, f['w'], f['h']) for i, f in zip(IDS, pf)])

ap = os.path.join(ROOT, 'src', 'game', 'atlas.js'); text = open(ap).read()
i0, i1 = text.index('{'), text.rindex('}')
atlas = json.loads(text[i0:i1 + 1]); atlas['field'] = tex
open(ap, 'w').write('// GENERATED by tools/process_art.py - do not edit\nexport const ATLAS = %s;\n' % json.dumps(atlas, indent=1))
print('atlas field patched:', list(tex))
