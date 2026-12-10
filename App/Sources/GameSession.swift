import Foundation
import UIKit
import QinghaiCore

final class LifeRNG {
    var r = 0.31
    func next() -> Double {
        r = (r * 9301 + 49297).truncatingRemainder(dividingBy: 233280) / 233280
        return r
    }
}

final class DiskStore: KeyValueStore {
    let dir: URL
    init() {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Qinghai", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        dir = base
    }
    private func url(_ key: String) -> URL {
        dir.appendingPathComponent(key.replacingOccurrences(of: ".", with: "_"))
    }
    func get(_ key: String) -> String? { try? String(contentsOf: url(key), encoding: .utf8) }
    func set(_ key: String, _ value: String) {
        try? value.write(to: url(key), atomically: true, encoding: .utf8)
    }
    func remove(_ key: String) { try? FileManager.default.removeItem(at: url(key)) }
}

enum SheetKind: Identifiable, Equatable {
    case seeds(Int), pantry, orders, shop, paywall, book, settings, cook, unlock
    var id: String {
        switch self {
        case .seeds(let i): return "seeds\(i)"
        case .pantry: return "pantry"
        case .orders: return "orders"
        case .shop: return "shop"
        case .paywall: return "paywall"
        case .book: return "book"
        case .settings: return "settings"
        case .cook: return "cook"
        case .unlock: return "unlock"
        }
    }
}

final class GameSession: ObservableObject {
    let store = DiskStore()
    lazy var saves = SaveManager(store, { Date().timeIntervalSince1970 * 1000 })
    lazy var settings = Settings(store)
    let audio = AudioBox()
    let shop = StoreService()

    @Published var state: FarmState
    @Published var sheet: SheetKind?
    @Published var toast: String?
    @Published var revision = 0
    @Published var hudAlpha = 1.0
    @Published var boardAlpha = 1.0
    @Published var showSelect = false
    @Published var mode = "yard" // yard | pier | kitchen
    @Published var cook = CookSession()
    @Published var fish = FishSession()
    @Published var catchName: String?
    @Published var priceText = "¥18"

    var layout: YardLayout?
    var camY: Double = 0
    var hero = HeroCtl()
    var cine = Cine()
    var rain = RainSim(56)
    var snow = SnowSim(40)
    let lifeRNG = LifeRNG()
    lazy var gusts: Gusts = {
        let rng = lifeRNG
        return Gusts({ rng.next() })
    }()
    lazy var flyers: Flyers = {
        let rng = lifeRNG
        return Flyers({ rng.next() })
    }()
    var bird: Bird?
    var dayKeyOverride: String?
    var hourOverride: Double?
    var weatherOverride: String?
    var heroAct: (kind: String, t: Double, dur: Double, plot: Int)?
    var banner: (text: String, x: Double, y: Double, life: Double)?
    var reduceMotion = UIAccessibility.isReduceMotionEnabled
    var demo = false
    var tour = false
    private var tourT = 0.0
    private var shot: String?
    private var booted = false
    private var lastWall = Date().timeIntervalSince1970 * 1000
    private var toastT = 0.0
    var fullGranted = false

    init() {
        let wall = Date().timeIntervalSince1970 * 1000
        state = newState(wall)
        let args = ProcessInfo.processInfo.arguments
        demo = args.contains("-demo")
        tour = args.contains("-tour")
        if let i = args.firstIndex(of: "-shot"), i + 1 < args.count { shot = args[i + 1] }
        if let i = args.firstIndex(of: "-hour"), i + 1 < args.count { hourOverride = Double(args[i + 1]) }
        if let i = args.firstIndex(of: "-weather"), i + 1 < args.count { weatherOverride = args[i + 1] }
        if args.contains("-full") { fullGranted = true }
    }

