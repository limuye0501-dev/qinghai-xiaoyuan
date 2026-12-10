import Foundation

public protocol KeyValueStore: AnyObject {
    func get(_ key: String) -> String?
    func set(_ key: String, _ value: String)
    func remove(_ key: String)
}

public final class MemoryStore: KeyValueStore {
    public var m: [String: String] = [:]
    public init() {}
    public func get(_ key: String) -> String? { m[key] }
    public func set(_ key: String, _ value: String) { m[key] = value }
    public func remove(_ key: String) { m.removeValue(forKey: key) }
}

private func obj(_ v: JSONValue) -> [(String, JSONValue)] {
    if case .object(let p) = v { return p }
    return []
}
private func setKey(_ o: inout [(String, JSONValue)], _ k: String, _ v: JSONValue) {
    if let i = o.firstIndex(where: { $0.0 == k }) { o[i].1 = v } else { o.append((k, v)) }
}
private func getKey(_ o: [(String, JSONValue)], _ k: String) -> JSONValue? { o.first { $0.0 == k }?.1 }
private func num(_ v: JSONValue?) -> Double? { v?.num }
private func intFloor(_ v: JSONValue?) -> Int? {
    guard let n = v?.num, n.isFinite else { return nil }
    return Int(Foundation.floor(n))
}
private func asObject(_ v: JSONValue?) -> [(String, JSONValue)]? {
    guard let v, case .object(let p) = v else { return nil }
    return p
}
private func asArray(_ v: JSONValue?) -> [JSONValue]? {
    guard let v, case .array(let a) = v else { return nil }
    return a
}

private func knownCrop(_ id: String) -> Bool { CROP_BY_ID(id) != nil }
private func knownFish(_ id: String) -> Bool { FISH_BY_ID(id) != nil }
private func knownDish(_ id: String) -> Bool { DISH_BY_ID(id) != nil }

private func sanitizeInv(_ raw: JSONValue?, allow: (String) -> Bool) -> JSONValue {
    var out: [(String, JSONValue)] = []
    for (k, v) in asObject(raw) ?? [] {
        guard allow(k), let n = intFloor(v), n > 0 else { continue }
        out.append((k, .number(Double(n))))
    }
    return .object(out)
}

