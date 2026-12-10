# IGS-3c: villagers remember you (friendship hearts + gifts) and the board also asks for fish. Apply with python3 patches/igs3c_friends.py
import re
R='/workspace/seaside-town/'
def sub(path, old, new, cnt=1):
    s=open(R+path).read(); assert old in s, (path, old[:60]); s=s.replace(old,new,cnt); open(R+path,'w').write(s)

# ---- config: fish notes + friendship
FRIEND = {
 '邻居奶奶': ("['想给老伴煎条鱼', '炖个鱼汤暖暖身子']", "flower_pot", "['你常来送菜，奶奶心里记着呢。这点零钱拿去买种子。', '腌了一罐梅子，分你一半……还有这个，拿着。', '奶奶的旧花盆送你，种点什么都好看。']"),
 '阿福':     ("['今天的套餐缺条鱼', '客人点名要海鱼']", "lantern", "['老主顾了！这是饭馆的一点心意。', '你送的菜，客人都夸。这个红包收好。', '店门口那盏纸灯笼送你，晚上院子也亮堂。']"),
 '船上的叔叔': ("['钓饵不够，借条小鱼', '想尝尝码头的鱼']", "path_stones", "['小家伙，靠得住！出海捡的零钱分你。', '下回带你去礁石那边，那儿鱼多。', '船上多出几块平石头，给你铺小路。']"),
 '邮局阿姨': ("['晚上想做条红烧鱼', '给同事带条鲜鱼']", "fence", "['每天看到你院子就开心。小礼物，别推。', '你的信总是最先送到哦。', '邮局换下来的木栅栏，给你围院子正好。']"),
 '花店妹妹': ("['想用鱼骨熬花肥', '晚饭想吃点鲜的']", "well_flowers", "['你家院子是村里最好看的！送你零花。', '我偷偷给你留了最好的花苗。', '一丛波斯菊，种在井边吧！']"),
}
s=open(R+'src/config.js').read()
for name,(fish,decor,lines) in FRIEND.items():
    i=s.index("{ name: '"+name+"'"); j=s.index("dishNotes:", i)
    s=s[:j]+"fishNotes: "+fish+", friendGift: '"+decor+"', friendLines: "+lines+",\n        "+s[j:]
s=s.replace("    people: [\n","    // IGS-3c: deliveries make you friends - hearts at these totals; each new heart brings a gift (coins; the 3rd a yard piece)\n    friendLevels: [2, 5, 9], friendCoins: [60, 120, 200], fishChance: 0.25,\n    people: [\n",1)
open(R+'src/config.js','w').write(s)

# ---- state: newLife gets friends
sub('src/game/state.js', "bookClaimed: [], mailDay: null });", "bookClaimed: [], mailDay: null, friends: {} });")

# ---- orders: fish orders + friendship on delivery
sub('src/game/orders.js', "import { CROP_BY_ID, CROPS, DISH_BY_ID, DISHES, itemDef, stockOf, hasFull } from './state.js';",
    "import { CROP_BY_ID, CROPS, DISH_BY_ID, DISHES, FISH_BY_ID, itemDef, stockOf, hasFull } from './state.js';\nimport { grantDecor } from './decor.js';")
sub('src/game/orders.js', "  const pool = availableCrops(s);\n  if (!pool.length) return null;",
"""  // IGS-3c: once you've landed a kind of fish, the village sometimes asks for it (fishing feeds the board, not only the market)
  const fishes = Object.keys((s.stats && s.stats.fishBest) || {}).filter(id => FISH_BY_ID[id] && FISH_BY_ID[id].sell);
  if (fishes.length && r() < (CONFIG.orders.fishChance || 0)) {
    const fid = fishes[Math.floor(r() * fishes.length)], v = villager(r), qty = r() < 0.3 ? 2 : 1, fn = v.fishNotes || v.notes;
    return { id: 0, cropId: fid, qty, payout: orderPayout(fid, qty), who: v.name, note: fn[Math.floor(r() * fn.length)], face: v.face, kind: 'fish' };
  }
  const pool = availableCrops(s);
  if (!pool.length) return null;""")
