import Foundation

public enum WALK {
    public static let speed = 620.0
    public static let maxTrip = 1.7
    public static let stride = 70.0
    public static let idleSec = 2.4
    public static let rushPerTask = 0.45
    public static let rushMax = 2.4
}

public struct Pt: Equatable {
    public var x: Double
    public var y: Double
    public init(_ x: Double, _ y: Double) { self.x = x; self.y = y }
    public init(x: Double, y: Double) { self.x = x; self.y = y }
}
public struct Stand {
    public var x, y: Double
    public var via: Pt?
    public var col: Int?
    public var row: Int?
    public var home = false
    public var pier = false
    public var face: Int?
    public init(x: Double, y: Double, via: Pt? = nil, col: Int? = nil, row: Int? = nil, home: Bool = false, pier: Bool = false) {
        self.x = x; self.y = y; self.via = via; self.col = col; self.row = row; self.home = home; self.pier = pier
    }
}
public struct HeroTask {
    public var plot: Int?
    public var kind: String
    public var stand: Stand
    public var dur: Double
    public var run: (() -> Void)?
    public init(plot: Int?, kind: String, stand: Stand, dur: Double, run: (() -> Void)? = nil) {
        self.plot = plot; self.kind = kind; self.stand = stand; self.dur = dur; self.run = run
    }
}

private func dist(_ a: Pt, _ b: Pt) -> Double { hypot(a.x - b.x, a.y - b.y) }

public struct RidgeField {
    public var ridgeX: (Int, Double) -> Double
    public init(ridgeX: @escaping (Int, Double) -> Double) { self.ridgeX = ridgeX }
}

public func routeAlongRidges(_ F: RidgeField, _ from: Stand, _ to: Stand) -> [Pt] {
    func colX(_ c: Int, _ y: Double) -> Double { c <= 0 ? F.ridgeX(0, y) - 4 : F.ridgeX(c, y) }
    if to.pier || from.pier {
        if from.home || from.pier { return [Pt(from.x, from.y), Pt(to.x, from.y), Pt(to.x, to.y)] }
        if to.home || to.pier {
            if let via = from.via {
                let cx = colX(from.col ?? 0, via.y)
                return [Pt(via.x, via.y), Pt(cx, via.y), Pt(cx, to.y), Pt(to.x, to.y)]
            }
            return [Pt(from.x, from.y), Pt(from.x, to.y), Pt(to.x, to.y)]
        }
    }
    if from.home {
        let v = fromVia(to)
        let cx = colX(to.col ?? 0, v.y)
        return [Pt(cx, from.y), Pt(cx, v.y), Pt(v.x, v.y), Pt(to.x, to.y)]
    }
    if to.home {
        guard let via = from.via else { return [Pt(from.x, to.y), Pt(to.x, to.y)] }
        let cx = colX(from.col ?? 0, via.y)
        return [Pt(via.x, via.y), Pt(cx, via.y), Pt(cx, to.y), Pt(to.x, to.y)]
    }
    guard let toVia = to.via else { return [Pt(to.x, to.y)] }
    guard let fromViaPt = from.via else { return [Pt(toVia.x, toVia.y), Pt(to.x, to.y)] }
    if abs(fromViaPt.y - toVia.y) < 40 { return [Pt(fromViaPt.x, fromViaPt.y), Pt(toVia.x, toVia.y), Pt(to.x, to.y)] }
    let cx = colX(to.col ?? 0, fromViaPt.y)
    let cx2 = colX(to.col ?? 0, toVia.y)
    return [Pt(fromViaPt.x, fromViaPt.y), Pt(cx, fromViaPt.y), Pt(cx2, toVia.y), Pt(toVia.x, toVia.y), Pt(to.x, to.y)]
}
private func fromVia(_ to: Stand) -> Pt { to.via ?? Pt(to.x, to.y) }

public final class HeroCtl {
    public var pos: Pt?
    public var at: Stand?
    public var state = "home"
    public var queue: [HeroTask] = []
    public var cur: HeroTask?
    public var path: [Pt] = []
    public var t = 0.0
    public var idleT = 0.0
    public var face = 1
    public var phase = 0.0
    public var moving = false
    public var speed = WALK.speed
    public init() {}
    public var busy: Bool { state != "home" || !queue.isEmpty }
    public func push(_ task: HeroTask) { queue.append(task); idleT = 0 }
    public func rush() -> Double {
        let sub = state == "toTask" ? 0 : 1
        return min(WALK.rushMax, 1 + WALK.rushPerTask * Double(max(0, queue.count - sub)))
    }
    private func fromStand() -> Stand {
        if let at, let pos { return Stand(x: pos.x, y: pos.y, via: at.via, col: at.col, row: at.row) }
        if let pos { return Stand(x: pos.x, y: pos.y) }
        return Stand(x: 0, y: 0)
    }
    private func begin(_ route: (Stand, Stand) -> [Pt], fromHome: Bool) {
        cur = queue.removeFirst()
        let origin: Stand
        if fromHome, let pos { origin = Stand(x: pos.x, y: pos.y, home: true) }
        else { origin = fromStand() }
        path = route(origin, cur!.stand)
        state = "toTask"
        at = cur!.stand
        var len = 0.0
        var p = pos ?? Pt(0, 0)
        for q in path { len += dist(p, q); p = q }
        speed = max(WALK.speed, len / WALK.maxTrip)
    }
    private func walk(_ dt: Double, _ onArrive: () -> Void) {
        var rem = speed * dt * rush()
        while !path.isEmpty {
            let q = path[0]
            let d = dist(pos!, q)
            if d > 0.5 && abs(q.x - pos!.x) > 0.5 { face = q.x > pos!.x ? 1 : -1 }
            if d <= rem {
                pos = q
                rem -= d
                path.removeFirst()
                phase += d / WALK.stride
            } else {
                pos = Pt(pos!.x + (q.x - pos!.x) * rem / d, pos!.y + (q.y - pos!.y) * rem / d)
                phase += rem / WALK.stride
                rem = 0
                break
            }
        }
        if path.isEmpty { onArrive() } else { moving = true }
    }
    public func update(_ dt: Double, home: () -> Stand, route: (Stand, Stand) -> [Pt], idleSec: Double) {
        moving = false
        switch state {
        case "home":
            if !queue.isEmpty {
                let h = home()
                pos = Pt(h.x, h.y)
                face = 1
                begin(route, fromHome: true)
            }
        case "toTask":
            walk(dt) {
                self.state = "work"
                self.t = 0
                self.face = 1
                self.cur?.run?()
            }
        case "work":
            t += dt
            if t >= (cur?.dur ?? 0) {
                cur = nil
                if !queue.isEmpty { begin(route, fromHome: false) }
                else { state = "idle"; idleT = 0 }
            }
        case "idle":
            idleT += dt
            if !queue.isEmpty { begin(route, fromHome: false) }
            else if idleT > idleSec {
                state = "toHome"
                path = route(fromStand(), home())
                speed = WALK.speed * 1.1
                at = nil
            }
        case "toHome":
            if !queue.isEmpty { begin(route, fromHome: false); break }
            if !path.isEmpty {
                let h = home()
                path[path.count - 1] = Pt(h.x, h.y)
            }
            walk(dt) {
                self.pos = nil
                self.at = nil
                self.state = "home"
                self.face = 1
            }
        default: break
        }
    }
}
