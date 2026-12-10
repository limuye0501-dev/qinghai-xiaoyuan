import Foundation

public enum LIFE {
    public static let butterflies = 2
    public static let flySpeed = 46.0
    public static let landChance = 0.45
    public static let landDur = [2.2, 4.5]
    public static let fireflies = 5
    public enum gust { public static let every = [9.0, 16.0], speed = 430.0, width = 230.0, strength = 1.0 }
    public enum bird {
        public static let fleeDx = 190.0, fleeDy = 300.0
        public static let away = [14.0, 28.0], stay = [40.0, 80.0], hopEvery = [1.6, 3.8]
    }
    public enum cat { public static let speed = 78.0, wanderEvery = [16.0, 30.0], wanderDx = 80.0, nap = [9.0, 14.0] }
}
private func rnd(_ a: Double, _ b: Double, _ r: () -> Double) -> Double { a + (b - a) * r() }

public final class Gusts {
    public var r: () -> Double
    public var x = -9999.0
    public var next: Double
    public var on = false
    public init(_ r: @escaping () -> Double) { self.r = r; self.next = rnd(3, 6, r) }
    public func update(_ dt: Double, _ W: Double) {
        if on {
            x += LIFE.gust.speed * dt
            if x > W + LIFE.gust.width * 2 { on = false; next = rnd(LIFE.gust.every[0], LIFE.gust.every[1], r) }
        } else {
            next -= dt
            if next <= 0 { on = true; x = -LIFE.gust.width * 2 }
        }
    }
    public func at(_ px: Double) -> Double {
        if !on { return 0 }
        let u = (px - x) / LIFE.gust.width
        return exp(-u * u) * LIFE.gust.strength
    }
}

public final class Flyer {
    public var kind: String
    public var x, y, tx, ty, t, rest: Double
    public var restAt: Pt?
    public var hue: Int
    public var fade: Double
    public var life: Double
    public var landing = false
    init(kind: String, hue: Int) {
        self.kind = kind
        x = 0; y = 0; tx = 0; ty = 0; t = 0; rest = 0
        self.hue = hue; fade = 1; life = 0
    }
}
public struct Spot {
    public var x, y: Double
    public init(x: Double, y: Double) { self.x = x; self.y = y }
}
public struct Avoid {
    public var x, y, r: Double
    public init(x: Double, y: Double, r: Double) { self.x = x; self.y = y; self.r = r }
}
public struct FlyBox {
    public var x0, x1, y0, y1: Double
    public init(x0: Double, x1: Double, y0: Double, y1: Double) { self.x0 = x0; self.x1 = x1; self.y0 = y0; self.y1 = y1 }
}

