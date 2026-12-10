// Game controller: wires state (pure logic) <-> input <-> rendering <-> effects. Platform-agnostic.
import { ATLAS_R11 } from './atlas_r11.js';
import { ATLAS_R12 } from './atlas_r12.js';
import { ATLAS_R13 } from './atlas_r13.js';
import { ATLAS_IGS4 } from './atlas_igs4.js';
import { iconFor } from '../render/icons.js';
import { drawPierBackground, pierGeom, drawFishCard, drawPierHero, pierPose, nibbleTimes, bobberPos, heroBoxAt, boardSlateRect, rectsHit } from '../render/scene.js';
import { CONFIG } from '../config.js';
import { ATLAS } from './atlas.js';
import * as L from './state.js';
import { SaveManager, Settings } from './save.js';
import { Anim, ease, clamp } from '../render/tween.js';
import { FX } from '../render/fx.js';
import { Sfx } from '../render/sfx.js';
import { computeLayout } from '../render/layout.js';
import { drawBackground, drawForeground, drawPlots, drawIndicators, drawHero, drawCat, drawCineOverlay, cropScale, drawButterflies, drawFireflies, drawBird, drawGust, drawDayLight, drawNightEnv, drawOrderBoard, drawRain, drawRainGround, drawSnow, drawSnowDust, drawSnowBlanket, drawFishingScene, drawDecorYard } from '../render/scene.js';
import { drawHud, drawPanel, drawToast, drawSelect, drawCoinPill, drawFishingHud, bookEntries } from '../render/ui.js';
import { pointInQuad, star4 } from '../render/draw.js';
import { BEATS, seedArrive, HERO_DUR } from './beats.js';
import { Cine, CINE, chooseCine } from './cine.js';
import { HeroCtl, WALK, routeAlongRidges } from './hero.js';
import { dayLight, hourOf } from './daycycle.js';
import { Gusts, Flyers, Bird, CatCtl } from './life.js';
import { HAPTIC_TIERS, hapticTier } from './haptics.js';
import { refreshOrders, deliverOrder as commitOrder, openOrderCount, readyOrderCount, dayKeyOf, thanksFor, festivalOn, maxHearts } from './orders.js';
import { pickWeather, weatherInfo, RainSim, SnowSim, WEATHERS } from './weather.js';
import { FishSession, addFish, FISH_BY_ID, FISH_PHASE, rollSize, recordSize } from './fishing.js';
import { CookSession, canCook, spendIngredients, addDish, DISH_BY_ID } from './cooking.js';
import { buyDecor, canBuy, ensureDecor, DECOR_BY_ID } from './decor.js';
import * as X from './extras.js';
const io = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export async function startGame(platform) {
  const g = new Game(platform); await g.init(); g.start(); return g;
}

class Game {
  constructor(p) {
    this.p = p; this.canvas = p.canvas; this.ctx = this.canvas.getContext('2d');
    this.settings = new Settings(p.storage); this.sfx = new Sfx(p, this.settings); this.saves = new SaveManager(p.storage, p.wall);
    this.fx = new FX(); this.hits = []; this.press = null; this.panel = null; this.blocked = false;
    this.t = 0; this.timers = []; this.toastObj = null; this.img = { crops: {} };
    this.coinBump = new Anim(1); this.potPulse = new Anim(1); this.potNew = false; this.pending = 0;
    this.waterT = 0; this.heroHop = 0; this.cat = null; this.iapBusy = false; this.dbgTaps = [];
    this.pa = []; this.pick = null; this.heroCard = { girl: new Anim(0), boy: new Anim(0) }; this.fade = new Anim(0); this.autosave = 0;
    this.camY = 0; this.camVel = 0; this.drag = null; this.didInitCam = false;
    this.heroAct = null; this.hero = new HeroCtl(); this.cine = new Cine(); this.lastHarvestAt = -1e9; this.motion = p.params.reduceMotion ? 0.3 : 1;     // 1 = full, <1 = reduced motion (less squash/sway/lean/particles)
    // round 4: light, life, haptics, selling, return
    this.hourOverride = p.params.hour != null && Number.isFinite(p.params.hour) ? p.params.hour : null; this.day = dayLight(this.hour());
    this.gust = new Gusts(); this.flyers = new Flyers(); this.bird = new Bird([{ x: 0, y: 0 }]); this.hapticLog = [];
    this.rowPop = {}; this.basketBump = new Anim(1); this.basketFill = []; this.basket = null; this.coinShown = null; this.tickT = 0; this.sellSession = null;
    this.camPan = null; this.intro = null; this.deferredToast = null; this._spotsT = 0; this._spots = []; this.boardHappy = 0;
    // weather (r7): daily sky + particles; override via ?weather= or setWeather()
    const wq = (p.params.weather || '').toLowerCase();
    this.weatherForce = WEATHERS.includes(wq) ? wq : null;
    this.weather = weatherInfo('clear'); this.weatherDayKey = null; this.rainSoakT = 0; this.rainSoakDone = false;
    this.rainSim = new RainSim(0); this.snowSim = new SnowSim(0);
    this.decorPop = {};
    // fishing (r8)
    this.fishing = false; this.fish = new FishSession(); this.lastCatchAt = -1e9; this.fishBob = 0;
    this.cook = new CookSession(); this.lastCookAt = -1e9;
  }
  hour() { return this.hourOverride != null ? this.hourOverride : hourOf(new Date(this.p.wall())); }
  buzz(action) {   // tiered haptics: action -> tier (haptics.js) -> platform. Settings can turn it all off.
    if (this.settings.v.haptics === false) return; const tier = hapticTier(action);
    if (this.hapticLog.length < 300) this.hapticLog.push(action + ':' + tier); this.p.haptic(tier, HAPTIC_TIERS[tier].web);
  }

  async init() {
    const p = this.p, A = ATLAS, I = this.img;
    const jobs = [['bg', A.bg.file], ['buttons', A.ui.buttons.file],
      ['girl', A.chars.girl.file], ['boy', A.chars.boy.file], ['cat', A.chars.cat.file],
      ['soilDry', A.field.soilDry.file], ['soilWet', A.field.soilWet.file], ['soilWaste', A.field.soilWaste.file],
      ['tufts', A.field.tufts.file], ['stones', A.field.stones.file], ['produce', A.field.produce.file],
      ['girlPoses', A.chars.girl.poses.file], ['boyPoses', A.chars.boy.poses.file],
      ['catWalk', ATLAS_R11.catWalk.file], ['fishS', ATLAS_R11.fish.file], ['dishS', ATLAS_R11.dishes.file], ['decorS', ATLAS_R11.decor.file], ['pier', ATLAS_R11.pier.file], ['pierSnow', 'assets/pier_snow.png'], ['fishGirl', ATLAS_R11.fishPose.girl.file], ['fishBoy', ATLAS_R11.fishPose.boy.file], ['meadow', ATLAS_R12.meadow.file], ['kitchen', ATLAS_R12.kitchen.file], ['kitchenPot', 'assets/kitchen_pot.jpg'], ['kitchenIce', 'assets/kitchen_ice.jpg'], ['fullS', ATLAS_R12.fullItems.file],
      ['r13i', ATLAS_R13.items.file], ['r13f', ATLAS_R13.full.file], ['r13v', ATLAS_R13.villagers.file], ['r13p', ATLAS_R13.pieces.file], ['r13b', ATLAS_R13.butterflies.file], ['igs4i', ATLAS_IGS4.items.file], ['igs4d', ATLAS_IGS4.dishes.file],
      ['pierRain', ATLAS_IGS4.pier.rain.file], ['pierSnowy', ATLAS_IGS4.pier.snow.file], ['pierNight', ATLAS_IGS4.pier.night.file],
      ['lighthouse', 'assets/lighthouse.png'], ['lighthouseSnow', 'assets/lighthouse_snow.png']];
    for (const id of Object.keys(A.crops)) jobs.push(['crop:' + id, A.crops[id].file]);
    const imgs = await Promise.all(jobs.map(([, f]) => p.loadImage(f)));
    jobs.forEach(([k], n) => { if (k.startsWith('crop:')) I.crops[k.slice(5)] = imgs[n]; else I[k] = imgs[n]; });

    p.loadImage('assets/bg_snow.jpg').then(im => { this.img.bgSnow = im; }, () => {});   // winter painting: lazy, only used on snow days
    if (p.params.fresh) { this.saves.reset(); p.iap.reset(); }
    const wall = p.wall(), saved = this.saves.load();
    this.state = saved || L.newState(wall);
    this.state.ent = { full: p.iap.isFullUnlocked() };           // entitlement lives outside the save
    ensureDecor(this.state);
    if (p.params.debug) this.settings.set('debug', true);
    if (p.params.hero && !this.state.hero) L.setHero(this.state, p.params.hero);
    const sum = L.resume(this.state, wall);
    if (!this.state.orders) this.state.orders = { dayKey: null, list: [], nextId: 1, deliveredToday: 0, totalDelivered: 0 };
    refreshOrders(this.state, wall, { awayMs: sum.awayMs || 0 });
    this.mode = this.state.hero ? 'play' : 'select';
    const now = this.now();
    for (let i = 0; i < this.state.plots.length; i++) { const st = L.plotStatus(this.state, i, now); this.pa.push({ kind: st.kind, stage: st.stage, popT: 99, popKind: 'plant', prevStage: null, harvestT: 99, hideCrop: false, sow: null, harv: null, waterTok: 0, phase: Math.random() * 2.8, wet: new Anim(st.kind === 'growing' ? 0.45 : 0), sparkleT: Math.random() }); }
    this.resize(); p.onResize(() => this.resize());
    p.onTouch({ start: e => this.onDown(e), move: e => this.onMove(e), end: e => this.onUp(e), cancel: () => { this.press = null; } });
    p.onHide(() => { this.saves.save(this.state); this.sfx.pause(); });
    p.onShow(() => {
      this.sfx.resume();
      const r = L.resume(this.state, p.wall());
      refreshOrders(this.state, p.wall(), { awayMs: r.awayMs || 0 });
      this.welcomeBack(r); this.festivalCheck();
      if (this.mode === 'play' && readyOrderCount(this.state)) this.later(1.2, () => this.hint('boardHinted', '有人来下订单啦，点小黑板看看', 0, 3.2));
    });
    this.saves.save(this.state);
    this.applyWeatherDaily(true);
    this.later(0.5, () => this.welcomeBack(sum)); this.later(1.0, () => this.festivalCheck());
    if (this.mode === 'select') { this.pick = null; }
  }

  tick(dt) { this.update(dt); this.draw(); }     // deterministic stepping for tests / clip capture (?manual=1 disables the rAF loop)
  start() { if (this.p.params.manual) return; this.last = this.p.now(); const loop = () => { const n = this.p.now(); const dt = clamp((n - this.last) / 1000, 0, 0.05); this.last = n; this.update(dt); this.draw(); this.p.raf(loop); }; this.p.raf(loop); }
  resize() {
    const vp = this.p.getViewport(); this.vp = vp; this.L = computeLayout(vp);
    this.canvas.width = Math.round(vp.width * vp.dpr); this.canvas.height = Math.round(vp.height * vp.dpr);
    if (!this.didInitCam) { this.camY = this.L.camDefault; this.didInitCam = true; }
    this.camY = Math.min(this.L.camMax, Math.max(this.L.camMin, this.camY));
    if (!this.cat) this.cat = new CatCtl(this.L.cat); else this.cat.setHome(this.L.cat);
    const bx = this.L.lawn.box, at = (fx, fy) => ({ x: bx.x + fx * bx.w, y: bx.y + fy * bx.h });
    this.bird.setPerches([at(0.068, 0.169), at(0.105, 0.141), at(0.188, 0.166)]);
  }

