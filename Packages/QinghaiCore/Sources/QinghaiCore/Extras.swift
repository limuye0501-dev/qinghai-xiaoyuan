import Foundation

private func u32(_ x: Int32) -> UInt32 { UInt32(bitPattern: x) }

private func hashStr(_ str: String) -> UInt32 {
    var h = Int32(bitPattern: 2_166_136_261)
    for u in str.utf16 {
        h ^= Int32(u)
        h = h &* 16_777_619
    }
    return UInt32(bitPattern: h)
}

private func makeRNG(_ seed0: UInt32) -> () -> Double {
    var seed = seed0
    return {
        seed = seed &+ 0x6D2B79F5
        var t = seed
        let x1 = t ^ (t >> 15)
        t = UInt32(bitPattern: Int32(bitPattern: x1) &* Int32(bitPattern: t | 1))
        let x2 = t ^ (t >> 7)
        let mul = UInt32(bitPattern: Int32(bitPattern: x2) &* Int32(bitPattern: t | 61))
        t ^= t &+ mul
        return Double(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

private func weighted<T>(_ list: [(T, Double)], _ r: () -> Double) -> T {
    let sum = list.reduce(0) { $0 + $1.1 }
    var u = r() * sum
    for item in list {
        u -= item.1
        if u <= 0 { return item.0 }
    }
    return list[list.count - 1].0
}

public struct BeachFind { public var i: Int; public var id: String; public var taken: Bool; public var water: Bool }

public let BEACH_SPOTS: [(Double, Double)] = [(282, 1078), (272, 1192), (642, 1112)]

public func beachToday(_ s: FarmState, _ dayKey: String) -> [BeachFind] {
    if s.life.beachDay != dayKey { s.life.beachDay = dayKey; s.life.beachTaken = [] }
    let r = makeRNG(hashStr("beach" + dayKey))
    let n = min(C().beach.perDay, BEACH_SPOTS.count)
    var out: [BeachFind] = []
    for i in 0..<n {
        let water = i == 2
        let pool = water ? FINDS.filter { $0.id == "driftwood" } : FINDS.filter { $0.id != "driftwood" }
        let pick = weighted(pool.map { ($0.id, $0.weight) }, r)
        out.append(BeachFind(i: i, id: pick, taken: s.life.beachTaken.contains(i), water: water))
    }
    return out
}

public let BOTTLE_LETTERS = C().bottleLetters

public func takeFind(_ s: FarmState, _ i: Int, _ dayKey: String) -> ActionResult {
    guard let it = beachToday(s, dayKey).first(where: { $0.i == i }) else { return fail("invalid") }
    if it.taken { return fail("taken") }
    s.life.beachTaken.append(i)
    s.inventory[it.id] = (s.inventory[it.id] ?? 0) + 1
    s.stats.found[it.id] = (s.stats.found[it.id] ?? 0) + 1
    var letter: String?
    if it.id == "bottle" {
        let idx = (s.stats.found["bottle"]! - 1) % BOTTLE_LETTERS.count
        let k = idx < 0 ? idx + BOTTLE_LETTERS.count : idx
        letter = BOTTLE_LETTERS[k]
    }
    var r = ActionResult(ok: true)
    r.id = it.id
    r.name = FIND_BY_ID(it.id)?.name
    r.left = beachToday(s, dayKey).filter { !$0.taken }.count
    r.letter = letter
    return r
}

public struct CatGift { public var id: String; public var weight: Double; public var line: String }
public let CAT_GIFTS: [CatGift] = [
    .init(id: "scallop", weight: 34, line: "小猫叼来一枚扇贝壳，放在你脚边。"),
    .init(id: "conch", weight: 22, line: "小猫把一只小海螺推到你面前。"),
    .init(id: "sardine", weight: 26, line: "小猫叼来一条小沙丁……是送你的吗？"),
    .init(id: "seaglass", weight: 8, line: "小猫找到一块亮晶晶的海玻璃！"),
    .init(id: "driftwood", weight: 10, line: "小猫拖来一截漂流木，一脸得意。")
]

public func catGiftDue(_ s: FarmState, _ now: Double) -> Bool {
    if s.stats.harvested < 2 { return false }
    if s.life.catGiftAt == 0 {
        s.life.catGiftAt = now - C().beach.catGiftMinMs * 0.6
        return false
    }
    return now - s.life.catGiftAt >= C().beach.catGiftMinMs
}

public func giveCatGift(_ s: FarmState, _ now: Double, _ r: () -> Double = { Double.random(in: 0..<1) }) -> ActionResult {
    let g = weighted(CAT_GIFTS.map { ($0, $0.weight) }, r)
    s.life.catGiftAt = now
    s.life.catGifts += 1
    s.inventory[g.id] = (s.inventory[g.id] ?? 0) + 1
    if FIND_BY_ID(g.id) != nil { s.stats.found[g.id] = (s.stats.found[g.id] ?? 0) + 1 }
    var res = ActionResult(ok: true)
    res.id = g.id
    res.line = g.line
    return res
}

private let LETTERS: [String: [String]] = [
    "granny": ["孙子说你家番茄最甜，奶奶给你包了个小红包。", "天冷了记得添衣，院子里的菜也盖一盖。"],
    "cafe": ["店里新菜试吃券，随信附上一点心意！", "你送来的菜，客人都夸新鲜。"],
    "fisher": ["今早网里多了几个贝壳，给你留着。", "明天风浪小，适合去码头坐坐。"],
    "postwoman": ["今天没有别人的信，只有我写给你的这封。", "路过你家，闻到饭香，馋了一路。"],
    "florist": ["店里的波斯菊开了，夹一片花瓣给你。", "下次来店里，送你一盆小花。"]
]

public func mailReady(_ s: FarmState, _ dayKey: String) -> Bool {
    isPlaced(s, "mailbox") && s.life.mailDay != dayKey
}
public func openMail(_ s: FarmState, _ dayKey: String) -> ActionResult {
    if !mailReady(s, dayKey) { return fail("none") }
    let r = makeRNG(hashStr("mail" + dayKey))
    let P = C().orders.people
    let v = P[Int(Foundation.floor(r() * Double(P.count)))]
    let lines = LETTERS[v.face] ?? ["祝你今天也开心。"]
    let line = lines[Int(Foundation.floor(r() * Double(lines.count)))]
    let giftFind: String? = r() < 0.4 ? weighted(FINDS.map { ($0.id, $0.weight) }, r) : nil
    let coins = giftFind != nil ? 0 : 20 + Int(Foundation.floor(r() * 4)) * 5
    s.life.mailDay = dayKey
    if let giftFind {
        s.inventory[giftFind] = (s.inventory[giftFind] ?? 0) + 1
        if FIND_BY_ID(giftFind) != nil { s.stats.found[giftFind] = (s.stats.found[giftFind] ?? 0) + 1 }
    } else {
        s.coins += coins
        s.stats.coinsEarned += coins
    }
    var res = ActionResult(ok: true)
    res.who = v.name
    res.face = v.face
    res.line = line
    res.coins = giftFind == nil ? coins : nil
    res.item = giftFind
    return res
}

public func projectDone(_ s: FarmState, _ id: String) -> Bool { s.life.projects?[id] == true }
public func fundProject(_ s: FarmState, _ id: String) -> ActionResult {
    guard let p = C().projects.first(where: { $0.id == id }) else { return fail("invalid") }
    if s.life.projects == nil { s.life.projects = [:] }
    if s.life.projects?[id] == true { return fail("done") }
    if p.isFull && !hasFull(s) { return fail("full") }
    if s.coins < p.price { return fail("coins") }
    s.coins -= p.price
    s.life.projects?[id] = true
    s.stats.projects += 1
    var r = ActionResult(ok: true)
    r.project = p
    return r
}

public struct BookRewardView {
    public var at: Int
    public var coins: Int?
    public var decor: String?
    public var label: String
    public var k: Int
    public var claimed: Bool
    public var ready: Bool
}
public func bookRewardState(_ s: FarmState, _ have: Int) -> [BookRewardView] {
    C().bookRewards.enumerated().map { k, m in
        let claimed = s.life.bookClaimed.contains(k)
        return BookRewardView(at: m.at, coins: m.coins, decor: m.decor, label: m.label, k: k, claimed: claimed, ready: have >= m.at && !claimed)
    }
}
public func claimBookReward(_ s: FarmState, _ k: Int, _ have: Int) -> ActionResult {
    guard k >= 0, k < C().bookRewards.count else { return fail("invalid") }
    let m = C().bookRewards[k]
    if s.life.bookClaimed.contains(k) { return fail("claimed") }
    if have < m.at { return fail("notYet") }
    s.life.bookClaimed.append(k)
    if let coins = m.coins, coins > 0 {
        s.coins += coins
        s.stats.coinsEarned += coins
    }
    if let decor = m.decor { _ = grantDecor(s, decor) }
    var r = ActionResult(ok: true)
    r.coins = m.coins
    r.id = m.decor
    return r
}
