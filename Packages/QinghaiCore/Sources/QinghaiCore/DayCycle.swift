import Foundation

public enum DAYCYCLE {
    public static let dawn: [Double] = [4.8, 6.3, 8.4]
    public static let golden: [Double] = [15.6, 17.9, 19.7]
    public static let night: [Double] = [19.2, 20.6, 4.6, 6.0]
}

private func ioDay(_ x: Double) -> Double { x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x) }
private func bump(_ h: Double, _ a: [Double]) -> Double {
    if h <= a[0] || h >= a[2] { return 0 }
    return h < a[1] ? ioDay((h - a[0]) / (a[1] - a[0])) : 1 - ioDay((h - a[1]) / (a[2] - a[1]))
}
public func wrapHour(_ h: Double) -> Double { let x = h.truncatingRemainder(dividingBy: 24); return x < 0 ? x + 24 : x }

public func nightK(_ hour: Double) -> Double {
    let a = DAYCYCLE.night
    let h = wrapHour(hour)
    if h >= a[1] || h < a[2] { return 1 }
    if h >= a[0] { return ioDay((h - a[0]) / (a[1] - a[0])) }
    if h < a[3] { return 1 - ioDay((h - a[2]) / (a[3] - a[2])) }
    return 0
}

public struct DayLight {
    public var hour, night, dawn, golden, day: Double
    public var name: String
}
public func dayLight(_ hour: Double) -> DayLight {
    let h = wrapHour(hour)
    let night = nightK(h)
    let dawn = bump(h, DAYCYCLE.dawn) * (1 - night * 0.6)
    let golden = bump(h, DAYCYCLE.golden) * (1 - night * 0.7)
    let day = max(0, 1 - night - dawn - golden)
    let name = night > 0.5 ? "night" : golden > 0.35 ? "golden" : dawn > 0.35 ? "dawn" : "day"
    return DayLight(hour: h, night: night, dawn: dawn, golden: golden, day: day, name: name)
}