public final class Flyers {
    public var r: () -> Double
    public var list: [Flyer] = []
    public init(_ r: @escaping () -> Double) { self.r = r }
    private func blocked(_ x: Double, _ y: Double, _ avoid: [Avoid]) -> Bool {
        for a in avoid where (x - a.x) * (x - a.x) + (y - a.y) * (y - a.y) < a.r * a.r { return true }
        return false
    }
    private func nearestAvoid(_ x: Double, _ y: Double, _ avoid: [Avoid]) -> Avoid? {
        var best: Avoid?
        var bd = Double.infinity
        for a in avoid {
            let d = (x - a.x) * (x - a.x) + (y - a.y) * (y - a.y)
            if d < a.r * a.r && d < bd { bd = d; best = a }
        }
        return best
    }
    private func shooFrom(_ b: Flyer, box: FlyBox, spots: [Spot], avoid: [Avoid]) {
        guard let a = nearestAvoid(b.x, b.y, avoid) else { return }
        let dx = b.x - a.x, dy = b.y - a.y
        let d = hypot(dx, dy)
        let dd = d == 0 ? 1 : d
        let out = a.r + 10
        b.x = a.x + (dx / dd) * out
        b.y = a.y + (dy / dd) * out
        b.rest = 0
        b.restAt = nil
        b.landing = false
        pick(b, box: box, spots: spots, avoid: avoid, leaving: true)
    }
    private func place(_ b: Flyer, box: FlyBox, spots: [Spot], avoid: [Avoid]) {
        if b.kind == "butterfly" && !spots.isEmpty {
            let s = spots[Int(Foundation.floor(r() * Double(spots.count)))]
            b.x = s.x + rnd(-50, 50, r)
            b.y = s.y - rnd(30, 90, r)
            if !blocked(b.x, b.y, avoid) { return }
        }
        for _ in 0..<10 {
            b.x = rnd(box.x0, box.x1, r)
            b.y = rnd(box.y0, box.y1, r)
            if b.kind != "butterfly" || !blocked(b.x, b.y, avoid) { return }
        }
    }
    private func pick(_ b: Flyer, box: FlyBox, spots: [Spot], avoid: [Avoid], leaving: Bool = false) {
        if b.kind == "butterfly" && !leaving && !spots.isEmpty && r() < LIFE.landChance {
            let s = spots[Int(Foundation.floor(r() * Double(spots.count)))]
            b.tx = s.x; b.ty = s.y; b.landing = true
            return
        }
        b.landing = false
        if b.kind == "butterfly" && !spots.isEmpty {
            for _ in 0..<10 {
                let s = spots[Int(Foundation.floor(r() * Double(spots.count)))]
                b.tx = s.x + rnd(-60, 60, r)
                b.ty = s.y - rnd(30, 100, r)
                if b.tx > box.x0 && b.tx < box.x1 && !blocked(b.tx, b.ty, avoid) { return }
            }
        }
        for _ in 0..<10 {
            b.tx = rnd(box.x0, box.x1, r)
            b.ty = rnd(box.y0, box.y1, r)
            if b.kind != "butterfly" || !blocked(b.tx, b.ty, avoid) { return }
        }
    }
    public func update(_ dt: Double, night: Bool, box: FlyBox, spots: [Spot], avoid: [Avoid]) {
        let want = night ? LIFE.fireflies : LIFE.butterflies
        let kind = night ? "firefly" : "butterfly"
        list = list.filter { b in
            if b.kind == kind { return true }
            b.fade -= dt
            return b.fade > 0
        }
        while list.filter({ $0.kind == kind }).count < want {
            let b = Flyer(kind: kind, hue: Int(Foundation.floor(r() * 3)))
            b.t = rnd(0, 6, r)
            place(b, box: box, spots: spots, avoid: avoid)
            pick(b, box: box, spots: spots, avoid: avoid)
            list.append(b)
        }
        for b in list {
            b.t += dt
            b.life += dt
            if b.kind == "butterfly" && blocked(b.x, b.y, avoid) { shooFrom(b, box: box, spots: spots, avoid: avoid); continue }
            if b.rest > 0 && b.kind == "butterfly", let at = b.restAt,
               !spots.contains(where: { abs($0.x - at.x) < 24 && abs($0.y - at.y) < 24 }) {
                b.rest = 0; b.restAt = nil
                pick(b, box: box, spots: spots, avoid: avoid, leaving: true)
                continue
            }
            if b.rest > 0 {
                b.rest -= dt
                if b.rest <= 0 { b.restAt = nil; pick(b, box: box, spots: spots, avoid: avoid, leaving: true) }
                continue
            }
            let dx = b.tx - b.x, dy = b.ty - b.y
            let d = hypot(dx, dy)
            let sp = (b.kind == "firefly" ? 0.45 : 1) * LIFE.flySpeed
            if d < 8 {
                if b.landing && !blocked(b.tx, b.ty, avoid) {
                    b.landing = false
                    b.rest = rnd(LIFE.landDur[0], LIFE.landDur[1], r)
                    b.restAt = Pt(b.tx, b.ty)
                    b.x = b.tx; b.y = b.ty
                    continue
                }
                pick(b, box: box, spots: spots, avoid: avoid)
                continue
            }
            b.x += (dx / d) * sp * dt + sin(b.t * 2.3) * 9 * dt
            b.y += (dy / d) * sp * dt + cos(b.t * 3.1) * 16 * dt
            if b.kind == "butterfly" && blocked(b.x, b.y, avoid) { shooFrom(b, box: box, spots: spots, avoid: avoid) }
        }
    }
}

private struct HopFly { var t, x0, y0, x1, y1, dur: Double }

