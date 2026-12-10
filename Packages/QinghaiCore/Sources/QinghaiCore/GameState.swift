import Foundation

public let SAVE_VERSION = 8

public struct Plot: Equatable {
    public var unlocked: Bool
    public var crop: String?
    public var plantedAt: Double
    public var wateredAt: Double
    public var quick: Bool
    public init(unlocked: Bool, crop: String? = nil, plantedAt: Double = 0, wateredAt: Double = 0, quick: Bool = false) {
        self.unlocked = unlocked; self.crop = crop; self.plantedAt = plantedAt; self.wateredAt = wateredAt; self.quick = quick
    }
}

public final class Stats {
    public var planted = 0, harvested = 0, coinsEarned = 0, sold = 0
    public var ordersFilled = 0, caught = 0, cooked = 0, decorBought = 0, projects = 0
    public var dishesMade: [String: Bool] = [:]
    public var cropsGot: [String: Int] = [:]
    public var fishBest: [String: Double] = [:]
    public var found: [String: Int] = [:]
}

public struct Order: Equatable {
    public var id: Int
    public var cropId: String
    public var qty: Int
    public var payout: Int
    public var who: String
    public var note: String
    public var face: String?
    public var kind: String
    public init(id: Int, cropId: String, qty: Int, payout: Int, who: String, note: String = "", face: String? = nil, kind: String = "crop") {
        self.id = id; self.cropId = cropId; self.qty = qty; self.payout = payout
        self.who = who; self.note = note; self.face = face; self.kind = kind
    }
}

public final class OrdersState {
    public var dayKey: String?
    public var list: [Order] = []
    public var nextId = 1
    public var deliveredToday = 0
    public var totalDelivered = 0
}

public final class DecorState {
    public var placed: [String: Bool] = [:]
}

public final class LifeState {
    public var beachDay: String?
    public var beachTaken: [Int] = []
    public var catGiftAt: Double = 0
    public var catGifts: Int = 0
    public var bookClaimed: [Int] = []
    public var mailDay: String?
    /// nil means the key was absent (v8 migration). Empty dict is a fresh garden.
    public var friends: [String: Int]?
    public var projects: [String: Bool]?
    public var hearts: [String: Int]?
}

public struct Entitlement { public var full: Bool; public init(full: Bool) { self.full = full } }

public struct Tutorial {
    public var planted = false
    public var harvested = false
    public var waterHinted = false
    public var growHinted = false
    public var ripeHinted = false
    public var pantryHinted = false
    public var cineSeen: [String: Bool] = [:]
}

public final class FarmState {
    public var v: Int
    public var coins: Int
    public var plots: [Plot]
    public var inventory: [String: Int]
    public var stats: Stats
    public var skewMs: Double
    public var lastSeen: Double
    public var createdAt: Double
    public var tutorial: Tutorial
    public var hero: String?
    public var orders: OrdersState
    public var decor: DecorState
    public var life: LifeState
    public var ent: Entitlement?
    public init(v: Int, coins: Int, plots: [Plot], wall: Double) {
        self.v = v; self.coins = coins; self.plots = plots
        self.inventory = [:]; self.stats = Stats()
        self.skewMs = 0; self.lastSeen = wall; self.createdAt = wall
        self.tutorial = Tutorial(); self.hero = nil
        self.orders = OrdersState(); self.decor = DecorState(); self.life = LifeState()
    }
}

public struct PlotStatus: Equatable {
    public var kind: String
    public var stage: Int
    public var progress: Double
    public var remainingMs: Double
}

public struct ActionResult {
    public var ok: Bool
    public var reason: String?
    public var coins: Int?
    public var items: Int?
    public var qty: Int?
    public var cost: Int?
    public var plots: [Int]?
    public var cropId: String?
    public var itemId: String?
    public var total: Int?
    public var bonus: Int?
    public var friend: FriendGain?
    public var id: String?
    public var name: String?
    public var left: Int?
    public var letter: String?
    public var line: String?
    public var face: String?
    public var who: String?
    public var item: String?
    public var record: Bool?
    public var prev: Double?
    public var dish: GameConfig.Dish?
    public var decorItem: GameConfig.Decor?
    public var price: Int?
    public var project: GameConfig.Project?
    public var finished: Bool?
    public var step: Int?
    public var recipeId: String?
    public var fishId: String?
    public var biteAt: Double?
    public var sell: Int?
    public init(ok: Bool, reason: String? = nil) { self.ok = ok; self.reason = reason }
}

