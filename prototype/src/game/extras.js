// r13 small daily life (pure logic): beach finds by the pier, the cat's presents, the mailbox letter, 收集册 rewards.
// All of it is light: a few taps a day, small keepsakes, never a chore list.
import { CONFIG } from '../config.js';
import { FINDS, FIND_BY_ID, newLife, hasFull } from './state.js';
import { isPlaced, grantDecor } from './decor.js';

const fail = reason => ({ ok: false, reason });
export const life = s => (s.life && typeof s.life === 'object' ? s.life : (s.life = newLife()));
const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const weighted = (list, r) => { const sum = list.reduce((a, f) => a + f.weight, 0); let u = r() * sum; for (const f of list) { u -= f.weight; if (u <= 0) return f; } return list[list.length - 1]; };
function addItem(s, id, n = 1) {
  s.inventory[id] = (s.inventory[id] || 0) + n;
  if (FIND_BY_ID[id]) { const f = s.stats.found || (s.stats.found = {}); f[id] = (f[id] || 0) + n; }
}

// ---- beach finds: a few things washed up on the pier each calendar day (same spots + items all day, reset tomorrow)
export const BEACH_SPOTS = [[282, 1078], [272, 1192], [642, 1112]];   // pier-image coords: two on the planks, one bobbing in the water
export function beachToday(s, dayKey) {
  const Lf = life(s); if (Lf.beachDay !== dayKey) { Lf.beachDay = dayKey; Lf.beachTaken = []; }
  const r = rng(hash('beach' + dayKey)), n = Math.min(CONFIG.beach.perDay, BEACH_SPOTS.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const water = i === 2;                        // the floating one is always driftwood
    const pool = water ? FINDS.filter(f => f.id === 'driftwood') : FINDS.filter(f => f.id !== 'driftwood');   // r13: only driftwood floats (sea glass sinks), so the water spot is always driftwood
    out.push({ i, id: weighted(pool, r).id, taken: Lf.beachTaken.includes(i), at: BEACH_SPOTS[i], water });
  }
  return out;
}
export function takeFind(s, i, dayKey) {
  const it = beachToday(s, dayKey).find(x => x.i === i); if (!it) return fail('invalid'); if (it.taken) return fail('taken');
  life(s).beachTaken.push(i); addItem(s, it.id);
  const letter = it.id === 'bottle' ? BOTTLE_LETTERS[(s.stats.found.bottle - 1) % BOTTLE_LETTERS.length] : null;   // IGS-4: each bottle carries the next letter of one stranger's story
  return { ok: true, id: it.id, name: FIND_BY_ID[it.id].name, left: beachToday(s, dayKey).filter(x => !x.taken).length, letter };
}

// IGS-4 漂流瓶: one far-away lighthouse keeper's letters, read in order across many bottles (data, so the native port reuses it)
export const BOTTLE_LETTERS = CONFIG.bottleLetters || ['你好，捡到这个瓶子的人。'];
// ---- the cat's presents: at most every catGiftMinMs of game time, only after you have played a little
export const CAT_GIFTS = [{ id: 'scallop', weight: 34, line: '小猫叼来一枚扇贝壳，放在你脚边。' }, { id: 'conch', weight: 22, line: '小猫把一只小海螺推到你面前。' },
  { id: 'sardine', weight: 26, line: '小猫叼来一条小沙丁……是送你的吗？' }, { id: 'seaglass', weight: 8, line: '小猫找到一块亮晶晶的海玻璃！' }, { id: 'driftwood', weight: 10, line: '小猫拖来一截漂流木，一脸得意。' }];
export function catGiftDue(s, now) {
  const Lf = life(s); if ((s.stats.harvested || 0) < 2) return false;       // not during the first few minutes
  if (!Lf.catGiftAt) { Lf.catGiftAt = now - CONFIG.beach.catGiftMinMs * 0.6; return false; }   // first one ~10 min after this starts counting
  return now - Lf.catGiftAt >= CONFIG.beach.catGiftMinMs;
}
export function giveCatGift(s, now, r = Math.random) {
  const Lf = life(s), g = weighted(CAT_GIFTS, r); Lf.catGiftAt = now; Lf.catGifts = (Lf.catGifts || 0) + 1;
  addItem(s, g.id); if (g.id === 'sardine') s.stats.caught = (s.stats.caught || 0);   // a gift, not a catch
  return { ok: true, id: g.id, line: g.line };
}

// ---- mailbox (完整版 decor): one letter a day from a villager, with a small enclosed gift
const LETTERS = {
  granny: ['孙子说你家番茄最甜，奶奶给你包了个小红包。', '天冷了记得添衣，院子里的菜也盖一盖。'],
  cafe: ['店里新菜试吃券，随信附上一点心意！', '你送来的菜，客人都夸新鲜。'],
  fisher: ['今早网里多了几个贝壳，给你留着。', '明天风浪小，适合去码头坐坐。'],
  postwoman: ['今天没有别人的信，只有我写给你的这封。', '路过你家，闻到饭香，馋了一路。'],
  florist: ['店里的波斯菊开了，夹一片花瓣给你。', '下次来店里，送你一盆小花。'],
};
export const mailReady = (s, dayKey) => isPlaced(s, 'mailbox') && life(s).mailDay !== dayKey;
export function openMail(s, dayKey) {
  if (!mailReady(s, dayKey)) return fail('none');
  const r = rng(hash('mail' + dayKey)), P = CONFIG.orders.people, v = P[Math.floor(r() * P.length)], lines = LETTERS[v.face] || ['祝你今天也开心。'];
  const line = lines[Math.floor(r() * lines.length)];
  const giftFind = r() < 0.4 ? weighted(FINDS, r).id : null, coins = giftFind ? 0 : 20 + Math.floor(r() * 4) * 5;
  life(s).mailDay = dayKey;
  if (giftFind) addItem(s, giftFind); else { s.coins += coins; s.stats.coinsEarned = (s.stats.coinsEarned || 0) + coins; }
  return { ok: true, who: v.name, face: v.face, line, coins, item: giftFind };
}

// ---- IGS-3d village wishes
export const PROJECTS = CONFIG.projects || [];
export const projectDone = (s, id) => !!(s.life && s.life.projects && s.life.projects[id]);
export function fundProject(s, id) {
  const p = PROJECTS.find(q => q.id === id); if (!p) return fail('invalid');
  const Lf = life(s); Lf.projects = Lf.projects || {}; if (Lf.projects[id]) return fail('done');
  if (p.full && !hasFull(s)) return fail('full');   // IGS-4 晴海祭 is a 完整版 wish
  if (s.coins < p.price) return fail('coins');
  s.coins -= p.price; Lf.projects[id] = true; s.stats.projects = (s.stats.projects || 0) + 1; return { ok: true, project: p };
}

// ---- 收集册 rewards: milestones on the number of entries collected
export const bookRewardState = (s, have) => CONFIG.bookRewards.map((m, k) => ({ ...m, k, claimed: life(s).bookClaimed.includes(k), ready: have >= m.at && !life(s).bookClaimed.includes(k) }));
export function claimBookReward(s, k, have) {
  const m = CONFIG.bookRewards[k]; if (!m) return fail('invalid');
  const Lf = life(s); if (Lf.bookClaimed.includes(k)) return fail('claimed'); if (have < m.at) return fail('notYet');
  Lf.bookClaimed.push(k);
  if (m.coins) { s.coins += m.coins; s.stats.coinsEarned = (s.stats.coinsEarned || 0) + m.coins; }
  if (m.decor) grantDecor(s, m.decor);
  return { ok: true, ...m };
}
export { hasFull };