public func migrate(_ d0: JSONValue) -> JSONValue? {
    guard case .object(var d) = d0 else { return nil }
    var v = Int(getKey(d, "v")?.num ?? 0)
    func bump(_ nv: Int, _ body: (inout [(String, JSONValue)]) -> Void) {
        body(&d)
        setKey(&d, "v", .number(Double(nv)))
        v = nv
    }
    while v < SAVE_VERSION {
        switch v {
        case 0:
            bump(1) { d in
                if getKey(d, "inventory") == nil { setKey(&d, "inventory", .object([])) }
                if getKey(d, "stats") == nil {
                    setKey(&d, "stats", .object([("planted", .number(0)), ("harvested", .number(0)), ("coinsEarned", .number(0))]))
                }
                if getKey(d, "skewMs") == nil { setKey(&d, "skewMs", .number(0)) }
                if getKey(d, "tutorial") == nil {
                    setKey(&d, "tutorial", .object([("planted", .bool(true)), ("harvested", .bool(true))]))
                }
                if getKey(d, "hero") == nil { setKey(&d, "hero", .null) }
            }
        case 1:
            bump(2) { d in
                setKey(&d, "inventory", sanitizeInv(getKey(d, "inventory"), allow: knownCrop))
                var st = asObject(getKey(d, "stats")) ?? []
                if getKey(st, "planted") == nil { setKey(&st, "planted", .number(0)) }
                if getKey(st, "harvested") == nil { setKey(&st, "harvested", .number(0)) }
                if getKey(st, "coinsEarned") == nil { setKey(&st, "coinsEarned", .number(0)) }
                if getKey(st, "sold") == nil { setKey(&st, "sold", .number(0)) }
                setKey(&d, "stats", .object(st))
                if getKey(d, "tutorial") == nil {
                    setKey(&d, "tutorial", .object([("planted", .bool(true)), ("harvested", .bool(true))]))
                }
                var plots = asArray(getKey(d, "plots")) ?? []
                let empty: JSONValue = .object([("unlocked", .bool(false)), ("crop", .null), ("plantedAt", .number(0)), ("wateredAt", .number(0))])
                while plots.count < PLOT_COUNT { plots.append(empty) }
                if plots.count > PLOT_COUNT { plots = Array(plots.prefix(PLOT_COUNT)) }
                setKey(&d, "plots", .array(plots))
            }
        case 2:
            bump(3) { d in
                var orders = asObject(getKey(d, "orders")) ?? []
                if orders.isEmpty && getKey(d, "orders") == nil {
                    orders = [("dayKey", .null), ("list", .array([])), ("nextId", .number(1)), ("deliveredToday", .number(0)), ("totalDelivered", .number(0))]
                }
                let list = (asArray(getKey(orders, "list")) ?? []).filter { item in
                    guard let o = asObject(item), let id = getKey(o, "cropId")?.str, knownCrop(id) else { return false }
                    return (getKey(o, "qty")?.num ?? 0) > 0
                }
                setKey(&orders, "list", .array(list))
                let next = max(1, intFloor(getKey(orders, "nextId")) ?? 1)
                setKey(&orders, "nextId", .number(Double(next)))
                setKey(&orders, "deliveredToday", .number(Double(max(0, intFloor(getKey(orders, "deliveredToday")) ?? 0))))
                setKey(&orders, "totalDelivered", .number(Double(max(0, intFloor(getKey(orders, "totalDelivered")) ?? 0))))
                if getKey(orders, "dayKey") == nil { setKey(&orders, "dayKey", .null) }
                setKey(&d, "orders", .object(orders))
                var st = asObject(getKey(d, "stats")) ?? []
                for k in ["planted", "harvested", "coinsEarned", "sold", "ordersFilled"] where getKey(st, k) == nil {
                    setKey(&st, k, .number(0))
                }
                if getKey(st, "ordersFilled")?.num == nil { setKey(&st, "ordersFilled", .number(0)) }
                setKey(&d, "stats", .object(st))
            }
        case 3:
            bump(4) { d in
                setKey(&d, "inventory", sanitizeInv(getKey(d, "inventory")) { knownCrop($0) || knownFish($0) })
                var st = asObject(getKey(d, "stats")) ?? []
                for k in ["planted", "harvested", "coinsEarned", "sold", "ordersFilled", "caught"] where getKey(st, k) == nil {
                    setKey(&st, k, .number(0))
                }
                setKey(&d, "stats", .object(st))
                if getKey(d, "tutorial") == nil { setKey(&d, "tutorial", .object([])) }
            }
        case 4:
            bump(5) { d in
                setKey(&d, "inventory", sanitizeInv(getKey(d, "inventory")) { knownCrop($0) || knownFish($0) || knownDish($0) })
                var st = asObject(getKey(d, "stats")) ?? []
                for k in ["planted", "harvested", "coinsEarned", "sold", "ordersFilled", "caught", "cooked"] where getKey(st, k) == nil {
                    setKey(&st, k, .number(0))
                }
                setKey(&d, "stats", .object(st))
                if getKey(d, "tutorial") == nil { setKey(&d, "tutorial", .object([])) }
            }
        case 5:
            bump(6) { d in
                var placed: [(String, JSONValue)] = []
                if let dec = asObject(getKey(d, "decor")), let pl = asObject(getKey(dec, "placed")) {
                    for (k, val) in pl {
                        let on = (val.bool == true) || ((val.num ?? 0) != 0)
                        if on { placed.append((k, .bool(true))) }
                    }
                }
                setKey(&d, "decor", .object([("placed", .object(placed))]))
                var st = asObject(getKey(d, "stats")) ?? []
                for k in ["planted", "harvested", "coinsEarned", "sold", "ordersFilled", "caught", "cooked", "decorBought"] where getKey(st, k) == nil {
                    setKey(&st, k, .number(0))
                }
                setKey(&d, "stats", .object(st))
                if getKey(d, "tutorial") == nil { setKey(&d, "tutorial", .object([])) }
            }
        case 6:
            bump(7) { d in
                var st = asObject(getKey(d, "stats")) ?? []
                var made = asObject(getKey(st, "dishesMade")) ?? []
                let isDish: (String) -> Bool = { id in C().dishes.contains { $0.id == id } }
                for (id, n) in asObject(getKey(d, "inventory")) ?? [] where (n.num ?? 0) > 0 && isDish(id) {
                    setKey(&made, id, .bool(true))
                }
                if let orders = asObject(getKey(d, "orders")) {
                    for item in asArray(getKey(orders, "list")) ?? [] {
                        if let o = asObject(item), let id = getKey(o, "cropId")?.str, isDish(id) {
                            setKey(&made, id, .bool(true))
                        }
                    }
                }
                setKey(&st, "dishesMade", .object(made))
                setKey(&d, "stats", .object(st))
            }
        case 7:
            bump(8) { d in
                var st = asObject(getKey(d, "stats")) ?? []
                for k in ["cropsGot", "fishBest", "found"] {
                    if asObject(getKey(st, k)) == nil { setKey(&st, k, .object([])) }
                }
                setKey(&d, "stats", .object(st))
                let L = asObject(getKey(d, "life")) ?? []
                let beachDay: JSONValue = getKey(L, "beachDay")?.str.map { .string($0) } ?? .null
                let mailDay: JSONValue = getKey(L, "mailDay")?.str.map { .string($0) } ?? .null
                let taken = asArray(getKey(L, "beachTaken")) ?? []
                let claimed = asArray(getKey(L, "bookClaimed")) ?? []
                let life: JSONValue = .object([
                    ("beachDay", beachDay),
                    ("beachTaken", .array(taken)),
                    ("catGiftAt", .number(getKey(L, "catGiftAt")?.num ?? 0)),
                    ("catGifts", .number(getKey(L, "catGifts")?.num ?? 0)),
                    ("bookClaimed", .array(claimed)),
                    ("mailDay", mailDay)
                ])
                setKey(&d, "life", life)
            }
        default:
            return nil
        }
    }
    return v == SAVE_VERSION ? .object(d) : nil
}

