import SpriteKit
import UIKit
import QinghaiCore

struct SpriteFrame {
    var x, y, w, h, ax, ay: Double
    var name: String?
}

final class ArtBook {
    static let shared = ArtBook()
    private var images: [String: UIImage] = [:]
    private var textures: [String: SKTexture] = [:]
    private var atlas: [String: Any] = [:]

    private init() {
        if let data = try? Data(contentsOf: GameConfig.atlasURL),
           let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            atlas = obj
        }
    }

    func uiImage(file: String) -> UIImage? {
        if let img = images[file] { return img }
        let parts = file.split(separator: "/").map(String.init)
        guard let name = parts.last else { return nil }
        let ext = (name as NSString).pathExtension
        let base = (name as NSString).deletingPathExtension
        let dir = parts.dropLast().joined(separator: "/")
        let url = Bundle.main.url(forResource: base, withExtension: ext, subdirectory: dir.isEmpty ? nil : dir)
            ?? Bundle.main.url(forResource: base, withExtension: ext)
        guard let url, let img = UIImage(contentsOfFile: url.path) else { return nil }
        images[file] = img
        return img
    }

    func texture(file: String) -> SKTexture? {
        if let t = textures[file] { return t }
        guard let img = uiImage(file: file) else { return nil }
        let t = SKTexture(image: img)
        t.filteringMode = .linear
        textures[file] = t
        return t
    }

    func subtexture(file: String, frame: SpriteFrame) -> SKTexture? {
        guard let base = texture(file: file), let img = uiImage(file: file) else { return nil }
        let iw = img.size.width * img.scale
        let ih = img.size.height * img.scale
        guard iw > 0, ih > 0 else { return nil }
        let rect = CGRect(x: frame.x / iw, y: 1 - (frame.y + frame.h) / ih, width: frame.w / iw, height: frame.h / ih)
        let t = SKTexture(rect: rect, in: base)
        t.filteringMode = .linear
        return t
    }

    func frames(at path: [String]) -> (file: String, frames: [SpriteFrame])? {
        var node: Any = atlas
        for p in path {
            guard let d = node as? [String: Any], let next = d[p] else { return nil }
            node = next
        }
        guard let d = node as? [String: Any], let file = d["file"] as? String, let arr = d["frames"] as? [[String: Any]] else { return nil }
        let frames = arr.map { f in
            SpriteFrame(x: f["x"] as? Double ?? 0, y: f["y"] as? Double ?? 0, w: f["w"] as? Double ?? 1, h: f["h"] as? Double ?? 1,
                        ax: f["ax"] as? Double ?? 0, ay: f["ay"] as? Double ?? 0, name: f["name"] as? String)
        }
        return (file, frames)
    }

    func cropFrames(_ id: String) -> (file: String, frames: [SpriteFrame])? {
        frames(at: ["main", "crops", id]) ?? frames(at: ["r13", "crops", id])
    }

    func heroIdle(_ id: String) -> (file: String, frame: SpriteFrame)? {
        guard let pack = frames(at: ["main", "chars", id]), let f = pack.frames.first else { return nil }
        return (pack.file, f)
    }

    func heroPoses(_ id: String) -> (file: String, frames: [SpriteFrame])? {
        frames(at: ["main", "chars", id, "poses"])
    }

    func catFrames() -> (file: String, frames: [SpriteFrame])? { frames(at: ["main", "chars", "cat"]) }

    func buttonFrames() -> (file: String, frames: [SpriteFrame])? { frames(at: ["main", "ui", "buttons"]) }

    func iconImage(_ id: String) -> UIImage? {
        if let cached = iconCache[id] { return cached }
        if let image = produceIcon(id) ?? sheetIcon(id) {
            iconCache[id] = image
            return image
        }
        return nil
    }

    func villagerImage(_ id: String) -> UIImage? {
        guard let book = atlas["r13"] as? [String: Any],
              let sheet = book["villagers"] as? [String: Any],
              let ids = sheet["ids"] as? [String],
              let i = ids.firstIndex(of: id),
              let frames = sheet["frames"] as? [[String: Any]],
              i < frames.count,
              let file = sheet["file"] as? String,
              let base = uiImage(file: file) else { return nil }
        return crop(base, frame(frames[i]))
    }

    func fishPose(_ id: String) -> (file: String, frames: [(frame: SpriteFrame, tx: Double, ty: Double)])? {
        guard let book = atlas["r11"] as? [String: Any],
              let sheet = book["fishPose"] as? [String: Any],
              let who = sheet[id] as? [String: Any],
              let file = who["file"] as? String,
              let arr = who["frames"] as? [[String: Any]] else { return nil }
        let frames = arr.map { f in
            (frame: frame(f), tx: f["tx"] as? Double ?? 0.9, ty: f["ty"] as? Double ?? 0.1)
        }
        return (file, frames)
    }

    func meadowIcon(_ name: String) -> UIImage? {
        guard let book = atlas["r12"] as? [String: Any],
              let sheet = book["meadow"] as? [String: Any],
              let ids = sheet["ids"] as? [String],
              let i = ids.firstIndex(of: name),
              let frames = sheet["frames"] as? [[String: Any]],
              i < frames.count,
              let file = sheet["file"] as? String,
              let base = uiImage(file: file) else { return nil }
        return crop(base, frame(frames[i]))
    }

    func tuftFrames() -> (file: String, frames: [SpriteFrame])? {
        guard let main = atlas["main"] as? [String: Any],
              let field = main["field"] as? [String: Any],
              let tufts = field["tufts"] as? [String: Any],
              let file = tufts["file"] as? String,
              let arr = tufts["frames"] as? [[String: Any]] else { return nil }
        return (file, arr.map { frame($0) })
    }

    private var iconCache: [String: UIImage] = [:]

    private func produceIcon(_ id: String) -> UIImage? {
        guard let main = atlas["main"] as? [String: Any],
              let field = main["field"] as? [String: Any],
              let produce = field["produce"] as? [String: Any],
              let frames = produce["frames"] as? [String: Any],
              let raw = frames[id] as? [String: Any],
              let file = produce["file"] as? String,
              let base = uiImage(file: file) else { return nil }
        return crop(base, frame(raw))
    }

    private func sheetIcon(_ id: String) -> UIImage? {
        let sheets = [
            ("r11", "fish"), ("r11", "dishes"), ("r11", "decor"),
            ("r12", "fullItems"), ("r13", "items"), ("r13", "full"),
            ("igs4", "items"), ("igs4", "dishes")
        ]
        for (bookName, sheetName) in sheets {
            guard let book = atlas[bookName] as? [String: Any],
                  let sheet = book[sheetName] as? [String: Any],
                  let ids = sheet["ids"] as? [String],
                  let i = ids.firstIndex(of: id),
                  let frames = sheet["frames"] as? [[String: Any]],
                  i < frames.count,
                  let file = sheet["file"] as? String,
                  let base = uiImage(file: file) else { continue }
            return crop(base, frame(frames[i]))
        }
        return nil
    }

    private func frame(_ f: [String: Any]) -> SpriteFrame {
        SpriteFrame(x: f["x"] as? Double ?? 0, y: f["y"] as? Double ?? 0, w: f["w"] as? Double ?? 1, h: f["h"] as? Double ?? 1,
                    ax: f["ax"] as? Double ?? 0, ay: f["ay"] as? Double ?? 0, name: f["name"] as? String)
    }
}

func bundleAudio(_ name: String, _ ext: String) -> URL? {
    Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "assets/audio")
        ?? Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "audio")
        ?? Bundle.main.url(forResource: name, withExtension: ext)
}

func bundleSFX(_ name: String) -> URL? {
    Bundle.main.url(forResource: name, withExtension: "wav", subdirectory: "sfx")
        ?? Bundle.main.url(forResource: name, withExtension: "wav")
}