    func bootstrap(width: CGFloat, height: CGFloat, safeTop: CGFloat, safeBottom: CGFloat) {
        layout = computeYardLayout(viewW: width, viewH: height, safeTop: safeTop, safeBottom: safeBottom)
        if !booted, let layout {
            camY = layout.camDefault
            let b = layout.board
            let rng = lifeRNG
            bird = Bird([
                Pt(b.minX - 86, b.midY + 10),
                Pt(b.maxX + 70, b.minY + 24)
            ], { rng.next() })
        }
        guard !booted else { return }
        booted = true
        let wall = Date().timeIntervalSince1970 * 1000
        if demo {
            state = newState(wall)
            state.hero = "girl"
            showSelect = false
        } else if let loaded = saves.load() {
            state = loaded
            let back = resume(state, wall)
            if back.awayMs > 30_000 && !back.ripened.isEmpty {
                toast = trf("欢迎回来！有 %ld 株作物等你收获", back.ripened.count)
            }
            showSelect = state.hero == nil
        } else {
            state = newState(wall)
            showSelect = true
        }
        if fullGranted { state.ent = Entitlement(full: true) }
        if let shot { applyShot(shot) }
        if tour { prepareTour() }
        audio.volume = settings.volume
        audio.soundOn = settings.sound
        refreshBoardFade()
        bump()
    }

    func wallNow() -> Double { Date().timeIntervalSince1970 * 1000 }
    func now() -> Double { gameNow(state, wallNow()) }
    var hour: Double {
        if let hourOverride { return hourOverride }
        let cal = Calendar.current
        return Double(cal.component(.hour, from: Date())) + Double(cal.component(.minute, from: Date())) / 60
    }
    var day: DayLight { dayLight(hour) }
    var festivalActive: Bool { festivalOn(state, dayKeyOverride ?? dayKeyOf(wallNow())) }
    var weatherKind: String {
        if let weatherOverride { return weatherOverride }
        return pickWeather(dayKeyOf(wallNow()))
    }
    var growthMul: Double { weatherInfo(weatherKind).growthMul }
    var ownedFull: Bool { fullGranted || shop.purchased || hasFull(state) }

    func syncEntitlement() {
        state.ent = ownedFull ? Entitlement(full: true) : Entitlement(full: false)
    }

    func choose(_ id: String) {
        _ = setHero(state, id)
        showSelect = false
        audio.startIfNeeded()
        Haptics.play("select", enabled: settings.haptics)
        toast = "先点一块空地，种点什么吧"
        saves.save(state)
        bump()
    }

    func saveNow() { saves.save(state) }

    func tick(_ dt: Double) {
        reduceMotion = UIAccessibility.isReduceMotionEnabled
        syncEntitlement()
        let motion = reduceMotion ? 0.3 : 1.0
        guard let layout else { return }
        let envHome = { [self] in
            Stand(x: layout.hero.x, y: layout.hero.y + self.camY, home: true)
        }
        let route: (Stand, Stand) -> [Pt] = { a, b in
            routeAlongRidges(RidgeField { c, y in layout.ridgeX(c, y) }, a, b)
        }
        // The close-up screenshot has to still be zoomed in after the capture delay.
        // Letting the cine timer and the walk home run would end the push-in first.
        if shot != "closeup" {
            hero.update(dt, home: envHome, route: route, idleSec: WALK.idleSec)
            if var act = heroAct {
                act.t += dt
                heroAct = act.t > act.dur + 0.4 ? nil : act
            }
            cine.update(dt)
        }
        let wx = weatherKind
        let particles = reduceMotion ? 0.4 : 1.0
        rain.n = Int(56 * particles)
        snow.n = Int(40 * particles)
        rain.update(dt, layout.W, layout.H, wx == "rain" && mode == "yard")
        snow.update(dt, layout.W, layout.H, wx == "snow" && mode == "yard")
        gusts.update(dt, layout.W)
        let night = day.night > 0.55
        var spots: [Spot] = []
        var avoid: [Avoid] = []
        for (i, g) in layout.plots.enumerated() where i < state.plots.count {
            if state.plots[i].crop != nil {
                spots.append(Spot(x: g.x, y: g.y - 36))
            } else if !state.plots[i].unlocked {
                spots.append(Spot(x: g.x, y: g.y - 10))
            } else {
                avoid.append(Avoid(x: g.x, y: g.y, r: 70))
            }
        }
        if spots.isEmpty { spots.append(Spot(x: layout.hero.x + 80, y: layout.fieldBot * 0.2)) }
        if wx == "clear" || night {
            flyers.update(dt, night: night, box: FlyBox(x0: 40, x1: layout.W - 40, y0: 80, y1: layout.fieldBot), spots: spots, avoid: avoid)
        }
        let hc = heroCanvas()
        let moving = hero.moving
        bird?.update(dt, hero: (x: Double(hc.x), y: Double(hc.y), moving: moving && mode == "yard"))
        if wx == "rain" || wx == "snow" { soak(now()) }
        hudAlpha = (cine.kind == "full" && cine.p > 0.4) ? 0 : 1
        if shot != "closeup", let b = banner {
            banner?.life -= dt
            if b.life <= 0 { banner = nil }
        }
        if toast != nil {
            toastT += dt
            if toastT > 3.2 { toast = nil; toastT = 0 }
        }
        audio.volume = settings.volume
        audio.soundOn = settings.sound
        audio.mix(nightK: day.night, weather: wx)
        if shot != "cook", cook.active { cook.update(dt) }
        if tour { advanceTour(dt) }
        refreshBoardFade()
        if Int(tourT * 8) != Int((tourT - dt) * 8) { revision += 1 }
    }

