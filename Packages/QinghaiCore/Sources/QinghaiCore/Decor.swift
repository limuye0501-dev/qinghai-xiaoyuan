import Foundation

public func ensureDecor(_ s: FarmState) {
    _ = s.decor
}
public func isPlaced(_ s: FarmState, _ id: String) -> Bool { s.decor.placed[id] == true }
public func placedList(_ s: FarmState) -> [GameConfig.Decor] { DECOR.filter { isPlaced(s, $0.id) } }

public func inSeason(_ d: GameConfig.Decor, month: Int? = nil) -> Bool {
    guard let months = d.months else { return true }
    let m = month ?? Calendar.current.component(.month, from: Date()) - 1
    return months.contains(m)
}

public func canBuy(_ s: FarmState, _ id: String, month: Int? = nil) -> ActionResult {
    guard let d = C().decorById[id] else { return fail("invalid") }
    if isPlaced(s, id) { return fail("owned") }
    if d.isReward { return fail("reward") }
    if d.isFull && !hasFull(s) { return fail("full") }
    if !inSeason(d, month: month) { return fail("season") }
    if s.coins < d.price { return fail("coins") }
    var r = ActionResult(ok: true)
    r.decorItem = d
    return r
}

public func buyDecor(_ s: FarmState, _ id: String, month: Int? = nil) -> ActionResult {
    let check = canBuy(s, id, month: month)
    if !check.ok { return check }
    let d = check.decorItem!
    s.coins -= d.price
    s.decor.placed[id] = true
    s.stats.decorBought += 1
    var r = ActionResult(ok: true)
    r.decorItem = d
    r.price = d.price
    return r
}

public func grantDecor(_ s: FarmState, _ id: String) -> ActionResult {
    guard let d = C().decorById[id], !isPlaced(s, id) else { return fail("owned") }
    s.decor.placed[id] = true
    var r = ActionResult(ok: true)
    r.decorItem = d
    return r
}

public func shopList(_ s: FarmState, _ month: Int? = nil) -> [GameConfig.Decor] {
    let m = month ?? (Calendar.current.component(.month, from: Date()) - 1)
    return DECOR.filter { isPlaced(s, $0.id) || (!$0.isReward && inSeason($0, month: m)) }
}

public func glowingDecor(_ s: FarmState) -> [GameConfig.Decor] { placedList(s).filter { $0.glow } }
