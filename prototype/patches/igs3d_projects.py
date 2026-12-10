# IGS-3d: 村里的心愿 (village projects = the mid/late coin sink, with a real effect each) + a 去卖东西 entry in the shop. python3 patches/igs3d_projects.py
R='/workspace/seaside-town/'
def sub(path, old, new, cnt=1):
    s=open(R+path).read(); assert old in s, (path, old[:70]); s=s.replace(old,new,cnt); open(R+path,'w').write(s)

# config
sub('src/config.js', "  decor: [\n",
"""  // IGS-3d: village wishes - pay once to help the village; each leaves something you can see or feel
  projects: [
    { id: 'pier_lights', name: '码头串灯',   price: 600,  icon: 'lantern', face: 'postwoman', who: '邮局阿姨', desc: '码头挂上一串暖黄小灯，傍晚钓鱼更好看', thanks: '码头亮起来啦！晚上送信路过都想多站一会儿。' },
    { id: 'fish_net',    name: '补好渔网',   price: 1200, icon: 'sardine', face: 'fisher',    who: '船上的叔叔', desc: '叔叔把码头下的旧网补好了，鱼咬钩更快', thanks: '网补好了，鱼都爱往码头这边游，你试试！' },
    { id: 'market',      name: '周末小集市', price: 2400, icon: 'bunting', face: 'cafe',      who: '阿福',     desc: '村里热闹起来，送订单多给一成金币', thanks: '小集市开张啦！以后你的菜，大家都抢着要。' },
  ],
  decor: [
""")
# state
sub('src/game/state.js', "mailDay: null, friends: {} });", "mailDay: null, friends: {}, projects: {} });")
# extras: fund + query
sub('src/game/extras.js', "// ---- 收集册 rewards", """// ---- IGS-3d village wishes
export const PROJECTS = CONFIG.projects || [];
export const projectDone = (s, id) => !!(s.life && s.life.projects && s.life.projects[id]);
export function fundProject(s, id) {
  const p = PROJECTS.find(q => q.id === id); if (!p) return fail('invalid');
  const Lf = life(s); Lf.projects = Lf.projects || {}; if (Lf.projects[id]) return fail('done');
  if (s.coins < p.price) return fail('coins');
  s.coins -= p.price; Lf.projects[id] = true; s.stats.projects = (s.stats.projects || 0) + 1; return { ok: true, project: p };
}

// ---- 收集册 rewards""")
# orders: market bonus
sub('src/game/orders.js', "  s.coins += o.payout;\n  s.stats.coinsEarned = (s.stats.coinsEarned || 0) + o.payout;",
"""  const bonus = s.life && s.life.projects && s.life.projects.market ? Math.max(5, Math.round(o.payout * 0.1 / 5) * 5) : 0;   // IGS-3d 周末小集市
  s.coins += o.payout + bonus;
  s.stats.coinsEarned = (s.stats.coinsEarned || 0) + o.payout + bonus;""")
sub('src/game/orders.js', "return { ok: true, order: o, coins: o.payout, remaining: s.orders.list.length, friend };",
    "return { ok: true, order: o, coins: o.payout + bonus, bonus, remaining: s.orders.list.length, friend };")
# game: fund + net effect
sub('src/game/game.js', "  buyYardDecor(id) {", """  fundProject(id) {   // IGS-3d
    const r = X.fundProject(this.state, id);
    if (!r.ok) { this.sfx.play('error'); this.buzz('error'); this.toast(r.reason === 'coins' ? '金币不够哦' : '已经办好啦'); return; }
    this.save(); this.coinBump.set(0.94); this.coinBump.go(1, 0.25); this.sfx.play('unlock'); this.buzz('purchase');
    const p = r.project; this.closePanel();
    this.later(0.35, () => this.note({ face: p.face, who: p.who + ' · ' + p.name + '办好了', line: p.thanks }, 4.4));
  }
  buyYardDecor(id) {""")
sub('src/game/game.js', "      if (!r.ok) return;\n      this.sfx.play('cast');",
    "      if (!r.ok) return;\n      if (X.projectDone(this.state, 'fish_net')) this.fish.biteAt *= 0.75;   // IGS-3d 补好渔网: fish come quicker\n      this.sfx.play('cast');")
