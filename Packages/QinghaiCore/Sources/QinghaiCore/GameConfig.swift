import Foundation

public struct GameConfig: Decodable {
    public struct Design: Decodable { public var width: Double; public var minHeight: Double }
    public struct Economy: Decodable { public var startCoins: Int; public var unlockBase: Double; public var unlockGrowth: Double }
    public struct Growth: Decodable { public var timeScale: Double; public var firstSec: Double; public var stageEdges: [Double]; public var offlineMaxMs: Double }
    public struct Plots: Decodable {
        public var rows: [Int]
        public var initialUnlocked: [Int]
        public var unlockOrder: [Int]
        public var width: Double
        public var stretchY: Double
        public var fieldBorder: Double
        public var fieldRidge: Double
        public var rowH0: Double
        public var rowGrow: Double
        public var fieldTopY: Double
        public var cropMul: Double
        public var cropBaseDy: Double
        public var maxCropH: Double
    }
    public struct Crop: Decodable, Equatable {
        public var id: String
        public var name: String
        public var growSec: Double
        public var seedCost: Int
        public var sell: Int
        public var yield: Int
        public var scale: Double
    }
    public struct Fish: Decodable {
        public var id: String
        public var name: String
        public var rarity: String
        public var weight: Double
        public var sell: Int
        public var color: String
        public var cm: [Double]
        public var when: String?
        public var full: Bool?
        public var hint: String?
        public var isFull: Bool { full == true }
    }
    public struct Dish: Decodable {
        public var id: String
        public var name: String
        public var sell: Int
        public var color: String
        public var ingredients: [String: Int]
        public var orderable: Bool?
        public var full: Bool?
        public var vessel: String?
        public var teach: String?
        public var isFull: Bool { full == true }
        public var isOrderable: Bool { orderable != false }
    }
    public struct CookStep: Decodable { public var id: String; public var label: String; public var cta: String; public var sec: Double }
    public struct Cooking: Decodable {
        public var steps: [CookStep]
        public var earlyTapAt: Double
        public var rmScale: Double
        public var dishChance: Double
    }
    public struct Person: Decodable {
        public var name: String
        public var short: String
        public var face: String
        public var notes: [String]
        public var fishNotes: [String]?
        public var friendGift: String
        public var friendLines: [String]
        public var dishNotes: [String]?
        public var thanks: [String]
    }
    public struct Orders: Decodable {
        public var tipRate: Double
        public var tipFloor: Double
        public var countMin: Int
        public var countMax: Int
        public var refreshAwayMs: Double
        public var friendLevels: [Int]
        public var friendCoins: [Int]
        public var fishChance: Double
        public var people: [Person]
    }
    public struct Project: Decodable {
        public var id: String
        public var name: String
        public var price: Int
        public var icon: String
        public var face: String
        public var who: String
        public var desc: String
        public var thanks: String
        public var full: Bool?
        public var isFull: Bool { full == true }
    }
    public struct Decor: Decodable {
        public var id: String
        public var name: String
        public var price: Int
        public var fx: Double?
        public var fy: Double?
        public var size: Double
        public var glow: Bool
        public var desc: String
        public var full: Bool?
        public var cat: Bool?
        public var months: [Int]?
        public var snowOnly: Bool?
        public var reward: Bool?
        public var isFull: Bool { full == true }
        public var isReward: Bool { reward == true }
    }
    public struct Find: Decodable { public var id: String; public var name: String; public var sell: Int; public var weight: Double }
    public struct BookReward: Decodable { public var at: Int; public var coins: Int?; public var decor: String?; public var label: String }
    public struct Beach: Decodable { public var perDay: Int; public var catGiftMinMs: Double }
    public struct IAP: Decodable {
        public var productId: String
        public var priceLabel: String
        public var gatedCrops: [String]
        public var gatedPlots: [Int]
        public var stubDelayMs: Double
        public var preview: [[String]]
    }
    public struct Weather: Decodable {
        public struct Weights: Decodable { public var clear: Double; public var rain: Double; public var snow: Double }
        public var `default`: Weights
        public var winter: Weights
        public var summer: Weights
        public var rainSoakSec: Double
        public var snowGrowthMul: Double
        public var labels: [String: String]
    }
    public struct Fishing: Decodable {
        public var castSec: Double
        public var waitSec: [Double]
        public var biteWindowSec: Double
        public var reelSec: Double
        public var missSec: Double
        public var catchHoldSec: Double
        public struct Pier: Decodable { public var fx: Double; public var fy: Double }
        public var pier: Pier
    }
    public struct BG: Decodable {
        public var xSqueeze: Double
        public var lawn: [[Double]]
        public struct Stand: Decodable { public var fy: Double; public var heroX: Double; public var catFy: Double; public var catDx: Double }
        public var stand: Stand
        public var sea: [Double]
    }
    public struct Festival: Decodable {
        public var weekday: Int
        public var sway: Double
        public var swayHz: Double
        public var flicker: Double
        public var strings: [[[Double]]]
        public var perString: Int
        public var poleH: Double
        public var colors: [String]
    }
    public struct Lighthouse: Decodable {
        public var foot: [Double]
        public var h: Double
        public var lamp: [Double]
        public var sink: Double
    }
    public struct HeroDef: Decodable { public var id: String; public var name: String }
    public struct Chars: Decodable { public var heroScale: Double; public var catScale: Double }
    public struct SaveCfg: Decodable { public var key: String; public var autosaveMs: Double; public var throttleMs: Double }
    public struct Colors: Decodable {
        public var ink: String; public var inkSoft: String; public var paper: String; public var paperEdge: String
        public var wood: String; public var woodDark: String; public var woodLight: String
        public var leaf: String; public var sky: String; public var tomato: String
        public var coin: String; public var coinDark: String; public var water: String
    }

    public var title: String
    public var version: String
    public var design: Design
    public var bg: BG
    public var economy: Economy
    public var growth: Growth
    public var plots: Plots
    public var crops: [Crop]
    public var fish: [Fish]
    public var fishing: Fishing
    public var weather: Weather
    public var dishes: [Dish]
    public var cooking: Cooking
    public var orders: Orders
    public var projects: [Project]
    public var lighthouse: Lighthouse
    public var festival: Festival
    public var decor: [Decor]
    public var iap: IAP
    public var finds: [Find]
    public var bottleLetters: [String]
    public var beach: Beach
    public var bookRewards: [BookReward]
    public var chars: Chars
    public var heroes: [HeroDef]
    public var save: SaveCfg
    public var colors: Colors

    public static let shared: GameConfig = {
        let url = Bundle.module.url(forResource: "config", withExtension: "json")!
        let data = try! Data(contentsOf: url)
        return try! JSONDecoder().decode(GameConfig.self, from: data)
    }()

    public static var atlasURL: URL { Bundle.module.url(forResource: "atlas", withExtension: "json")! }

    public var cropById: [String: Crop] { Dictionary(uniqueKeysWithValues: crops.map { ($0.id, $0) }) }
    public var fishById: [String: Fish] { Dictionary(uniqueKeysWithValues: fish.map { ($0.id, $0) }) }
    public var dishById: [String: Dish] { Dictionary(uniqueKeysWithValues: dishes.map { ($0.id, $0) }) }
    public var findById: [String: Find] { Dictionary(uniqueKeysWithValues: finds.map { ($0.id, $0) }) }
    public var decorById: [String: Decor] { Dictionary(uniqueKeysWithValues: decor.map { ($0.id, $0) }) }
    public var plotCount: Int { plots.rows.reduce(0, +) }
}

public func C() -> GameConfig { GameConfig.shared }
