"""crop each mid-pour shot around the water stream (pale-blue drops) and tile them. python3 tools/water_zoom_sheet.py DIR OUT"""
import sys,glob,os
import numpy as np
from PIL import Image, ImageDraw
d,out=sys.argv[1],sys.argv[2]; tiles=[]
for f in sorted(glob.glob(d+'/*plot*.png')):
    im=Image.open(f).convert('RGB'); a=np.asarray(im).astype(int)
    m=(a[...,2]>235)&(a[...,1]>215)&(a[...,0]>170)&(a[...,0]<215)&(a[...,2]-a[...,0]>30)
    ys,xs=np.nonzero(m[200:1150]); 
    if len(xs)<5: cx,cy=375,600
    else: cx,cy=int(np.median(xs)),int(np.median(ys))+200
    t=im.crop((cx-150,cy-170,cx+150,cy+110)); ImageDraw.Draw(t).text((4,4),os.path.basename(f)[:14],fill=(255,0,0)); tiles.append(t)
cols=5; rows=(len(tiles)+cols-1)//cols; S=Image.new('RGB',(300*cols,280*rows),'white')
for i,t in enumerate(tiles): S.paste(t,((i%cols)*300,(i//cols)*280))
S.save(out); print(len(tiles))