private func validState(_ s: FarmState) -> Bool {
    s.coins >= Int.min && !s.plots.isEmpty && s.plots.allSatisfy { _ in true }
}

public func stateFromJSON(_ v: JSONValue) -> FarmState? {
    guard let migrated = migrate(v), let o = asObject(migrated) else { return nil }
    guard let coins = o.first(where: { $0.0 == "coins" })?.1.num, coins.isFinite else { return nil }
    guard let plotsJ = asArray(getKey(o, "plots")), !plotsJ.isEmpty else { return nil }
    var plots: [Plot] = []
    for p in plotsJ {
        guard let po = asObject(p), getKey(po, "unlocked")?.bool != nil else { return nil }
        let crop = getKey(po, "crop")?.str
        plots.append(Plot(
            unlocked: getKey(po, "unlocked")?.bool ?? false,
            crop: crop,
            plantedAt: getKey(po, "plantedAt")?.num ?? 0,
            wateredAt: getKey(po, "wateredAt")?.num ?? 0,
            quick: getKey(po, "quick")?.bool ?? false
        ))
    }
    let wall = getKey(o, "lastSeen")?.num ?? 0
    let s = FarmState(v: SAVE_VERSION, coins: Int(coins), plots: plots, wall: wall)
    s.createdAt = getKey(o, "createdAt")?.num ?? wall
    s.skewMs = getKey(o, "skewMs")?.num ?? 0
    s.hero = getKey(o, "hero")?.str
    if let inv = asObject(getKey(o, "inventory")) {
        for (k, val) in inv {
            if let n = intFloor(val), n > 0 { s.inventory[k] = n }
        }
    } else { return nil }
    if let st = asObject(getKey(o, "stats")) {
        func I(_ k: String) -> Int { intFloor(getKey(st, k)) ?? 0 }
        s.stats.planted = I("planted"); s.stats.harvested = I("harvested"); s.stats.coinsEarned = I("coinsEarned")
        s.stats.sold = I("sold"); s.stats.ordersFilled = I("ordersFilled"); s.stats.caught = I("caught")
        s.stats.cooked = I("cooked"); s.stats.decorBought = I("decorBought"); s.stats.projects = I("projects")
        if let m = asObject(getKey(st, "dishesMade")) {
            for (k, val) in m where val.bool == true || (val.num ?? 0) != 0 { s.stats.dishesMade[k] = true }
        }
        if let m = asObject(getKey(st, "cropsGot")) {
            for (k, val) in m { if let n = intFloor(val) { s.stats.cropsGot[k] = n } }
        }
        if let m = asObject(getKey(st, "fishBest")) {
            for (k, val) in m { if let n = val.num { s.stats.fishBest[k] = n } }
        }
        if let m = asObject(getKey(st, "found")) {
            for (k, val) in m { if let n = intFloor(val) { s.stats.found[k] = n } }
        }
    }
    if let tut = asObject(getKey(o, "tutorial")) {
        s.tutorial.planted = getKey(tut, "planted")?.bool ?? false
        s.tutorial.harvested = getKey(tut, "harvested")?.bool ?? false
        s.tutorial.waterHinted = getKey(tut, "waterHinted")?.bool ?? false
        s.tutorial.growHinted = getKey(tut, "growHinted")?.bool ?? false
        s.tutorial.ripeHinted = getKey(tut, "ripeHinted")?.bool ?? false
        s.tutorial.pantryHinted = getKey(tut, "pantryHinted")?.bool ?? false
    }
    if let ord = asObject(getKey(o, "orders")) {
        s.orders.dayKey = getKey(ord, "dayKey")?.str
        s.orders.nextId = intFloor(getKey(ord, "nextId")) ?? 1
        s.orders.deliveredToday = intFloor(getKey(ord, "deliveredToday")) ?? 0
        s.orders.totalDelivered = intFloor(getKey(ord, "totalDelivered")) ?? 0
        s.orders.list = []
        for item in asArray(getKey(ord, "list")) ?? [] {
            guard let oo = asObject(item), let crop = getKey(oo, "cropId")?.str else { continue }
            s.orders.list.append(Order(
                id: intFloor(getKey(oo, "id")) ?? 0,
                cropId: crop,
                qty: intFloor(getKey(oo, "qty")) ?? 1,
                payout: intFloor(getKey(oo, "payout")) ?? 0,
                who: getKey(oo, "who")?.str ?? "",
                note: getKey(oo, "note")?.str ?? "",
                face: getKey(oo, "face")?.str,
                kind: getKey(oo, "kind")?.str ?? "crop"
            ))
        }
    }
    if let dec = asObject(getKey(o, "decor")), let pl = asObject(getKey(dec, "placed")) {
        for (k, val) in pl where val.bool == true { s.decor.placed[k] = true }
    }
    if let L = asObject(getKey(o, "life")) {
        s.life.beachDay = getKey(L, "beachDay")?.str
        s.life.beachTaken = (asArray(getKey(L, "beachTaken")) ?? []).compactMap { intFloor($0) }
        s.life.catGiftAt = getKey(L, "catGiftAt")?.num ?? 0
        s.life.catGifts = intFloor(getKey(L, "catGifts")) ?? 0
        s.life.bookClaimed = (asArray(getKey(L, "bookClaimed")) ?? []).compactMap { intFloor($0) }
        s.life.mailDay = getKey(L, "mailDay")?.str
        if asObject(getKey(L, "friends")) != nil {
            var f: [String: Int] = [:]
            for (k, val) in asObject(getKey(L, "friends")) ?? [] { f[k] = intFloor(val) ?? 0 }
            s.life.friends = f
        } else { s.life.friends = nil }
        if asObject(getKey(L, "projects")) != nil {
            var p: [String: Bool] = [:]
            for (k, val) in asObject(getKey(L, "projects")) ?? [] where val.bool == true { p[k] = true }
            s.life.projects = p
        } else { s.life.projects = nil }
        if asObject(getKey(L, "hearts")) != nil {
            var h: [String: Int] = [:]
            for (k, val) in asObject(getKey(L, "hearts")) ?? [] { h[k] = intFloor(val) ?? 0 }
            s.life.hearts = h
        } else { s.life.hearts = nil }
    }
    s.v = SAVE_VERSION
    s.ent = nil
    return validState(s) ? s : nil
}

