import sys
p='/workspace/seaside-town/src/render/scene.js'; s=open(p).read()
rep=[("for (const [wk, ak] of [[0.16, 0.11], [0.09, 0.15], [0.04, 0.19]]) seg(h * 0.05, 'rgba(110,136,188,' + (ak * amp) + ')', h * wk);",
      "for (const [wk, ak] of [[0.18, 0.13], [0.10, 0.19], [0.045, 0.25]]) seg(h * 0.05, 'rgba(110,136,188,' + (ak * amp * dk) + ')', h * wk);   // IGS-3h: daylight washes the furrows out - deeper lee shadow by day (dk)"),
     ("seg(h * 0.06, 'rgba(92,116,166,' + (0.20 * amp) + ')', Math.max(2, h * 0.012));",
      "seg(h * 0.06, 'rgba(92,116,166,' + (0.26 * amp * dk) + ')', Math.max(2, h * 0.014));"),
     ("x.lineCap = 'round'; x.lineJoin = 'round'; const rnd = rng(717);",
      "x.lineCap = 'round'; x.lineJoin = 'round'; const rnd = rng(717), dk = n > 0.5 ? 0.9 : 1.2;"),
     ("+ '|' + Lo.dpr + '|' + Lo.scale.toFixed(3);", "+ '|' + Lo.dpr + '|' + Lo.scale.toFixed(3) + (n > 0.5 ? '|N' : '|D');")]
for o,nw in rep:
    if s.count(o)!=1: sys.exit('miss '+o[:60])
    s=s.replace(o,nw)
open(p,'w').write(s); print('ok')
