// ALL tunables live here. Andrew-unconfirmed defaults are marked [DEFAULT].
export const CONFIG = {
  title: '晴海小院',
  version: '0.1.0',

  design: { width: 750, minHeight: 1250 },   // world is 750 x (>= 1250) design units; iPhone 430x932pt -> 750 x ~1630

  // Farm-first painted background (assets/bg.jpg, 750x1334 image fractions). The open lawn is a polygon
  // [fx, fy]; everything outside it (hedge, trees, well, shed, path, flowers) is drawn OVER the field
  // so the field can scroll "behind" the scenery. aspect squeeze lets the shed/well stay on screen.
  bg: {
    xSqueeze: 0.88,
    lawn: [[-0.05, 0.245], [0.12, 0.240], [0.17, 0.222], [0.20, 0.200], [0.30, 0.182], [0.40, 0.168], [0.50, 0.160], [0.60, 0.163],
      [0.66, 0.178], [0.72, 0.195], [0.80, 0.205], [0.84, 0.222], [0.92, 0.232], [1.05, 0.240],
      [1.05, 0.700], [0.93, 0.705], [0.865, 0.735], [0.85, 0.775], [0.84, 0.803],
      [0.15, 0.803], [0.13, 0.745], [0.06, 0.705], [-0.05, 0.700]],
    stand: { fy: 0.857, heroX: 58, catFy: 0.862, catDx: 108 },   // where the hero / cat stand on the path (screen space)
    sea: [0.08, 0.004, 0.50, 0.075],        // fx0, fy0, fx1, fy1 of the visible harbour strip (twinkles)
  },

  economy: {
    startCoins: 250,
    // Price of the next plot = base * growth^(plots bought so far), rounded to 10.
    unlockBase: 60,
    unlockGrowth: 1.5,
  },

  growth: {
    timeScale: 1,                 // [DEFAULT] real time. 2 = twice as fast (affects every crop)
    firstSec: 45,                 // the very first crop of a new garden ripens in 45s (quick first loop)
    stageEdges: [0.3, 0.65],      // progress where sprite goes sprout -> seedling -> growing; ripe at 1
    offlineMaxMs: 12 * 3600e3,    // clock-jump guard (see state.resume)
  },

  // 17 plots as sections of one continuous tilled field (3-wide, 田埂 ridges, no wooden boxes), top = far, bottom = near.
  // The opening view shows rows 1-3 (9 plots). The farm grows toward the viewer; pan down for the rest.
  plots: {
    rows: [3, 3, 3, 3, 3, 2],
    initialUnlocked: [3, 4, 5, 6, 7, 8],        // rows 2-3 of the opening view (6 plots); row 1 is coin-locked wasteland
    // IGS-3b: the field grows in a fixed order, each row from the middle outward (like QQ农场), so the dug earth is always one
    // compact rounded patch - never a one-plot tongue with a long straight cut beside it
    unlockOrder: [1, 0, 2, 10, 9, 11, 13, 12, 14, 15, 16],
    width: 200,
    stretchY: 1.12,
    fieldBorder: 30,             // soil margin between the outline and the plot grid
    fieldRidge: 18,              // 田埂 / furrow width between plot sections
    rowH0: 245,                  // far row height (design px); each nearer row is rowGrow x taller (perspective)
    rowGrow: 1.10,
    fieldTopY: 400,              // screen y of the field's far edge in the opening view
    cropMul: 1.0,
    cropBaseDy: 12,
    maxCropH: 210,               // tallest ripe plant in design px (corn ~chest height of the hero)
  },

  // growSec = real seconds to ripen after watering [DEFAULT 2-10 min]
  // seedCost = coins to plant; yield = produce items added to the pantry on harvest; sell = coins per item when sold (harvest never pays coins)
  // scale is chosen so drawn height matches the hero: tall plants waist-to-chest, low plants ≤ knee, fruit ~fist-sized.
  crops: [
    { id: 'carrot',     name: '胡萝卜', growSec: 120, seedCost: 10, sell: 14,  yield: 2, scale: 0.24 },
    { id: 'tomato',     name: '番茄',   growSec: 180, seedCost: 14, sell: 15,  yield: 3, scale: 0.44 },
    { id: 'cabbage',    name: '卷心菜', growSec: 240, seedCost: 18, sell: 30,  yield: 2, scale: 0.30 },
    { id: 'strawberry', name: '草莓',   growSec: 300, seedCost: 24, sell: 20,  yield: 4, scale: 0.22 },
    { id: 'eggplant',   name: '茄子',   growSec: 360, seedCost: 30, sell: 33, yield: 3, scale: 0.42 },
    { id: 'pumpkin',    name: '南瓜',   growSec: 420, seedCost: 36, sell: 60, yield: 2, scale: 0.26 },
    { id: 'corn',       name: '玉米',   growSec: 480, seedCost: 42, sell: 48, yield: 3, scale: 0.36 },
    { id: 'watermelon', name: '西瓜',   growSec: 600, seedCost: 56, sell: 98, yield: 2, scale: 0.26 },
    // r13 完整版 crops
    { id: 'potato',     name: '土豆',   growSec: 360, seedCost: 32, sell: 26, yield: 4, scale: 0.30 },
    { id: 'pepper',     name: '甜椒',   growSec: 540, seedCost: 48, sell: 50, yield: 3, scale: 0.33 },
  ],

  // Daily weather. Weights are month-aware (see weather.js). Rain gently waters thirsty plots after soakSec.
  // snowGrowthMul 0.92 = ~8% slower growth — noticeable as "hushed winter", not a grind.

  // Pier fishing. No stamina. Sell values stay below crop farming EV so fishing is mood, not a money printer.
  // waitSec = time after cast before bite; biteWindowSec = tap window; weather nudges wait in fishing.js.
  fish: [
    { id: 'sardine',  name: '小沙丁', rarity: 'common',   weight: 48, sell: 6,  color: '#8eb4c8', cm: [11, 19] },
    { id: 'mackerel', name: '青花鱼', rarity: 'common',   weight: 28, sell: 10, color: '#4a7a8c', cm: [24, 38] },
    { id: 'bream',    name: '海鲷',   rarity: 'uncommon', weight: 14, sell: 18, color: '#e8c07a', cm: [22, 41] },
    { id: 'snapper',  name: '晴海鲷', rarity: 'uncommon', weight: 7,  sell: 28, color: '#e07060', cm: [30, 52] },
    { id: 'moonfish', name: '月光鱼', rarity: 'rare',     weight: 3,  sell: 42, color: '#c8d8f0', cm: [38, 66] },
    // r13: some fish only bite in certain conditions (when: 'rain' | 'night'); full = 完整版 only
    { id: 'puffer',   name: '雨天河豚', rarity: 'uncommon', weight: 16, sell: 22, color: '#d8c070', cm: [12, 24], when: 'rain', hint: '只在下雨天咬钩' },
    { id: 'squid',    name: '夜光鱿鱼', rarity: 'uncommon', weight: 14, sell: 34, color: '#f0b8c0', cm: [18, 34], when: 'night', full: true, hint: '天黑后才出来' },
    { id: 'seabass',  name: '海鲈',     rarity: 'uncommon', weight: 10, sell: 26, color: '#9aa8b4', cm: [35, 62], full: true },
    // IGS-4 late-game fish: one for every kind of day (clear / rain / night), so each weather is worth a trip to the pier
    { id: 'flyingfish', name: '飞鱼',     rarity: 'uncommon', weight: 9,  sell: 20, color: '#7aa0c8', cm: [20, 34], when: 'clear', hint: '晴天白天才跃出水面' },
    { id: 'octopus',    name: '小章鱼',   rarity: 'uncommon', weight: 10, sell: 30, color: '#e8786a', cm: [15, 30], when: 'rain', full: true, hint: '下雨天躲在码头桩下' },
    { id: 'kinme',      name: '金目鲷',   rarity: 'rare',     weight: 3,  sell: 60, color: '#e0503a', cm: [25, 46], when: 'night', full: true, hint: '深夜才咬钩的稀有鱼' },
  ],
  fishing: {
    castSec: 0.55,
    waitSec: [3.8, 7.5],
    biteWindowSec: 1.15,
    reelSec: 0.7,
    missSec: 0.85,
    catchHoldSec: 1.6,
    // pier stand as fractions of the painted bg box (overlooking the harbour strip)
    pier: { fx: 0.38, fy: 0.148 },
  },
  weather: {
    default: { clear: 0.65, rain: 0.35, snow: 0 },      // IGS-2: no snow outside Dec–Feb (common sense), no snow in summer
    winter:  { clear: 0.50, rain: 0.15, snow: 0.35 },   // winter: snow some days, not most days
    summer:  { clear: 0.55, rain: 0.45, snow: 0 },
    rainSoakSec: 22,
    snowGrowthMul: 0.92,
    labels: { clear: '晴', rain: '雨天', snow: '下雪' },
  },


  // Stove cooking. sell ≈ ingredient market × 1.55 + 8, rounded to 5 (cozy premium, not a printer).
  // steps are presentation beats (chop → stir → plate); no long real-time wait.
  dishes: [
    { id: 'tomato_stir',    name: '番茄小炒',   sell: 55, color: '#e8483b', ingredients: { tomato: 2 },           orderable: true },
    { id: 'carrot_soup', vessel: 'bowl',    name: '清甜萝卜汤', sell: 50, color: '#e8923a', ingredients: { carrot: 2 },           orderable: true },
    { id: 'garden_stew', vessel: 'bowl',    name: '田园菜烩',   sell: 75, color: '#6aa84f', ingredients: { cabbage: 1, carrot: 1 }, orderable: true },
    { id: 'grill_sardine', vessel: 'board',  name: '炭火小沙丁', sell: 30, color: '#5a8aaa', ingredients: { sardine: 3 },          orderable: true },   // 3×6=18 → 30 (1.67×)
    { id: 'harbor_soup', vessel: 'bowl',    name: '码头鲜鱼汤', sell: 48, color: '#4a9bbb', ingredients: { mackerel: 1, tomato: 1 }, orderable: true },
    { id: 'bream_bowl', vessel: 'bowl',     name: '晴海鲷鱼饭', sell: 95, color: '#d07060', ingredients: { snapper: 1, cabbage: 1 }, orderable: true },
    // IGS-4: late free recipes for the slow crops (pumpkin / strawberry had no second use)
    { id: 'pumpkin_soup', vessel: 'bowl',   name: '南瓜浓汤',   sell: 125, color: '#f0a040', ingredients: { pumpkin: 1, carrot: 1 }, orderable: true },
    { id: 'berry_ice', vessel: 'glass',     name: '草莓刨冰',   sell: 100, color: '#f06080', ingredients: { strawberry: 3 }, orderable: true },
    // 完整版 recipes (r12): made from the full-version crops, so they also give corn / watermelon a second use
    // (r13: the board may ask for them too, but only once you have cooked them — see orders.knownDishes)
    { id: 'corn_grill',     name: '黄油烤玉米', sell: 155, color: '#f2c14e', ingredients: { corn: 2 },             orderable: true, full: true },
    { id: 'melon_slush',    name: '西瓜冰沙',   sell: 220, color: '#ef5a5a', ingredients: { watermelon: 1, strawberry: 2 }, orderable: true, full: true, vessel: 'glass' },
    // r13 完整版 recipes from the new crops + fish (sell ≈ market × 1.55 + 8)
    { id: 'potato_fry',     name: '香煎土豆角', sell: 130, color: '#e8b04a', ingredients: { potato: 3 },           orderable: true, full: true },
    { id: 'squid_skewer',   name: '甜椒烤鱿鱼', sell: 140, color: '#e86a4a', ingredients: { squid: 1, pepper: 1 }, orderable: true, full: true, vessel: 'board' },
    { id: 'bass_soup',      name: '海鲈土豆汤', sell: 110, color: '#e9d7a8', ingredients: { seabass: 1, potato: 1, carrot: 1 }, orderable: true, full: true, vessel: 'bowl' },
    // IGS-4 家传菜 (完整版): each villager teaches you their own dish at the 4th heart (teach = villager face); you can't cook it before
    { id: 'eggplant_bream', name: '奶奶的烧茄子', sell: 140, color: '#6a3a5a', ingredients: { bream: 1, eggplant: 2 }, orderable: true, full: true, teach: 'granny' },
    { id: 'veg_skewer',     name: '阿福的蔬菜串', sell: 210, color: '#e85a3a', ingredients: { pepper: 1, eggplant: 1, corn: 1 }, orderable: true, full: true, teach: 'cafe', vessel: 'board' },
    { id: 'moon_stew',      name: '月光鱼南瓜煲', sell: 165, color: '#c07a3a', ingredients: { moonfish: 1, pumpkin: 1 }, orderable: true, full: true, teach: 'fisher', vessel: 'bowl' },
    { id: 'kinme_braise',   name: '红烧金目鲷',   sell: 140, color: '#c8402a', ingredients: { kinme: 1, potato: 1 }, orderable: true, full: true, teach: 'postwoman' },
    { id: 'cabbage_roll',   name: '花店卷心菜卷', sell: 125, color: '#8ac060', ingredients: { cabbage: 2, carrot: 1 }, orderable: true, full: true, teach: 'florist' },
  ],
  cooking: {
    // seconds per beat at full motion; reduced motion uses rmScale
    steps: [
      { id: 'chop',  label: '切菜', cta: '切好了', sec: 0.95 },
      { id: 'stir',  label: '翻炒', cta: '炒香了', sec: 1.15 },
      { id: 'plate', label: '装盘', cta: '出锅啦', sec: 0.85 },
    ],
    earlyTapAt: 0.42,   // can tap CTA after this fraction to finish the beat early
    rmScale: 0.45,
    dishChance: 0.34,   // order board: chance a slip asks for a dish instead of raw produce
  },
  // Village order board: a small tip over market sell. tipRate 1.35 ≈ tomato×3 pays 60 vs pantry 45.
  orders: {
    tipRate: 1.35,
    tipFloor: 8,                 // minimum tip over market so tiny slips still feel worth it
    countMin: 1,
    countMax: 3,
    refreshAwayMs: 4 * 3600e3,   // empty board after ≥4h away also refreshes (day change always does)
    // each villager has their own reasons, so a slip never reads like 邮局阿姨 · 船上带点新鲜的
    // r13: each villager has a painted portrait (face) and their own thank-you lines
    // IGS-3c: deliveries make you friends - hearts at these totals; each new heart brings a gift (coins; the 3rd a yard piece)
    friendLevels: [2, 5, 9, 13, 18], friendCoins: [60, 120, 200, 0, 300], fishChance: 0.25,
    // IGS-4: hearts 4-5 are 完整版 - the 4th teaches their 家传菜, the 5th closes their little story (friendLines[3..4], storyLines)
    people: [
      { name: '邻居奶奶', short: '奶奶',   face: 'granny',    notes: ['给孙子做汤', '晚饭还差一样'],     fishNotes: ['想给老伴煎条鱼', '炖个鱼汤暖暖身子'], friendGift: 'flower_pot', friendLines: ['你常来送菜，奶奶心里记着呢。这点零钱拿去买种子。', '腌了一罐梅子，分你一半……还有这个，拿着。', '奶奶的旧花盆送你，种点什么都好看。', '奶奶教你烧茄子：茄子先煎软，鱼要最后放。这是我年轻时在码头学的。', '奶奶把孙子小时候的照片给你看……以后你就是奶奶家的半个孩子啦。'],
        dishNotes: ['给老伴尝尝', '懒得开火啦'],
        thanks: ['好孩子，回头给你留碗汤。', '哎呀，正好赶上做晚饭。', '比集市上的还新鲜呢。'] },
      { name: '阿福', short: '阿福',       face: 'cafe',      notes: ['小饭馆要用', '明天进货不够'],     fishNotes: ['今天的套餐缺条鱼', '客人点名要海鱼'], friendGift: 'lantern', friendLines: ['老主顾了！这是饭馆的一点心意。', '你送的菜，客人都夸。这个红包收好。', '店门口那盏纸灯笼送你，晚上院子也亮堂。', '我的招牌蔬菜串，配方只教给你一个人！炭火要旺，甜椒要最后翻面。', '饭馆的墙上贴了你的菜园照片——“本店蔬菜来自晴海小院”。'],
        dishNotes: ['店里来了客人', '中午凑合一顿'],
        thanks: ['救急了！今天的特价菜有着落了。', '下次来店里，请你喝汽水！', '客人肯定喜欢。'] },
      { name: '船上的叔叔', short: '叔叔', face: 'fisher',    notes: ['出海前带点新鲜的', '船上做饭用'], fishNotes: ['钓饵不够，借条小鱼', '想尝尝码头的鱼'], friendGift: 'path_stones', friendLines: ['小家伙，靠得住！出海捡的零钱分你。', '下回带你去礁石那边，那儿鱼多。', '船上多出几块平石头，给你铺小路。', '月光鱼配南瓜慢慢煲，是我出海前最想吃的一口。教你了！', '等夏天过去，叔叔带你出海看日出，就我们俩和一船星星。'],
        dishNotes: ['收网回来饿了', '出海前垫垫肚子'],
        thanks: ['好嘞，今天出海有底气了。', '海上吃口家里的味道，舒坦。', '改天带你去看日出。'] },
      { name: '邮局阿姨', short: '阿姨',   face: 'postwoman', notes: ['午饭想清淡点', '分给同事尝尝'],   fishNotes: ['晚上想做条红烧鱼', '给同事带条鲜鱼'], friendGift: 'fence', friendLines: ['每天看到你院子就开心。小礼物，别推。', '你的信总是最先送到哦。', '邮局换下来的木栅栏，给你围院子正好。', '红烧金目鲷，我外婆的拿手菜。夜里钓到金目鲷，就照这个做。', '这封信我没盖邮戳——是写给你的：谢谢你让这个小镇变得更暖和。'],
        dishNotes: ['午休吃一口', '加班到很晚'],
        thanks: ['同事们都要羡慕我啦。', '谢谢你，今天的信我亲自送！', '午休有盼头了。'] },
      { name: '花店妹妹', short: '花店妹妹',   face: 'florist',   notes: ['招待来看花的客人', '自己解解馋'], fishNotes: ['想用鱼骨熬花肥', '晚饭想吃点鲜的'], friendGift: 'well_flowers', friendLines: ['你家院子是村里最好看的！送你零花。', '我偷偷给你留了最好的花苗。', '一丛波斯菊，种在井边吧！', '卷心菜卷是我妈妈的做法，卷得像一朵花对吧？送你啦。', '我把店里的新品种命名为“小院”，第一盆当然送给你！'],
        dishNotes: ['招待客人', '犒劳一下自己'],
        thanks: ['送你一朵花，别嫌弃哦。', '店里一下子香起来了！', '你家院子越来越好看了。'] },
    ],
  },


  // Yard decor shop. Fixed slots (fx/fy = painted bg fractions). One-time buy → place permanently; no sell-back.
  // Prices sink coin surplus from orders/cooking; cheap pieces reachable after a short session, a couple of statement pieces.
  // IGS-3d: village wishes - pay once to help the village; each leaves something you can see or feel
  projects: [
    { id: 'pier_lights', name: '码头串灯',   price: 600,  icon: 'lantern', face: 'postwoman', who: '邮局阿姨', desc: '码头挂上一串暖黄小灯，傍晚钓鱼更有看头', thanks: '码头亮起来啦！晚上送信路过都想多站一会儿。' },
    { id: 'fish_net',    name: '补好渔网',   price: 1200, icon: 'sardine', face: 'fisher',    who: '船上的叔叔', desc: '叔叔补好了码头下的旧网，鱼更容易咬钩', thanks: '网补好了！鱼都爱往这边游，你去试试。' },
    { id: 'market',      name: '周末小集市', price: 2400, icon: 'bunting', face: 'cafe',      who: '阿福',     desc: '村里热闹起来，送订单多给一成金币', thanks: '小集市开张啦！以后你的菜，大家都抢着要。' },
    // IGS-4 late wishes: a long goal for days 8-20. lighthouse = free; festival = 完整版 (a weekly event that brings you back on Saturdays)
    { id: 'lighthouse',  name: '重亮灯塔',   price: 3000, icon: 'float_lamp',   face: 'fisher',    who: '船上的叔叔', desc: '海角的老灯塔重新亮起，夜里稀有鱼更爱咬钩', thanks: '灯塔亮了！夜里海面一扫一扫的，鱼都游过来看热闹。' },
    { id: 'festival',    name: '晴海祭',     price: 4800, icon: 'lantern', face: 'florist',   who: '花店妹妹', desc: '每周六办一场小祭典：院子挂满灯笼，订单多给三成', thanks: '晴海祭定下来啦！每个星期六，大家都来你院子里热闹。', full: true },
  ],
  // IGS-4 晴海祭 (festival wish): weekday (0 = Sunday) + the paper-lantern strings over the hedge, as painted-bg fractions [fx, fy] (post, sag, post)
  // IGS-4b lighthouse on the pier (重亮灯塔 wish): one painted sprite laid over every pier variant; position = pier-image coords of the
  // tower's foot (on the wooded village hillside, right of the title chip, left of the gear, above the HUD row); h = height in pier-image px.
  // lamp = lamp-room centre as a fraction of the sprite (beam + glow start there). snow = snow-cap sprite cross-fades in with the snowy dock.
  lighthouse: { foot: [560, 296], h: 84, lamp: [0.5, 0.17], sink: 0.06 },
  festival: { weekday: 6, sway: 0.11, swayHz: 0.32, flicker: 0.22, strings: [[[0.30, 0.205], [0.70, 0.203]], [[0.73, 0.212], [0.95, 0.236]]], perString: 6, poleH: 0.055, /* each string hangs between two bamboo poles on the lawn (the board covers the far left) */ colors: ['#e8503c', '#fff2d8', '#f2a03a'] },
  decor: [
    // fx/fy = where the prop's base touches the ground, as fractions of the painted bg; size = longest side in design px if it stood
    // on the near path (it is shrunk with distance, see decorScaleAt). Slots sit on lawn/path around the well, shed and path, never on the field.
    { id: 'flower_pot',   name: '陶花盆',   price: 40,  fx: 0.115, fy: 0.300, size: 150, glow: false, desc: '井边添一抹红黄' },
    { id: 'stool',        name: '小木凳',   price: 55,  fx: 0.88, fy: 0.236, size: 140, glow: false, desc: '棚子前歇歇脚' },
    { id: 'path_stones',  name: '小路石',   price: 70,  fx: 0.420, fy: 0.858, size: 150, glow: false, desc: '回家的小路' },
    { id: 'well_flowers', name: '井边花簇', price: 85,  fx: 0.13, fy: 0.218, size: 160, glow: false, desc: '波斯菊开在井旁' },
    { id: 'lantern',      name: '纸灯笼',   price: 110, fx: 0.820, fy: 0.222, size: 290, glow: true,  desc: '天黑后会亮起来' },
    { id: 'fence',        name: '木栅栏段', price: 140, fx: 0.900, fy: 0.335, size: 175, glow: false, desc: '院子右边围一段' },
    { id: 'cat_bed',      name: '小猫窝',   price: 160, cat: true,  size: 150, glow: false, desc: '小猫有自己的窝了' },
    { id: 'bunting',      name: '晴海挂旗', price: 220, fx: 0.500, fy: 0.150, size: 380, glow: false, desc: '篱笆上挂一串彩旗' },
    // 完整版 decor (r12): two statement pieces on the lawn strip behind the field (the side strips are too narrow on a 375-wide phone)
    { id: 'swing',        name: '木秋千',   price: 260, fx: 0.665, fy: 0.240, size: 340, glow: false, desc: '院子边荡一荡', full: true },
    { id: 'windmill',     name: '小风车',   price: 300, fx: 0.455, fy: 0.232, size: 350, glow: false, desc: '院子里的小地标', full: true },
    // r13
    { id: 'mailbox',      name: '蓝色信箱', price: 180, fx: 0.115, fy: 0.405, size: 190, glow: false, desc: '村里人会往里塞小纸条', full: true },
    { id: 'snowman',      name: '小雪人',   price: 120, fx: 0.665, fy: 0.880, size: 165, glow: false, desc: '冬季限定 · 下雪天站在院子里', full: true, months: [11, 0, 1], snowOnly: true },
    { id: 'shell_chime',  name: '贝壳风铃', price: 0,   fx: 0.885, fy: 0.400, size: 160, glow: false, desc: '收集册奖励 · 风一吹叮叮响', reward: true },
    { id: 'float_lamp',   name: '玻璃浮球灯', price: 0, fx: 0.105, fy: 0.540, size: 170, glow: true, desc: '收集册奖励 · 天黑后亮起来', reward: true },
  ],


  // Monetisation [DEFAULT]: one-time IAP "full version", no ads. Only a STUB entry in the prototype.
  // Gated content is plain data so the Swift port can map it to a StoreKit product.
  iap: {
    productId: 'com.seaside.town.fullunlock',   // placeholder id
    priceLabel: '¥18',                          // real price comes from StoreKit (Product.displayPrice)
    gatedCrops: ['corn', 'watermelon', 'potato', 'pepper'],
    gatedPlots: [12, 13, 14, 15, 16],           // the 5 nearest plots need the full version
    stubDelayMs: 900,
    // IGS-4: paywall preview tiles [id, label, tag]. 'hearts' / 'plots' are drawn specially; every other id is a real 完整版-gated item (logic test)
    preview: [['corn', '玉米', '作物'], ['watermelon', '西瓜', '作物'], ['potato', '土豆', '作物'], ['pepper', '甜椒', '作物'], ['plots', '+5 块地', '小院'],
      ['squid', '夜光鱿鱼', '鱼'], ['seabass', '海鲈', '鱼'], ['octopus', '小章鱼', '鱼'], ['kinme', '金目鲷', '鱼'], ['hearts', '4-5 颗心故事', '故事'],
      ['corn_grill', '黄油烤玉米', '菜'], ['melon_slush', '西瓜冰沙', '菜'], ['squid_skewer', '甜椒烤鱿鱼', '菜'], ['veg_skewer', '5 道家传菜', '故事'], ['lantern', '晴海祭', '活动'],
      ['swing', '木秋千', '摆件'], ['windmill', '小风车', '摆件'], ['mailbox', '蓝色信箱', '摆件'], ['snowman', '小雪人', '冬季'], ['potato_fry', '香煎土豆角', '菜']],
  },

  // r13 beach finds: little things washed up by the pier, a few per day (see life.js beachFinds). Sellable keepsakes for the 收集册.
  finds: [
    { id: 'scallop',   name: '扇贝壳', sell: 8,  weight: 40 },
    { id: 'conch',     name: '小海螺', sell: 12, weight: 28 },
    { id: 'driftwood', name: '漂流木', sell: 6,  weight: 24 },
    { id: 'seaglass',  name: '海玻璃', sell: 30, weight: 8 },
    // IGS-4 rare finds: a pearl, and a message bottle with a stranger's letter inside (read when you pick it up)
    { id: 'pearl',     name: '小珍珠', sell: 60, weight: 4 },
    { id: 'bottle',    name: '漂流瓶', sell: 15, weight: 6 },
  ],
  // IGS-4: the message-bottle letters, read in order (one stranger's story across the sea)
  bottleLetters: [
    '你好，捡到这个瓶子的人。我在海对面的小岛上守灯塔，每晚只有海浪陪我说话。',
    '今天岛上下了雨，我把灯罩擦得亮亮的。你那边也下雨吗？',
    '听过路的渔船说，海那边有个院子，种着很甜的番茄。是你的院子吗？',
    '我养了一只灰猫，它总爱趴在灯塔的楼梯上晒太阳。你也有猫吗？',
    '冬天到了，海面结了薄薄的雾。我在灯下写信，想象你读信的样子。',
    '如果有一天你看见海对面的灯亮了三下，那就是我在跟你打招呼。',
    '谢谢你一直捡我的信。这是最后一只瓶子啦——下次，换我坐船去看你的院子。',
  ],
  beach: { perDay: 3, catGiftMinMs: 25 * 60e3 },   // cat brings a present at most every 25 min of play
  // 收集册 milestones: total entries collected → reward
  bookRewards: [
    { at: 6,  coins: 60,  label: '60 金币' },
    { at: 12, decor: 'shell_chime', label: '贝壳风铃' },
    { at: 20, coins: 200, label: '200 金币' },
    { at: 30, coins: 500, label: '500 金币' },
    { at: 38, decor: 'float_lamp', label: '玻璃浮球灯' },
    { at: 45, coins: 1000, label: '1000 金币 · 图鉴全满' },
  ],

  chars: { heroScale: 0.86, catScale: 0.62 },   // hero ~330 design px tall, matches the nearby beds

  heroes: [{ id: 'girl', name: '小芽' }, { id: 'boy', name: '小河' }],

  debug: { fastForwardMs: [60e3, 5 * 60e3] },

  save: { key: 'seaside', autosaveMs: 15000, throttleMs: 1000 },

  colors: {
    ink: '#2c3a36', inkSoft: '#5d6e68', paper: '#f1f7ec', paperEdge: '#d6e4cd',
    wood: '#8a5527', woodDark: '#5a3416', woodLight: '#e9a84e',
    leaf: '#4fae45', sky: '#58b6e8', tomato: '#e8483b', coin: '#f8c62f', coinDark: '#c98a12',
    water: '#63c3f0',
  },
};
