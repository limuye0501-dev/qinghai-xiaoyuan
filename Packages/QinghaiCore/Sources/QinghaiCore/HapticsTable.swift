import Foundation

public struct HapticTier { public var web: [Int]; public var ios: String }
public let HAPTIC_TIERS: [String: HapticTier] = [
    "selection": .init(web: [4], ios: "selection"),
    "light": .init(web: [7], ios: "impact.light"),
    "soft": .init(web: [10], ios: "impact.soft"),
    "rigid": .init(web: [14], ios: "impact.rigid@0.7"),
    "medium": .init(web: [18], ios: "impact.medium"),
    "success": .init(web: [10, 50, 16], ios: "notification.success"),
    "warning": .init(web: [8, 40, 8], ios: "notification.warning")
]
private let HAPTIC_ACTIONS: [String: String] = [
    "tap": "selection", "open": "selection", "select": "selection",
    "plant": "rigid", "dig": "rigid", "pat": "light", "sprout": "light",
    "water": "soft", "stage": "light", "ripe": "light",
    "grip": "soft", "pop": "medium", "coin": "light",
    "basket": "soft", "unlock": "success", "purchase": "success", "error": "warning", "cat": "selection",
    "cast": "soft", "bite": "rigid", "reel": "medium", "fishCatch": "success", "fishMiss": "light",
    "chop": "rigid", "stir": "soft", "plate": "medium", "cookDone": "success", "decorPlace": "medium"
]
public func hapticTier(_ action: String) -> String { HAPTIC_ACTIONS[action] ?? "light" }
