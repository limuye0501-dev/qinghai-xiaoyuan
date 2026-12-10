import Foundation

public func dayKeyOf(_ wall: Double) -> String {
    let date = Date(timeIntervalSince1970: wall / 1000)
    let cal = Calendar.current
    let y = cal.component(.year, from: date)
    let m = cal.component(.month, from: date)
    let d = cal.component(.day, from: date)
    return String(format: "%04d-%02d-%02d", y, m, d)
}

public func marketValue(_ itemId: String, _ qty: Int) -> Int {
    guard let c = itemDef(itemId), let sell = c.sell else { return 0 }
    return sell * qty
}

private func round5(_ n: Double) -> Int { Int(jsRound(n / 5)) * 5 }

public func orderPayout(_ cropId: String, _ qty: Int) -> Int {
    let base = Double(marketValue(cropId, qty))
    if base == 0 { return 0 }
    let tipFloor = C().orders.tipFloor
    let tipRate = C().orders.tipRate
    let tipped = base + max(tipFloor, jsRound(base * (tipRate - 1)))
    return max(Int(base + tipFloor), round5(max(tipped, base * tipRate)))
}

public func availableCrops(_ s: FarmState) -> [GameConfig.Crop] {
    CROPS.filter { !C().iap.gatedCrops.contains($0.id) || hasFull(s) }
}

private func pickQty(_ c: GameConfig.Crop, _ r: () -> Double) -> Int {
    let one = c.yield
    let half = max(1, Int(ceil(Double(one) / 2)))
    let choices = [half, one, min(one + half, one * 2)]
    return choices[Int(Foundation.floor(r() * Double(choices.count)))]
}
private func villager(_ r: () -> Double) -> GameConfig.Person {
    let P = C().orders.people
    return P[min(P.count - 1, Int(Foundation.floor(r() * Double(P.count))))]
}

public func knownDishes(_ s: FarmState) -> [GameConfig.Dish] {
    DISHES.filter { d in
        d.isOrderable && (s.stats.dishesMade[d.id] == true) && (!d.isFull || hasFull(s))
    }
}

public func makeOrder(_ s: FarmState, _ r: @escaping () -> Double = { Double.random(in: 0..<1) }) -> Order? {
    let dishChance = C().cooking.dishChance
    let dishes = knownDishes(s)
    if !dishes.isEmpty && r() < dishChance {
        let d = dishes[Int(Foundation.floor(r() * Double(dishes.count)))]
        let v = villager(r)
        let notes = v.dishNotes ?? v.notes
        return Order(id: 0, cropId: d.id, qty: 1, payout: orderPayout(d.id, 1), who: v.name,
                     note: notes[Int(Foundation.floor(r() * Double(notes.count)))], face: v.face, kind: "dish")
    }
    let fishes = (s.stats.fishBest.keys).filter { FISH_BY_ID($0)?.sell != nil }
    if !fishes.isEmpty && r() < C().orders.fishChance {
        let fid = fishes[Int(Foundation.floor(r() * Double(fishes.count)))]
        let v = villager(r)
        let qty = r() < 0.3 ? 2 : 1
        let fn = v.fishNotes ?? v.notes
        return Order(id: 0, cropId: fid, qty: qty, payout: orderPayout(fid, qty), who: v.name,
                     note: fn[Int(Foundation.floor(r() * Double(fn.count)))], face: v.face, kind: "fish")
    }
    let pool = availableCrops(s)
    if pool.isEmpty { return nil }
    let c = pool[Int(Foundation.floor(r() * Double(pool.count)))]
    let qty = pickQty(c, r)
    let v = villager(r)
    return Order(id: 0, cropId: c.id, qty: qty, payout: orderPayout(c.id, qty), who: v.name,
                 note: v.notes[Int(Foundation.floor(r() * Double(v.notes.count)))], face: v.face, kind: "crop")
}

public struct RefreshInfo { public var refreshed: Bool; public var list: [Order] }

public func refreshOrders(_ s: FarmState, _ wall: Double, force: Bool = false, awayMs: Double = 0, rand: (() -> Double)? = nil) -> RefreshInfo {
    let O = s.orders
    let key = dayKeyOf(wall)
    let empty = O.list.isEmpty
    let newDay = O.dayKey != key
    let longAway = awayMs >= C().orders.refreshAwayMs
    if !force && !newDay && !empty && !(longAway && empty) { return RefreshInfo(refreshed: false, list: O.list) }
    if newDay { O.deliveredToday = 0; O.dayKey = key }
    else if O.dayKey == nil { O.dayKey = key }
    let r = rand ?? { Double.random(in: 0..<1) }
    let want = C().orders.countMin + Int(Foundation.floor(r() * Double(C().orders.countMax - C().orders.countMin + 1)))
    var list: [Order] = []
    var used = Set<String>()
    for _ in 0..<want {
        guard var o = makeOrder(s, r) else { break }
        var tries = 0
        while used.contains(o.cropId) && tries < 6 {
            tries += 1
            if let n = makeOrder(s, r) { o = n } else { break }
        }
        if used.contains(o.cropId) { continue }
        used.insert(o.cropId)
        o.id = O.nextId
        O.nextId += 1
        list.append(o)
    }
    if O.totalDelivered == 0 && !list.isEmpty && CROP_BY_ID("tomato") != nil && (!C().iap.gatedCrops.contains("tomato") || hasFull(s)) {
        list[0].cropId = "tomato"
        list[0].qty = CROP_BY_ID("tomato")!.yield
        list[0].payout = orderPayout("tomato", list[0].qty)
        list[0].who = "邻居奶奶"
        list[0].face = "granny"
        list[0].note = "给孙子做汤"
        list[0].kind = "crop"
    }
    O.list = list
    return RefreshInfo(refreshed: true, list: O.list)
}

