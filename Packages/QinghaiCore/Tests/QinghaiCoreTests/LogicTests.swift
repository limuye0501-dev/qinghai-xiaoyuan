import XCTest
@testable import QinghaiCore

final class LogicTests: XCTestCase {
    var wall = 1_700_000_000_000.0
    var HOME: Int { C().plots.initialUnlocked[0] }
    var GATED: Int { C().iap.gatedPlots[0] }
    var BUY: Int { C().plots.unlockOrder[0] }

    func lcg(_ start: Double) -> () -> Double {
        var r = start
        return { r = (r * 9301 + 49297).truncatingRemainder(dividingBy: 233280) / 233280; return r }
    }

    func testGoldenHashes() {
        XCTAssertEqual(jsFNV("hello"), "4f9f2cab")
        XCTAssertEqual(jsFNV(""), "811c9dc5")
        XCTAssertEqual(dayHash("2026-01-01"), 0.19014818081632257, accuracy: 1e-12)
        XCTAssertEqual(dayHash("2026-12-08"), 0.8401071839034557, accuracy: 1e-12)
    }

    func testPlantWaterHarvest() {
        let s = newState(wall); s.ent = Entitlement(full: false)
        let now = gameNow(s, wall)
        s.stats.planted = 1
        XCTAssertEqual(plotStatus(s, HOME, now).kind, "empty")
        XCTAssertTrue(plant(s, HOME, "tomato", now).ok)
        XCTAssertEqual(s.coins, 250 - 14)
        XCTAssertEqual(plotStatus(s, HOME, now).kind, "thirsty")
        XCTAssertEqual(plotStatus(s, HOME, now + 1e9).kind, "thirsty")
        XCTAssertTrue(water(s, HOME, now).ok)
        XCTAssertFalse(water(s, HOME, now).ok)
        XCTAssertEqual(plotStatus(s, HOME, now + 60e3).kind, "growing")
        XCTAssertFalse(harvest(s, HOME, now + 60e3).ok)
        XCTAssertEqual(plotStatus(s, HOME, now + 180e3).kind, "ripe")
        let h = harvest(s, HOME, now + 180e3)
        XCTAssertNil(h.coins)
        XCTAssertEqual(h.items, 3)
        XCTAssertEqual(s.inventory["tomato"], 3)
        XCTAssertEqual(s.coins, 250 - 14)
        XCTAssertNil(s.plots[HOME].crop)
    }

    func testFirstCropQuick() {
        let s = newState(wall); s.ent = Entitlement(full: false)
        let now = gameNow(s, wall)
        let Q = C().growth.firstSec * 1000
        _ = plant(s, HOME, "tomato", now); _ = water(s, HOME, now)
        XCTAssertTrue(s.plots[HOME].quick)
        XCTAssertEqual(plotStatus(s, HOME, now + Q - 1000).kind, "growing")
        XCTAssertEqual(plotStatus(s, HOME, now + Q).kind, "ripe")
        _ = harvest(s, HOME, now + Q)
        XCTAssertFalse(s.plots[HOME].quick)
        _ = plant(s, HOME, "tomato", now + Q); _ = water(s, HOME, now + Q)
        XCTAssertFalse(s.plots[HOME].quick)
        XCTAssertEqual(plotStatus(s, HOME, now + 2 * Q).kind, "growing")
    }

    func testSell() {
        let s = newState(wall); s.ent = Entitlement(full: false)
        s.inventory = ["tomato": 3, "carrot": 2]
        XCTAssertEqual(sell(s, "tomato", 1).coins, 15)
        XCTAssertEqual(s.inventory["tomato"], 2)
        XCTAssertEqual(s.coins, 250 + 15)
        let r = sell(s, "tomato", "all")
        XCTAssertEqual(r.qty, 2)
        XCTAssertEqual(r.coins, 30)
        XCTAssertNil(s.inventory["tomato"])
        XCTAssertEqual(sell(s, "tomato", 1).reason, "empty")
        XCTAssertEqual(sell(s, "nope", 1).reason, "invalid")
        XCTAssertEqual(sell(s, "carrot", 99).qty, 2)
        XCTAssertEqual(s.coins, 250 + 15 + 30 + 28)
        XCTAssertEqual(s.stats.sold, 5)
    }

    func testGatingAndUnlock() {
        let s = newState(wall); s.ent = Entitlement(full: false)
        let now = gameNow(s, wall)
        XCTAssertEqual(plant(s, HOME, "corn", now).reason, "gated")
        XCTAssertEqual(unlockPlot(s, GATED).reason, "gated")
        XCTAssertEqual(nextUnlockCost(s), 60 + 90 + 140)
        s.coins = 9999
        let rb = unlockPlot(s, BUY)
        XCTAssertTrue(rb.ok)
        XCTAssertEqual(rb.plots, [0, 1, 2])
        XCTAssertTrue([0, 1, 2].allSatisfy { s.plots[$0].unlocked })
        XCTAssertEqual(nextUnlockCost(s), 200 + 300 + 460)
        s.ent = Entitlement(full: true)
        XCTAssertTrue(plant(s, HOME, "corn", now).ok)
        s.coins = 9999
        XCTAssertEqual(unlockPlot(s, 13).reason, "order")
        for i in C().plots.unlockOrder {
            if s.plots[i].unlocked { continue }
            XCTAssertTrue(nextUnlockRow(s).contains(i))
            s.coins = 99999
            let rr = unlockPlot(s, i)
            XCTAssertTrue(rr.ok)
            XCTAssertEqual(Set(rr.plots!.map(rowOfPlot)).count, 1)
        }
        XCTAssertTrue(s.plots[GATED].unlocked)
        XCTAssertEqual(nextUnlockPlot(s), -1)
        XCTAssertEqual(s.plots.filter { $0.unlocked }.count, s.plots.count)
    }

    func testOfflineAndRollback() {
        let s = newState(wall); s.ent = Entitlement(full: false)
        let now = gameNow(s, wall)
        _ = plant(s, HOME, "carrot", now); _ = water(s, HOME, now)
        wall += 5 * 60e3
        let r = resume(s, wall)
        XCTAssertEqual(r.ripened, ["carrot"])
        XCTAssertEqual(plotStatus(s, HOME, gameNow(s, wall)).kind, "ripe")
        let before = gameNow(s, wall)
        wall -= 3600e3
        touch(s, wall)
        XCTAssertGreaterThanOrEqual(gameNow(s, wall), before)
        wall += 3600e3 + 30 * 3600e3
        let r2 = resume(s, wall)
        XCTAssertGreaterThan(r2.awayMs, C().growth.offlineMaxMs)
    }