    private func soak(_ now: Double) {
        for i in thirstyPlots(state, now) {
            _ = water(state, i, now)
        }
    }

    func refreshBoardFade() {
        guard let layout else { boardAlpha = 1; return }
        let heroBox = heroCanvasBox()
        let slate = layout.board.insetBy(dx: -8, dy: -8)
        let hit = heroBox.intersects(slate)
        var a = hit ? 0.28 : 1.0
        if cine.kind == "full" { a *= max(0, 1 - cine.p * 2.2) }
        boardAlpha = a
    }

    func heroCanvas() -> CGPoint {
        guard let layout else { return .zero }
        if mode == "pier" { return layout.pier }
        if let pos = hero.pos { return CGPoint(x: pos.x, y: pos.y - camY) }
        return layout.hero
    }

    func heroCanvasBox() -> CGRect {
        let p = heroCanvas()
        let s = C().chars.heroScale
        let h = 360.0 * s
        let w = 140.0 * s
        return CGRect(x: p.x - w * 0.45, y: p.y - h, width: w, height: h)
    }

    func standOf(_ i: Int) -> Stand {
        guard let layout, i < layout.plots.count else { return Stand(x: 0, y: 0) }
        let P = layout.plots[i]
        let x = P.x - (P.col == 0 ? 40 : 52)
        let y = P.y + C().plots.cropBaseDy + 36
        let viaY = layout.ridgeY(P.row, x)
        return Stand(x: x, y: y, via: Pt(x, viaY), col: P.col, row: P.row)
    }

    func tapPlot(_ i: Int) {
        audio.startIfNeeded()
        guard i >= 0, i < state.plots.count else { return }
        let n = now()
        let st = plotStatus(state, i, n, growthMul: growthMul)
        Haptics.play("tap", enabled: settings.haptics)
        switch st.kind {
        case "empty":
            sheet = .seeds(i)
        case "thirsty":
            guard water(state, i, n).ok else { return }
            pushWork(i, "water", 1.1)
            audio.play("water")
            Haptics.play("water", enabled: settings.haptics)
            saves.request(state)
        case "ripe":
            let res = harvest(state, i, n)
            guard res.ok else { return }
            let ctx = CineContext(enabled: settings.closeUp, motion: reduceMotion ? 0.3 : 1, firstOfCrop: true,
                                  sinceLastHarvest: 99, busy: hero.queue.count > 0, active: cine.active)
            let kind = chooseCine(ctx)
            if kind != "none" { cine.start(kind, i) }
            pushWork(i, "harvest", 1.3)
            banner = ("\(tr(CROP_BY_ID(res.cropId!)?.name ?? "")) +\(res.items ?? 0)", layout?.plots[i].x ?? 0, (layout?.plots[i].y ?? 0) - camY - 80, 2.2)
            audio.play("harvest")
            audio.play("chime")
            Haptics.play("pop", enabled: settings.haptics)
            toast = nil
            saves.request(state)
        case "locked":
            sheet = .unlock
            unlockTarget = i
        default: break
        }
        bump()
    }

    var unlockTarget = 0

    func plantCrop(_ i: Int, _ id: String) {
        let res = plant(state, i, id, now())
        if !res.ok {
            if res.reason == "gated" { sheet = .paywall }
            else if res.reason == "coins" { toast = "金币不够买种子"; Haptics.play("error", enabled: settings.haptics) }
            bump(); return
        }
        sheet = nil
        pushWork(i, "sow", 1.4)
        audio.play("dig")
        Haptics.play("dig", enabled: settings.haptics)
        saves.request(state)
        bump()
    }

