import Foundation

public enum BEATS {
    public enum sow {
        public static let digA = 0.06, digB = 0.32
        public static let seedDepart = [0.0, 0.09, 0.18]
        public static let seedFlight = 0.42
        public static let patA = 0.66, patB = 0.94
        public static let sprout = 0.9
        public static let settle = 2.4
    }
    public enum harvest {
        public static let anticipate = 0.22, pull = 0.16, pop = 0.38
        public static let craterEnd = 0.95
    }
    public enum stage { public static let dur = 0.8 }
    public enum water { public static let settleDry = 70.0 }
}

public func clamp01(_ t: Double, _ a: Double = 0, _ b: Double = 1) -> Double { min(b, max(a, t)) }
private func outCubic(_ t: Double) -> Double { 1 - pow(1 - t, 3) }
private func backOut(_ t: Double, _ s: Double) -> Double { 1 + (s + 1) * pow(t - 1, 3) + s * pow(t - 1, 2) }
private func sm(_ a: Double, _ b: Double, _ t: Double) -> Double { outCubic(clamp01((t - a) / (b - a))) }

public func seedArrive(_ k: Int) -> Double { BEATS.sow.seedDepart[k] + BEATS.sow.seedFlight }

public struct SowPose { public var hole, squash, mound, patch: Double; public var seeds: Int; public var sprouted, done: Bool }
public func sowPose(_ t: Double) -> SowPose {
    let dig = sm(BEATS.sow.digA, BEATS.sow.digB, t)
    let close = sm(BEATS.sow.patA, BEATS.sow.patB, t)
    let k = clamp01((t - BEATS.sow.patA) / (BEATS.sow.patB - BEATS.sow.patA))
    var seeds = 0
    for i in 0..<3 where t >= seedArrive(i) { seeds += 1 }
    return SowPose(
        hole: dig * (1 - close),
        squash: sin(k * Double.pi) * (1 - 0.35 * k),
        mound: close,
        patch: close * (1 - clamp01((t - BEATS.sow.patB) / (BEATS.sow.settle - BEATS.sow.patB))),
        seeds: close > 0.6 ? 0 : seeds,
        sprouted: t >= BEATS.sow.sprout,
        done: t >= BEATS.sow.settle
    )
}

public struct HarvestPose { public var sx, sy, lift, shake, crater: Double; public var popped, done: Bool }
public func harvestPose(_ t: Double) -> HarvestPose {
    let ant = sm(0, BEATS.harvest.anticipate, t)
    let pull = sm(BEATS.harvest.anticipate, BEATS.harvest.anticipate + BEATS.harvest.pull, t)
    let popped = t >= BEATS.harvest.pop
    let sy = 1 - 0.09 * ant + 0.24 * pull
    let sx = 1 + 0.05 * ant - 0.12 * pull
    let rustle = (t > BEATS.harvest.anticipate * 0.7 && t < BEATS.harvest.pop) ? sin(t * 70) * 0.06 * clamp01((BEATS.harvest.pop - t) / 0.18 + 0.4) : 0
    let crater = popped ? 1 - sm(BEATS.harvest.pop, BEATS.harvest.craterEnd, t) : sm(BEATS.harvest.anticipate, BEATS.harvest.pop, t)
    return HarvestPose(sx: sx, sy: sy, lift: 30 * pull, shake: rustle, crater: crater * (popped ? 1 : 0.7), popped: popped, done: t >= BEATS.harvest.craterEnd)
}

public struct StageMorph { public var oldAlpha, oldScale, sx, sy, alpha: Double; public var done: Bool }
public func stageMorph(_ t: Double) -> StageMorph {
    let k = clamp01(t / BEATS.stage.dur)
    let e = backOut(clamp01(k * 1.25), 2.0)
    return StageMorph(oldAlpha: 1 - clamp01(k * 2.4), oldScale: 1 + 0.07 * k,
                      sx: 0.8 + 0.2 * e + 0.03 * sin(k * 9) * (1 - k), sy: 0.5 + 0.5 * e,
                      alpha: clamp01(k * 4), done: k >= 1)
}
public struct SproutPop { public var sx, sy, alpha: Double; public var done: Bool }
public func sproutPop(_ t: Double, dur: Double = 0.6) -> SproutPop {
    let k = clamp01(t / dur)
    let e = backOut(k, 2.1)
    return SproutPop(sx: 0.45 + 0.55 * e, sy: 0.12 + 0.88 * e, alpha: clamp01(k * 6), done: k >= 1)
}
public func wind(_ t: Double, _ x: Double, _ phase: Double) -> Double {
    let g = max(0, sin(t * 0.55 - x * 0.007))
    return sin(t * 1.4 + phase * 3) * 0.018 + g * g * g * 0.03 * sin(t * 3.1 + phase)
}

public struct HeroPose { public var lean, sx, sy, lift: Double }
public func heroPose(_ kind: String, _ t: Double, _ dur: Double = 1) -> HeroPose {
    func env(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> Double { sm(a, b, t) * (1 - sm(c, d, t)) }
    if kind == "sow" {
        let e = env(0, 0.14, 1.0, 1.3)
        let bob = 0.6 + 0.4 * sin(t * 15)
        return HeroPose(lean: 0.02 * e, sx: 1, sy: 1 - 0.015 * e * bob, lift: 0)
    }
    if kind == "water" {
        let e = env(0, 0.18, max(0.3, dur - 0.3), dur)
        let tilt = sin(t * 7) * 0.012 * e
        return HeroPose(lean: 0.02 * e + tilt, sx: 1, sy: 1, lift: 0)
    }
    if kind == "harvest" {
        let hop = t > BEATS.harvest.pop ? sin(clamp01((t - BEATS.harvest.pop) / 0.4) * Double.pi) * 14 : 0
        return HeroPose(lean: 0, sx: 1, sy: 1, lift: hop)
    }
    return HeroPose(lean: 0, sx: 1, sy: 1, lift: 0)
}

public func damp(_ p: HeroPose, _ m: Double) -> HeroPose {
    if m >= 1 { return p }
    return HeroPose(lean: p.lean * m, sx: 1 + (p.sx - 1) * m, sy: 1 + (p.sy - 1) * m, lift: p.lift * m)
}
public func dampDict(_ p: [String: Double], _ m: Double) -> [String: Double] {
    if m >= 1 { return p }
    var o = p
    for k in ["sx", "sy"] where o[k] != nil { o[k] = 1 + (o[k]! - 1) * m }
    for k in ["lean", "lift", "shake"] where o[k] != nil { o[k]! *= m }
    return o
}