    func testSaveRoundTripAndMigration() {
        let st = MemoryStore()
        let sm = SaveManager(st, { self.wall })
        let s = newState(wall); s.ent = Entitlement(full: true); s.hero = "girl"
        sm.save(s); s.coins = 111; sm.save(s); s.coins = 222; sm.save(s)
        let d = SaveManager(st, { self.wall }).load()
        XCTAssertEqual(d?.coins, 222)
        XCTAssertEqual(d?.hero, "girl")
        XCTAssertNil(d?.ent)
        let slots = [0, 1].compactMap { i -> (Int, Int)? in
            guard let raw = st.get("seaside.slot\(i)"), let o = jsParse(raw), let seq = o.key("seq")?.int else { return nil }
            return (i, seq)
        }
        let newest = slots.max { $0.1 < $1.1 }!
        st.m["seaside.slot\(newest.0)"] = "{\"seq\":99,\"sum\":\"x\",\"data\":{"
        XCTAssertEqual(SaveManager(st, { self.wall }).load()?.coins, 111)
        st.m["seaside.slot0"] = "garbage"
        st.m["seaside.slot1"] = "garbage"
        XCTAssertNil(SaveManager(st, { self.wall }).load())

        let v0 = stateFromJSON(J(("coins", JN(5)), ("plots", JA(.object([("unlocked", .bool(true)), ("crop", .null)])))))
        XCTAssertEqual(v0?.v, SAVE_VERSION)
        XCTAssertEqual(v0?.inventory, [:])

        let v1 = stateFromJSON(J(
            ("v", JN(1)), ("coins", JN(321)),
            ("plots", JA(.object([("unlocked", .bool(true)), ("crop", JS("tomato")), ("plantedAt", JN(1)), ("wateredAt", JN(2))]))),
            ("inventory", .object([("tomato", JN(7)), ("carrot", JN(-2)), ("ghost", JN(5)), ("corn", JN(2.9)), ("pumpkin", JS("x"))])),
            ("stats", .object([("planted", JN(4)), ("harvested", JN(3)), ("coinsEarned", JN(99))])),
            ("hero", JS("boy")),
            ("tutorial", .object([("planted", .bool(true)), ("harvested", .bool(true))])),
            ("skewMs", JN(0)), ("lastSeen", JN(1)), ("createdAt", JN(1))
        ))
        XCTAssertEqual(v1?.v, SAVE_VERSION)
        XCTAssertEqual(v1?.coins, 321)
        XCTAssertEqual(v1?.inventory, ["tomato": 7, "corn": 2])
        XCTAssertEqual(v1?.stats.sold, 0)
        XCTAssertEqual(v1?.stats.coinsEarned, 99)
        XCTAssertEqual(v1?.plots.count, PLOT_COUNT)
        XCTAssertEqual(v1?.plots[0].crop, "tomato")
        XCTAssertEqual(v1?.hero, "boy")

        let old = "{\"v\":1,\"coins\":50,\"plots\":[{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":false,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0},{\"unlocked\":true,\"crop\":null,\"plantedAt\":0,\"wateredAt\":0}],\"inventory\":{\"tomato\":3},\"stats\":{},\"hero\":\"girl\"}"
        let sum = jsFNV(old)
        XCTAssertEqual(sum, "5c6676a0")
        let st3 = MemoryStore()
        st3.set("seaside.slot0", "{\"seq\":1,\"sum\":\"\(sum)\",\"data\":\(old)}")
        let loaded = SaveManager(st3, { self.wall }).load()
        XCTAssertEqual(loaded?.v, SAVE_VERSION)
        XCTAssertEqual(loaded?.inventory["tomato"], 3)
        XCTAssertEqual(loaded?.coins, 50)
    }

    func testEconomySanity() {
        for c in C().crops {
            XCTAssertGreaterThan(c.sell, 0)
            XCTAssertGreaterThan(c.yield, 0)
            XCTAssertGreaterThan(c.sell * c.yield, c.seedCost, c.id)
        }
        let s = newState(wall); s.ent = Entitlement(full: false)
        var now = gameNow(s, wall)
        var spent = 0
        for i in C().plots.initialUnlocked {
            let r = plant(s, i, "tomato", now)
            XCTAssertTrue(r.ok)
            spent += r.cost!
            _ = water(s, i, now)
        }
        now += 200e3
        for i in C().plots.initialUnlocked { _ = harvest(s, i, now) }
        XCTAssertEqual(s.coins, 250 - spent)
        XCTAssertEqual(s.inventory["tomato"], 18)
        _ = sell(s, "tomato", "all")
        XCTAssertEqual(s.coins, 250 - spent + 18 * 15)
        XCTAssertGreaterThan(s.coins, 250)
        s.coins = 0
        XCTAssertEqual(plant(s, HOME, "carrot", now).reason, "coins")
        s.inventory = ["carrot": 1]
        _ = sell(s, "carrot", "all")
        XCTAssertTrue(plant(s, HOME, "carrot", now).ok)
    }

    func testBeats() {
        let s0 = sowPose(0), mid = sowPose(0.5), end = sowPose(BEATS.sow.settle + 0.01)
        XCTAssertEqual(s0.hole, 0)
        XCTAssertGreaterThan(mid.hole, 0.9)
        XCTAssertGreaterThanOrEqual(mid.seeds, 1)
        XCTAssertLessThan(sowPose(BEATS.sow.patB + 0.01).hole, 0.02)
        XCTAssertFalse(sowPose(BEATS.sow.sprout - 0.01).sprouted)
        XCTAssertTrue(sowPose(BEATS.sow.sprout).sprouted)
        XCTAssertTrue(end.done && end.patch == 0 && end.hole == 0 && end.mound == 1)
        XCTAssertLessThan(seedArrive(2), BEATS.sow.patA)
        let h0 = harvestPose(0), hp = harvestPose(BEATS.harvest.anticipate), hq = harvestPose(BEATS.harvest.pop + 0.01)
        XCTAssertEqual(h0.sy, 1)
        XCTAssertLessThan(hp.sy, 0.95)
        XCTAssertTrue(hq.popped)
        XCTAssertLessThan(harvestPose(BEATS.harvest.craterEnd).crater, 0.01)
        for k in ["sow", "water", "harvest"] {
            let r = heroPose(k, 99, 1)
            XCTAssertEqual(r.lean, 0, accuracy: 1e-6)
            XCTAssertEqual(r.sx, 1)
            XCTAssertEqual(r.lift, 0, accuracy: 1e-6)
            XCTAssertLessThan(abs(heroPose(k, 0.3, 1).lean), 0.2)
        }
        let sm = stageMorph(BEATS.stage.dur)
        XCTAssertEqual(sm.sx, 1, accuracy: 0.02)
        XCTAssertEqual(sm.sy, 1, accuracy: 0.02)
        XCTAssertTrue(sm.done)
        XCTAssertEqual(sproutPop(5).sy, 1, accuracy: 1e-9)
        var x = 0.0
        while x < 800 {
            var t = 0.0
            while t < 30 { XCTAssertLessThan(abs(wind(t, x, 1.3)), 0.06); t += 0.7 }
            x += 80
        }
        let d = damp(HeroPose(lean: 0.1, sx: 1.2, sy: 0.8, lift: 10), 0.25)
        XCTAssertEqual(d.sx, 1.05, accuracy: 1e-9)
        XCTAssertEqual(d.lean, 0.025, accuracy: 1e-12)
    }

