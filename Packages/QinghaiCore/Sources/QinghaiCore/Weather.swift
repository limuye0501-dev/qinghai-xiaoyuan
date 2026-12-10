import Foundation

public let WEATHERS = ["clear", "rain", "snow"]

public func dayHash(_ dayKey: String) -> Double {
    var h = Int32(bitPattern: 2_166_136_261)
    for u in dayKey.utf16 {
        h ^= Int32(u)
        h = h &* 16_777_619
    }
    h ^= Int32(bitPattern: UInt32(bitPattern: h) >> 16)
    h = h &* Int32(bitPattern: 0x85ebca6b)
    h ^= Int32(bitPattern: UInt32(bitPattern: h) >> 13)
    h = h &* Int32(bitPattern: 0xc2b2ae35)
    h ^= Int32(bitPattern: UInt32(bitPattern: h) >> 16)
    return Double(UInt32(bitPattern: h)) / 4_294_967_296.0
}

public func weatherWeights(_ dayKey: String) -> (clear: Double, rain: Double, snow: Double) {
    let m = Int(dayKey.split(separator: "-").dropFirst().first.map(String.init) ?? "") ?? 6
    let W = C().weather
    if m == 12 || m <= 2 { return (W.winter.clear, W.winter.rain, W.winter.snow) }
    if m >= 6 && m <= 8 { return (W.summer.clear, W.summer.rain, W.summer.snow) }
    return (W.default.clear, W.default.rain, W.default.snow)
}

private func rawWeather(_ dayKey: String, _ u: Double) -> String {
    let w = weatherWeights(dayKey)
    let table = [("clear", w.clear), ("rain", w.rain), ("snow", w.snow)]
    var acc = 0.0
    for (k, v) in table {
        acc += v
        if u < acc { return k }
    }
    return "clear"
}

public func prevDayKey(_ dayKey: String) -> String? {
    let p = dayKey.split(separator: "-").compactMap { Int($0) }
    guard p.count == 3 else { return nil }
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(secondsFromGMT: 0)!
    var c = DateComponents()
    c.year = p[0]; c.month = p[1]; c.day = p[2]; c.hour = 12
    guard let date = cal.date(from: c), let prev = cal.date(byAdding: .day, value: -1, to: date) else { return nil }
    let y = cal.component(.year, from: prev)
    let m = cal.component(.month, from: prev)
    let d = cal.component(.day, from: prev)
    return String(format: "%04d-%02d-%02d", y, m, d)
}

private func pickWeatherNoChain(_ dayKey: String) -> String {
    let k = rawWeather(dayKey, dayHash(dayKey))
    let p = prevDayKey(dayKey)
    let pp = p.flatMap(prevDayKey)
    if k != "clear", let p, let pp, rawWeather(p, dayHash(p)) == k, rawWeather(pp, dayHash(pp)) == k { return "clear" }
    return k
}

public func pickWeather(_ dayKey: String, _ rand01: Double? = nil) -> String {
    let k = rawWeather(dayKey, rand01 ?? dayHash(dayKey))
    if k == "clear" || rand01 != nil { return k }
    guard let p1 = prevDayKey(dayKey), let p2 = prevDayKey(p1) else { return k }
    if rawWeather(p1, dayHash(p1)) == k && rawWeather(p2, dayHash(p2)) == k && pickWeatherNoChain(p2) == k { return "clear" }
    return k
}

public struct WeatherInfo {
    public var kind: String
    public var label: String
    public var growthMul: Double
    public var rainSoakSec: Double
    public var rains: Bool
    public var snows: Bool
    public var clear: Bool
}
public func weatherInfo(_ kind: String) -> WeatherInfo {
    let k = WEATHERS.contains(kind) ? kind : "clear"
    let Cfg = C().weather
    return WeatherInfo(
        kind: k,
        label: Cfg.labels[k] ?? k,
        growthMul: k == "snow" ? Cfg.snowGrowthMul : 1,
        rainSoakSec: Cfg.rainSoakSec,
        rains: k == "rain",
        snows: k == "snow",
        clear: k == "clear"
    )
}

public struct Drop { public var x, y, z, len, vx, vy: Double }
public final class RainSim {
    public var list: [Drop] = []
    public var n: Int
    public init(_ n: Int = 70) { self.n = n }
    private func spawn(_ W: Double, _ H: Double) -> Drop {
        let deep = Double.random(in: 0..<1)
        return Drop(
            x: Double.random(in: 0..<1) * (W + 240) - 40,
            y: -20 - Double.random(in: 0..<1) * H * 0.4,
            z: 0.35 + deep * 0.65,
            len: 10 + (1 - deep) * 18,
            vx: -110 - (1 - deep) * 90,
            vy: 520 + (1 - deep) * 480
        )
    }
    public func update(_ dt: Double, _ W: Double, _ H: Double, _ active: Bool) {
        if !active { list.removeAll(); return }
        while list.count < n { list.append(spawn(W, H)) }
        for i in list.indices {
            list[i].x += list[i].vx * dt
            list[i].y += list[i].vy * dt
            if list[i].y > H + 30 || list[i].x < -60 {
                var d = spawn(W, H)
                d.y = -30 - Double.random(in: 0..<1) * 80
                list[i] = d
            }
        }
    }
}

public struct Flake { public var x, y, z, r, vx, vy, ph: Double }
public final class SnowSim {
    public var list: [Flake] = []
    public var n: Int
    public init(_ n: Int = 48) { self.n = n }
    private func spawn(_ W: Double, _ H: Double) -> Flake {
        let deep = Double.random(in: 0..<1)
        return Flake(
            x: Double.random(in: 0..<1) * (W + 60) - 30,
            y: -20 - Double.random(in: 0..<1) * H * 0.5,
            z: 0.4 + deep * 0.6,
            r: 2.2 + (1 - deep) * 4.2,
            vx: -8 + Double.random(in: 0..<1) * 16,
            vy: 28 + (1 - deep) * 42,
            ph: Double.random(in: 0..<1) * Double.pi * 2
        )
    }
    public func update(_ dt: Double, _ W: Double, _ H: Double, _ active: Bool) {
        if !active { list.removeAll(); return }
        let fresh = list.isEmpty
        while list.count < n {
            var f = spawn(W, H)
            if fresh { f.y = Double.random(in: 0..<1) * H }
            list.append(f)
        }
        for i in list.indices {
            list[i].ph += dt * 1.4
            list[i].x += (list[i].vx + sin(list[i].ph) * 18) * dt
            list[i].y += list[i].vy * dt
            if list[i].y > H + 20 || list[i].x < -40 || list[i].x > W + 40 {
                var f = spawn(W, H)
                f.y = -20 - Double.random(in: 0..<1) * 60
                list[i] = f
            }
        }
    }
}
