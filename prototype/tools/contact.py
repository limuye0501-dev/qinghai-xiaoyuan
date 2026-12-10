"""Contact sheets for audit screenshots: python3 tools/contact.py DIR OUTPREFIX [cols] [rows] [thumbw]"""
import sys, os, glob
from PIL import Image, ImageDraw, ImageFont
d, out = sys.argv[1], sys.argv[2]; cols = int(sys.argv[3]) if len(sys.argv) > 3 else 5; rows = int(sys.argv[4]) if len(sys.argv) > 4 else 2; tw = int(sys.argv[5]) if len(sys.argv) > 5 else 300
fs = sorted(glob.glob(os.path.join(d, '*.png')))
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 16)
except Exception: font = ImageFont.load_default()
per = cols * rows
for k in range(0, len(fs), per):
    ims = []
    for f in fs[k:k + per]:
        im = Image.open(f).convert('RGB'); th = int(im.height * tw / im.width); ims.append((os.path.basename(f), im.resize((tw, th))))
    th = max(i.height for _, i in ims)
    sheet = Image.new('RGB', (cols * (tw + 6), rows * (th + 24)), 'white'); dr = ImageDraw.Draw(sheet)
    for j, (n, im) in enumerate(ims):
        x, y = (j % cols) * (tw + 6), (j // cols) * (th + 24)
        sheet.paste(im, (x, y + 22)); dr.text((x + 2, y + 2), n[:34], fill='black', font=font)
    p = f'{out}-{k // per + 1:02d}.png'; sheet.save(p); print(p)