public struct FriendGain {
    public var lvl: Int
    public var who: String
    public var face: String
    public var line: String
    public var coins: Int
    public var decor: String?
    public var recipe: String?
}

public func fail(_ reason: String) -> ActionResult { ActionResult(ok: false, reason: reason) }

public var CROPS: [GameConfig.Crop] { C().crops }
public var FISH: [GameConfig.Fish] { C().fish }
public var DISHES: [GameConfig.Dish] { C().dishes }
public var FINDS: [GameConfig.Find] { C().finds }
public var DECOR: [GameConfig.Decor] { C().decor }
public var PLOT_COUNT: Int { C().plotCount }
public func CROP_BY_ID(_ id: String) -> GameConfig.Crop? { C().cropById[id] }
public func FISH_BY_ID(_ id: String) -> GameConfig.Fish? { C().fishById[id] }
public func DISH_BY_ID(_ id: String) -> GameConfig.Dish? { C().dishById[id] }
public func FIND_BY_ID(_ id: String) -> GameConfig.Find? { C().findById[id] }

public enum ItemKind { case crop, fish, dish, find }
public struct ItemDef {
    public var id: String
    public var name: String
    public var sell: Int?
    public var kind: ItemKind
}
public func itemDef(_ id: String) -> ItemDef? {
    if let c = CROP_BY_ID(id) { return ItemDef(id: id, name: c.name, sell: c.sell, kind: .crop) }
    if let f = FISH_BY_ID(id) { return ItemDef(id: id, name: f.name, sell: f.sell, kind: .fish) }
    if let d = DISH_BY_ID(id) { return ItemDef(id: id, name: d.name, sell: d.sell, kind: .dish) }
    if let f = FIND_BY_ID(id) { return ItemDef(id: id, name: f.name, sell: f.sell, kind: .find) }
    return nil
}
public func isFind(_ id: String) -> Bool { FIND_BY_ID(id) != nil }
public func isFish(_ id: String) -> Bool { FISH_BY_ID(id) != nil }
public func isCrop(_ id: String) -> Bool { CROP_BY_ID(id) != nil }
public func isDish(_ id: String) -> Bool { DISH_BY_ID(id) != nil }

public func growMs(_ cropId: String) -> Double {
    (CROP_BY_ID(cropId)!.growSec * 1000) / C().growth.timeScale
}
public func plotGrowMs(_ p: Plot, mul: Double = 1) -> Double {
    let g = growMs(p.crop ?? "")
    let base = p.quick ? min(g, (C().growth.firstSec) * 1000 / C().growth.timeScale) : g
    return base / max(0.5, mul)
}

public func newLife() -> LifeState {
    let l = LifeState()
    l.friends = [:]
    l.projects = [:]
    return l
}

public func newState(_ wall: Double = 0) -> FarmState {
    var plots: [Plot] = []
    let initial = Set(C().plots.initialUnlocked)
    for i in 0..<PLOT_COUNT {
        plots.append(Plot(unlocked: initial.contains(i)))
    }
    let s = FarmState(v: SAVE_VERSION, coins: C().economy.startCoins, plots: plots, wall: wall)
    s.life = newLife()
    return s
}

public func gameNow(_ s: FarmState, _ wall: Double) -> Double { max(wall, s.lastSeen) + s.skewMs }
public func touch(_ s: FarmState, _ wall: Double) { if wall > s.lastSeen { s.lastSeen = wall } }

public func plotStatus(_ s: FarmState, _ i: Int, _ now: Double, growthMul: Double = 1) -> PlotStatus {
    guard i >= 0, i < s.plots.count else { return PlotStatus(kind: "locked", stage: -1, progress: 0, remainingMs: 0) }
    let p = s.plots[i]
    if !p.unlocked { return PlotStatus(kind: "locked", stage: -1, progress: 0, remainingMs: 0) }
    if p.crop == nil { return PlotStatus(kind: "empty", stage: -1, progress: 0, remainingMs: 0) }
    if p.wateredAt == 0 { return PlotStatus(kind: "thirsty", stage: 0, progress: 0, remainingMs: plotGrowMs(p, mul: growthMul)) }
    let total = plotGrowMs(p, mul: growthMul)
    let progress = min(1, max(0, (now - p.wateredAt) / total))
    if progress >= 1 { return PlotStatus(kind: "ripe", stage: 3, progress: 1, remainingMs: 0) }
    let e1 = C().growth.stageEdges[0], e2 = C().growth.stageEdges[1]
    let stage = progress < e1 ? 0 : progress < e2 ? 1 : 2
    return PlotStatus(kind: "growing", stage: stage, progress: progress, remainingMs: total * (1 - progress))
}