    func testHeroWalk() {
        let F = RidgeField { c, _ in 160 + Double(c) * 220 }
        let home = Stand(x: 58, y: 1030, home: true)
        func stand(_ col: Int, _ row: Int, _ x: Double, _ y: Double, _ vy: Double) -> Stand {
            Stand(x: x, y: y, via: Pt(x, vy), col: col, row: row)
        }
        let S7 = stand(1, 1, 330, 700, 760), S8 = stand(2, 1, 550, 700, 760), S4 = stand(1, 0, 330, 420, 480)
        let h = HeroCtl()
        var ran: [Int] = []
        func task(_ n: Int, _ s: Stand) -> HeroTask { HeroTask(plot: n, kind: "sow", stand: s, dur: 0.5, run: { ran.append(n) }) }
        h.push(task(7, S7)); h.push(task(8, S8)); h.push(task(4, S4))
        var steps = 0
        var maxJump = 0.0
        var last: Pt?
        while h.busy && steps < 4000 {
            steps += 1
            h.update(1 / 60, home: { home }, route: { routeAlongRidges(F, $0, $1) }, idleSec: 1)
            if let p = h.pos, let last {
                maxJump = max(maxJump, hypot(p.x - last.x, p.y - last.y))
            }
            last = h.pos
        }
        XCTAssertEqual(ran, [7, 8, 4])
        XCTAssertEqual(h.state, "home")
        XCTAssertNil(h.pos)
        XCTAssertNil(h.at)
        XCTAssertLessThan(Double(steps) / 60, 16)
        XCTAssertLessThan(maxJump, 30, "jump \(maxJump)")
        let r1 = routeAlongRidges(F, home, S7)
        XCTAssertEqual(r1[0], Pt(380, 1030))
        XCTAssertEqual(r1[1], Pt(380, 760))
        XCTAssertEqual(r1[2], Pt(330, 760))
        XCTAssertEqual(r1[3], Pt(330, 700))
        let from7 = Stand(x: 330, y: 700, via: S7.via, col: 1, row: 1)
        let r2 = routeAlongRidges(F, from7, S8)
        XCTAssertEqual(r2.map { $0.y }, [760, 760, 700])
        let from8 = Stand(x: 550, y: 700, via: S8.via, col: 2, row: 1)
        let r3 = routeAlongRidges(F, from8, S4)
        XCTAssertEqual(r3.count, 5)
        XCTAssertTrue(r3.allSatisfy { $0.x.isFinite })
        let r4 = routeAlongRidges(F, from7, home)
        XCTAssertEqual(r4.last, Pt(58, 1030))
        let h2 = HeroCtl()
        h2.push(task(1, S7))
        XCTAssertEqual(h2.rush(), 1)
        for i in 0..<5 { h2.push(task(i, S7)) }
        XCTAssertGreaterThan(h2.rush(), 1.5)
        XCTAssertLessThanOrEqual(h2.rush(), 2.4)
    }