private func dictNum(_ m: [String: Int]) -> JSONValue {
    .object(m.keys.sorted().map { ($0, .number(Double(m[$0]!))) })
}
private func dictBool(_ m: [String: Bool]) -> JSONValue {
    .object(m.keys.sorted().filter { m[$0] == true }.map { ($0, .bool(true)) })
}
private func dictDouble(_ m: [String: Double]) -> JSONValue {
    .object(m.keys.sorted().map { ($0, .number(m[$0]!)) })
}

public func stateToJSON(_ s: FarmState) -> JSONValue {
    let plots: [JSONValue] = s.plots.map { p in
        var o: [(String, JSONValue)] = [
            ("unlocked", .bool(p.unlocked)),
            ("crop", p.crop.map { .string($0) } ?? .null),
            ("plantedAt", .number(p.plantedAt)),
            ("wateredAt", .number(p.wateredAt))
        ]
        if p.quick { o.append(("quick", .bool(true))) }
        return .object(o)
    }
    var life: [(String, JSONValue)] = [
        ("beachDay", s.life.beachDay.map { .string($0) } ?? .null),
        ("beachTaken", .array(s.life.beachTaken.map { .number(Double($0)) })),
        ("catGiftAt", .number(s.life.catGiftAt)),
        ("catGifts", .number(Double(s.life.catGifts))),
        ("bookClaimed", .array(s.life.bookClaimed.map { .number(Double($0)) })),
        ("mailDay", s.life.mailDay.map { .string($0) } ?? .null)
    ]
    if let f = s.life.friends { life.append(("friends", dictNum(f))) }
    if let p = s.life.projects { life.append(("projects", dictBool(p))) }
    if let h = s.life.hearts { life.append(("hearts", dictNum(h))) }
    let orders: JSONValue = .object([
        ("dayKey", s.orders.dayKey.map { .string($0) } ?? .null),
        ("list", .array(s.orders.list.map { o in
            var row: [(String, JSONValue)] = [
                ("id", .number(Double(o.id))),
                ("cropId", .string(o.cropId)),
                ("qty", .number(Double(o.qty))),
                ("payout", .number(Double(o.payout))),
                ("who", .string(o.who)),
                ("note", .string(o.note)),
                ("kind", .string(o.kind))
            ]
            if let f = o.face { row.append(("face", .string(f))) }
            return .object(row)
        })),
        ("nextId", .number(Double(s.orders.nextId))),
        ("deliveredToday", .number(Double(s.orders.deliveredToday))),
        ("totalDelivered", .number(Double(s.orders.totalDelivered)))
    ])
    var statsPairs: [(String, JSONValue)] = []
    statsPairs.append(("planted", .number(Double(s.stats.planted))))
    statsPairs.append(("harvested", .number(Double(s.stats.harvested))))
    statsPairs.append(("coinsEarned", .number(Double(s.stats.coinsEarned))))
    statsPairs.append(("sold", .number(Double(s.stats.sold))))
    statsPairs.append(("ordersFilled", .number(Double(s.stats.ordersFilled))))
    statsPairs.append(("caught", .number(Double(s.stats.caught))))
    statsPairs.append(("cooked", .number(Double(s.stats.cooked))))
    statsPairs.append(("decorBought", .number(Double(s.stats.decorBought))))
    statsPairs.append(("projects", .number(Double(s.stats.projects))))
    statsPairs.append(("dishesMade", dictBool(s.stats.dishesMade)))
    statsPairs.append(("cropsGot", dictNum(s.stats.cropsGot)))
    statsPairs.append(("fishBest", dictDouble(s.stats.fishBest)))
    statsPairs.append(("found", dictNum(s.stats.found)))
    let stats: JSONValue = .object(statsPairs)
    return .object([
        ("v", .number(Double(SAVE_VERSION))),
        ("coins", .number(Double(s.coins))),
        ("plots", .array(plots)),
        ("inventory", dictNum(s.inventory)),
        ("stats", stats),
        ("skewMs", .number(s.skewMs)),
        ("lastSeen", .number(s.lastSeen)),
        ("createdAt", .number(s.createdAt)),
        ("tutorial", .object([
            ("planted", .bool(s.tutorial.planted)),
            ("harvested", .bool(s.tutorial.harvested))
        ])),
        ("hero", s.hero.map { .string($0) } ?? .null),
        ("orders", orders),
        ("decor", .object([("placed", dictBool(s.decor.placed))])),
        ("life", .object(life))
    ])
}

