import Foundation

public enum CINE {
    public static let zoom = 1.74
    public static let inT = 0.6
    public static let outT = 0.6
    public static let skipOutT = 0.25
    public static let push = 0.06
    public static let drift = 5.0
    public static let anchorX = 0.5
    public static let anchorY = 0.53
    public enum slow { public static let scale = 0.5, dur = 0.4, rampIn = 0.07, rampOut = 0.18 }
    public static let maxHold = 6.0
    public static let gradeMax = ["full": 1.0, "light": 0.55, "fade": 0.8]
    public static let gapSec = 30.0
    public static let rapidSec = 8.0
}

private func io(_ t: Double) -> Double { let t = clamp01(t); return t * t * (3 - 2 * t) }

public struct CineView { public var z, ax, ay, fx, fy: Double }

public final class Cine {
    public var kind: String?
    public var plot = -1
    public var state = "idle"
    public var c = 0.0
    public var o = 0.0
    public var p = 0.0
    public var p0 = 0.0
    public var outDur = CINE.outT
    public var slowT = -1.0
    public var hold = 0.0
    public init() {}
    public var active: Bool { state != "idle" }
    public var zooming: Bool { active && kind == "full" }
    public var blocksInput: Bool { zooming && p > 0.15 }
    public func reset() { kind = nil; plot = -1; state = "idle"; c = 0; o = 0; p = 0; p0 = 0; outDur = CINE.outT; slowT = -1; hold = 0 }
    public func start(_ kind: String, _ plot: Int) { reset(); self.kind = kind; self.plot = plot; state = "in" }
    public func popped() { if kind == "full" { slowT = 0 } }
    public func finish() {
        if state == "in" || state == "hold" { p0 = p; state = "out"; o = 0; outDur = CINE.outT }
    }
    public func skip() {
        if active {
            if state != "out" { p0 = p; state = "out"; o = 0 }
            outDur = CINE.skipOutT
            slowT = -1
        }
    }
    public func update(_ dt: Double) {
        if !active { return }
        c += dt
        if slowT >= 0 { slowT += dt }
        if state == "in" {
            p = io(c / CINE.inT)
            if c >= CINE.inT { state = "hold" }
        } else if state == "hold" {
            p = 1
            hold += dt
            if hold > CINE.maxHold { finish() }
        }
        if state == "out" {
            o += dt
            p = p0 * (1 - io(o / outDur))
            if o >= outDur { reset() }
        }
    }
    public var timeScale: Double {
        if slowT < 0 { return 1 }
        let t = slowT
        if t < CINE.slow.rampIn { return 1 + (CINE.slow.scale - 1) * io(t / CINE.slow.rampIn) }
        if t < CINE.slow.rampIn + CINE.slow.dur { return CINE.slow.scale }
        let u = (t - CINE.slow.rampIn - CINE.slow.dur) / CINE.slow.rampOut
        return u >= 1 ? 1 : CINE.slow.scale + (1 - CINE.slow.scale) * io(u)
    }
    public var grade: Double { active ? p * (CINE.gradeMax[kind ?? ""] ?? 1) : 0 }
    public func view(_ F: Pt, _ W: Double, _ H: Double) -> CineView? {
        if !zooming || p <= 0.0005 { return nil }
        let holdK = state == "idle" ? 0 : clamp01((c - CINE.inT) / 1.6)
        let z = 1 + (CINE.zoom - 1) * p + CINE.push * holdK * p
        let Tx = CINE.anchorX * W, Ty = CINE.anchorY * H
        let k = p
        var ax = F.x + (Tx - F.x) * k + sin(c * 0.9) * CINE.drift * k
        var ay = F.y + (Ty - F.y) * k + cos(c * 0.7) * CINE.drift * 0.6 * k
        ax = clamp01(ax, W - z * (W - F.x), z * F.x)
        ay = clamp01(ay, H - z * (H - F.y), z * F.y)
        return CineView(z: z, ax: ax, ay: ay, fx: F.x, fy: F.y)
    }
}

public struct CineContext {
    public var enabled: Bool
    public var motion: Double
    public var firstOfCrop: Bool
    public var sinceLastHarvest: Double
    public var busy: Bool
    public var active: Bool
    public init(enabled: Bool, motion: Double, firstOfCrop: Bool, sinceLastHarvest: Double, busy: Bool, active: Bool) {
        self.enabled = enabled; self.motion = motion; self.firstOfCrop = firstOfCrop
        self.sinceLastHarvest = sinceLastHarvest; self.busy = busy; self.active = active
    }
}
public func chooseCine(_ ctx: CineContext) -> String {
    if !ctx.enabled { return "none" }
    if ctx.motion < 1 { return ctx.busy ? "none" : "fade" }
    if ctx.busy { return ctx.active ? "none" : "light" }
    if ctx.sinceLastHarvest < CINE.rapidSec { return "light" }
    return ctx.firstOfCrop || ctx.sinceLastHarvest > CINE.gapSec ? "full" : "light"
}
