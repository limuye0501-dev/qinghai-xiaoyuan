import Foundation

/// JavaScript `JSON.stringify` / `JSON.parse` for the save checksum.
/// Object key order is preserved. Numbers that are integers print without a fraction.
public enum JSONValue {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([(String, JSONValue)])

    public var object: [(String, JSONValue)]? {
        if case .object(let p) = self { return p }
        return nil
    }
    public var array: [JSONValue]? {
        if case .array(let a) = self { return a }
        return nil
    }
    public func key(_ k: String) -> JSONValue? {
        object?.first { $0.0 == k }?.1
    }
    public var str: String? { if case .string(let s) = self { return s }; return nil }
    public var bool: Bool? { if case .bool(let b) = self { return b }; return nil }
    public var num: Double? { if case .number(let n) = self { return n }; return nil }
    public var int: Int? { num.map { Int(jsRound($0)) } }
    public var isNull: Bool { if case .null = self { return true }; return false }
}

public func jsRound(_ x: Double) -> Double {
    if x.isNaN || x.isInfinite { return x }
    return Foundation.floor(x + 0.5)
}

public func jsFNV(_ s: String) -> String {
    var h = Int32(bitPattern: 2_166_136_261)
    for u in s.utf16 {
        h ^= Int32(u)
        h = h &* 16_777_619
    }
    return String(UInt32(bitPattern: h), radix: 16)
}

public func jsStringify(_ v: JSONValue) -> String {
    switch v {
    case .null: return "null"
    case .bool(let b): return b ? "true" : "false"
    case .number(let n): return jsNumberString(n)
    case .string(let s): return "\"" + jsEscape(s) + "\""
    case .array(let a): return "[" + a.map(jsStringify).joined(separator: ",") + "]"
    case .object(let p): return "{" + p.map { "\"" + jsEscape($0.0) + "\":" + jsStringify($0.1) }.joined(separator: ",") + "}"
    }
}

private func jsNumberString(_ n: Double) -> String {
    if n.isNaN { return "null" }
    if n.isInfinite { return "null" }
    if n == 0 { return n.sign == .minus ? "-0" : "0" }
    if n.rounded(.towardZero) == n, abs(n) < 9_007_199_254_740_992 {
        return String(Int64(n))
    }
    // Shortest round-trip, matching JSON.stringify for ordinary values.
    var s = String(n)
    if s.contains("e") || s.contains("E") { return s }
    if !s.contains(".") { s += ".0" }
    return s
}

private func jsEscape(_ s: String) -> String {
    var o = ""
    for u in s.utf16 {
        switch u {
        case 0x22: o += "\\\""
        case 0x5C: o += "\\\\"
        case 0x08: o += "\\b"
        case 0x0C: o += "\\f"
        case 0x0A: o += "\\n"
        case 0x0D: o += "\\r"
        case 0x09: o += "\\t"
        case ..<0x20:
            o += String(format: "\\u%04x", u)
        default:
            o.append(String(utf16CodeUnits: [u], count: 1))
        }
    }
    return o
}

public func jsParse(_ text: String) -> JSONValue? {
    var p = Parser(Array(text.utf16))
    guard let v = p.parseValue() else { return nil }
    p.skip()
    return p.i == p.s.count ? v : nil
}

private struct Parser {
    let s: [UInt16]
    var i = 0
    init(_ s: [UInt16]) { self.s = s }
    mutating func skip() { while i < s.count && (s[i] == 32 || s[i] == 9 || s[i] == 10 || s[i] == 13) { i += 1 } }
    mutating func parseValue() -> JSONValue? {
        skip()
        guard i < s.count else { return nil }
        switch s[i] {
        case 110: // n
            guard consume("null") else { return nil }
            return .null
        case 116:
            guard consume("true") else { return nil }
            return .bool(true)
        case 102:
            guard consume("false") else { return nil }
            return .bool(false)
        case 34: return parseString().map { .string($0) }
        case 91: return parseArray()
        case 123: return parseObject()
        default: return parseNumber().map { .number($0) }
        }
    }
    mutating func consume(_ lit: String) -> Bool {
        let u = Array(lit.utf16)
        guard i + u.count <= s.count else { return false }
        for k in 0..<u.count where s[i + k] != u[k] { return false }
        i += u.count
        return true
    }
    mutating func parseArray() -> JSONValue? {
        i += 1
        var a: [JSONValue] = []
        skip()
        if i < s.count && s[i] == 93 { i += 1; return .array(a) }
        while true {
            guard let v = parseValue() else { return nil }
            a.append(v)
            skip()
            guard i < s.count else { return nil }
            if s[i] == 93 { i += 1; return .array(a) }
            if s[i] != 44 { return nil }
            i += 1
        }
    }
    mutating func parseObject() -> JSONValue? {
        i += 1
        var p: [(String, JSONValue)] = []
        skip()
        if i < s.count && s[i] == 125 { i += 1; return .object(p) }
        while true {
            skip()
            guard i < s.count, s[i] == 34, let k = parseString() else { return nil }
            skip()
            guard i < s.count, s[i] == 58 else { return nil }
            i += 1
            guard let v = parseValue() else { return nil }
            p.append((k, v))
            skip()
            guard i < s.count else { return nil }
            if s[i] == 125 { i += 1; return .object(p) }
            if s[i] != 44 { return nil }
            i += 1
        }
    }
    mutating func parseString() -> String? {
        guard i < s.count, s[i] == 34 else { return nil }
        i += 1
        var units: [UInt16] = []
        while i < s.count {
            let c = s[i]
            i += 1
            if c == 34 { return String(utf16CodeUnits: units, count: units.count) }
            if c == 92 {
                guard i < s.count else { return nil }
                let e = s[i]; i += 1
                switch e {
                case 34: units.append(34)
                case 92: units.append(92)
                case 47: units.append(47)
                case 98: units.append(8)
                case 102: units.append(12)
                case 110: units.append(10)
                case 114: units.append(13)
                case 116: units.append(9)
                case 117:
                    guard i + 4 <= s.count else { return nil }
                    let hex = String(utf16CodeUnits: Array(s[i..<i+4]), count: 4)
                    i += 4
                    guard let v = UInt16(hex, radix: 16) else { return nil }
                    units.append(v)
                default: return nil
                }
            } else {
                units.append(c)
            }
        }
        return nil
    }
    mutating func parseNumber() -> Double? {
        let start = i
        if i < s.count && s[i] == 45 { i += 1 }
        while i < s.count && s[i] >= 48 && s[i] <= 57 { i += 1 }
        if i < s.count && s[i] == 46 {
            i += 1
            while i < s.count && s[i] >= 48 && s[i] <= 57 { i += 1 }
        }
        if i < s.count && (s[i] == 101 || s[i] == 69) {
            i += 1
            if i < s.count && (s[i] == 43 || s[i] == 45) { i += 1 }
            while i < s.count && s[i] >= 48 && s[i] <= 57 { i += 1 }
        }
        guard i > start else { return nil }
        let slice = String(utf16CodeUnits: Array(s[start..<i]), count: i - start)
        return Double(slice)
    }
}

public func J(_ pairs: (String, JSONValue)...) -> JSONValue { .object(pairs) }
public func JA(_ xs: JSONValue...) -> JSONValue { .array(xs) }
public func JN(_ x: Double) -> JSONValue { .number(x) }
public func JS(_ s: String) -> JSONValue { .string(s) }