public final class SaveManager {
    public let storage: KeyValueStore
    public var wall: () -> Double
    public private(set) var seq = 0
    public private(set) var slot = 0
    public var lastWrite: Double = 0
    public var dirty = false
    public init(_ storage: KeyValueStore, _ wall: @escaping () -> Double) {
        self.storage = storage
        self.wall = wall
    }
    private func key(_ i: Int) -> String { C().save.key + ".slot" + String(i) }
    private func read(_ i: Int) -> (seq: Int, data: JSONValue)? {
        guard let raw = storage.get(key(i)), let o = jsParse(raw), let obj = asObject(o) else { return nil }
        guard let data = getKey(obj, "data"), let sum = getKey(obj, "sum")?.str, let seq = intFloor(getKey(obj, "seq")) else { return nil }
        if jsFNV(jsStringify(data)) != sum { return nil }
        return (seq, data)
    }
    public func load() -> FarmState? {
        let cands = [0, 1].compactMap { i -> (Int, Int, JSONValue)? in
            guard let r = read(i) else { return nil }
            return (i, r.seq, r.data)
        }.sorted { $0.1 > $1.1 }
        for (i, seq, data) in cands {
            if let s = stateFromJSON(data) {
                self.seq = seq
                self.slot = i ^ 1
                return s
            }
        }
        return nil
    }
    @discardableResult
    public func save(_ state: FarmState) -> Bool {
        let data = stateToJSON(state)
        seq += 1
        let payload = jsStringify(.object([
            ("seq", .number(Double(seq))),
            ("sum", .string(jsFNV(jsStringify(data)))),
            ("data", data)
        ]))
        storage.set(key(slot), payload)
        slot ^= 1
        lastWrite = wall()
        dirty = false
        return true
    }
    public func request(_ state: FarmState) {
        dirty = true
        if wall() - lastWrite >= C().save.throttleMs { save(state) }
    }
    public func tick(_ state: FarmState) {
        if dirty && wall() - lastWrite >= C().save.throttleMs { save(state) }
    }
    public func reset() {
        storage.remove(key(0)); storage.remove(key(1)); seq = 0; slot = 0
    }
}

