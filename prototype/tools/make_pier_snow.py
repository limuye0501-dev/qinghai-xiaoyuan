"""IGS-3e: a snow-dusting overlay for the painted pier (assets/pier.jpg -> assets/pier_snow.png, same size, RGBA).
Wood mask (warm brown, lower part of the picture) -> soft blotchy dusting on lit plank tops (seams stay dark) + thicker caps on every top edge (post tops, deck rim)."""
import numpy as np
from PIL import Image, ImageFilter
src = Image.open('assets/pier.jpg').convert('RGB'); im = np.asarray(src).astype(float) / 255
r, g, b = im[..., 0], im[..., 1], im[..., 2]; mx = im.max(-1); mn = im.min(-1); s = (mx - mn) / (mx + 1e-6)
H, W = r.shape; yy, xx = np.mgrid[0:H, 0:W]
wood = (r > g) & (g > b * 1.02) & (s > 0.18) & (mx > 0.28) & (mx < 0.92) & ((r - b) > 0.12) & (yy > H * 0.38)
m = np.asarray(Image.fromarray((wood * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MinFilter(3))) / 255
lum = 0.3 * r + 0.59 * g + 0.11 * b
rng = np.random.default_rng(7)
def noise(scale):
    n = rng.random((H // scale + 2, W // scale + 2)); return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)) / 255
blot = 0.55 * noise(18) + 0.30 * noise(7) + 0.15 * noise(2)
lit = np.clip((lum - 0.30) / 0.30, 0, 1)                     # plank tops (lit) take snow, dark seams / shadow sides don't
dust = m * np.clip((lum - 0.22) / 0.28, 0, 1) * np.clip(0.55 + 0.9 * (blot - 0.5), 0, 1)   # an even light powdering with soft drifts, not camouflage patches
# caps: wood pixels with non-wood just above (top edges of posts, rails, the deck's far rim)
up = np.zeros_like(m); up[8:] = m[:-8]
lup = np.ones_like(lum); lup[8:] = lum[:-8]
below = np.zeros_like(m); below[:-12] = m[12:]
edge = np.clip(m - up, 0, 1) * (lup > 0.36) * (below > 0.5)   # a real top: open (bright sky/sea) above, solid wood continuing below - not the shadowed braces under the deck
cap = np.asarray(Image.fromarray((edge * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.5))) / 255
cap = cap * (yy > H * 0.38)
a = np.clip(np.maximum(dust * 0.72, cap * 0.95), 0, 1)
a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))) / 255
# colour: near-white, cooler where the wood was in shadow
shade = np.clip(1 - lit, 0, 1)[..., None]
col = np.array([248, 251, 255]) * (1 - 0.12 * shade) + np.array([200, 214, 236]) * 0.12 * shade
out = np.dstack([col, a[..., None] * 255]).astype(np.uint8)
Image.fromarray(out, 'RGBA').save('assets/pier_snow.png', optimize=True)
prev = src.convert('RGBA'); prev.alpha_composite(Image.fromarray(out, 'RGBA')); prev.convert('RGB').save('screenshots-review/igs3-pierwx/pier_snow_preview4.jpg', quality=88)
print('ok', a.mean())
