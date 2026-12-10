import Foundation
import UIKit
import QinghaiCore

// Display-time localization.
// Game data, saves and logic keep their Chinese source text (names double as ids, e.g. an order's `who`),
// so we only translate when drawing. Keys in Localizable.strings are the Chinese source strings;
// zh-Hans falls through to the key itself.

/// Translate a Chinese source string for display. Unknown strings come back unchanged, so calling it twice is harmless.
func tr(_ s: String) -> String {
    guard !s.isEmpty else { return s }
    return Bundle.main.localizedString(forKey: s, value: s, table: nil)
}

/// Translate a format key (Chinese source with %ld / %@ / %1$@ placeholders), then fill it in.
func trf(_ key: String, _ args: CVarArg...) -> String {
    String(format: tr(key), locale: Locale.current, arguments: args)
}

enum Lang {
    /// The localization the bundle actually picked (follows the device / per-app language setting).
    static let code: String = Bundle.main.preferredLocalizations.first ?? "zh-Hans"
    static var isSimplifiedChinese: Bool { code == "zh-Hans" || code.hasPrefix("zh-Hans") }
    static var isTraditionalChinese: Bool { code.hasPrefix("zh-Hant") }
}

/// Coin counter text. Chinese keeps 万/亿; other languages use compact K / M / B.
func coinText(_ n: Int) -> String {
    if Lang.isSimplifiedChinese { return formatCoins(n) }
    if Lang.isTraditionalChinese {
        return formatCoins(n).replacingOccurrences(of: "万", with: "萬").replacingOccurrences(of: "亿", with: "億")
    }
    let n = max(0, n)
    if n < 100_000 { return String(n) }
    func short(_ v: Double, _ unit: String) -> String {
        let s = String(format: "%.1f", v)
        return (s.hasSuffix(".0") ? String(s.dropLast(2)) : s) + unit
    }
    if n < 1_000_000 { return short(Double(n) / 1e3, "K") }
    if n < 1_000_000_000 { return short(Double(n) / 1e6, "M") }
    return short(Double(n) / 1e9, "B")
}
