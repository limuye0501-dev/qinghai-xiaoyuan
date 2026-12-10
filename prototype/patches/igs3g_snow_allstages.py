import sys
p='/workspace/seaside-town/src/render/scene.js'; s=open(p).read()
rep=[("const brown = r > gg + 6 && r > b + 18 && gg >= b - 4, row = (p >> 2) / w | 0; if (!brown || row < h * 0.3) continue;",
      "const brown = r > gg + 6 && r > b + 18 && gg >= b - 4 && r - gg < 75 && r < 215, row = (p >> 2) / w | 0; if (!brown || row < h * soil) continue;   // r-g<75: soil, never a red/orange fruit"),
     ("ctx.drawImage(snowDusted(g, p.crop, cr, frame, frame === atl.frames[0]), -frame.ax",
      "ctx.drawImage(snowDusted(g, p.crop, cr, frame, frame === atl.frames[0] ? 0.3 : frame === atl.frames[1] ? 0.5 : 0.7), -frame.ax"),
     ("  if (soil) {   // IGS-3f: seedling frames", "  if (soil) {   // IGS-3g: every stage (soil band = lower 30%/70% cut); IGS-3f: seedling frames")]
for o,n in rep:
    if s.count(o)!=1: sys.exit('miss '+o[:50])
    s=s.replace(o,n)
open(p,'w').write(s); print('ok')