public func deliverOrder(_ s: FarmState, _ orderId: Int) -> ActionResult {
    guard let idx = s.orders.list.firstIndex(where: { $0.id == orderId }) else { return fail(s.orders.list.isEmpty && false ? "none" : "missing") }
    let o = s.orders.list[idx]
    if stockOf(s, o.cropId) < o.qty { return fail("stock") }
    let left = stockOf(s, o.cropId) - o.qty
    if left <= 0 { s.inventory.removeValue(forKey: o.cropId) } else { s.inventory[o.cropId] = left }
    var bonus = 0
    if s.life.projects?["market"] == true {
        bonus += max(5, Int(jsRound(Double(o.payout) * 0.1 / 5)) * 5)
    }
    if festivalOn(s, s.orders.dayKey) {
        bonus += max(5, Int(jsRound(Double(o.payout) * 0.3 / 5)) * 5)
    }
    s.coins += o.payout + bonus
    s.stats.coinsEarned += o.payout + bonus
    s.stats.ordersFilled += 1
    s.orders.list.removeAll { $0.id == orderId }
    s.orders.deliveredToday += 1
    s.orders.totalDelivered += 1
    let friend = befriend(s, o.who)
    var r = ActionResult(ok: true)
    r.coins = o.payout + bonus
    r.bonus = bonus
    r.friend = friend
    return r
}

public func friendCount(_ s: FarmState, _ who: String) -> Int { s.life.friends?[who] ?? 0 }
public func maxHearts(_ s: FarmState) -> Int {
    hasFull(s) ? C().orders.friendLevels.count : min(3, C().orders.friendLevels.count)
}
public func friendHearts(_ s: FarmState, _ who: String) -> Int {
    let n = friendCount(s, who)
    return min(maxHearts(s), C().orders.friendLevels.filter { n >= $0 }.count)
}
public func teacherOf(_ face: String) -> GameConfig.Person? { C().orders.people.first { $0.face == face } }
public func heartsGot(_ s: FarmState, _ who: String) -> Int {
    if let h = s.life.hearts, let v = h[who] { return v }
    return min(3, friendHearts(s, who))
}
public func dishLearned(_ s: FarmState, _ d: GameConfig.Dish) -> Bool {
    guard let teach = d.teach else { return true }
    guard hasFull(s), let teacher = teacherOf(teach) else { return false }
    return heartsGot(s, teacher.name) >= 4
}

private func befriend(_ s: FarmState, _ who: String) -> FriendGain? {
    guard let v = C().orders.people.first(where: { $0.name == who }) else { return nil }
    if s.life.friends == nil { s.life.friends = [:] }
    if s.life.hearts == nil { s.life.hearts = [:] }
    let before = s.life.hearts?[who] ?? min(3, friendHearts(s, who))
    s.life.friends![who] = (s.life.friends![who] ?? 0) + 1
    let lvl = friendHearts(s, who)
    if lvl <= before { return nil }
    s.life.hearts![who] = lvl
    let line = (v.friendLines.indices.contains(lvl - 1) ? v.friendLines[lvl - 1] : nil) ?? "谢谢你一直照顾我。"
    var coins = 0
    var decor: String?
    var recipe: String?
    if before < lvl {
        for j in before..<lvl {
            var c = j < C().orders.friendCoins.count ? C().orders.friendCoins[j] : 0
            if j == 2, let gift = Optional(v.friendGift), grantDecor(s, gift).ok {
                decor = gift
                c = 0
            }
            if j == 3, let d = DISHES.first(where: { $0.teach == v.face }) { recipe = d.id }
            coins += c
        }
    }
    if coins > 0 {
        s.coins += coins
        s.stats.coinsEarned += coins
    }
    return FriendGain(lvl: lvl, who: who, face: v.face, line: line, coins: coins, decor: decor, recipe: recipe)
}

public func festivalOn(_ s: FarmState, _ dayKey: String?) -> Bool {
    guard let dayKey, hasFull(s), s.life.projects?["festival"] == true else { return false }
    let parts = dayKey.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return false }
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone.current
    var c = DateComponents()
    c.year = parts[0]; c.month = parts[1]; c.day = parts[2]
    guard let date = cal.date(from: c) else { return false }
    let jsWeekday = cal.component(.weekday, from: date) - 1
    return jsWeekday == C().festival.weekday
}

public func thanksFor(_ o: Order, _ r: () -> Double = { Double.random(in: 0..<1) }) -> (who: String, face: String?, line: String) {
    let v = C().orders.people.first { $0.name == o.who }
    let line = (v?.thanks.isEmpty == false) ? v!.thanks[Int(Foundation.floor(r() * Double(v!.thanks.count)))] : "谢谢你！"
    return (o.who, v?.face ?? o.face, line)
}