# ui: shop - sell bar on top, wishes section at the end
sub('src/render/ui.js', """  text(ctx, '买下就自动摆进院子里', L.W / 2, y + 106, { size: 24, fill: C.inkSoft, weight: 600, align: 'center' });
  const x = 30, w = L.W - 60, cw = (w - gap) / cols, top = y + 128, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH);
  LIST.forEach((d, k) => {
    const cx = x + (k % cols) * (cw + gap), cy = top + sc.off + Math.floor(k / cols) * (cardH + gap);""",
"""  // IGS-3d: selling lives in the 仓库, but a first-time player looks for it in the 小店 - so the shop says where, with one tap
  { const bx = 30, bw = L.W - 60, by = y + 86, bh = 60;
    rr(ctx, bx, by, bw, bh, 20); ctx.fillStyle = '#f4f8ee'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#cfe0c4'; ctx.stroke();
    drawIcon(g, ctx, 'tomato', bx + 36, by + bh / 2, 40, 1);
    fitText(ctx, '收的菜、钓的鱼，在仓库里卖', bx + 66, by + bh / 2 + 1, bw - 66 - 150, { size: 23, fill: C.ink, weight: 600 });
    const sw = 128, sx = bx + bw - sw - 10; g.hit('shop:sell', { x: sx, y: by + 8, w: sw, h: bh - 16 }, () => g.openPanel('pantry'));
    button(ctx, sx, by + 8, sw, bh - 16, '去卖东西', { pressed: g.isPressed('shop:sell'), size: 22, fill: '#7fb85a', lip: '#4f8a34' }); }
  const PJ = PROJECTS, pjH = 150, hdr = 44, decorH = rows * (cardH + gap);
  const x = 30, w = L.W - 60, cw = (w - gap) / cols, top = y + 160, bottom = L.H - L.safeBottom - 8, sc = scrollBegin(g, ctx, top, bottom, contentH + hdr * 2 + PJ.length * (pjH + gap));
  text(ctx, '院子摆件 · 买下就自动摆好', x + 6, top + sc.off + hdr / 2, { size: 23, fill: C.inkSoft, weight: 700 });
  { const y0 = top + sc.off + hdr + decorH + 8;   // 村里的心愿: pay once, the village changes
    text(ctx, '村里的心愿 · 出钱帮村里办件事', x + 6, y0 + hdr / 2, { size: 23, fill: C.inkSoft, weight: 700 });
    PJ.forEach((p, k) => { const cy = y0 + hdr + k * (pjH + gap); if (cy > bottom || cy + pjH < top) return;
      const done = projectDone(S, p.id), ok = !done && S.coins >= p.price, id = 'project:' + p.id;
      rr(ctx, x, cy, w, pjH, 24); ctx.fillStyle = done ? '#eef3ea' : '#fffaf0'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = done ? '#cfe0c4' : '#e6d3a8'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x + 62, cy + pjH / 2, 44, 0, 7); ctx.fillStyle = '#f3ead4'; ctx.fill(); drawIcon(g, ctx, p.icon, x + 62, cy + pjH / 2, 70, 1);
      const bw = 168, bh = 58, bx2 = x + w - bw - 16, by2 = cy + pjH - bh - 16, tw = bx2 - 16 - (x + 124);
      fitText(ctx, p.name, x + 124, cy + 38, tw, { size: 28, fill: done ? C.inkSoft : C.ink });
      const ls = wrapLines(ctx, p.desc, tw, 21).slice(0, 2); ls.forEach((ln, j) => text(ctx, ln, x + 124, cy + 78 + j * 28, { size: 21, fill: C.inkSoft, weight: 600 }));
      if (done) { rr(ctx, bx2, cy + pjH / 2 - 20, bw, 40, 20); ctx.fillStyle = '#7fb85a'; ctx.fill(); text(ctx, '已经办好', bx2 + bw / 2, cy + pjH / 2, { size: 22, fill: '#fff', align: 'center' }); }
      else { const pw = textWidth(ctx, String(p.price), 26); coin(ctx, x + w - 22 - pw - 20, cy + 34, 12); text(ctx, String(p.price), x + w - 20 - pw, cy + 35, { size: 26, fill: S.coins >= p.price ? C.ink : C.tomato });
        g.hit(id, { x: bx2, y: by2, w: bw, h: bh }, () => g.fundProject(p.id));
        button(ctx, bx2, by2, bw, bh, ok ? '出钱帮忙' : '金币不够', { pressed: ok && g.isPressed(id), disabled: !ok, size: 24, fill: ok ? '#f0a63c' : '#b0bab4', lip: ok ? '#b36b14' : '#6e7772' }); }
    }); }
  LIST.forEach((d, k) => {
    const cx = x + (k % cols) * (cw + gap), cy = top + sc.off + hdr + Math.floor(k / cols) * (cardH + gap);""")