    func testCine() {
        let c = Cine()
        let W = 750.0, H = 1626.0, F = Pt(300, 1000)
        XCTAssertNil(c.view(F, W, H))
        c.start("full", 7)
        var prev = 1.0, mono = true, maxStep = 0.0
        for _ in 0..<36 {
            c.update(1 / 60)
            let v = c.view(F, W, H)!
            if v.z < prev - 1e-9 { mono = false }
            maxStep = max(maxStep, v.z - prev)
            prev = v.z
        }
        XCTAssertTrue(mono)
        XCTAssertEqual(prev, CINE.zoom, accuracy: 0.01)
        XCTAssertLessThan(maxStep, 0.05)
        let v = c.view(F, W, H)!
        XCTAssertLessThanOrEqual(v.ax - v.z * v.fx, 1e-6)
        XCTAssertGreaterThanOrEqual(v.ax + v.z * (W - v.fx), W - 1e-6)
        XCTAssertLessThanOrEqual(v.ay - v.z * v.fy, 1e-6)
        XCTAssertGreaterThanOrEqual(v.ay + v.z * (H - v.fy), H - 1e-6)
        let edge = c.view(Pt(20, 40), W, H)!
        XCTAssertLessThanOrEqual(edge.ax - edge.z * 20, 1e-6)
        c.popped()
        XCTAssertEqual(c.timeScale, 1)
        c.update(0.2)
        XCTAssertEqual(c.timeScale, CINE.slow.scale)
        c.update(1.0)
        XCTAssertEqual(c.timeScale, 1)
        c.finish()
        for _ in 0..<50 { c.update(1 / 60) }
        XCTAssertFalse(c.active)
        XCTAssertNil(c.view(F, W, H))
        c.start("full", 1)
        c.update(0.3)
        let mid = c.p
        c.skip()
        c.update(0.3)
        XCTAssertFalse(c.active)
        XCTAssertGreaterThan(mid, 0)
        XCTAssertLessThan(mid, 1)
        let l = Cine(); l.start("light", 2); l.update(0.5)
        XCTAssertNil(l.view(F, W, H))
        XCTAssertGreaterThan(l.grade, 0)
        XCTAssertFalse(l.blocksInput)
        let f = Cine(); f.start("fade", 2); f.popped(); f.update(0.5)
        XCTAssertEqual(f.timeScale, 1)
        XCTAssertNil(f.view(F, W, H))
        let base = CineContext(enabled: true, motion: 1, firstOfCrop: true, sinceLastHarvest: 999, busy: false, active: false)
        XCTAssertEqual(chooseCine(base), "full")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 1, firstOfCrop: false, sinceLastHarvest: 12, busy: false, active: false)), "light")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 1, firstOfCrop: false, sinceLastHarvest: 60, busy: false, active: false)), "full")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 1, firstOfCrop: true, sinceLastHarvest: 3, busy: false, active: false)), "light")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 1, firstOfCrop: true, sinceLastHarvest: 999, busy: true, active: false)), "light")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 1, firstOfCrop: true, sinceLastHarvest: 999, busy: true, active: true)), "none")
        XCTAssertEqual(chooseCine(CineContext(enabled: true, motion: 0.3, firstOfCrop: true, sinceLastHarvest: 999, busy: false, active: false)), "fade")
        XCTAssertEqual(chooseCine(CineContext(enabled: false, motion: 1, firstOfCrop: true, sinceLastHarvest: 999, busy: false, active: false)), "none")
    }

    func testDayLifeHaptics() {
        XCTAssertEqual(dayLight(6.3).name, "dawn")
        XCTAssertEqual(dayLight(12).name, "day")
        XCTAssertEqual(dayLight(17.9).name, "golden")
        XCTAssertEqual(dayLight(22.5).name, "night")
        XCTAssertEqual(dayLight(2).name, "night")
        XCTAssertEqual(nightK(12), 0)
        XCTAssertEqual(nightK(23), 1)
        XCTAssertGreaterThan(nightK(19.9), 0)
        XCTAssertLessThan(nightK(19.9), 1)
        var h = 0.0
        while h < 24 {
            let d = dayLight(h)
            XCTAssertGreaterThanOrEqual(d.day, 0)
            XCTAssertLessThanOrEqual(d.night, 1)
            XCTAssertLessThanOrEqual(d.dawn + d.golden + d.night, 1.6)
            h += 0.25
        }
        let R = lcg(0.3)
        let G = Gusts(R)
        var seen = 0
        for _ in 0..<(24 * 40) { G.update(1 / 24, 750); if G.at(375) > 0.5 { seen += 1 } }
        XCTAssertGreaterThan(seen, 0)
        let B = Bird([Pt(60, 300), Pt(140, 300)], R)
        XCTAssertEqual(B.state, "perch")
        B.update(0.1, hero: (120, 330, true))
        XCTAssertEqual(B.state, "fly")
        for _ in 0..<(24 * 60) { B.update(1 / 24, hero: nil) }
        XCTAssertTrue(["perch", "land", "away"].contains(B.state))
        let Ctl = CatCtl(Pt(600, 1400), R)
        Ctl.walkTo(300, 1400, { Ctl.face = 1 }, 150)
        var greeted = false
        // re-walk with greeting flag: the previous walkTo replaced nothing if we set callback properly
        let C2 = CatCtl(Pt(600, 1400), lcg(0.3))
        // CatCtl above consumed RNG via its own constructor AND the shared R was already used by Gusts and Bird.
        // The JS test uses ONE rng for gusts, bird, AND cat. Recreate the same sequence.
        _ = (Ctl, greeted)
        let R2 = lcg(0.3)
        let G2 = Gusts(R2)
        for _ in 0..<(24 * 40) { G2.update(1 / 24, 750) }
        let B2 = Bird([Pt(60, 300), Pt(140, 300)], R2)
        B2.update(0.1, hero: (120, 330, true))
        for _ in 0..<(24 * 60) { B2.update(1 / 24, hero: nil) }
        let Cat = CatCtl(Pt(600, 1400), R2)
        Cat.walkTo(300, 1400, { greeted = true }, 150)
        for _ in 0..<(24 * 3) { Cat.update(1 / 24) }
        XCTAssertTrue(greeted)
        XCTAssertEqual(Cat.x, 300, accuracy: 0.001)
        Cat.update(1 / 24, night: true)
        for _ in 0..<(24 * 8) { Cat.update(1 / 24, night: true) }
        XCTAssertTrue(Cat.sleep)
        XCTAssertEqual(Cat.x, 600, accuracy: 1)
        let box = FlyBox(x0: 0, x1: 700, y0: 0, y1: 600)
        let F = Flyers(R2)
        for _ in 0..<(24 * 20) { F.update(1 / 24, night: false, box: box, spots: [Spot(x: 300, y: 300)], avoid: []) }
        XCTAssertLessThanOrEqual(F.list.filter { $0.kind == "butterfly" }.count, 2)
        let avoid = [Avoid(x: 100, y: 100, r: 80)]
        let F2 = Flyers(R2)
        for _ in 0..<(24 * 30) { F2.update(1 / 24, night: false, box: box, spots: [Spot(x: 400, y: 400)], avoid: avoid) }
        for b in F2.list where b.kind == "butterfly" {
            XCTAssertGreaterThanOrEqual((b.x - 100) * (b.x - 100) + (b.y - 100) * (b.y - 100), 80 * 80 * 0.85)
            if let at = b.restAt {
                XCTAssertGreaterThanOrEqual((at.x - 100) * (at.x - 100) + (at.y - 100) * (at.y - 100), 80 * 80)
            }
        }
        XCTAssertEqual(hapticTier("dig"), "rigid")
        XCTAssertEqual(hapticTier("pop"), "medium")
        XCTAssertEqual(hapticTier("coin"), "light")
        XCTAssertEqual(hapticTier("unlock"), "success")
        XCTAssertTrue(HAPTIC_TIERS.values.allSatisfy { !$0.web.isEmpty && !$0.ios.isEmpty })
    }

    func testSettings() {
        let store = MemoryStore()
        let a = Settings(store)
        a.set("volume", 0.35)
        a.set("sound", false)
        a.set("haptics", false)
        a.set("closeUp", false)
        let b = Settings(store)
        XCTAssertEqual(b.v.volume, 0.35, accuracy: 1e-9)
        XCTAssertFalse(b.v.sound)
        XCTAssertFalse(b.v.haptics)
        XCTAssertFalse(b.v.closeUp)
    }

    func testOrders() {
        XCTAssertEqual(orderPayout("tomato", 3), 60)
        XCTAssertEqual(orderPayout("carrot", 2), 40)
        XCTAssertEqual(marketValue("tomato", 3), 45)
        let s = newState(wall); s.ent = Entitlement(full: false)
        XCTAssertNotNil(s.orders.list as [Order]?)
        let R = lcg(0.17)
        let ref = refreshOrders(s, wall, force: true, rand: R)
        XCTAssertTrue(ref.refreshed)
        XCTAssertGreaterThanOrEqual(ref.list.count, 1)
        XCTAssertLessThanOrEqual(ref.list.count, 3)
        XCTAssertEqual(s.orders.dayKey, dayKeyOf(wall))
        let again = refreshOrders(s, wall, rand: R)
        XCTAssertFalse(again.refreshed)
        let id = s.orders.list[0].id, crop = s.orders.list[0].cropId, qty = s.orders.list[0].qty, pay = s.orders.list[0].payout
        XCTAssertEqual(deliverOrder(s, id).reason, "stock")
        s.inventory[crop] = qty - 1
        XCTAssertEqual(deliverOrder(s, id).reason, "stock")
        s.inventory[crop] = qty
        let coins0 = s.coins
        let d = deliverOrder(s, id)
        XCTAssertTrue(d.ok)
        XCTAssertEqual(d.coins, pay)
        XCTAssertEqual(s.coins, coins0 + pay)
        XCTAssertEqual(s.inventory[crop] ?? 0, 0)
        XCTAssertEqual(s.stats.ordersFilled, 1)
        XCTAssertFalse(s.orders.list.contains { $0.id == id })
        s.orders.list = []
        s.orders.dayKey = "2000-01-01"
        let next = refreshOrders(s, wall + 86400e3, rand: R)
        XCTAssertTrue(next.refreshed)
        XCTAssertGreaterThanOrEqual(next.list.count, 1)
        let base = newState(wall)
        let v2 = stateFromJSON(J(
            ("v", JN(2)), ("coins", JN(10)), ("plots", .array(base.plots.map { p in
                .object([("unlocked", .bool(p.unlocked)), ("crop", .null), ("plantedAt", JN(0)), ("wateredAt", JN(0))])
            })),
            ("inventory", .object([("tomato", JN(1))])),
            ("stats", .object([("planted", JN(1)), ("harvested", JN(1)), ("coinsEarned", JN(0)), ("sold", JN(0))])),
            ("skewMs", JN(0)), ("lastSeen", JN(wall)), ("createdAt", JN(wall)),
            ("tutorial", .object([("planted", .bool(true)), ("harvested", .bool(true))])),
            ("hero", JS("girl"))
        ))
        XCTAssertEqual(v2?.v, SAVE_VERSION)
        XCTAssertNotNil(v2?.orders.list)
        XCTAssertEqual(v2?.stats.ordersFilled, 0)
        XCTAssertEqual(v2?.stats.caught ?? 0, 0)
    }

    func testWeather() {
        XCTAssertEqual(pickWeather("2026-12-08"), pickWeather("2026-12-08"))
        XCTAssertNotEqual(dayHash("2026-01-01"), dayHash("2026-01-02"))
        let winter = weatherWeights("2026-12-15")
        XCTAssertGreaterThanOrEqual(winter.snow, winter.rain)
        let summer = weatherWeights("2026-07-01")
        XCTAssertGreaterThanOrEqual(summer.rain, summer.snow)
        XCTAssertEqual(weatherInfo("snow").growthMul, 0.92)
        XCTAssertEqual(weatherInfo("rain").growthMul, 1)
        XCTAssertEqual(weatherInfo("rain").rainSoakSec, 22)
        XCTAssertEqual(weatherInfo("bogus").kind, "clear")
        var prev: String?
        var run = 0, maxRun = 0, win = 0, snow = 0
        var t = Date(timeIntervalSince1970: DateComponents(calendar: utc(), year: 2026, month: 1, day: 1).date!.timeIntervalSince1970)
        let end = DateComponents(calendar: utc(), year: 2028, month: 1, day: 1).date!
        while t < end {
            let k = isoDay(t)
            let w = pickWeather(k)
            run = (w != "clear" && w == prev) ? run + 1 : 1
            prev = w
            if w != "clear" { maxRun = max(maxRun, run) }
            let m = Int(k.split(separator: "-")[1])!
            if m == 12 || m <= 2 { win += 1; if w == "snow" { snow += 1 } }
            else { XCTAssertNotEqual(w, "snow", k) }
            t = t.addingTimeInterval(86400)
        }
        XCTAssertLessThanOrEqual(maxRun, 2, "streak \(maxRun)")
        let share = Double(snow) / Double(win)
        XCTAssertGreaterThan(share, 0.18)
        XCTAssertLessThan(share, 0.42, "share \(share)")
        let s = newState(wall)
        s.plots[0].unlocked = true
        s.plots[0].crop = "tomato"
        s.plots[0].plantedAt = wall
        s.plots[0].wateredAt = wall
        let clearMs = plotStatus(s, 0, wall, growthMul: 1).remainingMs
        let snowMs = plotStatus(s, 0, wall, growthMul: 0.92).remainingMs
        XCTAssertGreaterThan(snowMs, clearMs)
        XCTAssertEqual(snowMs / clearMs, 1 / 0.92, accuracy: 0.01)
        let rain = RainSim(12)
        rain.update(0.05, 750, 1400, true)
        XCTAssertEqual(rain.list.count, 12)
        rain.update(0.05, 750, 1400, false)
        XCTAssertEqual(rain.list.count, 0)
        let snows = SnowSim(8)
        snows.update(0.1, 750, 1400, true)
        XCTAssertEqual(snows.list.count, 8)
    }

    func testFishing() {
        XCTAssertGreaterThanOrEqual(FISH.count, 4)
        XCTAssertEqual(pickFish({ 0 }), FISH[0].id)
        let sess = FishSession()
        XCTAssertTrue(sess.canCast)
        XCTAssertTrue(sess.cast({ 0.2 }, "clear").ok)
        XCTAssertEqual(sess.phase, "casting")
        sess.update(0.6)
        XCTAssertEqual(sess.phase, "waiting")
        sess.t = sess.biteAt
        sess.update(0.01)
        XCTAssertEqual(sess.phase, "bite")
        XCTAssertTrue(sess.reel().ok)
        XCTAssertEqual(sess.phase, "reeling")
        let m = FishSession()
        _ = m.cast({ 0.5 }, "rain")
        m.update(0.6)
        m.t = m.biteAt
        m.update(0.01)
        m.update(m.window + 0.05)
        XCTAssertEqual(m.phase, "miss")
        XCTAssertEqual(m.lastResult, "miss")
        let s = newState(wall)
        let add = addFish(s, "sardine", 2)
        XCTAssertTrue(add.ok)
        XCTAssertEqual(s.inventory["sardine"], 2)
        XCTAssertEqual(s.stats.caught, 2)
        XCTAssertEqual(sell(s, "sardine", 1).coins, 6)
        let base = newState(wall)
        let v3 = stateFromJSON(J(
            ("v", JN(3)), ("coins", JN(10)),
            ("plots", .array(base.plots.map { .object([("unlocked", .bool($0.unlocked)), ("crop", .null), ("plantedAt", JN(0)), ("wateredAt", JN(0))]) })),
            ("inventory", .object([("tomato", JN(2))])),
            ("stats", .object([("planted", JN(1)), ("harvested", JN(1)), ("coinsEarned", JN(0)), ("sold", JN(0)), ("ordersFilled", JN(0))])),
            ("skewMs", JN(0)), ("lastSeen", JN(wall)), ("createdAt", JN(wall)),
            ("tutorial", .object([])), ("hero", JS("girl")),
            ("orders", .object([("dayKey", .null), ("list", .array([])), ("nextId", JN(1)), ("deliveredToday", JN(0)), ("totalDelivered", JN(0))]))
        ))
        XCTAssertEqual(v3?.v, SAVE_VERSION)
        XCTAssertEqual(v3?.stats.caught, 0)
        XCTAssertEqual(v3?.stats.cooked ?? 0, 0)
    }

    func testCooking() {
        XCTAssertGreaterThanOrEqual(DISHES.count, 5)
        XCTAssertEqual(suggestedSell(["tomato": 2]), 55)
        let s = newState(wall)
        s.inventory = ["tomato": 3, "carrot": 2, "sardine": 2, "mackerel": 1, "cabbage": 1, "snapper": 1]
        XCTAssertTrue(canCook(s, "tomato_stir").ok)
        XCTAssertTrue(spendIngredients(s, "tomato_stir").ok)
        XCTAssertEqual(s.inventory["tomato"], 1)
        let sess = CookSession()
        XCTAssertTrue(sess.start("tomato_stir", 1).ok)
        sess.update(1)
        XCTAssertTrue(sess.canAdvance)
        XCTAssertTrue(sess.advance(1).ok)
        sess.update(2)
        XCTAssertTrue(sess.advance(1).ok)
        sess.update(2)
        XCTAssertEqual(sess.advance(1).finished, true)
        XCTAssertTrue(addDish(s, "tomato_stir").ok)
        XCTAssertEqual(s.inventory["tomato_stir"], 1)
        XCTAssertEqual(s.stats.cooked, 1)
        XCTAssertEqual(sell(s, "tomato_stir", 1).coins, 55)
        s.stats.cooked = 2
        let R = lcg(0.05)
        var saw = false
        for _ in 0..<40 {
            if let o = makeOrder(s, R), o.kind == "dish" {
                saw = true
                XCTAssertEqual(o.qty, 1)
                XCTAssertNotNil(DISH_BY_ID(o.cropId))
                break
            }
        }
        XCTAssertTrue(saw)
        let base = newState(wall)
        let v4 = stateFromJSON(J(
            ("v", JN(4)), ("coins", JN(10)),
            ("plots", .array(base.plots.map { .object([("unlocked", .bool($0.unlocked)), ("crop", .null), ("plantedAt", JN(0)), ("wateredAt", JN(0))]) })),
            ("inventory", .object([("tomato", JN(1)), ("sardine", JN(1))])),
            ("stats", .object([("planted", JN(1)), ("harvested", JN(1)), ("coinsEarned", JN(0)), ("sold", JN(0)), ("ordersFilled", JN(0)), ("caught", JN(1))])),
            ("skewMs", JN(0)), ("lastSeen", JN(wall)), ("createdAt", JN(wall)),
            ("tutorial", .object([])), ("hero", JS("girl")),
            ("orders", .object([("dayKey", .null), ("list", .array([])), ("nextId", JN(1)), ("deliveredToday", JN(0)), ("totalDelivered", JN(0))]))
        ))
        XCTAssertEqual(v4?.v, SAVE_VERSION)
        XCTAssertEqual(v4?.stats.cooked, 0)
        XCTAssertNotNil(v4?.decor)
    }

    func testDecor() {
        XCTAssertGreaterThanOrEqual(DECOR.count, 6)
        let s = newState(wall)
        XCTAssertNotNil(s.decor.placed as [String: Bool]?)
        XCTAssertEqual(s.v, SAVE_VERSION)
        let cheap = DECOR.first { $0.price <= s.coins }!
        let before = s.coins
        XCTAssertTrue(buyDecor(s, cheap.id).ok)
        XCTAssertEqual(s.coins, before - cheap.price)
        XCTAssertTrue(isPlaced(s, cheap.id))
        XCTAssertEqual(s.stats.decorBought, 1)
        XCTAssertEqual(buyDecor(s, cheap.id).reason, "owned")
        if let pricey = DECOR.first(where: { $0.price > s.coins && !$0.isReward && !$0.isFull }) {
            XCTAssertEqual(canBuy(s, pricey.id).reason, "coins")
        }
        let base = newState(wall)
        let v5 = stateFromJSON(J(
            ("v", JN(5)), ("coins", JN(10)),
            ("plots", .array(base.plots.map { .object([("unlocked", .bool($0.unlocked)), ("crop", .null), ("plantedAt", JN(0)), ("wateredAt", JN(0))]) })),
            ("inventory", .object([("tomato", JN(1))])),
            ("stats", .object([("planted", JN(1)), ("harvested", JN(1)), ("coinsEarned", JN(0)), ("sold", JN(0)), ("ordersFilled", JN(0)), ("caught", JN(0)), ("cooked", JN(1))])),
            ("skewMs", JN(0)), ("lastSeen", JN(wall)), ("createdAt", JN(wall)),
            ("tutorial", .object([])), ("hero", JS("girl")),
            ("orders", .object([("dayKey", .null), ("list", .array([])), ("nextId", JN(1)), ("deliveredToday", JN(0)), ("totalDelivered", JN(0))]))
        ))
        XCTAssertEqual(v5?.v, SAVE_VERSION)
        XCTAssertNotNil(v5?.decor.placed)
        XCTAssertEqual(v5?.stats.decorBought, 0)
    }

    func testKnownDishes() {
        let s = newState(wall)
        s.stats.cooked = 0
        let R = lcg(0.3)
        for _ in 0..<60 {
            if let o = makeOrder(s, R) { XCTAssertNotEqual(o.kind, "dish") }
        }
        s.stats.dishesMade = ["tomato_stir": true]
        var seen = Set<String>()
        for _ in 0..<200 {
            if let o = makeOrder(s, R), o.kind == "dish" { seen.insert(o.cropId) }
        }
        XCTAssertEqual(seen, ["tomato_stir"])
        let gs = DISH_BY_ID("grill_sardine")!
        XCTAssertEqual(gs.ingredients, ["sardine": 3])
        let mk = gs.ingredients.reduce(0) { $0 + $1.value * (itemDef($1.key)?.sell ?? 6) }
        XCTAssertGreaterThan(gs.sell, mk)
        XCTAssertLessThanOrEqual(Double(gs.sell), Double(mk) * 1.8)
        let base = newState(wall)
        let v6 = stateFromJSON(J(
            ("v", JN(6)), ("coins", JN(10)),
            ("plots", .array(base.plots.map { .object([("unlocked", .bool($0.unlocked)), ("crop", .null), ("plantedAt", JN(0)), ("wateredAt", JN(0))]) })),
            ("inventory", .object([("carrot_soup", JN(1))])),
            ("stats", .object([("planted", JN(1)), ("harvested", JN(1)), ("cooked", JN(2))])),
            ("skewMs", JN(0)), ("lastSeen", JN(wall)), ("createdAt", JN(wall)),
            ("tutorial", .object([])), ("hero", JS("girl")),
            ("decor", .object([("placed", .object([]))])),
            ("orders", .object([
                ("dayKey", .null),
                ("list", JA(.object([("id", JN(1)), ("cropId", JS("harbor_soup")), ("qty", JN(1))]))),
                ("nextId", JN(2)), ("deliveredToday", JN(0)), ("totalDelivered", JN(0))
            ]))
        ))
        XCTAssertEqual(v6?.v, SAVE_VERSION)
        XCTAssertEqual(v6?.stats.dishesMade["carrot_soup"], true)
        XCTAssertEqual(v6?.stats.dishesMade["harbor_soup"], true)
        XCTAssertNil(v6?.stats.dishesMade["tomato_stir"])
    }

    func testFullGatingAndFishSize() {
        let s = newState(wall); s.ent = Entitlement(full: false); s.coins = 5000
        s.inventory["corn"] = 4; s.inventory["watermelon"] = 2; s.inventory["strawberry"] = 4
        XCTAssertEqual(canCook(s, "corn_grill").reason, "full")
        XCTAssertEqual(canCook(s, "melon_slush").reason, "full")
        XCTAssertEqual(canBuy(s, "swing").reason, "full")
        XCTAssertEqual(canBuy(s, "windmill").reason, "full")
        s.ent = Entitlement(full: true)
        XCTAssertTrue(hasFull(s))
        XCTAssertTrue(canCook(s, "corn_grill").ok)
        XCTAssertTrue(buyDecor(s, "windmill").ok)
        for d in DISHES where d.isFull {
            let mk = ingredientValue(d.ingredients)
            XCTAssertGreaterThan(d.sell, mk, d.id)
            XCTAssertLessThanOrEqual(Double(d.sell), Double(mk) * 1.8, d.id)
            XCTAssertTrue(d.isOrderable, d.id)
        }
        for f in FISH {
            for _ in 0..<50 {
                let cm = rollSize(f.id)
                XCTAssertGreaterThanOrEqual(cm, f.cm[0])
                XCTAssertLessThanOrEqual(cm, f.cm[1])
            }
        }
        let s2 = newState(wall)
        let a = recordSize(s2, "bream", 30)
        XCTAssertEqual(a.record, false)
        XCTAssertEqual(a.prev, 0)
        let b = recordSize(s2, "bream", 28)
        XCTAssertEqual(b.record, false)
        XCTAssertEqual(b.prev, 30)
        let c = recordSize(s2, "bream", 33.5)
        XCTAssertEqual(c.record, true)
        XCTAssertEqual(c.prev, 30)
        XCTAssertEqual(s2.stats.fishBest["bream"], 33.5)
    }

    func testCropsGot() {
        let s = newState(wall)
        s.stats.cropsGot = [:]
        let i = s.plots.firstIndex { $0.unlocked }!
        XCTAssertTrue(plant(s, i, "carrot", wall).ok)
        s.plots[i].wateredAt = wall
        let r = harvest(s, i, wall + 1e9)
        XCTAssertTrue(r.ok)
        XCTAssertEqual(s.stats.cropsGot["carrot"], 1)
    }

    func testR13Life() {
        func pick(_ wx: String, night: Bool, full: Bool) -> Set<String> {
            var k = 0
            let r = { () -> Double in k += 1; return (Double(k - 1) * 0.6180339).truncatingRemainder(dividingBy: 1) }
            var set = Set<String>()
            for _ in 0..<4000 { set.insert(pickFish(r, wx, FishContext(night: night, full: full))) }
            return set
        }
        let clearDay = pick("clear", night: false, full: false)
        XCTAssertFalse(clearDay.contains("puffer"))
        XCTAssertFalse(clearDay.contains("squid"))
        XCTAssertFalse(clearDay.contains("seabass"))
        XCTAssertTrue(pick("rain", night: false, full: false).contains("puffer"))
        XCTAssertFalse(pick("clear", night: true, full: false).contains("squid"))
        XCTAssertTrue(pick("clear", night: true, full: true).contains("squid"))
        XCTAssertFalse(pick("clear", night: false, full: true).contains("squid"))
        XCTAssertTrue(pick("snow", night: false, full: true).contains("seabass"))
        let s = newState(wall); s.ent = Entitlement(full: false)
        let a1 = beachToday(s, "2026-12-08"), a2 = beachToday(s, "2026-12-08")
        XCTAssertEqual(a1.count, 3)
        XCTAssertEqual(a1.map { $0.id }, a2.map { $0.id })
        let t0 = takeFind(s, 0, "2026-12-08")
        XCTAssertTrue(t0.ok)
        XCTAssertEqual(s.inventory[t0.id!], 1)
        XCTAssertEqual(s.stats.found[t0.id!], 1)
        XCTAssertEqual(takeFind(s, 0, "2026-12-08").reason, "taken")
        XCTAssertEqual(t0.left, 2)
        XCTAssertFalse(beachToday(s, "2026-12-09")[0].taken)
        XCTAssertGreaterThan(itemDef(t0.id!)?.sell ?? 0, 0)
        XCTAssertFalse(catGiftDue(s, wall))
        s.stats.harvested = 3
        XCTAssertFalse(catGiftDue(s, wall))
        XCTAssertFalse(catGiftDue(s, wall + C().beach.catGiftMinMs * 0.39))
        XCTAssertTrue(catGiftDue(s, wall + C().beach.catGiftMinMs * 0.41))
        let g1 = giveCatGift(s, wall + 1e6, { 0.1 })
        XCTAssertTrue(g1.ok)
        XCTAssertGreaterThanOrEqual(s.inventory[g1.id!] ?? 0, 1)
        XCTAssertFalse(catGiftDue(s, wall + 1e6 + 1000))
        XCTAssertFalse(mailReady(s, "2026-12-08"))
        s.decor.placed["mailbox"] = true
        XCTAssertTrue(mailReady(s, "2026-12-08"))
        let c0 = s.coins
        let m1 = openMail(s, "2026-12-08")
        XCTAssertTrue(m1.ok)
        XCTAssertNotNil(m1.line)
        XCTAssertNotNil(m1.face)
        if let coins = m1.coins, coins > 0 { XCTAssertEqual(s.coins, c0 + coins) }
        else { XCTAssertGreaterThanOrEqual(s.inventory[m1.item!] ?? 0, 1) }
        XCTAssertEqual(openMail(s, "2026-12-08").reason, "none")
        XCTAssertTrue(mailReady(s, "2026-12-09"))
        XCTAssertEqual(claimBookReward(s, 0, 5).reason, "notYet")
        let cb = s.coins
        XCTAssertTrue(claimBookReward(s, 0, 6).ok)
        XCTAssertEqual(s.coins, cb + 60)
        XCTAssertEqual(claimBookReward(s, 0, 6).reason, "claimed")
        XCTAssertEqual(canBuy(s, "shell_chime").reason, "reward")
        XCTAssertTrue(claimBookReward(s, 1, 12).ok)
        XCTAssertTrue(isPlaced(s, "shell_chime"))
        s.ent = Entitlement(full: true)
        s.coins = 9999
        XCTAssertEqual(canBuy(s, "snowman", month: 6).reason, "season")
        XCTAssertTrue(canBuy(s, "snowman", month: 11).ok)
        XCTAssertFalse(shopList(s, 6).contains { $0.id == "snowman" })
        XCTAssertTrue(shopList(s, 0).contains { $0.id == "snowman" })
        for _ in 0..<30 {
            if let o = makeOrder(s) {
                let th = thanksFor(o)
                XCTAssertNotNil(th.face)
                XCTAssertGreaterThan(th.line.count, 2)
            }
        }
        XCTAssertEqual(thanksFor(Order(id: 1, cropId: "carrot", qty: 1, payout: 1, who: "小海")).line, "谢谢你！")
        let v7 = stateFromJSON(J(
            ("v", JN(7)), ("coins", JN(10)),
            ("plots", JA(.object([("unlocked", .bool(true)), ("crop", .null)]))),
            ("inventory", .object([("tomato", JN(2))])),
            ("stats", .object([("planted", JN(1)), ("cropsGot", .object([("tomato", JN(2))]))])),
            ("orders", .object([("list", .array([]))])),
            ("decor", .object([("placed", .object([]))]))
        ))
        XCTAssertEqual(v7?.v, SAVE_VERSION)
        XCTAssertEqual(SAVE_VERSION, 8)
        XCTAssertNil(v7?.life.beachDay)
        XCTAssertEqual(v7?.life.beachTaken, [])
        XCTAssertEqual(v7?.life.catGiftAt, 0)
        XCTAssertEqual(v7?.life.catGifts, 0)
        XCTAssertEqual(v7?.life.bookClaimed, [])
        XCTAssertNil(v7?.life.mailDay)
        XCTAssertNil(v7?.life.friends)
        XCTAssertNil(v7?.life.projects)
        XCTAssertEqual(v7?.stats.cropsGot, ["tomato": 2])
        XCTAssertEqual(v7?.stats.found, [:])
    }

    func testPaywallPreview() {
        let s = newState(); s.coins = 99999
        for c in ["corn", "watermelon", "potato", "pepper"] {
            XCTAssertNotNil(CROP_BY_ID(c))
            XCTAssertTrue(C().iap.gatedCrops.contains(c))
            XCTAssertTrue(cropGated(s, c))
        }
        for f in ["squid", "seabass"] {
            XCTAssertEqual(C().fish.first { $0.id == f }?.isFull, true)
        }
        for r in ["corn_grill", "melon_slush", "potato_fry", "squid_skewer", "bass_soup"] {
            let d = C().dishes.first { $0.id == r }!
            XCTAssertTrue(d.ingredients.keys.contains { id in
                C().iap.gatedCrops.contains(id) || (C().fish.first { $0.id == id }?.isFull == true)
            })
        }
        for id in ["swing", "windmill", "mailbox", "snowman"] {
            XCTAssertEqual(canBuy(s, id, month: 11).reason, "full")
        }
        XCTAssertEqual(C().iap.gatedPlots.count, 5)
        s.ent = Entitlement(full: true)
        for id in ["swing", "windmill", "mailbox"] { XCTAssertTrue(canBuy(s, id, month: 5).ok) }
        XCTAssertTrue(canBuy(s, "snowman", month: 0).ok)
        for c in ["corn", "watermelon", "potato", "pepper"] { XCTAssertFalse(cropGated(s, c)) }
        let s2 = newState(); s2.coins = 99999
        func fullOnly(_ id: String) -> Bool {
            if id == "plots" || id == "hearts" { return true }
            if CROP_BY_ID(id) != nil { return C().iap.gatedCrops.contains(id) }
            if let f = C().fish.first(where: { $0.id == id }) { return f.isFull }
            if let d = C().dishes.first(where: { $0.id == id }) { return d.isFull }
            if let dc = C().decor.first(where: { $0.id == id }) {
                return dc.isFull || (id == "lantern" && C().projects.contains { $0.id == "festival" && $0.isFull })
            }
            return false
        }
        XCTAssertEqual(C().iap.preview.count, 20)
        for tile in C().iap.preview {
            let id = tile[0]
            let exists = ["plots", "hearts"].contains(id) || itemDef(id) != nil || C().decor.contains { $0.id == id }
            XCTAssertTrue(exists, id)
            XCTAssertTrue(fullOnly(id), id)
        }
        XCTAssertEqual(fundProject(s2, "festival").reason, "full")
    }

    func testHeartsFestivalLighthouse() {
        let s = newState(); s.coins = 0; s.orders.dayKey = "2026-12-12"
        s.life.friends?["邻居奶奶"] = 17
        XCTAssertEqual(friendHearts(s, "邻居奶奶"), 3)
        XCTAssertEqual(canCook(s, "eggplant_bream").reason, "full")
        s.ent = Entitlement(full: true)
        XCTAssertEqual(friendHearts(s, "邻居奶奶"), 4)
        s.life.hearts = ["邻居奶奶": 4]
        XCTAssertTrue(dishLearned(s, DISH_BY_ID("eggplant_bream")!))
        XCTAssertFalse(dishLearned(s, DISH_BY_ID("veg_skewer")!))
        s.life.friends?["阿福"] = 12
        s.inventory = ["pepper": 1, "eggplant": 1, "corn": 1]
        XCTAssertEqual(canCook(s, "veg_skewer").reason, "learn")
        s.orders.list = [Order(id: 1, cropId: "carrot", qty: 1, payout: 20, who: "阿福")]
        s.inventory["carrot"] = 1
        let r = deliverOrder(s, 1)
        XCTAssertEqual(r.friend?.lvl, 4)
        XCTAssertEqual(r.friend?.recipe, "veg_skewer")
        XCTAssertTrue(canCook(s, "veg_skewer").ok)
        let s3 = newState(); s3.life.friends?["花店妹妹"] = 17; s3.ent = Entitlement(full: true)
        s3.orders.list = [Order(id: 1, cropId: "carrot", qty: 1, payout: 20, who: "花店妹妹")]
        s3.inventory["carrot"] = 1
        s3.coins = 0
        let r3 = deliverOrder(s3, 1)
        XCTAssertEqual(r3.friend?.lvl, 5)
        XCTAssertEqual(r3.friend?.recipe, "cabbage_roll")
        XCTAssertEqual(r3.friend?.coins, 300)
        XCTAssertEqual(s3.coins, 320)
        s.life.projects = s.life.projects ?? [:]
        s.life.projects?["festival"] = true
        XCTAssertTrue(festivalOn(s, "2026-12-12"))
        XCTAssertFalse(festivalOn(s, "2026-12-11"))
        s.ent = Entitlement(full: false)
        XCTAssertFalse(festivalOn(s, "2026-12-12"))
        s.ent = Entitlement(full: true)
        s.orders.dayKey = "2026-12-12"
        s.orders.list = [Order(id: 2, cropId: "carrot", qty: 1, payout: 100, who: "邮局阿姨")]
        s.inventory["carrot"] = 1
        let c0 = s.coins
        _ = deliverOrder(s, 2)
        XCTAssertEqual(s.coins - c0, 130)
        XCTAssertTrue(fishAvailable(FISH_BY_ID("flyingfish")!, "clear"))
        XCTAssertFalse(fishAvailable(FISH_BY_ID("flyingfish")!, "rain"))
        XCTAssertFalse(fishAvailable(FISH_BY_ID("flyingfish")!, "clear", night: true))
        XCTAssertFalse(fishAvailable(FISH_BY_ID("octopus")!, "rain"))
        XCTAssertTrue(fishAvailable(FISH_BY_ID("octopus")!, "rain", full: true))
        XCTAssertTrue(fishAvailable(FISH_BY_ID("kinme")!, "clear", night: true, full: true))
        var rare0 = 0, rare1 = 0
        for i in 0..<4000 {
            let u = (Double(i) + 0.5) / 4000
            if FISH_BY_ID(pickFish({ u }, "clear", FishContext(night: true, full: true)))?.rarity == "rare" { rare0 += 1 }
            if FISH_BY_ID(pickFish({ u }, "clear", FishContext(night: true, full: true, lighthouse: true)))?.rarity == "rare" { rare1 += 1 }
        }
        XCTAssertGreaterThan(Double(rare1), Double(rare0) * 1.6, "\(rare0) -> \(rare1)")
        for id in ["pumpkin_soup", "berry_ice", "eggplant_bream", "veg_skewer", "moon_stew", "kinme_braise", "cabbage_roll"] {
            let d = DISH_BY_ID(id)!, v = ingredientValue(d.ingredients)
            XCTAssertGreaterThanOrEqual(d.sell, Int(Double(v) * 1.4), "\(id) \(d.sell)/\(v)")
            XCTAssertLessThanOrEqual(Double(d.sell), Double(v) * 1.85, "\(id) \(d.sell)/\(v)")
        }
        XCTAssertEqual(C().bottleLetters.count, 7)
        XCTAssertTrue(C().bookRewards.contains { $0.decor == "float_lamp" })
        let all = C().crops.count + C().fish.count + C().dishes.count + C().finds.count
        XCTAssertTrue(C().bookRewards.allSatisfy { $0.at <= all })
    }

    func testFriendshipAndFishOrders() {
        let s = newState(wall)
        let v = C().orders.people[1]
        let who = v.name
        func give() -> ActionResult {
            s.orders.list = [Order(id: 500 + s.orders.nextId, cropId: "tomato", qty: 1, payout: 20, who: who, face: v.face)]
            s.orders.nextId += 1
            s.inventory["tomato"] = 1
            return deliverOrder(s, s.orders.list[0].id)
        }
        XCTAssertEqual(friendHearts(s, who), 0)
        XCTAssertNil(give().friend)
        let c0 = s.coins
        let f1 = give().friend
        XCTAssertEqual(f1?.lvl, 1)
        XCTAssertEqual(s.coins, c0 + 20 + C().orders.friendCoins[0])
        XCTAssertEqual(friendHearts(s, who), 1)
        var f: FriendGain?
        for _ in 0..<3 { f = give().friend }
        XCTAssertEqual(f?.lvl, 2)
        for _ in 0..<4 { f = give().friend }
        XCTAssertEqual(f?.lvl, 3)
        XCTAssertEqual(f?.decor, v.friendGift)
        XCTAssertTrue(s.decor.placed[v.friendGift] == true)
        XCTAssertNil(give().friend)
        XCTAssertEqual(friendHearts(s, "小海"), 0)
        let s2 = newState(wall)
        s2.stats.fishBest = ["sardine": 20]
        var fishOrders = 0
        for _ in 0..<400 {
            if let o = makeOrder(s2), o.kind == "fish" {
                fishOrders += 1
                XCTAssertEqual(o.cropId, "sardine")
                XCTAssertGreaterThan(o.payout, 0)
                XCTAssertFalse(o.note.isEmpty)
            }
        }
        XCTAssertGreaterThan(fishOrders, 50)
        XCTAssertLessThan(fishOrders, 160, "\(fishOrders)")
        let s3 = newState(wall)
        for _ in 0..<200 {
            XCTAssertNotEqual(makeOrder(s3)?.kind, "fish")
        }
    }

    func testProjects() {
        let s = newState(wall)
        s.coins = 100
        XCTAssertEqual(fundProject(s, "market").reason, "coins")
        s.coins = 5000
        let r = fundProject(s, "market")
        XCTAssertTrue(r.ok)
        XCTAssertEqual(s.coins, 5000 - C().projects.first { $0.id == "market" }!.price)
        XCTAssertEqual(fundProject(s, "market").reason, "done")
        s.orders.list = [Order(id: 77, cropId: "tomato", qty: 1, payout: 50, who: "阿福", face: "cafe")]
        s.inventory["tomato"] = 1
        let c0 = s.coins
        let d = deliverOrder(s, 77)
        XCTAssertEqual(d.bonus, 5)
        XCTAssertGreaterThanOrEqual(s.coins, c0 + 55)
        XCTAssertTrue(projectDone(s, "market"))
        XCTAssertFalse(projectDone(s, "fish_net"))
    }

    private func utc() -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(secondsFromGMT: 0)!
        return c
    }
    private func isoDay(_ date: Date) -> String {
        let c = utc()
        return String(format: "%04d-%02d-%02d", c.component(.year, from: date), c.component(.month, from: date), c.component(.day, from: date))
    }
}