public final class Bird {
    public var r: () -> Double
    public var perches: [Pt]
    public var state = "perch"
    public var at = 0
    public var x: Double
    public var y: Double
    public var t = 0.0
    public var hopT: Double
    public var timer: Double
    public var face = 1
    public var hop = 0.0
    public var peck = 0.0
    private var fly: HopFly?
    private var hopFrom: Pt?
    private var hopTo: Pt?
    public init(_ perches: [Pt], _ r: @escaping () -> Double) {
        self.perches = perches
        self.r = r
        self.x = perches[0].x
        self.y = perches[0].y
        self.hopT = rnd(1, 3, r)
        self.timer = rnd(LIFE.bird.stay[0], LIFE.bird.stay[1], r)
    }
    @discardableResult
    public func flee(_ dir: Int = -1) -> Bool {
        if state != "perch" { return false }
        state = "fly"
        fly = HopFly(t: 0, x0: x, y0: y, x1: x + Double(dir) * 420, y1: y - 380, dur: 1.6)
        face = dir
        return true
    }
    public func update(_ dt: Double, hero: (x: Double, y: Double, moving: Bool)?) {
        t += dt
        if state == "perch" {
            hop = max(0, hop - dt)
            peck = max(0, peck - dt)
            if let hero, abs(hero.x - x) < LIFE.bird.fleeDx, abs(hero.y - y) < LIFE.bird.fleeDy, hero.moving {
                flee(hero.x < x ? 1 : -1)
                return
            }
            timer -= dt
            if timer <= 0 { flee(r() < 0.5 ? 1 : -1); return }
            hopT -= dt
            if hopT <= 0 {
                hopT = rnd(LIFE.bird.hopEvery[0], LIFE.bird.hopEvery[1], r)
                if r() < 0.4 && perches.count > 1 {
                    let n = (at + 1) % perches.count
                    let q = perches[n]
                    face = q.x > x ? 1 : -1
                    at = n
                    hopFrom = Pt(x, y)
                    hop = 0.45
                    hopTo = q
                } else if r() < 0.5 { peck = 0.35 }
                else { face = -face }
            }
            if hop > 0, let hopTo, let hopFrom {
                let u = 1 - hop / 0.45
                x = hopFrom.x + (hopTo.x - hopFrom.x) * u
                y = hopFrom.y + (hopTo.y - hopFrom.y) * u - sin(u * Double.pi) * 26
            } else if let hopTo {
                x = hopTo.x; y = hopTo.y; self.hopTo = nil
            }
        } else if state == "fly", var f = fly {
            f.t += dt
            let u = min(1, f.t / f.dur)
            x = f.x0 + (f.x1 - f.x0) * u
            y = f.y0 + (f.y1 - f.y0) * (u * u * 0.6 + u * 0.4) - sin(u * Double.pi) * 30
            fly = f
            if u >= 1 { state = "away"; timer = rnd(LIFE.bird.away[0], LIFE.bird.away[1], r) }
        } else if state == "away" {
            timer -= dt
            if timer <= 0 {
                at = Int(Foundation.floor(r() * Double(perches.count)))
                let q = perches[at]
                let dir: Double = r() < 0.5 ? -1 : 1
                state = "land"
                face = Int(-dir)
                fly = HopFly(t: 0, x0: q.x + dir * 420, y0: q.y - 360, x1: q.x, y1: q.y, dur: 1.8)
            }
        } else if state == "land", var f = fly {
            f.t += dt
            let u = min(1, f.t / f.dur)
            let e = 1 - (1 - u) * (1 - u)
            x = f.x0 + (f.x1 - f.x0) * e
            y = f.y0 + (f.y1 - f.y0) * e
            fly = f
            if u >= 1 { state = "perch"; timer = rnd(LIFE.bird.stay[0], LIFE.bird.stay[1], r); hopT = rnd(1, 3, r) }
        }
    }
}

private final class CatWalk {
    var x, y: Double
    var then: (() -> Void)?
    var speed: Double?
    init(x: Double, y: Double, then: (() -> Void)?, speed: Double?) {
        self.x = x; self.y = y; self.then = then; self.speed = speed
    }
}

public final class CatCtl {
    public var r: () -> Double
    public var home: Pt
    public var x: Double
    public var y: Double
    public var state = "sit"
    public var t = 0.0
    public var sleep = false
    public var face = -1
    public var hop = 0.0
    private var walk: CatWalk?
    public var wanderT: Double
    public var look = 0.0
    public var lookX = 0.0
    public init(_ home: Pt, _ r: @escaping () -> Double) {
        self.home = home; self.r = r
        self.x = home.x; self.y = home.y
        self.wanderT = rnd(LIFE.cat.wanderEvery[0], LIFE.cat.wanderEvery[1], r)
    }
    public func walkTo(_ x: Double, _ y: Double, _ then: (() -> Void)? = nil, _ speed: Double? = nil) {
        sleep = false; t = 0
        walk = CatWalk(x: x, y: y, then: then, speed: speed)
        face = x > self.x ? 1 : -1
    }
    public func update(_ dt: Double, night: Bool = false, busy: Bool = false) {
        hop = max(0, hop - dt)
        t += dt
        if look > 0 { look -= dt; face = lookX > x ? 1 : -1 }
        if let w = walk {
            let dx = w.x - x, dy = w.y - y
            let d = hypot(dx, dy)
            let s = (w.speed ?? LIFE.cat.speed) * dt
            if d <= s {
                x = w.x; y = w.y; walk = nil; t = 0
                w.then?()
            } else {
                x += (dx / d) * s
                y += (dy / d) * s
                face = dx > 0 ? 1 : -1
            }
            return
        }
        if night {
            if abs(x - home.x) > 2 { walkTo(home.x, home.y); return }
            sleep = true
            return
        }
        if busy { return }
        if t > (sleep ? LIFE.cat.nap[1] : LIFE.cat.nap[0]) { t = 0; sleep.toggle() }
        if !sleep && look <= 0 {
            wanderT -= dt
            if wanderT <= 0 {
                wanderT = rnd(LIFE.cat.wanderEvery[0], LIFE.cat.wanderEvery[1], r)
                let off = x - home.x
                let tx = abs(off) > 20 ? home.x : home.x - rnd(30, LIFE.cat.wanderDx, r)
                walkTo(tx, home.y)
            }
        }
    }
}