public func unlockedCount(_ s: FarmState) -> Int { s.plots.filter { $0.unlocked }.count }
func plotCost(_ k: Int) -> Int {
    let raw = C().economy.unlockBase * pow(C().economy.unlockGrowth, Double(max(0, k)))
    return Int(jsRound(raw / 10)) * 10
}
public func plotsInRow(_ r: Int) -> [Int] {
    let rows = C().plots.rows
    guard r >= 0, r < rows.count else { return [] }
    var k = 0
    for j in 0..<r { k += rows[j] }
    return (0..<rows[r]).map { k + $0 }
}
public func rowOfPlot(_ i: Int) -> Int {
    let rows = C().plots.rows
    var k = 0
    for r in 0..<rows.count {
        if i < k + rows[r] { return r }
        k += rows[r]
    }
    return -1
}
public func nextUnlockRow(_ s: FarmState) -> [Int] {
    let ord = C().plots.unlockOrder
    var i = -1
    for j in ord where j < s.plots.count && !s.plots[j].unlocked { i = j; break }
    if i < 0 { i = s.plots.firstIndex { !$0.unlocked } ?? -1 }
    if i < 0 { return [] }
    return plotsInRow(rowOfPlot(i)).filter { $0 < s.plots.count && !s.plots[$0].unlocked }
}
public func nextUnlockCost(_ s: FarmState) -> Int {
    let bought = unlockedCount(s) - C().plots.initialUnlocked.count
    let n = max(1, nextUnlockRow(s).count)
    var c = 0
    for j in 0..<n { c += plotCost(bought + j) }
    return c
}
public func nextUnlockPlot(_ s: FarmState) -> Int {
    let row = nextUnlockRow(s)
    return row.isEmpty ? -1 : row[(row.count - 1) >> 1]
}

public func hasFull(_ s: FarmState) -> Bool { s.ent?.full == true }
public func cropGated(_ s: FarmState, _ id: String) -> Bool { C().iap.gatedCrops.contains(id) && !hasFull(s) }
public func plotGated(_ s: FarmState, _ i: Int) -> Bool {
    C().iap.gatedPlots.contains(i) && !hasFull(s) && (i < s.plots.count ? !s.plots[i].unlocked : true)
}

public func plant(_ s: FarmState, _ i: Int, _ cropId: String, _ now: Double) -> ActionResult {
    guard i >= 0, i < s.plots.count, let c = CROP_BY_ID(cropId) else { return fail("invalid") }
    if !s.plots[i].unlocked || s.plots[i].crop != nil { return fail("invalid") }
    if cropGated(s, cropId) { return fail("gated") }
    if s.coins < c.seedCost { return fail("coins") }
    s.coins -= c.seedCost
    s.plots[i].crop = cropId
    s.plots[i].plantedAt = now
    s.plots[i].wateredAt = 0
    s.plots[i].quick = s.stats.planted == 0 && s.stats.harvested == 0
    s.stats.planted += 1
    s.tutorial.planted = true
    var r = ActionResult(ok: true)
    r.cost = c.seedCost
    return r
}

public func water(_ s: FarmState, _ i: Int, _ now: Double) -> ActionResult {
    guard i >= 0, i < s.plots.count else { return fail("invalid") }
    if s.plots[i].crop == nil || s.plots[i].wateredAt != 0 { return fail("invalid") }
    s.plots[i].wateredAt = now
    return ActionResult(ok: true)
}
public func thirstyPlots(_ s: FarmState, _ now: Double) -> [Int] {
    (0..<s.plots.count).filter { plotStatus(s, $0, now).kind == "thirsty" }
}

