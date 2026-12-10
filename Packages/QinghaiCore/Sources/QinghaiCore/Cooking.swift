import Foundation

public let COOK_STEPS: [GameConfig.CookStep] = C().cooking.steps

public func cookMethod(_ d: GameConfig.Dish?) -> String {
    guard let d else { return "stir" }
    if d.vessel == "glass" { return "ice" }
    if d.id.range(of: "soup|stew|braise|roll", options: .regularExpression) != nil { return "stew" }
    if d.vessel == "board" || d.id.range(of: "grill|skewer|fry", options: .regularExpression) != nil { return "grill" }
    return "stir"
}

public func ingredientValue(_ ingredients: [String: Int]) -> Int {
    var v = 0
    for (id, n) in ingredients {
        if let d = itemDef(id), let sell = d.sell { v += sell * n }
    }
    return v
}
public func suggestedSell(_ ingredients: [String: Int]) -> Int {
    let n = Double(ingredientValue(ingredients)) * 1.55 + 8
    return Int(jsRound(n / 5)) * 5
}

public func canCook(_ s: FarmState, _ recipeId: String) -> ActionResult {
    guard let d = DISH_BY_ID(recipeId) else { return fail("invalid") }
    if d.isFull && !hasFull(s) { return fail("full") }
    if !dishLearned(s, d) { return fail("learn") }
    for (id, n) in d.ingredients where stockOf(s, id) < n { return fail("stock") }
    var r = ActionResult(ok: true)
    r.dish = d
    return r
}
public func spendIngredients(_ s: FarmState, _ recipeId: String) -> ActionResult {
    let check = canCook(s, recipeId)
    if !check.ok { return check }
    let d = check.dish!
    for (id, n) in d.ingredients {
        let left = stockOf(s, id) - n
        if left <= 0 { s.inventory.removeValue(forKey: id) } else { s.inventory[id] = left }
    }
    var r = ActionResult(ok: true)
    r.dish = d
    return r
}
public func addDish(_ s: FarmState, _ dishId: String, _ n: Int = 1) -> ActionResult {
    guard let d = DISH_BY_ID(dishId) else { return fail("invalid") }
    let qty = max(1, n)
    s.inventory[dishId] = (s.inventory[dishId] ?? 0) + qty
    s.stats.cooked += qty
    s.stats.dishesMade[dishId] = true
    var r = ActionResult(ok: true)
    r.dish = d
    r.items = qty
    r.total = s.inventory[dishId]
    r.sell = d.sell
    r.name = d.name
    return r
}

public final class CookSession {
    public var active = false
    public var recipeId: String?
    public var step = 0
    public var t = 0.0
    public var dur = 1.0
    public var done = false
    public var waitingTap = false
    public init() {}
    public var progress: Double { waitingTap ? 1 : min(1, t / max(0.01, dur)) }
    public var canAdvance: Bool {
        if !active || done { return false }
        return waitingTap || progress >= C().cooking.earlyTapAt
    }
    private func beginStep(_ motion: Double) {
        let def = COOK_STEPS[min(step, COOK_STEPS.count - 1)]
        dur = def.sec * (motion < 1 ? C().cooking.rmScale : 1)
        t = 0
        waitingTap = false
    }
    public func start(_ recipeId: String, _ motion: Double = 1) -> ActionResult {
        if active { return fail("busy") }
        if DISH_BY_ID(recipeId) == nil { return fail("invalid") }
        active = true
        self.recipeId = recipeId
        step = 0
        done = false
        beginStep(motion)
        var r = ActionResult(ok: true)
        r.recipeId = recipeId
        r.step = 0
        return r
    }
    public func update(_ dt: Double) {
        if !active || done { return }
        if !waitingTap {
            t += dt
            if t >= dur { t = dur; waitingTap = true }
        }
    }
    public func advance(_ motion: Double = 1) -> ActionResult {
        if !active || done { return fail("idle") }
        if !canAdvance { return fail("early") }
        let finishedStep = step
        if step >= COOK_STEPS.count - 1 {
            done = true
            waitingTap = false
            var r = ActionResult(ok: true)
            r.finished = true
            r.step = finishedStep
            r.recipeId = recipeId
            return r
        }
        step += 1
        beginStep(motion)
        var r = ActionResult(ok: true)
        r.finished = false
        r.step = finishedStep
        return r
    }
}