public final class Settings {
    public var sound = true
    public var haptics = true
    public var debug = false
    public var closeUp = true
    public var volume = 0.8
    public var ambient = true
    private let storage: KeyValueStore
    private var key: String { C().save.key + ".settings" }
    public init(_ storage: KeyValueStore) {
        self.storage = storage
        if let raw = storage.get(key), let o = jsParse(raw), let obj = asObject(o) {
            if let b = getKey(obj, "sound")?.bool { sound = b }
            if let b = getKey(obj, "haptics")?.bool { haptics = b }
            if let b = getKey(obj, "debug")?.bool { debug = b }
            if let b = getKey(obj, "closeUp")?.bool { closeUp = b }
            if let n = getKey(obj, "volume")?.num { volume = n }
            if let b = getKey(obj, "ambient")?.bool { ambient = b }
        }
    }
    public func set(_ k: String, _ val: Any) {
        switch k {
        case "sound": if let b = val as? Bool { sound = b }
        case "haptics": if let b = val as? Bool { haptics = b }
        case "debug": if let b = val as? Bool { debug = b }
        case "closeUp": if let b = val as? Bool { closeUp = b }
        case "ambient": if let b = val as? Bool { ambient = b }
        case "volume":
            if let d = val as? Double { volume = d }
            else if let d = val as? Float { volume = Double(d) }
            else if let d = val as? Int { volume = Double(d) }
        default: break
        }
        let json = jsStringify(.object([
            ("sound", .bool(sound)),
            ("haptics", .bool(haptics)),
            ("debug", .bool(debug)),
            ("closeUp", .bool(closeUp)),
            ("volume", .number(volume)),
            ("ambient", .bool(ambient))
        ]))
        storage.set(key, json)
    }
    public var v: Settings { self }
}
