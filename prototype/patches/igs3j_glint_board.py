p='/workspace/seaside-town/src/game/game.js'; s=open(p).read()
o="this.fx.sparkle(P.x + (Math.random() - 0.5) * 100, P.y - fh * (0.25 + Math.random() * 0.65), 19, 0, '#fff7c2', 0.8).sheetHide = true; } }"
n="const gx = P.x + (Math.random() - 0.5) * 100, gy = P.y - fh * (0.25 + Math.random() * 0.65), bd = this.L.board; if (!(bd && Math.abs(gx - bd.x) < bd.w / 2 + 22 && gy > bd.y - bd.h * 0.55 - 22 && gy < bd.y + bd.h * 0.45)) this.fx.sparkle(gx, gy, 19, 0, '#fff7c2', 0.8).sheetHide = true; } }   // IGS-3j: no glint over the order board (the slate always covers plants under it)"
assert s.count(o)==1; open(p,'w').write(s.replace(o,n)); print('ok')