  // ---- time & status helpers -------------------------------------------------------------
  now() { return L.gameNow(this.state, this.p.wall()); }
  status(i) { return L.plotStatus(this.state, i, this.now(), this.weather ? this.weather.growthMul : 1); }
  growthMul() { return this.weather ? this.weather.growthMul : 1; }
  thirstyCount() { return L.thirstyPlots(this.state, this.now()).length; }
  get ordersOpen() { return openOrderCount(this.state); }
  get ordersReady() { return readyOrderCount(this.state); }
  displayCoins() { return this.coinShown == null ? this.state.coins - this.pending : Math.round(this.coinShown); }
  later(sec, fn) { this.timers.push({ t: sec, fn }); }
  hint(flag, text, delay = 0, dur = 2.6) {   // one-shot tutorial hints tied to the step the player has just reached; marked done only once actually shown
    const S = this.state, q = this._hq || (this._hq = {}); if (!S.tutorial || S.tutorial[flag] || q[flag]) return; q[flag] = 1;
    this.later(delay, () => {
      delete q[flag]; if (S.tutorial[flag]) return;
      // IGS-2: a tip must match what's on screen right now (no "plant something" over a field of ripe crops)
      const now = this.now(), sts = S.plots.map((p, i) => p.unlocked && p.crop ? L.plotStatus(S, i, now, this.growthMul()).kind : null);
      if (flag === 'startHinted' && S.plots.some(p => p.crop)) { S.tutorial.startHinted = true; return; }
      if (flag === 'waterHinted' && (!sts.includes('thirsty') || (this.weather && (this.weather.rains || this.weather.snows)))) return;
      if (flag === 'ripeHinted' && !sts.includes('ripe')) return;
      if (flag === 'cookHinted' && !(this.panel && this.panel.type === 'stove')) return;          // context tips only where they apply
      if (flag === 'decorHinted' && !(this.panel && this.panel.type === 'shop')) return;
      if ((this.atPier || this.fishing) && !['fishedHinted', 'pantryHinted'].includes(flag)) { this.later(2, () => this.hint(flag, text, 0, dur)); return; }
      if (this.fishing && flag !== 'fishedHinted' && flag !== 'pantryHinted') { this.later(2, () => this.hint(flag, text, 0, dur)); return; }      // farm tips wait until you are back in the yard
      if (this.cine.active || this.camPan || this.intro) { this.later(0.8, () => this.hint(flag, text, 0, dur)); return; }          // never over the close-up / a camera move: wait for it
      if (this.mode === 'play' && !this.panel && !this.toastObj && !(this.toastQ && this.toastQ.length)) { S.tutorial[flag] = true; this.save(); this.toast(text, dur, { hint: true }); }
      else if (flag !== 'ripeHinted' && flag !== 'pantryHinted') this.later(1, () => this.hint(flag, text, 0, dur));
    });
  }
  // ONE toast at a time. A new message while one is showing waits in a short queue (same text is merged, hints never queue:
  // hint() retries later), and the current one is shortened so the next follows soon. Nothing ever stacks or overlaps.
  toast(text, dur = 2.2, o = {}) {
    if (this.cine.zooming && !o.force) { this.deferredToast = [text, dur, o]; return; }
    if (o.note && !o.note.inPanel && this.panel && !this.panel.closing) { this.heldNote = [text, dur, o]; return; }                 // held until the close-up is over
    const T = this.toastObj;
    if (T && !T.leaving) {
      if (!o.summary && !T.summary && T.text === text) { T.t = Math.min(T.t, 0.3); return; }        // same line again: keep it up, don't re-pop
      if (o.hint) return;
      if (T.hint) { this.dismissToast(); }                                                       // a tutorial hint gives way to a real message
      else T.dur = Math.min(T.dur, T.t + 0.7);
    }
    if (T) { const q = this.toastQ || (this.toastQ = []); const k = q.findIndex(x => x[0] === text); if (k >= 0) q.splice(k, 1); q.push([text, dur, o]); if (q.length > 2) q.shift(); return; }
    this.toastObj = { text, t: 0, dur, a: new Anim(0).go(1, 0.28), leaving: false, hint: !!o.hint, summary: o.summary || null, note: o.note || null };
  }
  // r13: a villager's (or the cat's) little note card — goes through the toast queue so it never overlaps another message
  drawCatGift(ctx, t) {   // IGS-2: the gift itself, dropped on the path next to the cat: pops in, glints, then fades into the pantry
    const G = this.catGiftShow; if (!G) return; G.t += Math.min(0.1, Math.max(0, t - (G.lt == null ? t : G.lt))); G.lt = t; if (G.t > 6.4) { this.catGiftShow = null; return; }
    const ic = iconFor(this, G.id); if (!ic) return; const fr = ic.fr, pop = Math.min(1, G.t / 0.35), a = G.t > 5.6 ? Math.max(0, 1 - (G.t - 5.6) / 0.8) : 1;
    const sz = 32 * (this.motion >= 1 ? (pop < 1 ? 0.6 + 0.55 * Math.sin(pop * Math.PI / 2) : 1 + 0.03 * Math.sin(G.t * 3)) : 1), k = sz / Math.max(fr.w, fr.h);
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(30,40,20,0.22)'; ctx.beginPath(); ctx.ellipse(G.x, G.y, sz * 0.46, 4.5, 0, 0, 7); ctx.fill();
    ctx.drawImage(ic.img, fr.x, fr.y, fr.w, fr.h, G.x - fr.w * k / 2, G.y - fr.h * k - 2, fr.w * k, fr.h * k);
    if (this.motion >= 1 && G.t < 3) { const tw = Math.max(0, Math.sin(G.t * 5)); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,250,220,' + 0.8 * tw + ')'; ctx.beginPath(); ctx.arc(G.x + sz * 0.3, G.y - sz * 0.75, 2.5 + 4 * tw, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  note(n, dur = 3.6) { this.toast('note:' + n.who + ':' + n.line, dur, { note: n }); }
  dayKey() { return dayKeyOf(this.p.wall()); }
  openMail() {
    const r = X.openMail(this.state, this.dayKey()); if (!r.ok) return; this.save();
    this.sfx.play('chime'); this.buzz('pop'); this.coinBump.set(1.1); this.coinBump.go(1, 0.3);
    this.note({ face: r.face, who: r.who + '寄来的信', line: r.line, coins: r.coins, item: r.item }, 4.4);
  }
  claimBookReward(k) {
    const have = bookEntries(this.state).reduce((n, [, l]) => n + l.filter(e => e.have).length, 0), r = X.claimBookReward(this.state, k, have);
    if (!r.ok) { this.sfx.play('error'); return; } this.save(); this.sfx.play('unlock'); this.buzz('purchase');
    if (r.decor) { this.decorPop[r.decor] = 0; this.toast('收集册奖励：' + DECOR_BY_ID[r.decor].name + '，已经摆进院子', 2.6); }
    else { this.coinBump.set(1.14); this.coinBump.go(1, 0.3); this.toast('收集册奖励：' + r.label, 2.2); }
    for (let i = 0; i < 5; i++) this.fx.sparkle(this.L.W / 2 + (Math.random() - 0.5) * 300, this.L.H * 0.3 + Math.random() * 80, 16, i * 0.07, '#fff3c0');
  }
  takeBeachFind(i, x, y) {
    const r = X.takeFind(this.state, i, this.dayKey()); if (!r.ok) return; this.save(); this.potNew = true;
    this.sfx.play('pickup', 2); this.buzz('basket'); this.fx.sparkle(x, y - 20, 18, 0, '#fff3c0'); this.fx.ring(x, y, 50, '#fff3b0', 0.4);
    const ic = iconFor(this, r.id); if (ic) this.fx.floatText(r.name + ' +1', x, y - 50, { size: 34, dur: 1.5, rise: 70, icon: { img: ic.img, fr: ic.fr } });
    if (r.letter) { this.later(0.6, () => this.note({ icon: 'bottle', who: '漂流瓶里的信', line: r.letter }, 5.0)); return; }   // IGS-4: a stranger's letter from across the sea
    this.toast(r.left ? '捡到' + r.name + '，放进仓库了' : '今天码头上的小东西都捡完啦，明天再来', 2.2);
  }
  clearSceneToasts() {   // IGS-3b: scene-bound messages (sell summary, tips, pier finds) end when the scene changes; letters / cat notes stay queued
    const T = this.toastObj; if (T && !T.note) { this.toastObj = null; const nx = this.toastQ && this.toastQ.find(q => q[2] && q[2].note); this.toastQ = nx ? [nx] : []; if (nx) { this.toastQ = []; this.toast(nx[0], nx[1], nx[2]); } }
    else if (this.toastQ) this.toastQ = this.toastQ.filter(q => q[2] && q[2].note);
  }
  dismissToast(onlyHints = false) { const T = this.toastObj; if (T && !T.leaving && (!onlyHints || T.hint)) { T.leaving = true; T.a.go(0, 0.2); } }
  isPressed(id) { return !!(this.press && this.press.id === id && !this.press.cancelled && this.press.h.press); }
  save() { this.saves.request(this.state); }
  cssOf(x, y) { return [x * this.L.scale, y * this.L.scale]; }
  hitCss(id) { const h = this.hits.find(x => x.id === id); return h && h.center ? this.cssOf(h.center[0], h.center[1]) : null; }   // test helper
  plotScreen(i) { const P = this.L.plots[i]; return { x: P.x, y: P.y - this.camY }; }
  plotCss(i) { const s = this.plotScreen(i); return this.cssOf(s.x, s.y); }
  inGarden(x, y) { return y >= this.L.gardenTop && y <= this.L.gardenBot; }
  // a plant is only drawn while its base is on the lawn (scenery in front of the field hides the rest)
  plotVisible(P) { const L = this.L, by = P.y + CONFIG.plots.cropBaseDy - this.camY; return by >= L.lawn.topAt(P.x) + 18 && by <= L.lawn.bot + 8; }

  // ---- hit testing (immediate mode) ------------------------------------------------------
  hit(id, shape, tap, opts = {}) {
    if (this.blocked && !opts.always) return;
    const contains = shape.test ? shape.test : shape.r !== undefined ? ((x, y) => (x - shape.cx) ** 2 + (y - shape.cy) ** 2 <= shape.r ** 2)
      : ((x, y) => x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h);
    const center = shape.r !== undefined ? [shape.cx, shape.cy] : shape.test ? null : [shape.x + shape.w / 2, shape.y + shape.h / 2];
    this.hits.push({ id, tap, contains, center, press: opts.press !== false, drag: opts.drag });
  }
  hitAt(x, y) { for (let i = this.hits.length - 1; i >= 0; i--) if (this.hits[i].contains(x, y)) return this.hits[i]; return null; }
  toDesign(e) { const x = e.x / this.L.scale, y = e.y / this.L.scale, v = this.inv; return v ? [(x - v.ax) / v.z + v.fx, (y - v.ay) / v.z + v.fy] : [x, y]; }
  onDown(e) {
    this.sfx.unlock(); if (this.press || this.drag) return;
    { const v = this.cineView(); if (v) { this.inv = v; if (this.cine.blocksInput) this.cine.skip(); } }       // a tap during the close-up skips it AND still lands: the point is mapped back through the zoom, so it hits what the player sees
    if (this.panel && this.panel.closing) return;
    const [x, y] = this.toDesign(e), h = this.hitAt(x, y);
    { const pn = this.panel, A = pn && pn.scrollArea; if (pn && pn.scrollMax > 0 && A && y >= A.top && y <= A.bottom) this.sheetDrag = { sy: y, s0: pn.scroll || 0, moved: false, lastY: y, lastT: this.p.now(), vy: 0 }; }
    const canPan = this.mode === 'play' && !this.panel && !this.cine.active && (this.inGarden(x, y) || (h && String(h.id).startsWith('plot:')));
    if (h) this.press = { h, id: h.id, sx: x, sy: y, cancelled: false };
    if (h && h.drag) h.drag(x, y);
    if (canPan && this.camPan) { const c = this.camPan; c.t = c.dur; this.camY = this.camY; c.done(); }      // the player takes over: stop gliding, still say hello
    if (canPan) this.drag = { sx: x, sy: y, cam0: this.camY, panning: false, lastY: y, lastT: this.p.now(), vy: 0 };
  }
  onMove(e) {
    const [x, y] = this.toDesign(e);
    if (this.sheetDrag && this.panel) {
      const sd = this.sheetDrag, dy = y - sd.sy;
      if (!sd.moved && Math.abs(dy) > 12) sd.moved = true;
      if (sd.moved) {
        const now = this.p.now(), dtm = Math.max(1, now - sd.lastT); sd.vy = (y - sd.lastY) / dtm * 1000; sd.lastY = y; sd.lastT = now;
        this.panel.scroll = Math.max(0, Math.min(this.panel.scrollMax, sd.s0 - dy)); this.panel.scrollVel = 0;
        if (this.press) this.press.cancelled = true; return;
      }
    }
    if (this.drag && this.mode === 'play' && !this.panel) {
      const dy = y - this.drag.sy;
      if (!this.drag.panning && Math.abs(dy) > 12) {
        this.drag.panning = true;
        if (this.press) this.press.cancelled = true;
        this.camVel = 0; if (this.state && this.state.tutorial) this.state.tutorial.panned = true;
      }
      if (this.drag.panning) {
        const now = this.p.now(), dt = Math.max(1, now - this.drag.lastT);
        this.drag.vy = (y - this.drag.lastY) / dt * 1000;   // design units / sec of finger
        this.drag.lastY = y; this.drag.lastT = now;
        this.camY = this.clampCam(this.drag.cam0 - dy);
      }
    }
    if (this.press && this.press.h.drag && !this.drag?.panning) { this.press.h.drag(x, y); this.press.cancelled = false; }
    else if (this.press && !this.drag?.panning) {
      if (Math.hypot(x - this.press.sx, y - this.press.sy) > 10 && !this.press.h.contains(x, y)) this.press.cancelled = true;
      else this.press.cancelled = false;
    }
  }
  onUp(e) {
    const sd = this.sheetDrag; this.sheetDrag = null;
    if (sd && sd.moved) { if (this.panel) this.panel.scrollVel = -sd.vy; this.press = null; this.drag = null; this.inv = null; return; }   // a scroll is never a tap
    const wasPan = this.drag && this.drag.panning;
    if (wasPan) this.camVel = -this.drag.vy;   // finger down -> camY decreases; release keeps that direction
    if (wasPan && this.camHold) { this.camHold = false; if (this.camY < this.L.camMin) { this.camVel = 0; this.camPan = { from: this.camY, to: this.L.camMin, t: 0, dur: 0.45, done: () => { this.camPan = null; } }; } }   // IGS-3r: the player took the camera
    this.drag = null;
    const pr = this.press; this.press = null; const pt = this.toDesign(e); this.inv = null;
    if (wasPan || !pr || pr.cancelled) return;
    const [x, y] = pt; if (pr.h.contains(x, y) || Math.hypot(x - pr.sx, y - pr.sy) <= 10) pr.h.tap();
  }
  clampCam(v) { return Math.min(this.L.camMax, Math.max(this.camMinEff(), v)); }
  camMinEff() { return this.camHold ? this.L.camMin - 170 : this.L.camMin; }   // IGS-3r: while a job needs it, the field may sit a little lower than its rest view (more lawn above it) so she is never under the board
  nextUnlockPlot() { return L.nextUnlockPlot(this.state); }
  nextUnlockCost() { return L.nextUnlockCost(this.state); }
  camToShow(i) {   // IGS-3n: camera Y that shows plot i's plant AND her stand beside it, or null when it is already comfortably on screen
    const L = this.L, P = L.plots[i], base = P.y + CONFIG.plots.cropBaseDy, sy = base - this.camY, top = L.lawn.topAt(P.x), feet = sy + 40;
    if (sy < top + 120) { const to = this.clampCam(base - (top + 190)); return Math.abs(to - this.camY) > 4 ? to : null; }          // too high: plant base near / behind the hedge line
    if (feet > L.lawn.bot - 16) { const to = this.clampCam(base + 40 - (L.lawn.bot - 70)); return Math.abs(to - this.camY) > 4 ? to : null; }   // too low: her feet would leave the lawn
    return null;
  }
  focusPlot(i) { const P = this.L.plots[i]; this.camY = this.clampCam(P.y - (this.L.lawn.top + this.L.lawn.bot) / 2); }

  // ---- panels ----------------------------------------------------------------------------
  openPanel(type, plot = -1) {
    if (this.fishing && type !== 'settings') return;
    if (this.cine && this.cine.zooming && type !== 'cooking') return;
    this.dismissToast(true);                                         // a tutorial hint never sits on top of a sheet
    if (type !== 'cooking') for (const e of this.fx.top) e.sheetHide = true;
    { const T = this.toastObj; if (T && T.note && T.note.inPanel && !T.leaving) { T.leaving = true; T.a.go(0, 0.12); } }   // a thank-you card belongs to the sheet it came from
    { const T = this.toastObj; if (T && T.note && !T.note.inPanel && !T.leaving) { this.heldNote = [T.text, Math.max(1.8, T.dur - T.t), { note: T.note }]; T.leaving = true; T.a.go(0, 0.12); } }   // IGS-2: a letter / cat-gift card waits until the sheet closes
    if (type === 'pantry') { this.sellSession = null; this.basketFill = []; }
    if (type === 'orders') { this.state.tutorial.boardSeen = true; this.save(); }
    this.panel = { type, plot, a: new Anim(0).go(1, type === 'unlock' || type === 'info' ? 0.2 : 0.28, type === 'unlock' || type === 'info' ? ease.strong : ease.sheet), closing: false };
    this.sfx.play('open');
  }
  setPref(k, val) { this.settings.set(k, val); if (k === 'volume') this.sfx.setVolume(val); else this.buzz('select'); }
  closePanel() {
    if (this.panel && this.panel.type === 'cooking' && this.cook && this.cook.active && !this.cook.done) {
      this.toast('还在做呢，先出锅吧', 1.6); return;
    }
    if (this.panel && this.panel.type === 'cooking' && this.cook) this.cook.reset();
    if (this.heldNote) { const h = this.heldNote; this.heldNote = null; this.later(0.3, () => this.toast(h[0], h[1], h[2])); }
    if (this.panel && !this.panel.closing) {
      this.panel.closing = true; this.panel.a.go(0, 0.16, ease.strong); this.sfx.play('close');
      const ss = this.sellSession; this.sellSession = null;
      if (this.panel.type === 'pantry' && ss && (ss.first || ss.count >= 8)) {      // first sale (or a bigger one): a short "今天卖出了这些"
        const items = Object.entries(ss.items).map(([id, n]) => ({ id, n })).slice(0, 5);
        this.later(0.3, () => this.toast('', 3.4, { summary: { items, coins: ss.coins } }));
      }
    }
  }

  // ---- player actions --------------------------------------------------------------------
  tapPlot(i) {
    if (this.fishing) return;
    const S = this.state, p = S.plots[i], st = this.status(i);
    if (this.pa[i].hideCrop || this.pa[i].harv) return;          // an animation is still playing on this plot
    this.sfx.play('tap');
    if (!p.unlocked) { const nx = L.nextUnlockPlot(S); if (!L.nextUnlockRow(S).includes(i)) { if (nx >= 0) { this.toast('先开垦挂着价签的那一排'); this.focusPlot && this.focusPlot(nx); } return; } if (L.plotGated(S, i)) { this.toast('这块地需要完整版'); this.openPanel('iap'); } else this.openPanel('unlock', i); return; }
    if (st.kind === 'empty') this.openPanel('seed', i);
    else if (st.kind === 'thirsty') this.waterPlots([i]);
    else if (st.kind === 'growing') this.openPanel('info', i);
    else if (st.kind === 'ripe') this.harvestPlot(i);
  }
  buttonTap(id) {
    if (id !== 'fish') { this.sfx.play('tap'); this.buzz('tap'); }
    if (id === 'water') { if (this.fishing) return; const list = L.thirstyPlots(this.state, this.now()); if (list.length) this.waterPlots(list); else { this.sfx.play('error'); this.toast(this.state.plots.some(p => p.crop) ? '作物都浇过水了' : '先种点什么吧'); } }
    else if (id === 'fish') { this.sfx.play('tap'); this.buzz('tap'); this.enterFishing(); }
    else if (id === 'pot') { if (this.fishing) return; this.potNew = false; this.openPanel('stove'); this.hint('cookHinted', '选一道菜，用仓库里的食材做出来', 0.15, 3.2); }
    else if (id === 'shop') { if (this.fishing) return; this.openPanel('shop'); this.hint('decorHinted', '买点小摆件，装扮你的小院', 0.15, 3.2); }
    else if (id === 'settings') { if (!this.cine.zooming) this.openPanel('settings'); }
    else if (id === 'book') { if (this.fishing || this.cine.zooming) return; this.openPanel('book'); }
  }
  pickSeed(cropId) {
    const i = this.panel.plot, S = this.state, c = L.CROP_BY_ID[cropId];
    if (L.cropGated(S, cropId)) { this.sfx.play('tap'); this.toast(c.name + '需要完整版'); this.openPanel('iap'); return; }
    const r = L.plant(S, i, cropId, this.now());
    if (!r.ok) { this.sfx.play('error'); this.toast('金币不够'); return; }
    this.closePanel(); this.buzz('select'); this.coinBump.set(0.94); this.coinBump.go(1, 0.25);
    this.queueSow(i); this.save();
  }

  // ---- stove cooking -----------------------------------------------------------------
  // ---- yard decor -----------------------------------------------------------------
  fundProject(id) {   // IGS-3d
    const r = X.fundProject(this.state, id);
    if (!r.ok) { this.sfx.play('error'); this.buzz('error'); this.toast(r.reason === 'coins' ? '金币不够哦' : '已经办好啦'); return; }
    this.save(); this.coinBump.set(0.94); this.coinBump.go(1, 0.25); this.sfx.play('unlock'); this.buzz('purchase');
    const p = r.project; this.closePanel();
    this.later(0.35, () => this.note({ face: p.face, who: p.who + ' · ' + p.name + '办好了', line: p.thanks }, 4.4));
  }
  buyYardDecor(id) {
    const r = buyDecor(this.state, id, { month: new Date(this.p.wall()).getMonth() });
    if (!r.ok) {
      this.sfx.play('error'); this.buzz('error');
      this.toast(r.reason === 'coins' ? '金币不够哦' : r.reason === 'owned' ? '已经摆过了' : '还不能买');
      return;
    }
    this.save();
    this.coinBump.set(0.94); this.coinBump.go(1, 0.25);
    this.sfx.play('decorPlace'); this.buzz('decorPlace');
    this.decorPop[id] = 0;
    const bx = this.L.lawn.box, x = bx.x + r.fx * bx.w, y = bx.y + r.fy * bx.h;
    if (this.motion >= 1) {
      this.fx.sparkle(x, y - 30, 16, 0, '#fff3c0', 0.75);
      this.fx.burst(x, y - 20, ['#fff3c0', '#ffd090', '#ffffff'], this.n(8), 90, 220);
    } else {
      this.fx.sparkle(x, y - 24, 8, 0, '#fff3c0', 0.5);
    }
    this.toast(r.decor.snowOnly && !(this.weather && this.weather.snows) ? r.decor.name + ' 买好了，下雪天它就站在院子里' : r.decor.name + ' 摆好了', r.decor.snowOnly ? 2.8 : 1.8);
    // keep shop open so player can buy more; coin pill updates live
    return r;
  }

    canCookRecipe(id) { return canCook(this.state, id).ok; }
  startCooking(recipeId) {
    if (this.fishing || this.cook.active) return;
    const spent = spendIngredients(this.state, recipeId);
    if (!spent.ok) { this.sfx.play('error'); this.buzz('error'); this.toast(spent.reason === 'stock' ? '食材不够哦' : '还不能做这道'); return; }
    const r = this.cook.start(recipeId, this.motion);
    if (!r.ok) { this.sfx.play('error'); return; }
    this.save(); this.panel = null; this.openPanel('cooking');
    this.sfx.play('chop'); this.buzz('chop');
    this.fx.sparkle(this.L.W / 2, this.L.H * 0.45, 14, 0, '#fff3c0', 0.7);
  }
  cookAdvance() {
    if (!this.cook.active || this.cook.done) return;
    if (!this.cook.canAdvance) { this.sfx.play('tap'); return; }
    const step = this.cook.step;
    const r = this.cook.advance(this.motion);
    if (!r.ok) return;
    const sounds = ['chop', 'stir', 'plate'], haps = ['chop', 'stir', 'plate'];
    this.sfx.play(sounds[step] || 'tap'); this.buzz(haps[step] || 'tap');
    if (this.motion >= 1) this.fx.burst(this.L.W / 2, this.L.H * 0.4, ['#fff3c0', '#ffd090', '#ffffff'], this.n(6), 100, 260);
    if (r.finished) this.onCookFinished();
    else if (step === 0) this.sfx.play('stir');
  }
  onCookFinished() {
    const id = this.cook.recipeId, d = DISH_BY_ID[id]; if (!d || this.cook.granted) return;
    this.cook.granted = true;
    const add = addDish(this.state, id, 1); this.save();
    this.potNew = true; this.potPulse.set(1.16); this.potPulse.go(1, 0.35);
    this.sfx.play('cookDone'); this.sfx.play('chime'); this.buzz('cookDone');
    // the dish reveal happens IN the cooking sheet (plate pops up); no farm close-up and no extra toast: one clear moment
    this.cookRevealT = this.t; this.lastCookAt = this.p.now() / 1000;
    if (this.motion >= 1) this.fx.burst(this.L.W / 2, this.L.H * 0.5, ['#fff3c0', '#ffd090', '#ffffff'], this.n(10), 120, 300);
    this.hint('pantryHinted', '做好的菜放在「仓库」里，可以卖，也能送去订单', 1.6, 3.2);
  }
  finishCookingUI() {
    this.cook.reset(); this.closePanel();
    this.openPanel('pantry');
  }

  // ---- farming beats (timelines in beats.js; here we only schedule sounds / particles) ----------------
  actHero(kind, dur) { this.heroAct = { kind, t: 0, dur: dur || HERO_DUR[kind] || 1 }; }
  // ---- hero on the field: world position, perspective scale, stand spot, routes ------------------------
  homeW() { return { x: this.L.hero.x, y: this.L.hero.y + this.camY, home: true }; }
  heroScaleAt(wy) {   // perspective: smaller far up the field, full size on the path (reference = path at the default camera)
    const F = this.L.field, ref = this.L.hero.y + this.L.camDefault, tt = clamp((wy - F.rowTop[0]) / (ref - F.rowTop[0]));
    return CONFIG.chars.heroScale * (0.58 + 0.42 * tt);       // gentle: the field hero is ~70-85% of the home hero, so walking in never feels like a size jump
  }
  heroScreen() {
    if (this.atPier) { const G = pierGeom(this), st = G.P(446, 958); return { x: st.x, y: st.y + 80, s: CONFIG.chars.heroScale * 0.9, wy: 0 }; }
    const h = this.hero; if (!h.pos) return { x: this.L.hero.x, y: this.L.hero.y, s: CONFIG.chars.heroScale, wy: this.L.hero.y + this.camY };
    return { x: h.pos.x, y: h.pos.y - this.camY, s: this.heroScaleAt(h.pos.y), wy: h.pos.y };
  }
  toastAvoid() {   // IGS-3j: screen rects a hint must not cover - the hero and every visible plant (a '熟了' hint sat on the ripe cabbage it pointed at)
    const out = [], hs = this.heroScreen(), hf = ATLAS.chars[this.state.hero || 'girl'].frames[0];
    if (this.heroScreenVisible()) out.push({ x0: hs.x - hf.w * 0.36 * hs.s, x1: hs.x + hf.w * 0.36 * hs.s, y0: hs.y - hf.ay * hs.s * 1.2 - 12, y1: hs.y + 10 });   // pose frames draw up to 1.2x - keep clear of her hair
    const B = this.L.board; if (B) out.push({ x0: B.x - B.w / 2 - 14, x1: B.x + B.w / 2 + 14, y0: B.y - B.h * 0.55 - 14, y1: B.y + B.h * 0.5 });   // IGS-3l: the order board is an obstacle too
    for (const P of this.L.plots) { const p = this.state.plots[P.i]; if (!p.unlocked || !p.crop || this.pa[P.i].hideCrop) continue;
      const st = this.status(P.i), fr = ATLAS.crops[p.crop].frames[Math.max(0, st.stage | 0)], sc = cropScale(p.crop), sp = this.plotScreen(P.i), by = sp.y + CONFIG.plots.cropBaseDy;
      if (!this.plotVisible(P)) continue;   // IGS-3m: a plant scrolled behind the hedge is no obstacle
      out.push({ x0: sp.x - fr.w * sc * 0.42, x1: sp.x + fr.w * sc * 0.42, y0: by - fr.ay * sc - 12, y1: by + 6 }); }   // -12: leaf tips sway above the frame anchor
    return out;
  }
  heroScreenVisible() { const h = this.hero; if (this.atPier || !h || !h.pos) return true; const hs = this.heroScreen(); return hs.y > this.L.lawn.topAt(hs.x) + 18; }   // IGS-3m: same rule as drawHero's fade
  boxOnBoard(x, fy, s, poses = ['idle'], face = 1) {   // IGS-3r: would she, drawn at screen (x, fy) in any of these poses, touch the board's slate? (REAL opaque sprite extent - can, arms, hat)
    const R = boardSlateRect(this); if (!R) return false;
    return poses.some(k => rectsHit(heroBoxAt(this, x, fy, s, k, face), R, 6));
  }
  boardSlate() { return boardSlateRect(this); }   // (read by tests/hero_sampler.py)
  jobPoses(kind) { return kind === 'water' ? ['pourA', 'pourD'] : kind === 'harvest' ? ['reach', 'pullB', 'lookA', 'idle'] : kind === 'sow' ? ['dig', 'idle'] : ['idle']; }
  jobBox(stand, kind, cam) {   // union of her drawn extents for a job at this stand, camera cam
    const s = this.heroScaleAt(stand.y), fy = stand.y - cam; let u = null;
    for (const k of this.jobPoses(kind)) { const b = heroBoxAt(this, stand.x, fy, s, k, stand.face || 1); u = u ? { x0: Math.min(u.x0, b.x0), x1: Math.max(u.x1, b.x1), y0: Math.min(u.y0, b.y0), y1: Math.max(u.y1, b.y1) } : b; }
    return u;
  }
  camClearOfBoard(stand, kind, cam) {   // IGS-3r: camera (<= cam) at which this job's stand is fully BELOW the slate, or cam when it is already clear / never under it
    const R = boardSlateRect(this); if (!R) return cam; const b = this.jobBox(stand, kind, cam);
    if (!rectsHit(b, R, 6)) return cam;
    return cam - (R.y1 + 6 - b.y0);   // IGS-4: the smallest drop that clears the slate (was +10)
  }
  harvestStand(i) {   // IGS-3p: left of the plant as usual; for a pick where that would park her in front of the board, the plant's right side, facing left
    const st = this.standOf(i, 22);   // (the close-up ends before her pick does, so this applies with or without one)
    const P = this.L.plots[i], F = this.L.field, cy = this.camToShow(i) ?? this.camY, s = this.heroScaleAt(st.y);
    if (!this.boxOnBoard(st.x, st.y - cy, s, this.jobPoses('harvest'))) return st;
    const x = P.x + (P.x - st.x); if (x + 46 * s > F.innerX(st.y, 1) - 4) return st;
    const alt = { ...st, x, face: -1, via: { x, y: st.via.y } };
    return this.boxOnBoard(x, st.y - cy, s, this.jobPoses('harvest'), -1) ? st : alt;   // neither side clear: keep the usual side, the camera lowers the field instead
  }
  heroOnBoard() {   // IGS-3r: what she covers RIGHT NOW: the box drawHero actually drew this frame (any pose, can included) vs the slate; idle-pose estimate before the first draw
    const B = this.L.board, h = this.hero; if (!B || !h.pos || this.atPier || this.fishing || !this.heroScreenVisible()) return false;
    const R = boardSlateRect(this), d = this._heroBoxLast, hs = this.heroScreen();
    const box = d && d.box && Math.abs(d.x - hs.x) < 1 && Math.abs(d.y - hs.y) < 1 ? d.box : heroBoxAt(this, hs.x, hs.y, hs.s, 'idle', 1);
    return rectsHit(box, R, 4);
  }
  heroSortScreen() {   // IGS-3i: depth for sorting against plants. Pouring, she stands lifted beside the seedling (rose over it) - sort her as if on the usual stand, so the tall plants of HER row never draw over her face
    const hs = this.heroScreen(), st = this.hero.at, p = this.hero.pos;
    if (st && st.sortDy && p && !this.hero.moving && Math.abs(p.x - st.x) < 3 && Math.abs(p.y - st.y) < 3) return { ...hs, wy: hs.wy + st.sortDy };
    return hs;
  }
  standOf(i, extra = 0) {   // front strip of the bed, left of the plant (the hero faces right): clear of the neighbouring ridges, a step in from the front ridge
    const P = this.L.plots[i], F = this.L.field, x = P.x - (P.col === 0 ? 40 : 50) - extra, y = P.y + CONFIG.plots.cropBaseDy + 36;
    const vy = P.row + 1 < F.nRows ? F.ridgeY(P.row + 1, x) : F.bot - 24;
    return { x, y: Math.min(y, vy - 16), via: { x, y: vy }, col: P.col, row: P.row };
  }
  pierStand() {
    const p = this.L.pier; return { x: p.x, y: p.y + this.camY, pier: true };
  }
  heroEnv() { return this._env || (this._env = { home: () => this.homeW(), route: (a, b) => routeAlongRidges(this.L.field, a, b), idleSec: WALK.idleSec }); }

  // ---- pier fishing -----------------------------------------------------------------
  enterFishing() {
    // a short fade to the dock (its own scene: sea in front, hero on the planks), not a walk to the top of the field
    if (this.mode !== 'play' || this.fishing || this.pierFade) return;
    if (this.panel) this.closePanel();
    if (this.cine.active) this.cine.skip();
    this.hero.queue.length = 0; this.camPan = null; this.camVel = 0;
    this.fishing = true; this.fish.reset(); this.fishCard = null; this.fishNote = null;
    this.pierFade = true; this.fade.go(1, 0.28, ease.strong);
    this.later(0.3, () => {
      this.clearSceneToasts();                                              // IGS-3b: the pantry's sell summary / yard tips don't follow you to the pier
      this.atPier = true; this.hero.reset(); this.hero.face = 1; this.heroAct = null; this.pierFade = false;
      this.fade.go(0, 0.42, ease.strong);
      this.hint('fishedHinted', '点「抛竿」，浮漂往下沉时再点「收竿」', 0.5, 3.4);
    });
  }
  exitFishing() {
    if (!this.fishing || this.pierFade) return;
    this.pierFade = true; this.fade.go(1, 0.26, ease.strong);
    this.later(0.28, () => {
      this.clearSceneToasts();
      this.fishing = false; this.atPier = false; this.fish.reset(); this.fishCard = null; this.fishNote = null; this.pierFade = false;
      this.hero.reset(); this.heroAct = null; this.camY = this.L.camDefault;
      this.fade.go(0, 0.4, ease.strong);
    });
  }
  fishAction() {
    if (!this.fishing || this.cine.zooming) return;
    if (this.fishCard) { if (this.fishCard.t > 0.45) this.fishCard.t = Math.max(this.fishCard.t, this.fishCard.dur - 0.25); return; }   // tap puts the card away
    const wx = this.weather ? this.weather.kind : 'clear';
    if (this.fish.canCast) {
      const r = this.fish.cast(Math.random, wx, { night: this.day.night > 0.5, full: L.hasFull(this.state), lighthouse: X.projectDone(this.state, 'lighthouse') });
      if (!r.ok) return;
      if (X.projectDone(this.state, 'fish_net')) this.fish.biteAt *= 0.75;   // IGS-3d 补好渔网: fish come quicker
      this.sfx.play('cast'); this.buzz('cast'); this.actHero('cast', 0.55); this.dismissToast(true);      // the line is going out: the how-to hint has done its job
      { const b = pierGeom(this).bob; this.later(0.4, () => this.fx.splash(b.x, b.y)); }
      return;
    }
    if (this.fish.phase === FISH_PHASE.waiting) {
      this.sfx.play('tap'); this.fishNote = { s: '太早啦，等浮漂沉下去再收', until: this.t + 1.6 }; return;
    }
    if (this.fish.phase === FISH_PHASE.bite) {
      const r = this.fish.reel();
      if (r.ok) { this.sfx.play('reel'); this.buzz('reel'); this.actHero('reel', 0.7); }
      else { this.sfx.play('error'); this.buzz('fishMiss'); this.fishNote = { s: '慢了一点，鱼跑了', until: this.t + 1.6 }; }
    }
  }
  updateFishing(dt) {
    if (!this.fishing) return;
    // pin idle: while fishing, don't walk home from the pier
    if (this.hero.state === 'idle' && this.hero.pos) { this.hero.idleT = 0; }
    if (this.hero.state === 'home' && !this.hero.queue.length) {
      // arrived home after exit — fine
    }
    const t0 = this.fish.t, ev = this.fish.update(dt);
    if (ev.castDone) { this.sfx.play('splash'); }
    if (this.fish.phase === FISH_PHASE.waiting) for (const n of nibbleTimes(this.fish)) if (t0 < n && this.fish.t >= n) {       // a little tug: dip + ring + soft plop
      this.sfx.play('nibble'); this.buzz('tap'); const b = pierGeom(this).bob; if (this.motion >= 1) this.fx.ring(b.x, b.y + 6, 30, '#e8f8ff', 0.4);
      this.fishNote = { s: '有鱼在试探…别急', until: this.t + 1.2, calm: true };
    }
    if (ev.bite) {
      this.fishNote = null;                                                     // the float is going under: never show a stale "not yet" line
      this.sfx.play('bite'); this.buzz('bite'); this.later(0.05, () => this.buzz('tap')); // layered: rigid then light tick
      if (this.motion >= 1) { const b = pierGeom(this).bob; this.fx.ring(b.x, b.y + 4, 60, '#e8f8ff', 0.5); }
    }
    if (ev.miss) { this.sfx.play('error'); this.buzz('fishMiss'); this.fishNote = { s: '鱼跑掉了，再抛一次', until: this.t + 1.6 }; }
    if (ev.catchReady) this.onFishCaught();
    this.fishBob += dt;
  }
  onFishCaught() {
    const id = this.fish.fishId, f = FISH_BY_ID[id]; if (!f) { this.fish.phase = FISH_PHASE.ready; return; }
    const seen = this.state.tutorial.cineSeen || (this.state.tutorial.cineSeen = {}), first = !seen['fish:' + id];
    seen['fish:' + id] = true;
    addFish(this.state, id, 1); const cm = rollSize(id), rec = recordSize(this.state, id, cm); this.save(); this.potNew = true;
    this.sfx.play('chime'); this.buzz('fishCatch'); if (first) this.sfx.sting();
    this.lastCatchAt = this.p.now() / 1000; this.dismissToast(true);
    // the catch card (big painted fish, name, worth) replaces toast + float text: one clear moment
    this.fishCard = { id, t: 0, dur: first ? 4.2 : 3.0, first, cm, record: rec.record, best: this.state.stats.fishBest[id] };
    if (this.motion >= 1) { const b = pierGeom(this).bob; this.fx.splash(b.x, b.y); this.later(0.12, () => this.fx.burst(this.L.W / 2, this.L.H * 0.4, ['#ffffff', '#fff3a0', '#bfe8ff'], this.n(10), 140, 320)); }
    this.later(first ? 4.3 : 3.1, () => this.hint('pantryHinted', '钓到的鱼放在「仓库」里，回院子可以卖', 0.2, 3));
  }
  heroHand(kind) {   // where seeds / water leave the hero
    const hs = this.heroScreen(), a = ATLAS.chars[this.state.hero || 'girl'], fr = kind === 'water' ? a.poses.frames[9] : a.poses.frames[2], s = hs.s * (kind === 'water' ? 1.08 : 1.2);
    return kind === 'water' ? { x: hs.x + ((this.heroAct && this.heroAct.face) || 1) * s * (fr.tx * fr.w - fr.ax), y: hs.y + s * (fr.ty * fr.h - fr.ay) + 4 } : { x: hs.x + 0.30 * fr.w * s, y: hs.y - 0.30 * fr.h * s };   // water: the spout tip of the tilted-can frame
  }
  heroHeld() {   // where the cupped fruit sits during the look-at-it beat
    const hs = this.heroScreen(), fr = ATLAS.chars[this.state.hero || 'girl'].poses.frames[10], s = hs.s * 1.08;
    return { x: hs.x + s * (fr.hx * fr.w - fr.ax), y: hs.y + s * (fr.hy * fr.h - fr.ay) - 4 };
  }
  n(c) { return this.motion < 1 ? Math.max(1, Math.round(c * 0.4)) : c; }       // particle count under reduced motion
  // The action is already committed in state.js; its presentation waits for the hero to arrive (queue = taps on other plots).
  queueSow(i) {
    const pa = this.pa[i];
    pa.kind = 'thirsty'; pa.stage = 0; pa.wet.set(0); pa.popT = 99; pa.popKind = 'plant'; pa.prevStage = null; pa.hideCrop = true; pa.sow = { t: -1e6 }; pa.harv = null;
    this.hero.push({ plot: i, kind: 'sow', stand: this.standOf(i), dur: 1.05, run: () => this.startSow(i) });
  }
  startSow(i) {
    const pa = this.pa[i], P = this.plotScreen(i), B = BEATS.sow, x = P.x, y = P.y + CONFIG.plots.cropBaseDy, hand = this.heroHand('sow');
    pa.sow = { t: 0 };
    this.actHero('sow', B.sprout + 0.15);
    this.sfx.play('dig'); this.buzz('dig'); this.shoo(i);
    this.later(B.digA + 0.05, () => this.fx.crumbs(x, y + 2, this.n(9), 150, 230, 54));
    for (let k = 0; k < 3; k++) {
      this.later(B.seedDepart[k], () => this.fx.seed(hand.x, hand.y, x + (k - 1) * 9, y, 0, () => { this.sfx.play('seed', k); if (this.motion >= 1) this.fx.crumbs(x + (k - 1) * 9, y, 2, 50, 90, 14); }, B.seedFlight));
    }
    this.later(B.patA + 0.04, () => { this.sfx.play('pat'); this.buzz('pat'); this.fx.crumbs(x, y + 2, this.n(7), 110, 150, 60); this.fx.ring(x, y + 2, 50, '#d8bb8a', 0.35); });
    this.later(B.sprout, () => {
      pa.hideCrop = false; pa.popT = 0; pa.popKind = 'plant'; this.sfx.play('sprout');
      this.fx.leaves(x, y - 30, this.n(3), 40); this.fx.ring(x, y, 44, '#d9f5b8', 0.5); this.fx.sparkle(x + 10, y - 56, 13, 0.05, '#f2ffd8');
      this.hint('waterHinted', '小苗渴了，点一下它浇水', 0.5);          // only once the sprout is actually there
    });
  }
  spout() { return this.heroHand('water'); }
  waterPlots(list) {
    const now = this.now(); const ok = [];
    for (const i of list) { const pa = this.pa[i]; if (pa.hideCrop) continue; if (!L.water(this.state, i, now).ok) continue; ok.push(i); pa.kind = 'growing'; pa.stage = 0; }
    // visit the plots nearest-first, starting from where the hero is
    let cur = this.hero.pos || this.standOf(ok.length ? ok[0] : 0); const order = []; const left = ok.slice();
    while (left.length) { let bi = 0, bd = Infinity; left.forEach((i, k) => { const s = this.standOf(i), d = Math.hypot(s.x - cur.x, s.y - cur.y); if (d < bd) { bd = d; bi = k; } }); const i = left.splice(bi, 1)[0]; order.push(i); cur = this.standOf(i); }
    for (const i of order) {
      const tok = ++this.pa[i].waterTok; const st = this.waterStand(i); st.sortDy = this.standOf(i).y - st.y;
      // IGS-3d: one continuous field - she stands right beside each plant (the old 'pour from the ridge' stand put the can BELOW the plant, so the water shot upward)
      this.hero.push({ plot: i, kind: 'water', stand: st, dur: 1.0, run: () => this.pourPlot(i, tok) });
    }
    if (order.length) this.save();
  }
  waterPose(i) {   // IGS-3d: where she stands + which way she faces so the spout tip hangs over the plant (water falls straight onto it) and she stays INSIDE the field:
    // normally just left of the plant facing right; on the left-edge column she'd be pushed out onto the grass, so she steps to the right of the plant and faces left
    const st = this.standOf(i), P = this.L.plots[i], F = this.L.field, fr = ATLAS.chars[this.state.hero || 'girl'].poses.frames[9], s = this.heroScaleAt(st.y) * 1.08;
    const off = s * (fr.tx * fr.w - fr.ax) + 6, left = P.x - off, body = 46 * s;
    // IGS-3f: the rose must hang clearly ABOVE the sprout (it used to sit at sprout height, in front of it, so the water seemed to hit the bare mound):
    // lift the stand so the rose is ~44 above the plant's foot - she then stands beside the mound, just below its lower edge
    const base = P.y + CONFIG.plots.cropBaseDy, roseY = st.y + s * (fr.ty * fr.h - fr.ay) + 4, lift = Math.max(0, Math.min(56, roseY - (base - 79)));   // seedling leaves reach ~base-36; roseY here reads ~13 high vs the drawn rose, so this puts the drawn rose ~base-66
    const y = st.y - lift;
    // IGS-3o: nor in front of the screen-fixed order board (she covered the list while pouring on the top row) - then she pours from the plant's right side, facing left
    const B = this.L.board, cy = this.camToShow(i) ?? this.camY, fy = y - cy;
    const sb = this.heroScaleAt(y), onBoard = !!B && this.boxOnBoard(left, fy, sb, ['pourA', 'pourD'], 1) && !this.boxOnBoard(P.x + off, fy, sb, ['pourA', 'pourD'], -1);   // IGS-3r: real sprite extents; only switch side when the other side IS clear
    const rightOk = P.x + off + body < F.innerX(y, 1) - 4;
    return (left - body < F.innerX(y, -1) + 4 || (onBoard && rightOk)) ? { x: P.x + off, face: -1, y } : { x: left, face: 1, y };
  }
  waterStand(i) { const st = this.standOf(i), w = this.waterPose(i); return { ...st, x: w.x, y: w.y, face: w.face, via: { x: w.x, y: st.via.y } }; }
  pourPlot(i, tok) {
    const pa = this.pa[i], P = this.plotScreen(i);
    this.actHero('water', 0.95); this.heroAct.plot = i; this.heroAct.face = (this.hero.cur && this.hero.cur.plot === i && this.hero.cur.stand.face) || this.waterPose(i).face;   // IGS-3o: the side chosen when she set off (the camera may have moved since) this.shoo(i);
    const sp = this.spout();   // IGS-3e: AFTER the new act + facing are set - taken before, it used the previous pour's facing, so the drops flew sideways out of the wrong side of the can
    const wy = Math.max(P.y + CONFIG.plots.cropBaseDy - 30, sp.y + 22);   // IGS-3f: water lands ON the seedling's leaves (ending at its foot, the stream covered the sprout) and always falls
    const seen = this.plotVisible(this.L.plots[i]);   // IGS-3m: a pour on a row scrolled up behind the hedge makes no drops / splash in the sky
    for (let n = 0; n < 6; n++) this.fx.droplet(seen ? sp.x : -999, sp.y, seen ? P.x : -999, wy, 0.12 + n * 0.05, (x, y) => {
      if (n === 5) {
        if (seen) this.fx.splash(x, y); pa.popT = 0; pa.popKind = 'water'; pa.wet.go(1, 0.5); this.hint('growHinted', '浇好啦，等它长大成熟', 0.6);
        if (seen) this.fx.sparkle(P.x + 18, P.y - 22, 11, 0.15, '#e6f8ff', 0.6); if (seen && this.motion >= 1) this.fx.sparkle(P.x - 24, P.y - 8, 9, 0.28, '#e6f8ff', 0.55);
        this.later(3.5, () => { if (pa.waterTok === tok && pa.kind === 'growing') pa.wet.go(0.45, BEATS.water.settleDry, ease.linear); });   // slowly dries back to a damp tone
      }
    });
    this.later(0.4, () => { this.sfx.play('water'); this.buzz('water'); });
  }
  harvestPlot(i) {
    const S = this.state, p = S.plots[i], pa = this.pa[i];
    const cid = p.crop, r = L.harvest(S, i, this.now()); if (!r.ok) return;           // logic commits immediately; the rest is presentation
    S.tutorial.ripeHinted = true; this.dismissToast(true);              // the player found it: the "熟了！点一下收获" hint is done
    pa.kind = 'empty'; pa.stage = -1; pa.harv = { t: -1e6, cid, popped: false }; pa.wet.go(0, 0.6); pa.waterTok++;
    this.save();
    // which close-up (if any): full on the first harvest of a crop type or a single harvest after a pause; light for rapid repeats
    const seen = S.tutorial.cineSeen || (S.tutorial.cineSeen = {}), nowS = this.p.now() / 1000;
    const busy = this.hero.queue.length > 0 || this.hero.state === 'work' || this.hero.state === 'toTask';
    const kind = chooseCine({ enabled: this.settings.v.closeUp !== false && this.p.params.closeUp !== false, motion: this.motion, firstOfCrop: !seen[cid], sinceLastHarvest: nowS - this.lastHarvestAt, busy, active: this.cine.active });
    this.lastHarvestAt = nowS;
    if (kind !== 'none' && !this.cine.active) { if (kind === 'full') { seen[cid] = true; this.dismissToast(); this.sfx.sting(); } this.camVel = 0; this.camPan = null; this.cine.start(kind, i); }
    const long = kind === 'full' || kind === 'fade';       // the full beat includes looking at the fruit; rapid repeats stay short
    this.hero.push({ plot: i, kind: 'harvest', stand: this.harvestStand(i), dur: long ? 1.5 : 0.8, run: () => this.runHarvest(i, cid, r.items, long) });
  }
  // ---- close-up camera: focus (unzoomed screen coords) between the hero's chest and the plant's fruit; view = transform for the world layers
  cineFocus() {
    if (this.cine.plot === -2 || (this.cook && this.cook.active && this.cine.plot < 0 && !this.fishing)) {
      return { x: this.L.W / 2, y: this.L.H * 0.42 };
    }
    if (this.cine.plot < 0 || this.fishing) {
      const hs = this.heroScreen();
      return { x: hs.x + 20, y: hs.y - 140 * hs.s };
    }
    const i = this.cine.plot, P = this.plotScreen(i), st = this.standOf(i, 22), cid = this.state.plots[i].crop || (this.pa[i].harv && this.pa[i].harv.cid);
    const fh = cid ? ATLAS.crops[cid].frames[3].h * cropScale(cid) : 160, sy = st.y - this.camY, s = this.heroScaleAt(st.y);
    return { x: P.x - 10, y: (P.y + CONFIG.plots.cropBaseDy - fh * 0.5) * 0.6 + (sy - 150 * s) * 0.4 };
  }
  cineView() {
    if (this.cine.active) return this.cine.view(this.cineFocus(), this.L.W, this.L.H);
    if (this.intro && this.motion >= 1) { const u = this.intro.t / this.intro.dur, z = 1 + 0.055 * (1 - io(u)), fx = this.L.W / 2, fy = this.L.H * 0.56; return { z, ax: fx, ay: fy, fx, fy }; }   // first-launch "breath"
    return null;
  }
  runHarvest(i, cid, items, long = false) {
    const P = this.plotScreen(i), pa = this.pa[i], B = BEATS.harvest, name = L.CROP_BY_ID[cid].name;
    const fr = ATLAS.crops[cid].frames[3], sc = cropScale(cid), x = P.x, y = P.y + CONFIG.plots.cropBaseDy, pic = iconFor(this, cid), pf = pic.fr, pot = this.L.buttons[2];
    pa.harv = { t: 0, cid, popped: false }; this.actHero('harvest', long ? 1.5 : 0.85); this.heroAct.cid = cid; this.heroAct.face = (this.hero.cur && this.hero.cur.plot === i && this.hero.cur.stand.face) || 1; this.heroAct.long = long; this.sfx.play('pull'); this.buzz('grip'); this.shoo(i);
    if (this.cine.plot === i) this.later(long ? 1.28 : 0.8, () => {                        // ease back out once the fruit has been admired
      const full = this.cine.kind === 'full'; this.cine.finish();
      if (full && this.cat && this.day.night < 0.5) {                                        // the cat comes over a few steps and looks at what you picked
        const hs = this.heroScreen(), C = this.cat; C.glance(hs.x, 2.6);
        if (Math.abs(C.x - hs.x) > 240) C.walkTo(C.x + Math.sign(hs.x - C.x) * 70, C.y, () => { C.glance(hs.x, 2.2); C.hop = 0.35; });
      }
    });
    this.later(B.anticipate + 0.02, () => { this.sfx.play('rustle'); this.fx.leaves(x, y - fr.h * sc * 0.55, this.n(5), fr.w * sc * 0.7); });
    this.later(B.pop, () => {
      if (pa.harv) pa.harv.popped = true;
      this.cine.popped();                                                   // soft slow-motion + chime + a happy heart
      this.sfx.play('harvest'); this.sfx.play('chime'); this.buzz('pop');
      const hh = this.heroScreen(), hs = hh.s, hx = hh.x, hy = hh.y - 400 * hs;   // hearts float clearly above her head (not read as a hair clip)
      this.fx.heart(hx + 12 * hs, hy, 24, 0.12); if (this.motion >= 1) { this.fx.heart(hx - 22 * hs, hy + 18, 16, 0.3); this.heroHop = 0.3; }
      this.fx.ghost(this.img.crops[cid], fr, sc, x, y - 14).under = true;
      this.fx.crumbs(x, y + 2, this.n(12), 190, 300, 60);
      this.fx.burst(x, y - 60, ['#ffffff', '#fff3a0', '#9be36a'], this.n(8), 150, 380);
      for (let k = 0; k < this.n(5); k++) this.fx.sparkle(x + (Math.random() - 0.5) * 110, y - 40 - Math.random() * fr.h * sc * 0.8, 16, k * 0.06, '#fff8c0');
      // harvest pays PRODUCE, never coins: "[icon] 番茄 +3" floats up (big, long-lived) and the fruit arcs to the pantry button.
      // Spawn points go through the close-up camera (map), because these two live in screen space; the label sits to the RIGHT of the plant, clear of the hero's face.
      this.hint('pantryHinted', '收成都在「仓库」里，可以卖掉换金币', 2.4, 3);
      if (openOrderCount(this.state)) this.hint('boardHinted', '有人来下订单啦，点小黑板看看', 5.2, 3.2);
      const v = this.cineView(), W = this.L.W, lab = this.cine.map(v, x + 40, y - fr.h * sc * 1.08 - 30), lx = Math.min(W - 200, Math.max(200, lab.x)), ly = Math.max(this.L.coin.y + this.L.coin.h + 70, lab.y);   // IGS-3b: above the plant's top on a paper pill, never across the plants
      this.fx.floatText(name + ' +' + items, lx, ly, { size: 50, dur: 2.0, rise: 60, icon: { img: pic.img, fr: pf }, pill: true });
      const is = Math.min(60 / pf.w, 60 / pf.h);
      const fly = (k, sx, sy, delay, peak = 170) => {
        const last = k === items - 1;
        this.fx.flyImage(pic.img, pf, is, sx, sy, pot.x, pot.y - 6, delay, () => {
          this.potPulse.set(1.22); this.potPulse.go(1, 0.36); this.potNew = true; this.sfx.play('pickup', k); this.fx.ring(pot.x, pot.y, 56, '#fff3b0', 0.4);
          if (last) { const e = this.fx.floatText('+' + items, pot.x, pot.y - pot.r - 26, { size: 50, dur: 1.5, rise: 70, icon: { img: pic.img, fr: pf } }); if (this.panel && this.panel.type !== 'cooking') e.sheetHide = true; }
        }, { dur: 0.95, peak, trail: this.motion >= 1 });
      };
      for (let k = 0; k < items; k++) {
        if (long && k === items - 1) continue;                         // this one is cupped in the hero's hands for a moment, then thrown to the pantry
        const s0 = this.cine.map(v, x + 22 + (k - (items - 1) / 2) * 44, y - 70); fly(k, s0.x, s0.y, 0.06 + k * 0.12);
      }
      if (long) this.later(1.06 - B.pop, () => { const h = this.heroHeld(), s1 = this.cine.map(this.cineView(), h.x, h.y); fly(items - 1, s1.x, s1.y, 0, 36); });       // low arc: it leaves the hands sideways and never crosses her face
    });
    // gentle motes while the camera is close
    if (this.cine.active && this.motion >= 1) for (let k = 0; k < 4; k++) this.later(0.1 + k * 0.17, () => this.fx.sparkle(x + (Math.random() - 0.5) * 140, y - 30 - Math.random() * fr.h * sc, 13, 0, '#fff3c0', 1.0));
  }
  // ---- village order board ----------------------------------------------------------------
  openBoard() {
    if (this.cine.zooming) return;
    this.buzz('open');
    this.openPanel('orders');
  }
  deliverOrder(orderId) {
    const r = commitOrder(this.state, orderId); if (!r.ok) { this.sfx.play('error'); this.buzz('error'); if (r.reason === 'stock') this.toast('仓库里还不够哦'); return; }
    this.save();
    const o = r.order, B = this.L.board, ic = iconFor(this, o.cropId), pf = ic && ic.fr, is = pf ? Math.min(56 / pf.w, 56 / pf.h) : 1;
    const cx = this.L.coin.x + 38, cy = this.L.coin.y + this.L.coin.h / 2;
    // handoff: a few produce icons rise from the sheet into the board, then coins arc to the counter
    const nIcon = Math.min(o.qty, 4);
    for (let k = 0; k < (ic ? nIcon : 0); k++) {
      const sx = this.L.W * 0.35 + (k - (nIcon - 1) / 2) * 36, sy = this.L.H * 0.62;
      this.fx.flyImage(ic.img, pf, is, sx, sy, B.x, B.y - 20, 0.04 + k * 0.07, () => {
        if (k === 0) { this.sfx.play('basket'); this.buzz('basket'); this.boardHappy = 1.2; this.fx.heart(B.x - 10, B.y - 70, 22, 0); if (this.motion >= 1) this.fx.heart(B.x + 18, B.y - 90, 16, 0.12); }
      }, { dur: 0.48, peak: 80, endScale: 0.75, trail: false });
    }
    this.pending += r.coins;
    this.later(0.55, () => {
      this.sfx.play('chime'); this.buzz('pop');
      if (r.friend) { const f = r.friend;   // IGS-3c: a new heart - their own words + the gift, after the sheet (it is a moment, not a strip)
        this.later(r.remaining === 0 ? 0.75 : 0.1, () => { if (this.panel && this.panel.type === 'orders') this.closePanel();
          this.note({ face: f.face, who: f.who + ' 和你更熟了', hearts: f.lvl, maxHearts: maxHearts(this.state), line: f.line, coins: f.coins, item: f.recipe || null }, 4.6);
          if (f.decor) { this.decorPop[f.decor] = 0; this.later(4.8, () => this.toast(f.who + '送的' + DECOR_BY_ID[f.decor].name + '，已经摆进院子', 2.6)); }
          if (f.recipe) { this.potNew = true; this.later(4.8, () => this.toast('学会了「' + (DISH_BY_ID[f.recipe] || {}).name + '」，去灶台试试', 2.8)); } });
      } else
      { const th = thanksFor(o);   // r13: their face + their own words. IGS-3b: while the orders sheet stays open, the thanks is a strip inside it; after the last slip it waits until the sheet has closed
        if (r.remaining > 0 && this.panel && this.panel.type === 'orders') this.panel.thanks = { face: th.face, who: th.who, line: th.line, t0: this.t };
        else this.later(r.remaining === 0 ? 0.75 : 0, () => this.note({ face: th.face, icon: o.cropId, who: th.who, line: th.line }, 3.2)); }
      this.fx.ring(B.x, B.y - 20, 70, '#fff3b0', 0.45);
      const n = Math.max(3, Math.min(8, Math.round(r.coins / 12))), per = Math.floor(r.coins / n);
      for (let k = 0; k < n; k++) {
        const v = k === n - 1 ? r.coins - per * (n - 1) : per;
        this.fx.coin(B.x, B.y - 10, cx, cy, 0.04 + k * 0.07, () => { this.pending -= v; this.coinBump.set(1.14); this.coinBump.go(1, 0.26); this.sfx.play('coin', k); this.buzz('coin'); });
      }
    });
    // close the sheet once the last slip is gone, after the handoff starts
    if (r.remaining === 0) this.later(0.9, () => { if (this.panel && this.panel.type === 'orders') this.closePanel(); });
    else if (this.panel && this.panel.type === 'orders' && this.panel.a) { /* keep open so the player can deliver the rest */ }
  }

  // selling (in 仓库): the produce is visibly taken from its row and hops into the basket, then coins arc from the basket
  // to the top-left counter (never over the 全卖 buttons) and the number rolls up with soft ticks.
  sellProduce(cropId, qty, sx, sy, ix, iy) {
    const S = this.state, r = L.sell(S, cropId, qty); if (!r.ok) { this.sfx.play('error'); this.buzz('error'); return; }
    this.sfx.play('sell'); this.buzz('tap'); this.save();
    const first = S.stats.sold === r.qty, ss = this.sellSession || (this.sellSession = { items: {}, coins: 0, count: 0, first: false });
    ss.items[cropId] = (ss.items[cropId] || 0) + r.qty; ss.coins += r.coins; ss.count += r.qty; ss.first = ss.first || first;
    const pop = this.rowPop[cropId] || (this.rowPop[cropId] = new Anim(1)); pop.set(0.72); pop.go(1, 0.32, ease.backOut);
    const W = this.L.W, bk = this.basket || { x: W - 150, y: this.L.H * 0.4 }, ic = iconFor(this, cropId), pf = ic && ic.fr;
    ix = ix == null ? sx : ix; iy = iy == null ? sy : iy;
    const shown = Math.min(r.qty, 5), cx = this.L.coin.x + 38, cy = this.L.coin.y + this.L.coin.h / 2;
    this.pending += r.coins;
    if (pf) {
      const is = Math.min(56 / pf.w, 56 / pf.h);
      for (let k = 0; k < shown; k++) this.fx.flyImage(ic.img, pf, is, ix, iy, bk.x - 14 + (k % 3) * 14, bk.y - 4, k * 0.08, () => {
        this.basketBump.set(0.86); this.basketBump.go(1, 0.26, ease.backOut); this.basketFill.push({ img: ic.img, fr: pf }); if (this.basketFill.length > 8) this.basketFill.shift();
        this.sfx.play('basket'); if (k === 0) this.buzz('basket');
      }, { dur: 0.42, peak: 90, endScale: 0.8, trail: false });
    } else {
      // fish (or other non-produce pantry items): soft hops without a sprite atlas
      for (let k = 0; k < shown; k++) this.later(k * 0.08, () => {
        this.fx.sparkle(ix + (Math.random() - 0.5) * 30, iy, 12, 0, '#9fd8ff', 0.7);
        this.basketBump.set(0.86); this.basketBump.go(1, 0.26, ease.backOut);
        this.sfx.play('basket'); if (k === 0) this.buzz('basket');
      });
    }
    const t0 = (shown - 1) * 0.08 + 0.44, n = clamp(Math.round(r.coins / 9), 3, 9), per = Math.floor(r.coins / n);
    this.later(t0, () => {
      const sk = this.t - (this._sellFlyAt || -9) < 1.0 ? ((this._sellFlyK || 0) + 1) % 3 : 0; this._sellFlyAt = this.t; this._sellFlyK = sk;   // IGS-3b: quick successive sales stack their '+N' (no '+195' over '+55')
      this.fx.floatText('+' + r.coins, bk.x - sk * 85, bk.y - 62 - sk * 26, { size: 38, dur: 1.0, rise: 46 });
      for (let k = 0; k < n; k++) {
        const v = k === n - 1 ? r.coins - per * (n - 1) : per;
        this.fx.coin(bk.x, bk.y - 12, cx, cy, 0.03 + k * 0.07, () => { this.pending -= v; this.coinBump.set(1.12); this.coinBump.go(1, 0.26); this.sfx.play('coin', k); this.buzz('coin'); });
      }
    });
  }
  confirmUnlock() {
    const i = this.panel.plot, P = this.plotScreen(i), r = L.unlockPlot(this.state, i);
    if (!r.ok) { this.sfx.play('error'); return; }
    this.closePanel(); this.sfx.play('unlock'); this.buzz('unlock'); this.coinBump.set(0.94); this.coinBump.go(1, 0.25);
    (r.plots || [i]).forEach((j, n) => { const Q = j === i ? P : this.plotScreen(j), d = n * 0.08;   // the whole row is turned over, left to right
      this.later(d, () => { this.fx.burst(Q.x, Q.y, ['#8fdc5a', '#c9f09a', '#fff'], 10, 170, 360); this.fx.ring(Q.x, Q.y, 80, '#fff', 0.5); });
      for (let k = 0; k < 2; k++) this.fx.sparkle(Q.x + (Math.random() - 0.5) * 120, Q.y - Math.random() * 50, 16, d + k * 0.07); });
    this.save();
  }
  buyFull() {
    if (this.iapBusy) return; this.iapBusy = true; this.sfx.play('tap');
    this.p.iap.purchaseFull(CONFIG.iap.stubDelayMs).then(ok => { this.iapBusy = false; if (ok) { this.state.ent.full = true; this.sfx.play('unlock'); this.buzz('purchase'); this.toast('完整版已解锁，谢谢支持！'); for (let k = 0; k < 6; k++) this.fx.sparkle(this.L.W / 2 + (Math.random() - 0.5) * 400, this.L.H * 0.6 + (Math.random() - 0.5) * 200, 18, k * 0.08); } });
  }
  restoreFull() { this.sfx.play('tap'); this.p.iap.restore(500).then(ok => { if (ok) this.state.ent.full = true; this.toast(ok ? '已恢复购买' : '没有可恢复的购买'); }); }
  selectHero(id) { this.pick = id; this.sfx.play('tap'); this.buzz('select'); for (const h of CONFIG.heroes) this.heroCard[h.id].go(h.id === id ? 1 : 0, 0.3, ease.strong); }
  startGameFromSelect() {
    if (!this.pick) { this.sfx.play('error'); return; }
    L.setHero(this.state, this.pick); this.mode = 'play'; this.sfx.play('unlock'); this.fade.set(1); this.fade.go(0, 0.7, ease.strong); this.saves.save(this.state);
    this.firstLaunch();
  }
  // first launch: the garden "breathes" for a moment (tiny settle of the camera), the cat trots over and says hello, THEN the first hint
  firstLaunch() {
    const C = this.cat, Lo = this.L; this.intro = { t: 0, dur: 2.2 };
    this.later(1.0, () => {
      if (!C) return; C.wake();
      C.walkTo(Lo.hero.x + 250, C.home.y, () => { C.face = -1; C.hop = 0.35; this.sfx.play('meow'); this.buzz('cat'); this.fx.heart(C.x - 6, C.y - 118, 22, 0);
        this.later(0.8, () => this.hint('startHinted', '先点一块空地，种点什么吧', 0, 3.4)); }, 150);
    });
    this.later(7, () => { if (!this.state.tutorial.startHinted) this.hint('startHinted', '先点一块空地，种点什么吧', 0, 3.4); });     // safety net
  }
  // coming back with ripe crops: first the camera glides to them, THEN a short welcome line
  isFestival() { return festivalOn(this.state, this.dayKey()); }
  festivalCheck() {   // IGS-4 晴海祭: the first time you open the game on a festival Saturday, the florist tells you (once per day)
    if (this.mode !== 'play' || !this.isFestival()) return; const Lf = this.state.life; if (Lf.festSeen === this.dayKey()) return;
    Lf.festSeen = this.dayKey(); this.save();
    this.later(2.2, () => this.note({ face: 'florist', who: '花店妹妹 · 今天是晴海祭', line: '院子里挂满灯笼啦！今天送订单，大家多给三成金币。' }, 4.4));
  }
  welcomeBack(r) {
    if (this.mode !== 'play' || !r || r.awayMs <= 30000 || !r.ripened || !r.ripened.length) return;
    const now = this.now(), ripe = this.state.plots.map((_, i) => i).filter(i => L.plotStatus(this.state, i, now).kind === 'ripe'); if (!ripe.length) return;
    const mid = (this.L.lawn.top + this.L.lawn.bot) / 2, cur = this.camY + mid;
    const i = ripe.reduce((b, k) => Math.abs(this.L.plots[k].y - cur) < Math.abs(this.L.plots[b].y - cur) ? k : b, ripe[0]);
    const to = this.clampCam(this.L.plots[i].y - mid + 60), d = Math.abs(to - this.camY), n = r.ripened.length;
    const done = () => { this.camPan = null; const nr = this.state.plots.filter((_, k) => L.plotStatus(this.state, k, this.now()).kind === 'ripe').length; this.toast('欢迎回来！有 ' + Math.max(n, nr) + ' 株作物等你收获', 3.2);
      const P = this.plotScreen(i); this.fx.ring(P.x, P.y - 30, 90, '#fff8c0', 0.6); for (let k = 0; k < 4; k++) this.fx.sparkle(P.x + (Math.random() - 0.5) * 100, P.y - 30 - Math.random() * 90, 15, k * 0.08, '#fff6b0');
      if (this.cat) this.cat.glance(P.x, 2); };
    this.dismissToast(); this.camVel = 0;
    this.camPan = { from: this.camY, to, t: -0.35, dur: d < 30 ? 0.01 : clamp(d / 520, 0.8, 1.7), done, plot: i };
  }
  simulateReturn(ms) {   // test / debug: as if the app had been closed for ms (same path as onShow)
    const now = this.now(), before = new Set(this.state.plots.map((_, i) => i).filter(i => L.plotStatus(this.state, i, now).kind === 'ripe'));
    L.fastForward(this.state, ms); const now2 = this.now();
    const ripened = this.state.plots.map((_, i) => i).filter(i => !before.has(i) && L.plotStatus(this.state, i, now2).kind === 'ripe').map(i => this.state.plots[i].crop);
    this.welcomeBack({ awayMs: ms, ripened });
  }
  shoo(i) { const P = this.L.plots[i]; this.flyers.shoo(P.x, P.y + CONFIG.plots.cropBaseDy - 60, 150); }
  setHour(h) { this.hourOverride = h == null ? null : h; this.day = dayLight(this.hour()); }
  debugHour() { const seq = [6.3, 12, 17.9, 22, null], k = seq.indexOf(this.hourOverride); this.setHour(seq[(k + 1) % seq.length]); this.toast(this.hourOverride == null ? '光照：跟随设备时间' : '光照：' + this.day.name + ' ' + this.hourOverride + '点'); }
  setWeather(kind) {
    if (kind == null || kind === 'auto') { this.weatherForce = null; this.weatherDayKey = null; this.applyWeatherDaily(true); this.toast('天气：跟随日期'); return; }
    const k = String(kind).toLowerCase(); if (!WEATHERS.includes(k)) return;
    this.weatherForce = k; this.applyWeather(k, true); this.toast('天气：' + this.weather.label);
  }
  debugWeather() { const seq = ['clear', 'rain', 'snow', null]; const cur = this.weatherForce; const k = seq.indexOf(cur); this.setWeather(seq[(k + 1) % seq.length]); }
  applyWeather(kind, announce) {
    const prev = this.weather && this.weather.kind; this.weather = weatherInfo(kind);
    this.rainSoakT = 0; this.rainSoakDone = false;
    const full = this.motion >= 1, W = this.L ? this.L.W : 750, H = this.L ? this.L.H : 1400;
    if (this.weather.rains) this.rainSim.resize(full ? 130 : 14); else this.rainSim.resize(0);
    if (this.weather.snows) this.snowSim.resize(full ? 64 : 8); else this.snowSim.resize(0);
    if (announce && prev && prev !== this.weather.kind) { /* toast already from setWeather */ }
  }
  applyWeatherDaily(force) {
    const key = dayKeyOf(this.p.wall());
    if (this._firstClear == null && this.state) this._firstClear = !this.state.stats.harvested;   // the very first session stays clear (decided once): learn the farm in plain daylight
    const firstVisit = !!this._firstClear && this.weatherDayKey !== null && this.weatherDayKey !== key ? (this._firstClear = false) : !!this._firstClear;
    const kind = this.weatherForce || (firstVisit ? 'clear' : pickWeather(key));
    // skip if same day + same kind (forced weather used to re-apply every frame and reset rainSoakT)
    if (!force && this.weatherDayKey === key && this.weather && this.weather.kind === kind) return;
    this.weatherDayKey = key;
    this.applyWeather(kind, false);
  }
  coinTap() { const n = this.p.now(); this.dbgTaps = this.dbgTaps.filter(t => n - t < 3000); this.dbgTaps.push(n); if (this.dbgTaps.length >= 5) { this.dbgTaps = []; this.settings.set('debug', !this.settings.v.debug); this.toast(this.settings.v.debug ? '调试面板已开启' : '调试面板已关闭'); } }
  debugFF(ms, silent = false) { L.fastForward(this.state, ms); this.save(); if (!silent) this.toast('快进 ' + Math.round(ms / 60000) + ' 分钟'); }
  debugCoins(n) { this.state.coins += n; this.save(); }
  debugReset() { this.saves.reset(); this.p.iap.reset(); this.state = L.newState(this.p.wall()); this.state.ent = { full: false }; this.pa.forEach(pa => { pa.kind = 'empty'; pa.stage = -1; pa.wet.set(0); pa.hideCrop = false; pa.sow = null; pa.harv = null; }); this.heroAct = null; this.hero.reset(); this.pending = 0; this.mode = 'select'; this.pick = null; this.panel = null; this.boardHappy = 0; this.heroCard.girl.set(0); this.heroCard.boy.set(0); this.saves.save(this.state); }

  // ---- ambient life, light, sound, coin roll (every frame) ----------------------------------------
  updateLife(rawDt, dt) {
    const Lo = this.L, W = Lo.W; this.day = dayLight(this.hour()); const D = this.day;
    if (this.intro) { this.intro.t += rawDt; if (this.intro.t >= this.intro.dur) this.intro = null; }
    if (this.deferredToast && !this.cine.zooming) { const [a, b, o] = this.deferredToast; this.deferredToast = null; this.toast(a, b, o); }
    this.basketBump.update(dt); for (const k in this.rowPop) this.rowPop[k].update(dt);
    this.boardHappy = Math.max(0, this.boardHappy - dt);
    this.gust.update(dt, W);
    this.applyWeatherDaily(false);
    const WX = this.weather, raining = !!(WX && WX.rains), snowing = !!(WX && WX.snows);
    const H = Lo.H;
    this.rainSim.update(dt, W, H, raining);
    this.snowSim.update(dt, W, H, snowing);
    // rain gently darkens beds; after rainSoakSec auto-waters thirsty plots once (light convenience)
    if (!raining && this._wasRaining) this.pa.forEach(pa => pa.wet.go(pa.kind === 'growing' ? 0.45 : 0, 18, ease.linear));   // after the rain the beds dry slowly
    this._wasRaining = raining;
    if ((raining || snowing) && this.mode === 'play') {
      if (raining) for (let i = 0; i < this.pa.length; i++) {
        const pa = this.pa[i], p = this.state.plots[i]; if (!p || !p.unlocked) continue;
        if (pa.wet.v < 0.72 && pa.wet.to !== 0.72) pa.wet.go(0.72, 1.8);           // rain wets EVERY bed, empty or ripe too (common sense)
      }
      this.rainSoakT += dt;
      // IGS-2: the sky does the watering — no hero walking out with a can in the rain/snow. First soak after a short while (toast once),
      // then anything planted during the rain/snow is watered by it too (no thirsty bubbles over a snowy field).
      const due = !this.rainSoakDone ? this.rainSoakT >= (raining ? (WX.rainSoakSec || 22) : 8) : (this._skyT = (this._skyT || 0) - dt) <= 0;
      if (due) { this._skyT = 2;
        const thirsty = L.thirstyPlots(this.state, this.now()).filter(i => !this.pa[i].hideCrop && !this.pa[i].sow);
        if (thirsty.length) { const now = this.now(); for (const i of thirsty) { if (!L.water(this.state, i, now).ok) continue; const pa = this.pa[i]; pa.kind = 'growing'; pa.stage = 0; pa.popKind = 'water'; pa.popT = 0; }
          this.save(); if (!this.rainSoakDone) this.later(0.15, () => this.toast(raining ? '雨水润了田地' : '化雪润了田地', 2.6)); }
        this.rainSoakDone = true;
      }
    } else { this.rainSoakT = 0; this.rainSoakDone = false; }
    if (this.mode === 'play') {
      this._spotsT -= dt;
      if (this._spotsT <= 0) {                                               // where a butterfly may rest: tops of visible plants
        this._spotsT = 1; const S = this.state, now = this.now(), gm = this.growthMul(); this._spots = [];
        for (const P of Lo.plots) { const p = S.plots[P.i]; if (!p.crop || this.pa[P.i].hideCrop || this.pa[P.i].harv || !this.plotVisible(P) || (this.hero.cur && this.hero.cur.plot === P.i)) continue; const st = L.plotStatus(S, P.i, now, gm); if (st.stage < 1) continue;
          const fr = ATLAS.crops[p.crop].frames[st.stage]; this._spots.push({ x: P.x + 6, y: P.y + CONFIG.plots.cropBaseDy - fr.h * cropScale(p.crop) * 0.82 }); }
        if (!this.weather || this.weather.kind !== 'snow') for (const m of (this.meadowSpots || [])) this._spots.push(m);   // and the meadow's flowers
      }
      const box = { x0: 80, x1: W - 80, y0: this.camY + Lo.lawn.top + 40, y1: this.camY + Lo.lawn.bot - 300 };
      const avoid = Lo.plots.filter(P => !this.state.plots[P.i].unlocked).map(P => ({ x: P.x, y: P.y + CONFIG.plots.cropBaseDy, r: 46 })); { const hz = this.heroScreen(); avoid.push({ x: hz.x, y: hz.wy - 170, r: 210 }); }   // and keep off the hero (no butterfly pasted on her dress in the close-up)   // r12b: locked land is meadow now, butterflies visit its flowers; only keep clear of the lock badge itself
      // butterflies hide in rain/snow (keep night fireflies); clear daytime list when weather is wet/cold
      if ((raining || snowing) && D.night <= 0.5) { this.flyers.list.length = 0; }
      else this.flyers.update(dt, { night: D.night > 0.5, box, spots: this._spots, avoid });
      const hs = this.heroScreen(), moving = this.hero.state === 'toTask' || this.hero.state === 'toHome';
      if (this.bird.update(dt, { x: hs.x, y: hs.y - 60, moving })) this.sfx.play('flutter');
    }
    const busy = this.mode !== 'play' || !!this.intro || this.cine.active;
    if (this.cat) this.cat.update(dt, { night: D.night > 0.5 && !this.cat.walking, busy });
    // r13: now and then the cat brings you a present (walks over, drops it at your feet) — daytime, when nothing else is going on
    if ((this._giftT = (this._giftT || 0) - dt) <= 0) { this._giftT = 2;
      const C = this.cat, S = this.state;
      if (C && !C.walking && !busy && !this.catGiftBusy && !this.fishing && !this.atPier && !this.panel && !this.toastObj && D.night < 0.5 && (this.hero.state === 'idle' || this.hero.state === 'home') && X.catGiftDue(S, this.now())) {
        this.catGiftBusy = true; const hs = this.heroScreen(), side = C.x < hs.x ? -1 : 1, tx = Math.max(80, Math.min(W - 80, hs.x + side * 150));   // stops beside her, not on her feet
        C.walkTo(tx, C.y, () => {
          this.catGiftBusy = false; if (this.mode !== 'play' || this.fishing || this.atPier) return;   // IGS-3e: she left for the pier while the cat was walking over - the cat keeps the present for later (no '小猫的礼物' card on the dock)
          const r = X.giveCatGift(this.state, this.now()); this.save(); this.catGiftShow = { id: r.id, x: C.x + (C.face > 0 ? 38 : -38), y: C.y + 6, t: 0 };   // the present lies on the path beside the cat for a few seconds this.potNew = true; C.hop = 0.35; this.sfx.play('meow'); this.buzz('cat');
          this.fx.sparkle(C.x, C.y - 60, 16, 0, '#ffd1dc'); this.fx.heart(C.x, C.y - 110, 20, 0.1);
          this.note({ face: null, icon: r.id, who: '小猫的礼物 · 已放进仓库', line: r.line }, 3.6);
        });
      } }
    this.sfx.ambient(rawDt, { night: D.night, dawn: D.dawn, golden: D.golden, gust: this.gust.at(W * 0.5), quiet: this.cine.kind === 'full' ? this.cine.p : 0, weather: WX ? WX.kind : 'clear' });
    // the coin counter rolls up to its value (spending snaps down at once)
    const target = this.state.coins - this.pending;
    if (this.coinShown == null || target < this.coinShown) this.coinShown = target;
    else if (target > this.coinShown) {
      const prev = Math.floor(this.coinShown); this.coinShown = Math.min(target, this.coinShown + Math.max(24 * dt, (target - this.coinShown) * Math.min(1, dt * 7)));
      this.tickT -= dt; if (Math.floor(this.coinShown) !== prev && this.tickT <= 0) { this.tickT = 0.055; this.sfx.play('tick', prev); }
    }
  }
  // ---- frame update -----------------------------------------------------------------------
  update(rawDt) {
    this.cine.update(rawDt); const dt = rawDt * this.cine.timeScale;      // the camera runs on real time; the world dips into soft slow-motion at the pop
    this.t += dt; const S = this.state; L.touch(S, this.p.wall());
    this.coinBump.update(dt); this.potPulse.update(dt); this.fade.update(dt);
    if (this.state && (this._bookT = (this._bookT || 0) - dt) <= 0) {     // a red dot on the 收集册 when something new got in (checked twice a second)
      this._bookT = 0.5; const nb = bookEntries(this.state).reduce((k, [, l]) => k + l.filter(e => e.have).length, 0);
      if (this._bookN != null && nb > this._bookN) this.bookNew = true; this._bookN = nb;
      if (X.bookRewardState(this.state, nb).some(m => m.ready)) this.bookNew = true;        // a reward waiting to be claimed keeps the dot on
      this.mailReady = X.mailReady(this.state, this.dayKey()); }
    this.heroCard.girl.update(dt); this.heroCard.boy.update(dt);
    if (this.panel && this.panel.scrollVel && !this.sheetDrag) { const pn = this.panel; pn.scroll = Math.max(0, Math.min(pn.scrollMax || 0, (pn.scroll || 0) + pn.scrollVel * dt)); pn.scrollVel *= Math.exp(-dt * 6); if (Math.abs(pn.scrollVel) < 20) pn.scrollVel = 0; }   // flick inertia
    if (this.panel) { this.panel.a.update(dt); if (this.panel.closing && this.panel.a.v <= 0.01 && this.panel.a.done) this.panel = null; }
    if (this.toastObj) { const T = this.toastObj; if (!this.fishCard) T.t += dt; T.a.update(dt);   // IGS-3: a toast waits (hidden) while a catch card is up — it never draws over the card
 if (!T.leaving && T.t > T.dur) { T.leaving = true; T.a.go(0, 0.25); } if (T.leaving && T.a.done && T.a.v < 0.01) { this.toastObj = null; const nx = this.toastQ && this.toastQ.shift(); if (nx) this.toast(nx[0], nx[1], nx[2]); } }
    for (let k = this.timers.length - 1; k >= 0; k--) { const tm = this.timers[k]; tm.t -= dt; if (tm.t <= 0) { this.timers.splice(k, 1); tm.fn(); } }
    this.fx.update(dt);
    this.waterT = Math.max(0, this.waterT - dt); this.heroHop = Math.max(0, this.heroHop - dt); this.cat.hop = Math.max(0, this.cat.hop - dt);
    if (!this.atPier) this.hero.update(dt, this.heroEnv());
    // IGS-3p: done for now and standing in front of the order board (top-left plots on short screens) - she steps aside to the free strip right of it
    // before idling, so the list stays readable (walking past it is fine)
    { const h = this.hero; if (!this.atPier && h.state === 'idle' && h.pos && h.at && !h.queue.length && this.heroOnBoard()) {
      const R = boardSlateRect(this), hs = this.heroScreen(), b = heroBoxAt(this, hs.x, hs.y, hs.s, 'idle', 1), F = this.L.field;   // IGS-3r: real idle extent
      const want = h.pos.x + (R.x1 + 12 - b.x0), x = Math.min(F.innerX(h.pos.y, 1) - (b.x1 - hs.x) - 6, want);
      if (x >= want - 1 && x > h.pos.x + 8) h.push({ plot: null, kind: 'step', stand: { x, y: h.pos.y, via: { x, y: h.at.via.y }, col: h.at.col, row: h.at.row }, dur: 0.05 });
      else if (!this.camPan && !this.drag) { const st = { x: h.pos.x, y: h.pos.y }, clr = this.camClearOfBoard(st, 'idle', this.camY); if (clr < this.camY - 1) { if (clr < this.L.camMin) this.camHold = true; const to = Math.max(this.L.camMin - 170, clr); this.camPan = { from: this.camY, to, t: 0, dur: 0.5, done: () => { this.camPan = null; } }; } } } }
    // IGS-3r: she is working (stopped) under the board because the view changed mid-job (a scroll, a focus jump) - glide the field so she is clear of it again
    { const h = this.hero, c = h.cur; if (c && h.state === 'work' && !h.moving && !this.camPan && !this.drag && !this.cine.active && this.mode === 'play' && !this.atPier && !this.fishing && this.heroOnBoard()) {
      const clr = this.camClearOfBoard(c.stand, c.kind, this.camY); if (clr < this.camY - 1) { if (clr < this.L.camMin) this.camHold = true; const to = Math.max(this.L.camMin - 170, clr); this.camVel = 0; this.camPan = { from: this.camY, to, t: 0, dur: 0.35, done: () => { this.camPan = null; } }; } } }
    // IGS-3r: the lowered field goes back to its rest view once she walks home (or the player drags)
    if (this.camHold && !this.camPan && !this.drag && (this.hero.state === 'toHome' || this.hero.state === 'home')) { this.camHold = false; if (this.camY < this.L.camMin) this.camPan = { from: this.camY, to: this.L.camMin, t: 0, dur: 0.6, done: () => { this.camPan = null; } }; }
    // IGS-3q: whenever she is still under the screen-fixed board anyway (the player scrolled the field mid-job), the slate turns see-through, like a HUD
    // that gets out of the way of the character (Stardew moves its toolbar for the same reason); it is still tappable
    { const want = this.mode === 'play' && !this.atPier && !this.fishing && this.heroOnBoard() ? 1 : 0; this.boardFadeWant = want;
      // IGS-4: when the PLAYER drags the field under the board, wait a beat (a pass-through drag never flickers it) and ease it out gently;
      // the hero walking into it is still cleared fast (she is moved first, the fade is the last resort the sampler checks)
      this._bfDelay = want && this.drag ? (this._bfDelay || 0) + dt : 0;
      const tgt = want && this.drag && this._bfDelay < 0.18 ? (this.boardFade > 0.02 ? 1 : 0) : want, rate = this.drag || want === 0 ? 7 : 16;
      this.boardFade = (this.boardFade || 0) + (tgt - (this.boardFade || 0)) * Math.min(1, dt * rate); }
    if (this.fishCard) { this.fishCard.t += dt; if (this.fishCard.t > this.fishCard.dur) this.fishCard = null; }
    if (this.heroAct) { this.heroAct.t += dt; if (this.heroAct.t > this.heroAct.dur + 0.3) this.heroAct = null; }
    this.updateLife(rawDt, dt);
    this.updateFishing(dt);
    if (this.cook && this.cook.active) {
      const ev = this.cook.update(dt);
      if (ev.beatReady && this.motion >= 1) this.fx.sparkle(this.L.W / 2, this.L.H * 0.42, 10, 0, '#fff8c0', 0.55);
    }
    for (const id of Object.keys(this.decorPop)) {
      this.decorPop[id] += dt / 0.38;
      if (this.decorPop[id] >= 1) delete this.decorPop[id];
    }
    if (this.mode !== 'play') return;
    const now = this.now();
    for (let i = 0; i < S.plots.length; i++) {
      const pa = this.pa[i], st = L.plotStatus(S, i, now, this.growthMul()), P = this.plotScreen(i);
      pa.popT += dt; pa.wet.update(dt);
      if (pa.sow) { pa.sow.t += dt; if (pa.sow.t >= BEATS.sow.settle) pa.sow = null; }
      if (pa.harv) { pa.harv.t += dt; if (pa.harv.t >= BEATS.harvest.craterEnd) pa.harv = null; }
      if (pa.kind === 'growing' && st.kind === 'ripe') {
        pa.prevStage = pa.stage; pa.popT = 0; pa.popKind = 'stage'; this.sfx.play('ripe'); this.buzz('ripe'); this.fx.ring(P.x, P.y - 30, 80, '#fff8c0', 0.6);
        for (let k = 0; k < 5; k++) this.fx.sparkle(P.x + (Math.random() - 0.5) * 100, P.y - 20 - Math.random() * 100, 17, k * 0.07, '#fff6b0');
        pa.wet.go(0, 1.5);
      } else if (pa.kind === 'growing' && st.kind === 'growing' && st.stage > pa.stage) {
        pa.prevStage = pa.stage; pa.popT = 0; pa.popKind = 'stage'; this.sfx.play('stage'); this.buzz('stage');
        this.fx.burst(P.x, P.y - 20, ['#9be36a', '#d8f5b0'], this.n(5), 90, 200); this.fx.leaves(P.x, P.y - 40, this.n(3), 50); this.fx.ring(P.x, P.y + 4, 46, '#d9f5b8', 0.5); this.fx.sparkle(P.x, P.y - 50, 14, 0, '#e8ffc9');
      }
      pa.kind = st.kind; pa.stage = st.stage;
      if (st.kind === 'ripe') { this.hint('ripeHinted', '熟了！点一下收获', 0.4); pa.sparkleT -= dt; if (pa.sparkleT <= 0) { pa.sparkleT = 0.6 + Math.random() * 0.9; const fh = ATLAS.crops[S.plots[i].crop].frames[3].h * cropScale(S.plots[i].crop); const gx = P.x + (Math.random() - 0.5) * 100, gy = P.y - fh * (0.25 + Math.random() * 0.65), bd = this.L.board; if (!(bd && Math.abs(gx - bd.x) < bd.w / 2 + 22 && gy > bd.y - bd.h * 0.55 - 22 && gy < bd.y + bd.h * 0.45)) this.fx.sparkle(gx, gy, 19, 0, '#fff7c2', 0.8).sheetHide = true; } }   // IGS-3j: no glint over the order board (the slate always covers plants under it)   // IGS-3h: ambient world glint - always under an open sheet
    }
    if (this.cine.active) this.camVel = 0;
    // IGS-3n: keep her job on screen - when she sets off for (or works) a plot whose row is scrolled behind the hedge or below the lawn, glide the camera there
    // (a drag cancels it like any glide; heroVis stays as the last-resort safety net)
    { const c = this.hero.cur; if (c && c.plot != null && !c._camChecked && !globalThis.__noHeroCull && (this.hero.state === 'toTask' || this.hero.state === 'work') && !this.camPan && !this.cine.active && !(this.drag && this.drag.panning) && this.mode === 'play' && !this.atPier && !this.fishing) {
      c._camChecked = true; let to = this.camToShow(c.plot);   // once per job: a player who scrolls away afterwards is not yanked back
      { const base = to ?? this.camY, clr = this.camClearOfBoard(c.stand, c.kind, base); if (clr < base - 1) { if (clr < this.L.camMin) this.camHold = true; to = Math.max(this.L.camMin - 170, Math.min(this.L.camMax, clr)); } }   // IGS-3r: and never leave her standing under the order board
      if (to != null && Math.abs(to - this.camY) > 4) {
        this.camVel = 0; this.camPan = { from: this.camY, to, t: 0, dur: clamp(Math.abs(to - this.camY) / 650, 0.45, 1.0), done: () => { this.camPan = null; }, follow: c.plot }; } } }
    if (this.camPan && !this.cine.active) {                                   // welcome-back glide (eased, cancelled by a drag)
      const c = this.camPan; c.t += dt; this.camVel = 0; if (c.t > 0) this.camY = c.from + (c.to - c.from) * io(c.t / c.dur);
      if (c.t >= c.dur) { this.camY = c.to; c.done(); }
    } else if ((!this.drag || !this.drag.panning) && !this.cine.active) {
      this.camY += this.camVel * dt;
      if (this.camY < this.camMinEff()) { this.camY = this.camMinEff(); this.camVel = 0; }
      else if (this.camY > this.L.camMax) { this.camY = this.L.camMax; this.camVel = 0; }
      else this.camVel *= Math.pow(0.04, dt);   // settle in ~0.4s
      if (Math.abs(this.camVel) < 8) this.camVel = 0;
    }
    this.autosave += dt; if (this.autosave > CONFIG.save.autosaveMs / 1000) { this.autosave = 0; this.saves.save(S); }
    this.saves.tick(S);
  }

  // ---- frame draw -------------------------------------------------------------------------
  draw() {
    const ctx = this.ctx, Lo = this.L, k = Lo.scale * Lo.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    this.hits.length = 0; const t = this.t; if (globalThis.__textLog) { globalThis.__textLog.length = 0; globalThis.__textLayer = 'world'; }
    const cv = this.mode === 'play' ? this.cineView() : null, cam = cv ? (c => { c.translate(cv.ax, cv.ay); c.scale(cv.z, cv.z); c.translate(-cv.fx, -cv.fy); }) : null;
    const hudA = this.mode === 'play' && this.cine.kind === 'full' ? 1 - this.cine.p : 1;           // IGS-3b: HUD steps fully aside during the close-up (a 12% ghost of the coin pill garbled the board behind it)
    ctx.save(); if (cam) cam(ctx);                                                                           // ---- world layers (zoomed during the close-up)
    if (!this.atPier) drawBackground(this, ctx, t);
    if (this.mode === 'select') { this.blocked = false; drawSelect(this, ctx, t); }
    else if (this.atPier) {                                                                                 // the dock scene: painted pier, hero on the planks, rod + float
      this.blocked = !!this.panel;
      drawPierBackground(this, ctx, t); this.drawBeachFinds(ctx, t); this.fx.drawUnder(ctx); drawPierHero(this, ctx, t); drawFishingScene(this, ctx, t); this.fx.draw(ctx, false);
    } else {
      this.blocked = !!this.panel;
      const S = this.state; this.nextEmpty = S.plots.findIndex((p, i) => p.unlocked && !p.crop);
      // 1. the field (world space) on top of the painted lawn
      ctx.save(); ctx.beginPath(); ctx.rect(0, Lo.lawn.top - 40, Lo.W, Lo.lawn.bot - Lo.lawn.top + 80); ctx.clip();
      globalThis.__textLayer = 'field'; ctx.translate(0, -this.camY); drawPlots(this, ctx, t, 'beds'); ctx.restore(); globalThis.__textLayer = 'world';
      // 2. scenery in front of the field: hedge, trees, well, shed, path, flowers (the lawn is punched out of it)
      drawForeground(this, ctx, t);
      drawDecorYard(this, ctx, t);
      drawNightEnv(this, ctx);                                                                               // IGS-3: moonlit blue on the yard only (board, crops, hero keep colour)
      // IGS-3e: plants under the board's column are drawn before it, so a top-row plant scrolling up never covers the slate
      const farOfBoard = P => !!Lo.board && Math.abs(P.x - Lo.board.x) < Lo.board.w * 0.5 + 70;   // the board is screen-fixed (it doesn't scroll), so it always wins over the plants scrolling under it
      { const hs0 = this.heroSortScreen(); ctx.save(); ctx.beginPath(); ctx.rect(0, Lo.coin.y + 4, Lo.W, Lo.lawn.bot + 12 - (Lo.coin.y + 4)); ctx.clip(); ctx.translate(0, -this.camY); globalThis.__textLayer = 'field';
        drawPlots(this, ctx, t, 'crops', P => farOfBoard(P) && (P.y + CONFIG.plots.cropBaseDy <= hs0.wy || !!this.pa[P.i].harv)); ctx.restore(); globalThis.__textLayer = 'world'; }
      drawOrderBoard(this, ctx, t);
      drawBird(this, ctx, t);
      drawRainGround(this, ctx, t);                                                                          // puddles + splashes under the hero/cat
      // 3. plants + status bubbles stand on the lawn, in front of the hedge; the hero is depth-sorted between plant rows
      const hs = this.heroSortScreen(), baseDy = CONFIG.plots.cropBaseDy;
      const cropPass = (filter, ind) => { ctx.save(); ctx.beginPath(); ctx.rect(0, Lo.coin.y + 4, Lo.W, Lo.lawn.bot + 12 - (Lo.coin.y + 4)); ctx.clip();
        ctx.translate(0, -this.camY); drawPlots(this, ctx, t, 'crops', filter); if (ind && hudA > 0.02) { ctx.globalAlpha = hudA; drawIndicators(this, ctx, t); } ctx.restore(); };   // status bars step aside during the close-up
      globalThis.__textLayer = 'field'; cropPass(P => !farOfBoard(P) && (P.y + baseDy <= hs.wy || !!this.pa[P.i].harv), false);   // the plant she's pulling is always behind her, so her pose + face read globalThis.__textLayer = 'world';
      this.fx.drawUnder(ctx);
      drawHero(this, ctx, t);
      globalThis.__textLayer = 'field'; cropPass(P => P.y + baseDy > hs.wy && !this.pa[P.i].harv, true); globalThis.__textLayer = 'world';
      drawCat(this, ctx, t);
      this.drawCatGift(ctx, t);
      ctx.save(); ctx.translate(0, -this.camY); drawButterflies(this, ctx, t); ctx.restore();
      drawGust(this, ctx, t);
      drawSnowDust(this, ctx, t);                                                                            // light dusting on path / roofs / ridges
      this.registerWorldHits();
      this.fx.draw(ctx, false);
    }
    drawDayLight(this, ctx, t);
    if (this.mode === 'play' && !this.atPier && this.day.night > 0.05) { this.heroAlpha = 0.5 * this.day.night; drawHero(this, ctx, t); this.heroAlpha = null; }   // r12b: at night she keeps her colours (lit by the lantern), the yard stays moonlit                                                                              // time-of-day + weather grade over the world (never the HUD)
    if (this.mode === 'play' && this.day.night > 0.05 && !this.atPier) { ctx.save(); ctx.translate(0, -this.camY); drawFireflies(this, ctx, t); ctx.restore(); }
    if (this.mode === 'play') { drawRain(this, ctx, t); drawSnow(this, ctx, t); }                            // particles in screen space over the grade
    ctx.restore();
    if (this.mode === 'play') {
      drawCineOverlay(this, ctx, t);                                                                         // warm grade, vignette, light motes
      ctx.save(); ctx.globalAlpha = hudA;
      globalThis.__textLayer = 'hud'; if (this.fishing) { drawFishingHud(this, ctx, t); drawFishCard(this, ctx, t); } else { drawHud(this, ctx, t); this.drawScrollHints(ctx); }
      ctx.restore();
      globalThis.__textLayer = 'world'; this.fx.draw(ctx, true, cam, e => e.sheetHide);                  // IGS-2: flyers already in the air when a sheet opens finish UNDER it (no '+4' over the sheet text)
      this.blocked = false; globalThis.__textLayer = 'panel'; drawPanel(this, ctx, t); globalThis.__textLayer = 'fx';
      this.fx.draw(ctx, true, cam, e => !e.sheetHide); ctx.save(); ctx.globalAlpha = hudA; drawCoinPill(this, ctx, t, !!this.panel); ctx.restore();
    }
    globalThis.__textLayer = 'toast'; ctx.save(); ctx.globalAlpha = this.mode === 'play' && this.cine.kind === 'full' ? 1 - this.cine.p : 1; drawToast(this, ctx); ctx.restore(); globalThis.__textLayer = '';
    if (this.fade.v > 0.005) { ctx.fillStyle = 'rgba(214,240,252,' + this.fade.v + ')'; ctx.fillRect(0, 0, Lo.W, Lo.H); }
  }
  registerWorldHits() {
    const Lo = this.L, S = this.state, now = this.now(), cam = this.camY;
    const c = this.cat, h = Lo.hero;
    this.hit('cat', { cx: c.x, cy: c.y - 50, r: 64 }, () => { c.hop = 0.35; c.wake(); this.sfx.play('meow'); this.buzz('cat'); this.fx.sparkle(c.x, c.y - 120, 14, 0, '#ffd1dc'); }, { press: false });
    const bd = Lo.board; this.hit('board', { x: bd.x - bd.w / 2 - 8, y: bd.y - bd.h * 0.55 - 8, w: bd.w + 16, h: bd.h * 0.85 }, () => this.openBoard());
    if (this.bird.visible && !this.bird.flying) this.hit('bird', { cx: this.bird.x, cy: this.bird.y - 10, r: 34 }, () => { this.sfx.play('chirp'); if (this.bird.flee(this.bird.x < this.L.W / 2 ? -1 : 1)) this.sfx.play('flutter'); }, { press: false });
    const hsn = this.heroScreen(); if (this.heroScreenVisible()) this.hit('hero', { cx: hsn.x, cy: hsn.y - 120 * hsn.s / CONFIG.chars.heroScale, r: 80 }, () => { this.heroHop = 0.3; this.sfx.play('tap'); }, { press: false });
    const onLawn = (x, y) => y >= Lo.lawn.topAt(x) + 6 && y <= Lo.lawn.bot;
    const qAt = (P, dy) => ({ tl: { x: P.quad.tl.x, y: P.quad.tl.y + dy }, tr: { x: P.quad.tr.x, y: P.quad.tr.y + dy }, br: { x: P.quad.br.x, y: P.quad.br.y + dy }, bl: { x: P.quad.bl.x, y: P.quad.bl.y + dy } });
    const inCell = (P, x, y) => pointInQuad(x, y, qAt(P, -cam));
    // a cell is tappable anywhere inside its section; a tall plant also catches taps on its leaves, unless another section's soil is there
    for (const P of Lo.plots) {
      const i = P.i, p = S.plots[i], sy = P.y - cam;
      const test = (x, y) => {
        if (!onLawn(x, y)) return false;
        if (inCell(P, x, y)) return true;
        if (p.unlocked && p.crop && this.plotVisible(P)) {
          if (Lo.plots.some(Q => Q.i !== i && inCell(Q, x, y))) return false;
          const st = L.plotStatus(S, i, now), fr = ATLAS.crops[p.crop].frames[st.stage], sc = cropScale(p.crop);
          const w = fr.w * sc * 0.8, hh = fr.h * sc;
          return Math.abs(x - P.x) < w / 2 && y < sy + 10 && y > sy + 10 - hh;
        }
        return false;
      };
      if (!this.fishing) this.hit('plot:' + i, { test, cx: P.x, cy: sy }, () => this.tapPlot(i));
    }
  }
  // r13: today's little finds on the pier planks / bobbing by the post. Tap to pick up (goes to the pantry + 收集册).
  drawBeachFinds(ctx, t) {
    if (!this.fishing || this.fishCard) return;
    const G = pierGeom(this), L0 = this.L, m = this.motion >= 1, bw = 360, by = L0.H - L0.safeBottom - 150, bx = (L0.W - bw) / 2;
    for (const it of X.beachToday(this.state, this.dayKey())) {
      if (it.taken) continue; const ic = iconFor(this, it.id); if (!ic) continue;
      let { x, y } = G.P(...it.at); x = Math.max(60, Math.min(L0.W - 60, x));
      if (x > bx - 50 && x < bx + bw + 50 && y > by - 70) y = by - 70;                       // never under the cast button
      const bob = it.water && m ? Math.sin(t * 1.8 + it.i) * 4 : 0, rot = it.water && m ? Math.sin(t * 1.3 + it.i) * 0.06 : -0.15 + it.i * 0.2, box = it.water ? 92 : 64;
      ctx.save(); ctx.translate(x, y + bob);
      if (it.water) { ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.ellipse(0, 10, box * 0.6, 8, 0, 0, 7); ctx.fill(); }
      else { ctx.fillStyle = 'rgba(40,30,20,.25)'; ctx.beginPath(); ctx.ellipse(0, box * 0.28, box * 0.42, 7, 0, 0, 7); ctx.fill(); }
      ctx.rotate(rot); const fr = ic.fr, k = box / Math.max(fr.w, fr.h); ctx.drawImage(ic.img, fr.x, fr.y, fr.w, fr.h, -fr.w * k / 2, -fr.h * k / 2, fr.w * k, fr.h * k); ctx.restore();
      const tw = m ? 0.5 + 0.5 * Math.sin(t * 2.6 + it.i * 2) : 0.8; ctx.save(); ctx.globalAlpha *= tw; star4(ctx, x + box * 0.36, y - box * 0.3 + bob, 10, 0, '#fffbe6'); ctx.restore();   // a glint so it reads as "something to pick up"
      this.hit('find:' + it.i, { cx: x, cy: y, r: 56 }, () => this.takeBeachFind(it.i, x, y));
    }
  }
  drawScrollHints(ctx) {
    // a soft double chevron (not a filled triangle: that read as a stray white marker on the soil); gone for good once you have scrolled the field yourself
    const L = this.L, slack = 18, S = this.state; if (S && S.tutorial && S.tutorial.panned) return;
    if (this.cine.active) return;   // IGS-3q: screen-fixed chevrons never float over the zoomed harvest close-up
    const chev = (x, y, dir, a) => {
      ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const [w, col] of [[9, 'rgba(60,40,20,.35)'], [5, 'rgba(255,246,222,.95)']]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x - 15, y - 6 * dir); ctx.lineTo(x, y + 6 * dir); ctx.lineTo(x + 15, y - 6 * dir); ctx.stroke(); }
      ctx.restore();
    };
    const bob = Math.sin(this.t * 3) * 3 * (this.motion >= 1 ? 1 : 0);
    if (this.camY - L.camMin > slack) chev(L.W / 2, L.lawn.top + 70 + bob, -1, 0.7);
    if (L.camMax - this.camY > slack) chev(L.W / 2, L.lawn.bot - 34 + bob, 1, 0.7);
  }
}