    func confirmUnlock() {
        let row = nextUnlockRow(state)
        guard let i = row.first else { return }
        let res = unlockPlot(state, i)
        if res.reason == "gated" { sheet = .paywall; bump(); return }
        if res.reason == "coins" { toast = "还差一些金币"; Haptics.play("error", enabled: settings.haptics); bump(); return }
        if res.ok {
            sheet = nil
            audio.play("coin")
            Haptics.play("unlock", enabled: settings.haptics)
            toast = "新的田地翻好了"
            saves.save(state)
        }
        bump()
    }

    private func pushWork(_ i: Int, _ kind: String, _ dur: Double) {
        let stand = standOf(i)
        hero.push(HeroTask(plot: i, kind: kind, stand: stand, dur: dur, run: { [weak self] in
            self?.heroAct = (kind, 0, dur, i)
        }))
    }

    func open(_ s: SheetKind) {
        audio.startIfNeeded()
        if s == .cook && cook.active {
            mode = "kitchen"
            sheet = nil
            toast = nil
            bump()
            return
        }
        sheet = s
        toast = nil
        Haptics.play("open", enabled: settings.haptics)
        bump()
    }

    func closeSheet() {
        if sheet == .cook { mode = "yard" }
        sheet = nil
        bump()
    }

    func sellItem(_ id: String, _ all: Bool) {
        let res = sell(state, id, all ? "all" : 1)
        if res.ok {
            audio.play("coin")
            Haptics.play("coin", enabled: settings.haptics)
            saves.request(state)
        }
        bump()
    }

    func deliver(_ id: Int) {
        let res = deliverOrder(state, id)
        if res.ok {
            audio.play("sell")
            Haptics.play("success", enabled: settings.haptics)
            toast = "谢谢！"
            if let line = res.friend?.line { toast = line }
            saves.save(state)
        } else if res.reason == "stock" {
            toast = "仓库里还不够"
            Haptics.play("error", enabled: settings.haptics)
        }
        bump()
    }

    func buyDecorItem(_ id: String) {
        let month = Calendar.current.component(.month, from: Date()) - 1
        let res = buyDecor(state, id, month: month)
        if res.reason == "full" { sheet = .paywall }
        else if res.ok {
            audio.play("plate")
            Haptics.play("decorPlace", enabled: settings.haptics)
            toast = "摆好了。买下的摆件会一直留在院子里"
            saves.save(state)
        } else if res.reason == "coins" { toast = "金币不够" }
        bump()
    }

    func fund(_ id: String) {
        let res = fundProject(state, id)
        if res.reason == "full" { sheet = .paywall }
        else if res.ok {
            toast = res.project?.thanks
            Haptics.play("unlock", enabled: settings.haptics)
            saves.save(state)
        } else if res.reason == "coins" { toast = "还要再攒一攒" }
        bump()
    }

    func goPier() {
        mode = "pier"
        sheet = nil
        fish = FishSession()
        catchName = nil
        audio.startIfNeeded()
        bump()
    }
    func leavePier() { mode = "yard"; catchName = nil; bump() }

    func castLine() {
        let ctx = FishContext(night: day.night > 0.55, full: ownedFull, lighthouse: projectDone(state, "lighthouse") && day.night > 0.55)
        if fish.canCast {
            _ = fish.cast({ Double.random(in: 0..<1) }, weatherKind, ctx)
            audio.play("cast")
            Haptics.play("cast", enabled: settings.haptics)
        } else if fish.canReel {
            let res = fish.reel()
            if res.ok, let id = res.fishId {
                _ = addFish(state, id, 1)
                let cm = rollSize(id)
                _ = recordSize(state, id, cm)
                catchName = "\(tr(FISH_BY_ID(id)?.name ?? ""))  \(String(format: "%.1f", cm)) cm"
                audio.play("harvest")
                Haptics.play("fishCatch", enabled: settings.haptics)
                let kind = chooseCine(CineContext(enabled: settings.closeUp, motion: reduceMotion ? 0.3 : 1, firstOfCrop: true, sinceLastHarvest: 99, busy: false, active: false))
                if kind != "none" { cine.start(kind, -1) }
                saves.save(state)
            } else {
                audio.play("error")
                Haptics.play("fishMiss", enabled: settings.haptics)
            }
        }
        bump()
    }