sub('src/game/orders.js', "  return { ok: true, order: o, coins: o.payout, remaining: s.orders.list.length };\n}",
"""  const friend = befriend(s, o.who);
  return { ok: true, order: o, coins: o.payout, remaining: s.orders.list.length, friend };
}
// IGS-3c friendship: every delivery to a villager counts; at CONFIG.orders.friendLevels they warm up (a heart) and send a gift
export const friendCount = (s, who) => ((s.life && s.life.friends) || {})[who] || 0;
export const friendHearts = (s, who) => { const n = friendCount(s, who); return CONFIG.orders.friendLevels.filter(t => n >= t).length; };
function befriend(s, who) {
  const v = CONFIG.orders.people.find(p => p.name === who); if (!v) return null;
  const Lf = s.life || (s.life = {}), F = Lf.friends || (Lf.friends = {}), before = friendHearts(s, who);
  F[who] = (F[who] || 0) + 1; const lvl = friendHearts(s, who); if (lvl <= before) return null;
  const k = lvl - 1, line = (v.friendLines || [])[k] || '谢谢你一直照顾我。';
  let coins = CONFIG.orders.friendCoins[k] || 0, decor = null;
  if (k === 2 && v.friendGift && grantDecor(s, v.friendGift).ok) { decor = v.friendGift; coins = 0; }
  if (coins) { s.coins += coins; s.stats.coinsEarned = (s.stats.coinsEarned || 0) + coins; }
  return { lvl, who, face: v.face, line, coins, decor };
}""")

# ---- game: the friend moment replaces the plain thanks
sub('src/game/game.js', "      { const th = thanksFor(o);",
"""      if (r.friend) { const f = r.friend;   // IGS-3c: a new heart - their own words + the gift, after the sheet (it is a moment, not a strip)
        this.later(r.remaining === 0 ? 0.75 : 0.1, () => { if (this.panel && this.panel.type === 'orders') this.closePanel();
          this.note({ face: f.face, who: f.who + ' 和你更熟了', hearts: f.lvl, line: f.line, coins: f.coins }, 4.6);
          if (f.decor) { this.decorPop[f.decor] = 0; this.later(4.8, () => this.toast(f.who + '送的' + DECOR_BY_ID[f.decor].name + '，已经摆进院子', 2.6)); } });
      } else
      { const th = thanksFor(o);""")

# ---- ui: painted hearts (no glyph: system fonts differ) on the note title and under each slip's portrait
sub('src/render/ui.js', "function drawNote(g, ctx, T, a) {",
"""export function heart(ctx, x, y, r, fill, stroke) {   // IGS-3c: a small painted heart (centre x,y; r ~ half width)
  ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.7, y - r * 1.3, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.5, y - r * 0.1, x, y + r * 0.9); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); }
}
function drawNote(g, ctx, T, a) {""")
sub('src/render/ui.js', "  fitText(ctx, N.who, tx, y + 40, tw - 120, { size: 28, fill: C.ink });",
"""  fitText(ctx, N.who, tx, y + 40, tw - 120 - (N.hearts ? 78 : 0), { size: 28, fill: C.ink });
  if (N.hearts) { const hx = tx + Math.min(textWidth(ctx, N.who, 28, 700), tw - 198) + 22; for (let k = 0; k < 3; k++) heart(ctx, hx + k * 26, y + 40, 10, k < N.hearts ? '#f0708a' : 'rgba(240,112,138,.18)', k < N.hearts ? '#b84a62' : 'rgba(184,74,98,.45)'); }""")
sub('src/render/ui.js', "      ctx.beginPath(); ctx.arc(fx, fy, R, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = ok ? '#8fbf6e' : 'rgba(120,90,60,.45)'; ctx.stroke();",
"""      ctx.beginPath(); ctx.arc(fx, fy, R, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = ok ? '#8fbf6e' : 'rgba(120,90,60,.45)'; ctx.stroke();
      { const hn = friendHearts(S, o.who); rr(ctx, fx - 40, fy + R - 12, 80, 24, 12); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(184,74,98,.35)'; ctx.stroke();   // IGS-3c: how well you know them
        for (let k = 0; k < 3; k++) heart(ctx, fx - 22 + k * 22, fy + R, 7.5, k < hn ? '#f0708a' : 'rgba(240,112,138,.16)', k < hn ? '#b84a62' : 'rgba(184,74,98,.4)'); }""")
s=open(R+'src/render/ui.js').read()
m=re.search(r"import \{([^}]*)\} from '../game/orders.js';", s)
if m: s=s.replace(m.group(0), m.group(0).replace(m.group(1), m.group(1).rstrip()+', friendHearts '),1)
else: s=s.replace("import { CROPS,", "import { friendHearts } from '../game/orders.js';\nimport { CROPS,",1)
open(R+'src/render/ui.js','w').write(s)
