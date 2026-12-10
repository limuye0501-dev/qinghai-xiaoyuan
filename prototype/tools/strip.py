"""Frame strip from a motion capture: python3 tools/strip.py DIR SEGNAME [n=8]  -> DIR/SEGNAME-strip.jpg"""
import sys, json, os, subprocess, tempfile, glob
from PIL import Image
d, name = sys.argv[1], sys.argv[2]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 8
segs = {s[0]: s for s in json.load(open(os.path.join(d, 'segments.json')))}; _, a, b = segs[name]
tmp = tempfile.mkdtemp(); fps = n / max(0.1, b - a)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', f'{a:.2f}', '-t', f'{b - a:.2f}', '-i', os.path.join(d, 'full.webm'), '-vf', f'fps={fps:.3f},scale=250:-1', os.path.join(tmp, 'f%03d.png')])
fr = sorted(glob.glob(tmp + '/*.png'))[:n]; ims = [Image.open(f) for f in fr]
W, H = ims[0].size; cols = min(len(ims), 4); rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (W * cols, H * rows), 'white')
for i, im in enumerate(ims): S.paste(im, ((i % cols) * W, (i // cols) * H))
S.save(os.path.join(d, name + '-strip.jpg'), quality=82); print(os.path.join(d, name + '-strip.jpg'), len(ims))