    func cookAdvance() {
        if !cook.active {
            bump(); return
        }
        let res = cook.advance(reduceMotion ? 0.3 : 1)
        if res.finished == true, let id = cook.recipeId {
            _ = addDish(state, id)
            audio.play("plate")
            Haptics.play("cookDone", enabled: settings.haptics)
            toast = trf("%@ 出锅啦", tr(DISH_BY_ID(id)?.name ?? ""))
            cook = CookSession()
            saves.save(state)
        } else if res.ok {
            audio.play(cook.step == 1 ? "stir" : "chop")
            Haptics.play("chop", enabled: settings.haptics)
        }
        bump()
    }

    func startCook(_ id: String) {
        let spent = spendIngredients(state, id)
        if spent.reason == "full" || spent.reason == "learn" {
            if spent.reason == "full" { sheet = .paywall }
            else { toast = "这道家传菜还没学会" }
            bump(); return
        }
        if !spent.ok { toast = "食材不够"; bump(); return }
        cook = CookSession()
        _ = cook.start(id, reduceMotion ? 0.3 : 1)
        mode = "kitchen"
        sheet = nil
        audio.play("chop")
        bump()
    }

    func setPurchased() {
        fullGranted = true
        state.ent = Entitlement(full: true)
        Haptics.play("purchase", enabled: settings.haptics)
        bump()
    }

    private func bump() { revision += 1 }

    // MARK: demo shots & tour

    private func applyShot(_ name: String) {
        hourOverride = hourOverride ?? 11
        weatherOverride = weatherOverride ?? "clear"
        state.hero = "girl"
        state.coins = 860
        state.inventory = ["tomato": 3, "carrot": 2, "sardine": 2]
        dressField()
        state.orders.list = [
            Order(id: 1, cropId: "tomato", qty: 3, payout: 60, who: "邻居奶奶", note: "给孙子做汤", face: "granny", kind: "crop"),
            Order(id: 2, cropId: "carrot", qty: 2, payout: 40, who: "花店妹妹", note: "招待来看花的客人", face: "florist", kind: "crop"),
            Order(id: 3, cropId: "cabbage", qty: 2, payout: 80, who: "阿福", note: "小饭馆要用", face: "cafe", kind: "crop")
        ]
        state.orders.nextId = 4
        state.decor.placed["lantern"] = true
        state.decor.placed["flower_pot"] = true
        state.decor.placed["well_flowers"] = true
        switch name {
        case "night":
            hourOverride = 22
            weatherOverride = "clear"
            state.ent = Entitlement(full: true)
            fullGranted = true
            state.life.projects = state.life.projects ?? [:]
            state.life.projects?["festival"] = true
            state.life.projects?["lighthouse"] = true
            dayKeyOverride = "2026-12-12"
        case "rain":
            hourOverride = 15
            weatherOverride = "rain"
        case "snow":
            hourOverride = 11
            weatherOverride = "snow"
        case "closeup":
            hourOverride = 16.4
            weatherOverride = "clear"
            if let i = state.plots.firstIndex(where: { $0.crop != nil }) {
                state.plots[i].wateredAt = now() - 1_000_000
                let st = standOf(i)
                hero.pos = Pt(st.x, st.y)
                hero.state = "work"
                camY = st.y - (layout?.H ?? 800) * 0.48
                cine.start("full", i)
                cine.update(2)
                banner = ("\(tr("番茄")) +3", layout?.plots[i].x ?? 200, (layout?.plots[i].y ?? 400) - camY - 70, 99)
            }
        case "fishing":
            mode = "pier"
            hourOverride = 11
            fish.phase = "ready"
            fish.t = 0
        case "pier-night":
            mode = "pier"
            hourOverride = 22
            weatherOverride = "clear"
            state.ent = Entitlement(full: true)
            fullGranted = true
            state.life.projects = state.life.projects ?? [:]
            state.life.projects?["lighthouse"] = true
            fish.phase = "bite"
            fish.t = 0.4
            fish.biteAt = 1
            fish.fishId = "moonfish"
        case "cook":
            mode = "kitchen"
            sheet = nil
            _ = cook.start("tomato_stir", 1)
            cook.update(30)
            _ = cook.advance(1)
            cook.update(30)
            _ = cook.advance(1)
            cook.t = cook.dur * 0.78
        case "paywall":
            sheet = .paywall
            state.ent = Entitlement(full: false)
            fullGranted = false
        case "orders":
            sheet = .orders
        case "shop":
            sheet = .shop
        case "pantry":
            sheet = .pantry
        case "book":
            sheet = .book
        case "settings":
            sheet = .settings
        case "seeds":
            sheet = .seeds(8)
        case "recipes":
            sheet = .cook
        case "unlock":
            sheet = .unlock
        default:
            break
        }
        showSelect = name == "select"
    }