public func harvest(_ s: FarmState, _ i: Int, _ now: Double) -> ActionResult {
    if plotStatus(s, i, now).kind != "ripe" { return fail("notRipe") }
    let cropId = s.plots[i].crop!
    let c = CROP_BY_ID(cropId)!
    s.inventory[c.id] = (s.inventory[c.id] ?? 0) + c.yield
    s.stats.harvested += 1
    s.tutorial.harvested = true
    s.stats.cropsGot[c.id] = (s.stats.cropsGot[c.id] ?? 0) + 1
    s.plots[i].crop = nil
    s.plots[i].plantedAt = 0
    s.plots[i].wateredAt = 0
    s.plots[i].quick = false
    var r = ActionResult(ok: true)
    r.cropId = c.id
    r.items = c.yield
    r.total = s.inventory[c.id]
    return r
}

public func stockOf(_ s: FarmState, _ id: String) -> Int { max(0, s.inventory[id] ?? 0) }

public func sell(_ s: FarmState, _ itemId: String, _ qty: Any = 1) -> ActionResult {
    guard let c = itemDef(itemId), let price = c.sell else { return fail("invalid") }
    let have = stockOf(s, itemId)
    let n: Int
    if let sQty = qty as? String, sQty == "all" { n = have }
    else if let i = qty as? Int { n = min(have, max(0, i)) }
    else { return fail("invalid") }
    if !(n > 0) { return fail("empty") }
    let coins = n * price
    let left = have - n
    if left <= 0 { s.inventory.removeValue(forKey: itemId) } else { s.inventory[itemId] = left }
    s.coins += coins
    s.stats.coinsEarned += coins
    s.stats.sold += n
    var r = ActionResult(ok: true)
    r.cropId = itemId
    r.itemId = itemId
    r.qty = n
    r.coins = coins
    return r
}

public func unlockPlot(_ s: FarmState, _ i: Int) -> ActionResult {
    guard i >= 0, i < s.plots.count, !s.plots[i].unlocked else { return fail("invalid") }
    if plotGated(s, i) { return fail("gated") }
    let row = nextUnlockRow(s)
    if !row.contains(i) { return fail("order") }
    let cost = nextUnlockCost(s)
    if s.coins < cost { return fail("coins") }
    s.coins -= cost
    for j in row { s.plots[j].unlocked = true }
    var r = ActionResult(ok: true)
    r.cost = cost
    r.plots = row
    return r
}

public func fastForward(_ s: FarmState, _ ms: Double) { s.skewMs += ms }
public func setHero(_ s: FarmState, _ id: String) -> ActionResult {
    guard C().heroes.contains(where: { $0.id == id }) else { return fail("invalid") }
    s.hero = id
    return ActionResult(ok: true)
}

public struct ResumeInfo { public var awayMs: Double; public var ripened: [String] }
public func resume(_ s: FarmState, _ wall: Double) -> ResumeInfo {
    let prevNow = s.lastSeen + s.skewMs
    let away = wall - s.lastSeen
    if away > C().growth.offlineMaxMs { s.skewMs -= away - C().growth.offlineMaxMs }
    touch(s, wall)
    let now = gameNow(s, wall)
    var ripened: [String] = []
    for (i, p) in s.plots.enumerated() {
        if !p.unlocked || p.crop == nil || p.wateredAt == 0 { continue }
        let ripeAt = p.wateredAt + plotGrowMs(p)
        if ripeAt > prevNow && ripeAt <= now { ripened.append(p.crop!) }
        _ = i
    }
    return ResumeInfo(awayMs: max(0, away), ripened: ripened)
}

public func inventoryTotal(_ s: FarmState) -> Int { s.inventory.values.reduce(0, +) }

public func formatDuration(_ ms: Double) -> String {
    let t = max(0, Int(ceil(ms / 1000)))
    return "\(t / 60):" + String(format: "%02d", t % 60)
}
public func formatCoins(_ n: Int) -> String {
    let n = max(0, n)
    if n < 100_000 { return String(n) }
    if n < 100_000_000 {
        let v = Double(n) / 1e4
        let s = String(format: "%.1f", v)
        return (s.hasSuffix(".0") ? String(s.dropLast(2)) : s) + "万"
    }
    return String(format: "%.1f", Double(n) / 1e8) + "亿"
}
