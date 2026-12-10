import Foundation

public func fishAvailable(_ f: GameConfig.Fish, _ weatherKind: String = "clear", night: Bool = false, full: Bool = false) -> Bool {
    let whenOK: Bool
    if let w = f.when {
        if w == "rain" { whenOK = weatherKind == "rain" }
        else if w == "night" { whenOK = night }
        else if w == "clear" { whenOK = weatherKind == "clear" && !night }
        else { whenOK = true }
    } else { whenOK = true }
    return whenOK && (!f.isFull || full)
}

public struct FishContext {
    public var night = false
    public var full = false
    public var lighthouse = false
    public init(night: Bool = false, full: Bool = false, lighthouse: Bool = false) {
        self.night = night; self.full = full; self.lighthouse = lighthouse
    }
}

public func pickFish(_ rand01: () -> Double = { Double.random(in: 0..<1) }, _ weatherKind: String = "clear", _ ctx: FishContext = FishContext()) -> String {
    let fish = FISH
    var weights = fish.map { $0.weight }
    if weatherKind == "rain" { weights = fish.map { $0.rarity == "common" ? $0.weight * 1.1 : $0.weight } }
    if weatherKind == "snow" { weights = fish.map { $0.rarity == "rare" ? $0.weight * 0.7 : $0.weight * 1.05 } }
    if ctx.lighthouse && ctx.night { weights = weights.enumerated().map { fish[$0.offset].rarity == "rare" ? $0.element * 2 : $0.element } }
    weights = weights.enumerated().map { fishAvailable(fish[$0.offset], weatherKind, night: ctx.night, full: ctx.full) ? $0.element : 0 }
    let sum = weights.reduce(0, +)
    var u = rand01() * sum
    for i in 0..<fish.count {
        if weights[i] == 0 { continue }
        u -= weights[i]
        if u <= 0 { return fish[i].id }
    }
    return fish[0].id
}

public func waitRange(_ weatherKind: String = "clear") -> (Double, Double) {
    var a = C().fishing.waitSec[0], b = C().fishing.waitSec[1]
    if weatherKind == "rain" { a *= 0.85; b *= 0.88 }
    if weatherKind == "snow" { a *= 1.12; b *= 1.15 }
    return (a, b)
}
public func biteWindowSec(_ weatherKind: String = "clear") -> Double {
    let w = C().fishing.biteWindowSec
    if weatherKind == "rain" { return w * 1.08 }
    if weatherKind == "snow" { return w * 0.95 }
    return w
}

public final class FishSession {
    public var phase = "ready"
    public var t = 0.0
    public var biteAt = 0.0
    public var window = 1.0
    public var fishId: String?
    public var lastResult: String?
    public var casts = 0
    public var caught: [String] = []
    public init() {}
    public var canCast: Bool { phase == "ready" || phase == "miss" }
    public var canReel: Bool { phase == "bite" }
    public func cast(_ rand01: () -> Double = { Double.random(in: 0..<1) }, _ weatherKind: String = "clear", _ ctx: FishContext = FishContext()) -> ActionResult {
        if !canCast { return fail("busy") }
        let range = waitRange(weatherKind)
        phase = "casting"
        t = 0
        casts += 1
        fishId = pickFish(rand01, weatherKind, ctx)
        biteAt = range.0 + rand01() * (range.1 - range.0)
        window = biteWindowSec(weatherKind)
        lastResult = nil
        var r = ActionResult(ok: true)
        r.fishId = fishId
        r.biteAt = biteAt
        return r
    }
    public func update(_ dt: Double) {
        let F = C().fishing
        t += dt
        if phase == "casting" {
            if t >= F.castSec { phase = "waiting"; t = 0 }
        } else if phase == "waiting" {
            if t >= biteAt { phase = "bite"; t = 0 }
        } else if phase == "bite" {
            if t >= window { phase = "miss"; t = 0; lastResult = "miss" }
        } else if phase == "reeling" {
            if t >= F.reelSec { phase = "catch"; t = 0 }
        } else if phase == "miss" {
            if t >= F.missSec { phase = "ready"; t = 0 }
        } else if phase == "catch" {
            if t >= F.catchHoldSec { phase = "ready"; t = 0; fishId = nil }
        }
    }
    public func reel() -> ActionResult {
        if phase == "waiting" {
            phase = "miss"; t = 0; lastResult = "miss"
            return fail("early")
        }
        if phase != "bite" { return fail("noBite") }
        phase = "reeling"; t = 0; lastResult = "catch"
        if let fishId { caught.append(fishId) }
        var r = ActionResult(ok: true)
        r.fishId = fishId
        return r
    }
}

public func addFish(_ s: FarmState, _ fishId: String, _ n: Int = 1) -> ActionResult {
    guard let f = FISH_BY_ID(fishId) else { return fail("invalid") }
    let qty = max(1, n)
    s.inventory[fishId] = (s.inventory[fishId] ?? 0) + qty
    s.stats.caught += qty
    var r = ActionResult(ok: true)
    r.fishId = fishId
    r.items = qty
    r.total = s.inventory[fishId]
    r.sell = f.sell
    r.name = f.name
    return r
}

public func rollSize(_ fishId: String, _ rand01: () -> Double = { Double.random(in: 0..<1) }) -> Double {
    guard let f = FISH_BY_ID(fishId), f.cm.count == 2 else { return 0 }
    let a = f.cm[0], b = f.cm[1]
    let cm = a + (b - a) * pow(rand01(), 1.7)
    return (cm * 10).rounded() / 10
}
public func recordSize(_ s: FarmState, _ fishId: String, _ cm: Double) -> ActionResult {
    let prev = s.stats.fishBest[fishId] ?? 0
    if cm > prev { s.stats.fishBest[fishId] = cm }
    var r = ActionResult(ok: true)
    r.record = prev > 0 && cm > prev
    r.prev = prev
    return r
}