    private func dressField() {
        let n = now()
        let pairs: [(Int, String, Double)] = [
            (3, "tomato", n - 70_000),
            (4, "carrot", n - 1_000_000),
            (5, "strawberry", 0),
            (6, "cabbage", n - 160_000),
            (7, "eggplant", n - 40_000)
        ]
        for (i, id, watered) in pairs where i < state.plots.count && state.plots[i].unlocked {
            state.plots[i].crop = id
            state.plots[i].plantedAt = n - 2000
            state.plots[i].wateredAt = watered
        }
    }

    private func prepareTour() {
        hourOverride = 11
        weatherOverride = "clear"
        state.coins = 400
        _ = refreshOrders(state, wallNow(), force: true, rand: {
            var r = 0.2
            r = (r * 9301 + 49297).truncatingRemainder(dividingBy: 233280) / 233280
            return r
        })
        toast = "先点一块空地，种点什么吧"
    }

    private var tourMark = -1
    private func advanceTour(_ dt: Double) {
        tourT += dt
        let t = tourT
        func once(_ at: Double, _ id: Int, _ body: () -> Void) {
            if t >= at && tourMark < id { tourMark = id; body() }
        }
        let i = C().plots.initialUnlocked[0]
        once(1.2, 1) { self.toast = "先点一块空地，种点什么吧" }
        once(3.0, 2) { self.plantCrop(i, "tomato"); self.toast = nil }
        once(5.2, 3) {
            _ = water(self.state, i, self.now())
            self.pushWork(i, "water", 1.0)
            self.audio.play("water")
        }
        once(7.4, 4) {
            self.state.plots[i].wateredAt = self.now() - plotGrowMs(self.state.plots[i]) - 10
            self.audio.play("ripe")
        }
        once(8.2, 5) { self.tapPlot(i) }
        once(13.5, 6) {
            self.cine.finish()
            self.sheet = .orders
            self.toast = nil
        }
        once(16.5, 7) {
            if let id = self.state.orders.list.first?.id { self.deliver(id) }
        }
        once(18.5, 8) {
            self.sheet = nil
            self.goPier()
            self.fish = FishSession()
            _ = self.fish.cast({ 0.4 }, "clear", FishContext(night: false, full: false))
        }
        once(20.2, 9) {
            self.fish.phase = "bite"
            self.fish.t = 0.1
            self.audio.play("bite")
        }
        once(21.0, 10) { self.castLine() }
        once(24.5, 11) {
            self.cine.finish()
            self.leavePier()
            self.mode = "kitchen"
            self.state.inventory["tomato"] = 4
            self.startCook("tomato_stir")
        }
        once(26.2, 12) { self.cook.update(1); self.cookAdvance() }
        once(27.6, 13) { self.cook.update(1); self.cookAdvance() }
        once(29.0, 14) { self.cook.update(1); self.cookAdvance() }
        once(31.5, 15) {
            self.mode = "yard"
            self.sheet = .shop
        }
        once(35.5, 16) { self.sheet = .paywall }
        once(40.5, 17) {
            self.sheet = nil
            self.hourOverride = 22
            self.weatherOverride = "clear"
            self.state.decor.placed["lantern"] = true
            self.toast = "天色暗下来了"
        }
        once(46.0, 18) {
            self.weatherOverride = "rain"
            self.hourOverride = 16
            self.toast = "下雨了"
        }
        once(52.0, 19) {
            self.weatherOverride = "snow"
            self.hourOverride = 11
            self.toast = "下雪了"
            self.mode = "yard"
        }
        once(58.0, 20) {
            self.goPier()
            self.state.life.projects = self.state.life.projects ?? [:]
            self.state.life.projects?["lighthouse"] = true
            self.hourOverride = 22
            self.weatherOverride = "clear"
        }
        once(64.0, 21) {
            self.leavePier()
            self.weatherOverride = "rain"
            self.hourOverride = 15
        }
    }
}