sub('src/render/ui.js', "  const bodyH = Math.min(Math.floor(L.H * 0.78), 136 + contentH);\n  const { y } = sheet(g, ctx, '院子小店', a, bodyH);",
    "  const bodyH = Math.floor(L.H * 0.78);\n  const { y } = sheet(g, ctx, '院子小店', a, bodyH);")
s=open(R+'src/render/ui.js').read()
s=s.replace("import { faceOf, friendHearts } from '../game/orders.js';","import { faceOf, friendHearts } from '../game/orders.js';\nimport { PROJECTS, projectDone } from '../game/extras.js';",1)
open(R+'src/render/ui.js','w').write(s)
# pier lights (procedural): warm bulbs on a sagging wire along the back rail posts and the near-left posts, behind the hero
sub('src/render/scene.js', "export function drawPierBackground(g, ctx, t) {\n  const G = pierGeom(g), img = g.img.pier; if (!img) return;\n  ctx.drawImage(img, G.ox, G.oy, ATLAS_R11.pier.w * G.s, ATLAS_R11.pier.h * G.s);",
"""export function drawPierBackground(g, ctx, t) {
  const G = pierGeom(g), img = g.img.pier; if (!img) return;
  ctx.drawImage(img, G.ox, G.oy, ATLAS_R11.pier.w * G.s, ATLAS_R11.pier.h * G.s);
  if (g.state && g.state.life && g.state.life.projects && g.state.life.projects.pier_lights) drawPierLights(g, ctx, t, G);""")
s=open(R+'src/render/scene.js').read()
s=s.replace("export function drawPierBackground(g, ctx, t) {", """// IGS-3d 码头串灯: post tops in pier-image coords; a sagging wire between them with warm bulbs that glow at dusk/night
const PIER_LIGHT_RUNS = [[[62, 742], [218, 790], [484, 873]], [[355, 1050], [165, 1220]]];
function drawPierLights(g, ctx, t, G) {
  const n = g.day ? Math.max(g.day.night || 0, (g.day.golden || 0) * 0.6) : 0, s = G.s;
  for (const run of PIER_LIGHT_RUNS) for (let k = 0; k + 1 < run.length; k++) {
    const a = G.P(...run[k]), b = G.P(...run[k + 1]), len = Math.hypot(b.x - a.x, b.y - a.y), sag = len * 0.12, N = Math.max(3, Math.round(len / (38 * s)));
    const at = u => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * sag });
    ctx.save(); ctx.beginPath(); for (let i = 0; i <= 24; i++) { const p = at(i / 24); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
    ctx.lineWidth = Math.max(1.5, 2.2 * s); ctx.strokeStyle = 'rgba(52,40,30,.75)'; ctx.stroke();
    for (let i = 1; i < N; i++) { const p = at(i / N), r = Math.max(4, 6.5 * s), tw = 0.85 + 0.15 * Math.sin(t * 2 + i * 1.7 + k);
      if (n > 0.05) { ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(p.x, p.y + r, 0, p.x, p.y + r, r * 6); gl.addColorStop(0, 'rgba(255,200,110,' + (0.55 * n * tw) + ')'); gl.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y + r, r * 6, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      ctx.fillStyle = n > 0.05 ? 'rgba(255,236,170,' + (0.75 + 0.25 * n) + ')' : '#f6e3a6'; ctx.beginPath(); ctx.ellipse(p.x, p.y + r, r * 0.75, r, 0, 0, 7); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(120,80,40,.55)'; ctx.stroke(); }
    ctx.restore(); }
}
export function drawPierBackground(g, ctx, t) {""",1)
open(R+'src/render/scene.js','w').write(s)
