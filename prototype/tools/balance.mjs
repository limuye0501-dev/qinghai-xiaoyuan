// Balance helper: per-crop table + greedy simulation of a player who revisits every N minutes.
// All inputs are ASSUMED (no playtest data yet).
import { CONFIG } from '../src/config.js';
const ts = CONFIG.growth.timeScale;
// Harvest gives produce only; coins come from SELLING it (sell = coins per item). value = yield x sell.
const value = c => c.yield * c.sell;
console.log('crop         min  cost  items  sell/ea  value  profit  profit/min   ROI');
for (const c of CONFIG.crops) {
  const m = c.growSec / 60 / ts, p = value(c) - c.seedCost;
  console.log(c.id.padEnd(11), m.toFixed(1).padStart(5), String(c.seedCost).padStart(5), String(c.yield).padStart(6), String(c.sell).padStart(8), String(value(c)).padStart(6), String(p).padStart(7), (p / m).toFixed(1).padStart(11), ((p / c.seedCost) * 100).toFixed(0).padStart(5) + '%');
}
function sim(visitMin, minutes, full) {
  const crops = CONFIG.crops.filter(c => full || !CONFIG.iap.gatedCrops.includes(c.id));
  const total = CONFIG.plots.rows.reduce((a, b) => a + b, 0) - (full ? 0 : CONFIG.iap.gatedPlots.length);
  let coins = CONFIG.economy.startCoins, bought = 0; const slots = CONFIG.plots.initialUnlocked.map(() => ({ at: 0, reward: 0 })); const out = {};
  // The simulated player sells everything right after each harvest (reward = value of the produce).
  for (let t = 0; t <= minutes; t += visitMin) {
    for (const s of slots) if (s.at <= t) {
      coins += s.reward; s.reward = 0;
      // pick the crop with best profit/min that is ripe again before the next visit if possible, else the longest affordable
      const afford = crops.filter(c => c.seedCost <= coins);
      const fits = afford.filter(c => c.growSec / 60 / ts <= visitMin);
      const pool = fits.length ? fits : afford.sort((a, b) => a.growSec - b.growSec).slice(0, 1);
      const pick = pool.sort((a, b) => (value(b) - b.seedCost) / b.growSec - (value(a) - a.seedCost) / a.growSec)[0];
      if (pick) { coins -= pick.seedCost; s.at = t + pick.growSec / 60 / ts; s.reward = value(pick); }
    }
    while (slots.length < total) {
      const cost = Math.round(CONFIG.economy.unlockBase * Math.pow(CONFIG.economy.unlockGrowth, bought) / 10) * 10;
      if (coins < cost) break; coins -= cost; bought++; slots.push({ at: t, reward: 0 });
    }
    for (const m of [10, 20, 30, 60]) if (t >= m && !(m in out)) out[m] = slots.length + '/' + Math.round(coins);
  }
  return out;
}
for (const visit of [3, 10]) for (const full of [false, true])
  console.log('\nvisits every ' + visit + ' min' + (full ? ' (full)' : ' (free)') + '  -> plots/coins at minute ' + JSON.stringify(sim(visit, 60, full)));
