import SpriteKit
import UIKit
import CoreImage
import QinghaiCore

final class FarmScene: SKScene {
    weak var session: GameSession?
    private let stage = SKNode()
    private let gradeNode = SKEffectNode()
    private let scroll = SKNode()
    private let bg = SKSpriteNode()
    private let envTint = SKSpriteNode()
    private let nightVeil = SKSpriteNode()
    private let moonLift = SKSpriteNode()
    private let skyTint = SKSpriteNode()
    private let soilLift = SKSpriteNode()
    private let lockRoot = SKNode()
    private let lockPrice = SKLabelNode()
    private let lockPill = SKShapeNode()
    private let lockCoin = SKShapeNode(circleOfRadius: 9)
    private var lockBuilt = false
    private var warmGlows: [SKShapeNode] = []
    private let soilNode = SKNode()
    private let soilCrop = SKCropNode()
    private let soilSprite = SKSpriteNode()
    private let wetSprite = SKSpriteNode()
    private let snowBlanket = SKSpriteNode(color: SKColor(red: 0.93, green: 0.95, blue: 0.98, alpha: 1), size: .zero)
    private let soilMaskSprite = SKSpriteNode()
    private let fringeRoot = SKNode()
    private var soilMaskKey = ""
    private var fringeKey = ""
    private var furrowNode = SKShapeNode()
    private var furrowLight = SKShapeNode()
    private var flyerNodes: [SKSpriteNode] = []
    private let birdNode = SKShapeNode(ellipseOf: CGSize(width: 28, height: 16))
    private var lanterns: [SKShapeNode] = []
    private var wires: [SKShapeNode] = []
    private var poles: [SKShapeNode] = []
    private let tower = SKSpriteNode()
    private let towerSnow = SKSpriteNode()
    private let beamShape = SKShapeNode()
    private let lampGlow = SKShapeNode(circleOfRadius: 34)
    private var cropNodes: [Int: SKSpriteNode] = [:]
    private let hero = SKSpriteNode()
    private let cat = SKSpriteNode()
    private var decorNodes: [String: SKSpriteNode] = [:]
    private let banner = SKLabelNode()
    private var rainNodes: [SKSpriteNode] = []
    private var puddles: [SKShapeNode] = []
    private var splashes: [SKShapeNode] = []
    private var snowNodes: [SKShapeNode] = []
    private var nightGrade: CIFilter?
    private var rainGrade: CIFilter?
    private var stream: [SKShapeNode] = []
    private let pierRoot = SKNode()
    private let fisher = SKSpriteNode()
    private let fishLine = SKShapeNode()
    private let bobber = SKNode()
    private var fishShadows: [SKShapeNode] = []
    private var fisherBuilt = false
    private var pierLayers: [String: SKSpriteNode] = [:]
    private let beam = SKSpriteNode(color: SKColor(red: 1, green: 0.93, blue: 0.7, alpha: 1), size: CGSize(width: 520, height: 16))
    private let vignette = SKSpriteNode(color: .black, size: .zero)
    private var drag: (y: CGFloat, cam: Double, moved: Bool)?

    override func didMove(to view: SKView) {
        backgroundColor = SKColor(red: 0.53, green: 0.75, blue: 0.86, alpha: 1)
        scaleMode = .aspectFill
        anchorPoint = .zero
        addChild(stage)
        gradeNode.shouldEnableEffects = false
        stage.addChild(gradeNode)
        gradeNode.addChild(bg)
        stage.addChild(envTint)
        stage.addChild(nightVeil)
        stage.addChild(moonLift)
        gradeNode.addChild(scroll)
        stage.addChild(lockRoot)
        scroll.zPosition = 12
        scroll.addChild(soilCrop)
        scroll.addChild(fringeRoot)
        fringeRoot.zPosition = 9
        soilCrop.addChild(soilSprite)
        soilCrop.addChild(soilLift)
        soilCrop.addChild(wetSprite)
        soilCrop.addChild(snowBlanket)
        soilCrop.addChild(furrowNode)
        soilCrop.addChild(furrowLight)
        soilCrop.addChild(soilNode)
        furrowNode.strokeColor = SKColor(red: 0.36, green: 0.22, blue: 0.1, alpha: 0.45)
        furrowNode.lineWidth = 10
        furrowNode.lineCap = .round
        furrowNode.fillColor = .clear
        furrowNode.zPosition = 5
        furrowLight.strokeColor = SKColor(red: 0.91, green: 0.75, blue: 0.53, alpha: 0.55)
        furrowLight.lineWidth = 3.6
        furrowLight.lineCap = .round
        furrowLight.fillColor = .clear
        furrowLight.zPosition = 5.2
        soilSprite.zPosition = 1
        soilLift.texture = FarmScene.whiteTex
        soilLift.color = SKColor(red: 0.90, green: 0.70, blue: 0.50, alpha: 1)
        soilLift.colorBlendFactor = 1
        soilLift.blendMode = .screen
        soilLift.alpha = 0.52
        soilLift.zPosition = 1.4
        wetSprite.zPosition = 2
        snowBlanket.zPosition = 3
        birdNode.fillColor = SKColor(red: 0.42, green: 0.28, blue: 0.16, alpha: 1)
        birdNode.strokeColor = SKColor(red: 0.2, green: 0.14, blue: 0.08, alpha: 1)
        birdNode.lineWidth = 1
        birdNode.zPosition = 180
        stage.addChild(birdNode)
        let beak = SKShapeNode(rectOf: CGSize(width: 5, height: 3))
        beak.fillColor = SKColor(red: 0.9, green: 0.55, blue: 0.2, alpha: 1)
        beak.strokeColor = .clear
        beak.position = CGPoint(x: 12, y: -1)
        beak.name = "beak"
        birdNode.addChild(beak)
        let belly = SKShapeNode(ellipseOf: CGSize(width: 14, height: 8))
        belly.fillColor = SKColor(red: 0.93, green: 0.86, blue: 0.7, alpha: 1)
        belly.strokeColor = .clear
        belly.position = CGPoint(x: -2, y: -3)
        birdNode.addChild(belly)
        stage.addChild(hero)
        stage.addChild(cat)
        stage.addChild(skyTint)
        stage.addChild(banner)
        addChild(pierRoot)
        addChild(vignette)
        banner.fontSize = 28
        banner.fontColor = SKColor(red: 1, green: 0.97, blue: 0.86, alpha: 1)
        banner.zPosition = 800
        let grade = FarmScene.whiteTex
        envTint.texture = grade
        envTint.colorBlendFactor = 1
        envTint.blendMode = .multiply
        envTint.zPosition = 46
        envTint.alpha = 0
        nightVeil.texture = grade
        nightVeil.colorBlendFactor = 1
        nightVeil.blendMode = .alpha
        nightVeil.zPosition = 47
        nightVeil.alpha = 0
        moonLift.texture = grade
        moonLift.colorBlendFactor = 1
        moonLift.blendMode = .screen
        moonLift.zPosition = 48
        moonLift.alpha = 0
        skyTint.texture = grade
        skyTint.colorBlendFactor = 1
        skyTint.blendMode = .add
        skyTint.zPosition = 600
        skyTint.alpha = 0
        bg.zPosition = 0
        hero.zPosition = 200
        cat.zPosition = 190
        let heroRim = SKShapeNode(circleOfRadius: 78)
        heroRim.fillColor = SKColor(red: 1, green: 0.78, blue: 0.48, alpha: 0.55)
        heroRim.strokeColor = .clear
        heroRim.blendMode = .add
        heroRim.name = "rim"
        heroRim.alpha = 0
        heroRim.zPosition = -1
        hero.addChild(heroRim)
        let catRim = SKShapeNode(circleOfRadius: 36)
        catRim.fillColor = SKColor(red: 1, green: 0.72, blue: 0.42, alpha: 0.4)
        catRim.strokeColor = .clear
        catRim.blendMode = .add
        catRim.name = "rim"
        catRim.alpha = 0
        catRim.zPosition = -1
        cat.addChild(catRim)
        beam.anchorPoint = CGPoint(x: 0, y: 0.5)
        beam.blendMode = .add
        beam.alpha = 0
        beamShape.fillColor = SKColor(red: 1, green: 0.94, blue: 0.75, alpha: 0.38)
        beamShape.strokeColor = .clear
        beamShape.blendMode = .add
        beamShape.zPosition = 4
        lampGlow.fillColor = SKColor(red: 1, green: 0.95, blue: 0.72, alpha: 0.85)
        lampGlow.strokeColor = .clear
        lampGlow.blendMode = .add
        lampGlow.zPosition = 4.2
        lampGlow.alpha = 0
        vignette.zPosition = 20
        vignette.alpha = 0
        for _ in 0..<80 {
            let n = SKSpriteNode(color: SKColor(red: 0.85, green: 0.93, blue: 1, alpha: 1), size: CGSize(width: 2.4, height: 28))
            n.colorBlendFactor = 1
            n.alpha = 0.8
            n.zPosition = 50
            n.zRotation = -0.62
            addChild(n)
            rainNodes.append(n)
        }
        for _ in 0..<3 {
            let n = SKShapeNode(ellipseOf: CGSize(width: 90, height: 18))
            n.fillColor = SKColor(red: 0.45, green: 0.55, blue: 0.66, alpha: 0.55)
            n.strokeColor = SKColor(white: 0.92, alpha: 0.45)
            n.lineWidth = 1.4
            n.zPosition = 28
            n.isHidden = true
            stage.addChild(n)
            puddles.append(n)
        }
        for _ in 0..<24 {
            let n = SKShapeNode(ellipseOf: CGSize(width: 18, height: 6))
            n.fillColor = .clear
            n.strokeColor = SKColor(red: 0.9, green: 0.95, blue: 1, alpha: 0.9)
            n.lineWidth = 1.6
            n.zPosition = 52
            n.isHidden = true
            addChild(n)
            splashes.append(n)
        }
        for _ in 0..<48 {
            let n = SKShapeNode(circleOfRadius: 3)
            n.fillColor = .white
            n.strokeColor = .clear
            n.alpha = 0.85
            n.zPosition = 50
            addChild(n)
            snowNodes.append(n)
        }
        for _ in 0..<8 {
            let n = SKShapeNode(circleOfRadius: 3)
            n.fillColor = SKColor(red: 0.55, green: 0.82, blue: 0.95, alpha: 1)
            n.strokeColor = .clear
            n.zPosition = 210
            stage.addChild(n)
            stream.append(n)
        }
    }

    override func update(_ currentTime: TimeInterval) {
        guard let session, session.layout != nil else { return }
        let dt = 1.0 / 60.0
        session.tick(dt)
        render(session)
    }

    private func render(_ s: GameSession) {
        guard let L = s.layout else { return }
        let H = L.H
        func sy(_ canvasY: Double) -> CGFloat { CGFloat(H - canvasY) }
        bg.texture = ArtBook.shared.texture(file: s.weatherKind == "snow" ? "assets/bg_snow.jpg" : "assets/bg.jpg")
            ?? ArtBook.shared.texture(file: "assets/bg.jpg")
        bg.size = L.lawnBox.size
        bg.position = CGPoint(x: L.lawnBox.midX, y: sy(L.lawnBox.midY))
        envTint.size = CGSize(width: L.W, height: L.H)
        envTint.position = CGPoint(x: L.W / 2, y: H / 2)
        nightVeil.size = envTint.size
        nightVeil.position = envTint.position
        moonLift.size = envTint.size
        moonLift.position = envTint.position
        skyTint.size = envTint.size
        skyTint.position = envTint.position
        let night = s.day.night
        let golden = s.day.golden
        let dawn = s.day.dawn
        // Grades sit on a real white texture. A textureless multiply sprite composites as black
        // and hides the painting while leaving sprites above it fully lit.
        // Night matches the prototype's light slate multiply under the characters, so the lawn
        // goes moonlit and the hero and crops keep their own colour.
        // A source-over navy veil flattened the painting into one colour. The grade is a colour
        // matrix on the lawn and the field only, so the path, well and flowers stay readable.
        envTint.alpha = 0
        nightVeil.alpha = 0
        moonLift.alpha = 0
        applyWorldGrade(s)
        if golden > 0.2 {
            skyTint.color = SKColor(red: 1, green: 0.72, blue: 0.42, alpha: 1)
            skyTint.blendMode = .add
            skyTint.alpha = CGFloat(golden * 0.16 * (1 - night))
        } else if dawn > 0.2 {
            skyTint.color = SKColor(red: 1, green: 0.7, blue: 0.72, alpha: 1)
            skyTint.blendMode = .add
            skyTint.alpha = CGFloat(dawn * 0.14)
        } else {
            skyTint.alpha = 0
        }
        scroll.position = CGPoint(x: 0, y: s.camY)
        drawSoil(s, H: H)
        drawCrops(s, H: H)
        drawLife(s, H: H)
        drawLanterns(s, H: H)
        drawDecor(s, H: H)
        drawWarmLights(s, H: H)
        drawLock(s, H: H)
        drawHero(s, H: H)
        drawCat(s, H: H)
        drawBanner(s, H: H)
        drawWeather(s, H: H)
        drawStream(s, H: H)
        drawPier(s, H: H)
        applyCine(s, H: H)
        vignette.size = CGSize(width: L.W, height: L.H)
        vignette.position = CGPoint(x: L.W / 2, y: H / 2)
        vignette.alpha = CGFloat(s.cine.grade * 0.28)
        let yard = s.mode == "yard"
        stage.isHidden = !yard
        scroll.isHidden = !yard
        pierRoot.isHidden = s.mode != "pier"
        if s.mode != "pier" {
            fisher.isHidden = true
            fishLine.isHidden = true
            bobber.isHidden = true
            fishShadows.forEach { $0.isHidden = true }
        }
        for n in rainNodes { n.isHidden = s.mode != "yard" }
        for n in snowNodes { n.isHidden = s.mode != "yard" }
    }

    private static let whiteTex: SKTexture = {
        let format = UIGraphicsImageRendererFormat()
        format.opaque = false
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 4), format: format)
        let image = renderer.image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
        }
        let tex = SKTexture(image: image)
        tex.filteringMode = .nearest
        return tex
    }()

    /// Colour matrix on the painted yard and the field. Hero, cat, lanterns and the lamp stay outside it.
    private func applyWorldGrade(_ s: GameSession) {
        let night = s.day.night > 0.35 && s.mode == "yard"
        let rain = s.weatherKind == "rain" && s.mode == "yard" && s.day.night < 0.35
        if night {
            if nightGrade == nil {
                // About 60% brightness, green shifted toward blue-grey, contrast kept.
                nightGrade = colorMatrix(r: (0.25, 0.08, 0, 0), g: (0.10, 0.28, 0.02, 0), b: (0.07, 0.42, 0.18, 0))
            }
            gradeNode.filter = nightGrade
            gradeNode.shouldEnableEffects = true
        } else if rain {
            if rainGrade == nil {
                rainGrade = colorMatrix(r: (0.62, 0.04, 0.02, 0), g: (0.02, 0.66, 0.02, 0), b: (0.08, 0.12, 0.45, 0))
            }
            gradeNode.filter = rainGrade
            gradeNode.shouldEnableEffects = true
        } else {
            gradeNode.shouldEnableEffects = false
            gradeNode.filter = nil
        }
    }

    private func colorMatrix(r: (CGFloat, CGFloat, CGFloat, CGFloat), g: (CGFloat, CGFloat, CGFloat, CGFloat), b: (CGFloat, CGFloat, CGFloat, CGFloat)) -> CIFilter {
        let f = CIFilter(name: "CIColorMatrix")!
        f.setDefaults()
        f.setValue(CIVector(x: r.0, y: r.1, z: r.2, w: r.3), forKey: "inputRVector")
        f.setValue(CIVector(x: g.0, y: g.1, z: g.2, w: g.3), forKey: "inputGVector")
        f.setValue(CIVector(x: b.0, y: b.1, z: b.2, w: b.3), forKey: "inputBVector")
        f.setValue(CIVector(x: 0, y: 0, z: 0, w: 1), forKey: "inputAVector")
        f.setValue(CIVector(x: 0, y: 0, z: 0, w: 0), forKey: "inputBiasVector")
        return f
    }

    /// One continuous tilled patch. Shape-node masks often fail to fill, so the mask is a texture.
    private func updateSoilMask(_ s: GameSession, L: YardLayout, H: Double) {
        let key = s.state.plots.map { $0.unlocked ? "1" : "0" }.joined() + "|\(Int(L.W))|\(Int(L.fieldBot))"
        let w = max(L.W, 1)
        let h = max(L.fieldBot, 1)
        if key != soilMaskKey {
            soilMaskKey = key
            let scale = 0.5
            let format = UIGraphicsImageRendererFormat()
            format.opaque = false
            let renderer = UIGraphicsImageRenderer(size: CGSize(width: CGFloat(w * scale), height: CGFloat(h * scale)), format: format)
            let image = renderer.image { ctx in
                let c = ctx.cgContext
                c.setFillColor(UIColor.white.cgColor)
                c.setShadow(offset: .zero, blur: 16, color: UIColor.white.cgColor)
                let outline = fieldOutline(s, L: L)
                if outline.count > 8 {
                    c.beginPath()
                    for (k, p) in outline.enumerated() {
                        let q = CGPoint(x: p.x * CGFloat(scale), y: p.y * CGFloat(scale))
                        if k == 0 { c.move(to: q) } else { c.addLine(to: q) }
                    }
                    c.closePath()
                    c.fillPath()
                } else {
                    for (i, g) in L.plots.enumerated() where i < s.state.plots.count && s.state.plots[i].unlocked {
                        let pts = [g.tl, g.tr, g.br, g.bl]
                        c.beginPath()
                        for (k, p) in pts.enumerated() {
                            let q = CGPoint(x: p.x * CGFloat(scale), y: p.y * CGFloat(scale))
                            if k == 0 { c.move(to: q) } else { c.addLine(to: q) }
                        }
                        c.closePath()
                        c.fillPath()
                    }
                }
            }
            soilMaskSprite.texture = SKTexture(image: image)
        }
        soilMaskSprite.size = CGSize(width: CGFloat(w), height: CGFloat(h))
        soilMaskSprite.position = CGPoint(x: CGFloat(w / 2), y: CGFloat(H - h / 2))
        soilCrop.maskNode = soilMaskSprite
    }

    /// A low band of trodden dirt and a few small flowers along the wavy bed edge.
    private func placeFringe(_ s: GameSession, L: YardLayout, H: Double) {
        let key = soilMaskKey + (s.weatherKind == "snow" ? "s" : "")
        if key == fringeKey, fringeRoot.children.count > 0 { return }
        fringeKey = key
        fringeRoot.removeAllChildren()
        if s.weatherKind == "snow" { return }
        let flowers = ["daisy", "buttercup", "clover", "dandelion", "forgetmenot", "cosmos"]
        let outline = fieldOutline(s, L: L)
        guard outline.count > 8 else { return }
        let cx = outline.reduce(0.0) { $0 + Double($1.x) } / Double(outline.count)
        let cy = outline.reduce(0.0) { $0 + Double($1.y) } / Double(outline.count)
        var n = 0
        var acc = 18.0
        for i in 0..<outline.count {
            let p0 = outline[i]
            let p1 = outline[(i + 1) % outline.count]
            let seg = hypot(Double(p1.x - p0.x), Double(p1.y - p0.y))
            acc += seg
            if acc < 22 { continue }
            acc = 0
            let ix = Double(p0.x) - cx, iy = Double(p0.y) - cy
            let mag = max(1, hypot(ix, iy))
            if n % 4 == 0, let img = ArtBook.shared.meadowIcon(flowers[n % flowers.count]) {
                let sp = SKSpriteNode(texture: SKTexture(image: img))
                let sc: CGFloat = 0.22
                sp.size = CGSize(width: img.size.width * sc, height: img.size.height * sc)
                sp.anchorPoint = CGPoint(x: 0.5, y: 0.1)
                let fx = Double(p0.x) + ix / mag * 16
                let fy = Double(p0.y) + iy / mag * 8
                sp.position = CGPoint(x: CGFloat(fx), y: CGFloat(H - fy))
                sp.zPosition = 10
                fringeRoot.addChild(sp)
            }
            n += 1
        }
    }

    /// The dug bed as one soft loop: union of unlocked cells, meadow meander, then a few rounding passes.
    private func fieldOutline(_ s: GameSession, L: YardLayout) -> [CGPoint] {
        var at: [String: Int] = [:]
        for (i, g) in L.plots.enumerated() { at["\(g.row),\(g.col)"] = i }
        func dug(_ r: Int, _ c: Int) -> Bool {
            guard let i = at["\(r),\(c)"], i < s.state.plots.count else { return false }
            return s.state.plots[i].unlocked
        }
        struct Edge { var a: CGPoint; var b: CGPoint }
        var edges: [Edge] = []
        for (i, g) in L.plots.enumerated() where i < s.state.plots.count && s.state.plots[i].unlocked {
            if !dug(g.row - 1, g.col) { edges.append(Edge(a: g.tl, b: g.tr)) }
            if !dug(g.row, g.col + 1) { edges.append(Edge(a: g.tr, b: g.br)) }
            if !dug(g.row + 1, g.col) { edges.append(Edge(a: g.br, b: g.bl)) }
            if !dug(g.row, g.col - 1) { edges.append(Edge(a: g.bl, b: g.tl)) }
        }
        guard !edges.isEmpty else { return [] }
        func near(_ p: CGPoint, _ q: CGPoint) -> Bool { hypot(Double(p.x - q.x), Double(p.y - q.y)) < 1.5 }
        var used = [Bool](repeating: false, count: edges.count)
        used[0] = true
        var cur = edges[0]
        var raw: [CGPoint] = []
        var guardN = 0
        while guardN < edges.count + 2 {
            guardN += 1
            let steps = 8
            for k in 0..<steps {
                let u = Double(k) / Double(steps)
                let x = Double(cur.a.x) + (Double(cur.b.x) - Double(cur.a.x)) * u
                let y = Double(cur.a.y) + (Double(cur.b.y) - Double(cur.a.y)) * u
                let w = meadowWob(x, y)
                raw.append(CGPoint(x: CGFloat(x + w.dx), y: CGFloat(y + w.dy)))
            }
            var found = -1
            var flip = false
            for j in edges.indices where !used[j] {
                if near(edges[j].a, cur.b) { found = j; break }
                if near(edges[j].b, cur.b) { found = j; flip = true; break }
            }
            if found < 0 { break }
            used[found] = true
            let e = edges[found]
            cur = flip ? Edge(a: e.b, b: e.a) : e
        }
        guard raw.count >= 12 else { return [] }
        var pts = raw
        let n = pts.count
        for _ in 0..<4 {
            var q = [CGPoint](repeating: .zero, count: n)
            for i in 0..<n {
                var sx = 0.0, sy = 0.0
                for (d, wt) in [(-2, 1.0), (-1, 2.0), (0, 3.0), (1, 2.0), (2, 1.0)] {
                    let p = pts[(i + d + n) % n]
                    sx += Double(p.x) * wt
                    sy += Double(p.y) * wt
                }
                q[i] = CGPoint(x: CGFloat(sx / 9), y: CGFloat(sy / 9))
            }
            pts = q
        }
        return pts
    }

    private func meadowWob(_ x: Double, _ y: Double) -> (dx: Double, dy: Double) {
        let dx = 24 * sin(y * 0.019 + x * 0.006) + 13 * sin(y * 0.041 + x * 0.013 + 2.4) + 9 * sin(y * 0.057 + 1.3) + 4 * sin(y * 0.13 + x * 0.02)
        let dy = 15 * sin(x * 0.022 + y * 0.009 + 0.7) + 8 * sin(x * 0.067 + 2.1) + 3 * sin(x * 0.15)
        return (dx, dy)
    }

    private func drawSoil(_ s: GameSession, H: Double) {
        guard let L = s.layout else { return }
        let furrows = CGMutablePath()
        var watered = 0
        var open = 0
        let rows = Set(L.plots.enumerated().compactMap { i, g -> Int? in
            guard i < s.state.plots.count, s.state.plots[i].unlocked else { return nil }
            return g.row
        })
        for (i, _) in L.plots.enumerated() where i < s.state.plots.count && s.state.plots[i].unlocked {
            open += 1
            if s.state.plots[i].wateredAt > 0 { watered += 1 }
        }
        updateSoilMask(s, L: L, H: H)
        let snow = s.weatherKind == "snow"
        soilSprite.isHidden = snow || open == 0
        wetSprite.isHidden = snow || watered == 0
        snowBlanket.isHidden = !snow || open == 0
        if soilSprite.texture == nil { soilSprite.texture = ArtBook.shared.texture(file: "assets/ui/soil_dry.png") }
        if wetSprite.texture == nil { wetSprite.texture = ArtBook.shared.texture(file: "assets/ui/soil_wet.png") }
        // Lift the dark soil texture toward a warm raked bed. The night grade above the field does the blue.
        soilSprite.color = SKColor(red: 0.93, green: 0.78, blue: 0.58, alpha: 1)
        soilSprite.colorBlendFactor = snow ? 0 : 0.48
        soilLift.isHidden = snow || open == 0
        let fieldSize = CGSize(width: CGFloat(L.W), height: CGFloat(max(L.fieldBot, 1)))
        for sp in [soilSprite, soilLift, wetSprite, snowBlanket] {
            sp.size = fieldSize
            sp.position = CGPoint(x: CGFloat(L.W / 2), y: CGFloat(H - L.fieldBot / 2))
        }
        wetSprite.alpha = open == 0 ? 0 : CGFloat(0.08 + 0.12 * Double(watered) / Double(open))
        if s.weatherKind == "rain" { wetSprite.alpha = max(wetSprite.alpha, 0.48) }
        snowBlanket.color = SKColor(red: 223.0 / 255, green: 230.0 / 255, blue: 243.0 / 255, alpha: 1)
        snowBlanket.colorBlendFactor = 1
        snowBlanket.alpha = 0.86
        // Four long furrows per unlocked row, the way the prototype traces the tilled field.
        let crests = CGMutablePath()
        for r in rows {
            let y0 = L.rowTop.indices.contains(r) ? L.rowTop[r] : 0
            let y1 = r + 1 < L.rowTop.count ? L.rowTop[r + 1] : y0 + 80
            for k in 0..<6 {
                let base = y0 + (y1 - y0) * (0.18 + 0.2 * Double(k))
                var started = false
                let x0 = L.innerX(base, -1)
                let x1 = L.innerX(base, 1)
                var x = x0
                var crestStarted = false
                while x <= x1 {
                    let yy = base + sin(x * 0.02 + Double(r + k)) * 3
                    let p = CGPoint(x: CGFloat(x), y: CGFloat(H - yy))
                    let crest = CGPoint(x: CGFloat(x), y: CGFloat(H - (yy - 5)))
                    if started { furrows.addLine(to: p) } else { furrows.move(to: p); started = true }
                    if crestStarted { crests.addLine(to: crest) } else { crests.move(to: crest); crestStarted = true }
                    x += 14
                }
            }
        }
        furrowNode.path = furrows
        furrowLight.path = crests
        furrowNode.isHidden = open == 0
        furrowLight.isHidden = open == 0
        if snow {
            furrowNode.strokeColor = SKColor(red: 0.45, green: 0.55, blue: 0.74, alpha: 0.38)
            furrowNode.lineWidth = 7
            furrowLight.strokeColor = SKColor(white: 1, alpha: 0.55)
            furrowLight.lineWidth = 3
        } else {
            furrowNode.strokeColor = SKColor(red: 0.55, green: 0.40, blue: 0.26, alpha: 0.28)
            furrowNode.lineWidth = 9
            furrowLight.strokeColor = SKColor(red: 0.96, green: 0.86, blue: 0.68, alpha: 0.72)
            furrowLight.lineWidth = 5
        }
        placeFringe(s, L: L, H: H)
        // A few stable clods so empty earth isn't a flat slab.
        soilNode.removeAllChildren()
        if !snow {
            var seed = 17
            func rnd() -> Double { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Double(seed) / Double(0x7fffffff) }
            for (i, g) in L.plots.enumerated() where i < s.state.plots.count && s.state.plots[i].unlocked && s.state.plots[i].crop == nil {
                for _ in 0..<3 {
                    let c = SKShapeNode(ellipseOf: CGSize(width: 7 + rnd() * 8, height: 4 + rnd() * 4))
                    c.fillColor = SKColor(red: 0.55 + rnd() * 0.15, green: 0.38, blue: 0.22, alpha: 0.85)
                    c.strokeColor = .clear
                    c.position = CGPoint(x: CGFloat(g.x + (rnd() - 0.5) * 70), y: CGFloat(H - (g.y + (rnd() - 0.5) * 28)))
                    c.zPosition = 6
                    soilNode.addChild(c)
                }
            }
        }
    }

    private func drawLife(_ s: GameSession, H: Double) {
        let fly = s.flyers.list.filter { $0.kind == "butterfly" || $0.kind == "firefly" }
        while flyerNodes.count < fly.count {
            let n = SKSpriteNode()
            n.zPosition = 40
            scroll.addChild(n)
            flyerNodes.append(n)
        }
        let pack = ArtBook.shared.frames(at: ["r13", "butterflies"])
        for (i, node) in flyerNodes.enumerated() {
            guard i < fly.count else { node.isHidden = true; continue }
            let b = fly[i]
            node.isHidden = s.mode != "yard"
            if b.kind == "firefly" {
                if node.parent !== stage {
                    node.removeFromParent()
                    stage.addChild(node)
                }
                node.texture = nil
                node.color = SKColor(red: 1, green: 0.92, blue: 0.45, alpha: 1)
                node.colorBlendFactor = 1
                node.size = CGSize(width: 5, height: 5)
                node.zPosition = 80
                node.alpha = 0.45 + 0.55 * CGFloat(abs(sin(b.t * 6)))
                node.position = CGPoint(x: CGFloat(b.x), y: CGFloat(H - b.y + s.camY))
            } else if let pack {
                if node.parent !== scroll {
                    node.removeFromParent()
                    scroll.addChild(node)
                }
                let fr = pack.frames[min(b.hue, pack.frames.count - 1)]
                node.texture = ArtBook.shared.subtexture(file: pack.file, frame: fr)
                node.colorBlendFactor = 0
                let flap = 0.55 + 0.45 * abs(sin(b.t * (b.rest > 0 ? 2.0 : 14.0)))
                node.size = CGSize(width: CGFloat(48 * flap), height: 36)
                node.alpha = 1
                node.zPosition = 40
                node.xScale = b.tx >= b.x ? 1 : -1
                node.position = CGPoint(x: CGFloat(b.x), y: CGFloat(H - b.y))
            }
        }
        guard let bird = s.bird, let L = s.layout else { birdNode.isHidden = true; return }
        birdNode.isHidden = s.mode != "yard" || bird.state == "away"
        birdNode.position = CGPoint(x: CGFloat(bird.x), y: CGFloat(H - bird.y))
        birdNode.xScale = bird.face >= 0 ? 1 : -1
        let hop = bird.state == "fly" || bird.state == "land" ? 0 : sin(bird.t * 3) * 1.5
        birdNode.position.y += CGFloat(hop)
        _ = L
    }

    private func drawLanterns(_ s: GameSession, H: Double) {
        guard s.festivalActive, let L = s.layout, s.mode == "yard" else {
            lanterns.forEach { $0.isHidden = true }
            wires.forEach { $0.isHidden = true }
            poles.forEach { $0.isHidden = true }
            return
        }
        let F = C().festival
        let box = L.lawnBox
        let strings = F.strings.filter { $0.count == 2 }
        while wires.count < strings.count {
            let n = SKShapeNode()
            n.strokeColor = SKColor(red: 60.0 / 255, green: 40.0 / 255, blue: 28.0 / 255, alpha: 0.7)
            n.lineWidth = 2.2
            n.lineCap = .round
            n.fillColor = .clear
            n.zPosition = 69
            stage.addChild(n)
            wires.append(n)
        }
        while poles.count < strings.count * 2 {
            let n = SKShapeNode()
            n.fillColor = SKColor(red: 0.66, green: 0.54, blue: 0.29, alpha: 1)
            n.strokeColor = .clear
            n.zPosition = 68
            stage.addChild(n)
            poles.append(n)
        }
        let need = strings.count * F.perString
        while lanterns.count < need {
            // Pivot sits on the wire. The paper body hangs 22px below it, the way the prototype draws it.
            let n = SKShapeNode(circleOfRadius: 0.5)
            n.fillColor = .clear
            n.strokeColor = .clear
            n.zPosition = 70
            let hanger = SKShapeNode()
            let hp = CGMutablePath()
            hp.move(to: CGPoint(x: 0, y: 0))
            hp.addLine(to: CGPoint(x: 0, y: -8))
            hanger.path = hp
            hanger.strokeColor = SKColor(red: 60.0 / 255, green: 40.0 / 255, blue: 28.0 / 255, alpha: 0.7)
            hanger.lineWidth = 1.5
            hanger.name = "hanger"
            n.addChild(hanger)
            let body = SKShapeNode(ellipseOf: CGSize(width: 24, height: 26))
            body.position = CGPoint(x: 0, y: -22)
            body.lineWidth = 1
            body.name = "body"
            n.addChild(body)
            let rib = SKShapeNode(ellipseOf: CGSize(width: 12, height: 26))
            rib.position = CGPoint(x: 0, y: -22)
            rib.fillColor = .clear
            rib.strokeColor = SKColor(red: 0.31, green: 0.16, blue: 0.08, alpha: 0.35)
            rib.lineWidth = 1.2
            n.addChild(rib)
            for (name, y) in [("capA", -7.0), ("capB", -33.0)] {
                let cap = SKShapeNode(rectOf: CGSize(width: 14, height: 4), cornerRadius: 1)
                cap.fillColor = SKColor(red: 0.23, green: 0.16, blue: 0.12, alpha: 1)
                cap.strokeColor = .clear
                cap.position = CGPoint(x: 0, y: y)
                cap.name = name
                n.addChild(cap)
            }
            let glow = SKShapeNode(circleOfRadius: 16)
            glow.position = CGPoint(x: 0, y: -22)
            glow.fillColor = SKColor(red: 1, green: 0.67, blue: 0.35, alpha: 0.55)
            glow.strokeColor = .clear
            glow.blendMode = .add
            glow.name = "glow"
            glow.zPosition = -1
            n.addChild(glow)
            let core = SKShapeNode(circleOfRadius: 6)
            core.position = CGPoint(x: 0, y: -22)
            core.fillColor = SKColor(red: 1, green: 0.93, blue: 0.75, alpha: 0.8)
            core.strokeColor = .clear
            core.blendMode = .add
            core.name = "core"
            n.addChild(core)
            stage.addChild(n)
            lanterns.append(n)
        }
        let t = Date().timeIntervalSinceReferenceDate
        let night = max(s.day.night, s.day.golden * 0.5)
        let colors: [SKColor] = [
            SKColor(red: 0.91, green: 0.31, blue: 0.24, alpha: 1),
            SKColor(red: 1, green: 0.95, blue: 0.85, alpha: 1),
            SKColor(red: 0.95, green: 0.63, blue: 0.23, alpha: 1)
        ]
        let ph = F.poleH * box.height
        var index = 0
        var poleIndex = 0
        for (w, wire) in strings.enumerated() {
            let a = wire[0], b = wire[1]
            let ax = box.minX + a[0] * box.width, ay = box.minY + a[1] * box.height
            let bx = box.minX + b[0] * box.width, by = box.minY + b[1] * box.height
            let len = hypot(bx - ax, by - ay)
            let path = CGMutablePath()
            for i in 0...24 {
                let u = Double(i) / 24
                let x = ax + (bx - ax) * u
                let y = ay + (by - ay) * u + sin(u * .pi) * len * 0.08
                let p = CGPoint(x: CGFloat(x), y: CGFloat(H - y))
                if i == 0 { path.move(to: p) } else { path.addLine(to: p) }
            }
            wires[w].path = path
            wires[w].isHidden = false
            wires[w].lineWidth = 2.2
            for end in [(ax, ay), (bx, by)] {
                let pole = poles[poleIndex]
                poleIndex += 1
                pole.isHidden = false
                pole.path = CGPath(rect: CGRect(x: -3.5, y: -CGFloat(ph), width: 7, height: CGFloat(ph)), transform: nil)
                pole.position = CGPoint(x: CGFloat(end.0), y: CGFloat(H - end.1))
            }
            for k in 1...F.perString {
                let u = Double(k) / Double(F.perString + 1)
                let sag = sin(u * .pi) * len * 0.08
                let x = ax + (bx - ax) * u
                let y = ay + (by - ay) * u + sag
                let sway = (sin(t * F.swayHz * 2 * .pi + Double(k) * 0.9 + Double(w) * 1.7) * 0.75
                            + sin(t * 0.9 + Double(k) * 1.6) * 0.25) * F.sway
                let n = lanterns[index]
                index += 1
                n.isHidden = false
                n.position = CGPoint(x: CGFloat(x), y: CGFloat(H - y))
                n.zRotation = CGFloat(sway)
                let flick = 1 - F.flicker * (0.5 + 0.5 * sin(t * 7.3 + Double(k) * 2.9 + Double(w)))
                    * (0.6 + 0.4 * sin(t * 3.1 + Double(k) * 1.3))
                if let body = n.childNode(withName: "body") as? SKShapeNode {
                    body.fillColor = colors[(k + w) % colors.count]
                    body.strokeColor = SKColor(white: 0.25, alpha: 0.25)
                }
                n.childNode(withName: "glow")?.alpha = CGFloat(night * 0.22 * flick)
                n.childNode(withName: "core")?.alpha = CGFloat(night * 0.35 * flick)
            }
        }
        for i in index..<lanterns.count { lanterns[i].isHidden = true }
        for i in strings.count..<wires.count { wires[i].isHidden = true }
        for i in poleIndex..<poles.count { poles[i].isHidden = true }
    }

    private func drawCrops(_ s: GameSession, H: Double) {
        let baseDy = C().plots.cropBaseDy
        for (i, plot) in s.state.plots.enumerated() {
            let node: SKSpriteNode
            if let existing = cropNodes[i] {
                node = existing
            } else {
                let n = SKSpriteNode()
                n.zPosition = 20
                scroll.addChild(n)
                cropNodes[i] = n
                node = n
            }
            guard plot.unlocked, let id = plot.crop, let pack = ArtBook.shared.cropFrames(id) else {
                cropNodes[i]?.isHidden = true
                continue
            }
            let st = plotStatus(s.state, i, s.now(), growthMul: s.growthMul)
            var stage = max(0, st.stage)
            if s.heroAct?.plot == i && s.heroAct?.kind == "harvest" { stage = 3 }
            let fr = pack.frames[min(stage, pack.frames.count - 1)]
            node.isHidden = false
            node.texture = ArtBook.shared.subtexture(file: pack.file, frame: fr)
            let sc = CROP_BY_ID(id)?.scale ?? 0.3
            node.size = CGSize(width: fr.w * sc, height: fr.h * sc)
            node.anchorPoint = CGPoint(x: fr.ax / fr.w, y: (fr.h - fr.ay) / fr.h)
            let g = s.layout!.plots[i]
            var hop: Double = 0
            if st.kind == "ripe" && !s.reduceMotion {
                let u = (s.tour ? 0 : Date().timeIntervalSinceReferenceDate).truncatingRemainder(dividingBy: 2.8) / 2.8
                if u < 0.22 { hop = sin(u / 0.22 * .pi) * 9 }
            }
            node.position = CGPoint(x: g.x, y: H - (g.y + baseDy) + hop)
            node.zPosition = CGFloat(g.y)
            node.alpha = 1
            if st.kind == "ripe" {
                node.color = SKColor(red: 1, green: 0.9, blue: 0.4, alpha: 1)
                node.colorBlendFactor = 0.12
            } else if s.weatherKind == "snow" {
                node.color = SKColor(red: 0.85, green: 0.9, blue: 1, alpha: 1)
                node.colorBlendFactor = 0.22
            } else {
                node.colorBlendFactor = 0
            }
        }
    }

    private func drawDecor(_ s: GameSession, H: Double) {
        guard let L = s.layout else { return }
        let box = L.lawnBox
        for d in C().decor where s.state.decor.placed[d.id] == true {
            if d.snowOnly == true && s.weatherKind != "snow" {
                decorNodes[d.id]?.isHidden = true
                continue
            }
            let node = decorNodes[d.id] ?? {
                let n = SKSpriteNode()
                n.zPosition = 30
                stage.addChild(n)
                decorNodes[d.id] = n
                return n
            }()
            node.isHidden = false
            if let img = ArtBook.shared.iconImage(d.id) {
                node.texture = SKTexture(image: img)
            }
            let fy = d.fy ?? 0.5
            let fx = d.fx ?? 0.5
            let persp = 0.45 + 0.55 * min(1, max(0, (fy - 0.2) / 0.66))
            let side = d.size * (box.width / 750) * persp
            node.size = CGSize(width: side, height: side)
            let x = d.cat == true ? L.cat.x + 6 : box.minX + fx * box.width
            let y = d.cat == true ? L.cat.y + 8 : box.minY + fy * box.height
            node.position = CGPoint(x: x, y: H - y)
            let lit = d.glow && s.day.night > 0.25
            let host: SKNode = lit ? stage : gradeNode
            if node.parent !== host {
                node.removeFromParent()
                host.addChild(node)
            }
            node.zPosition = lit ? 85 : 30
            node.alpha = 1
            if lit {
                node.color = SKColor(red: 1, green: 0.72, blue: 0.35, alpha: 1)
                node.colorBlendFactor = CGFloat(s.day.night * 0.45)
            } else { node.colorBlendFactor = 0 }
            if d.glow {
                let glow = node.childNode(withName: "glow") as? SKShapeNode ?? {
                    let g = SKShapeNode(circleOfRadius: 48)
                    g.fillColor = SKColor(red: 1, green: 0.62, blue: 0.28, alpha: 0.55)
                    g.strokeColor = .clear
                    g.blendMode = .add
                    g.name = "glow"
                    g.zPosition = -1
                    node.addChild(g)
                    return g
                }()
                glow.alpha = lit ? CGFloat(0.20 * s.day.night) : 0
                glow.position = CGPoint(x: 0, y: node.size.height * 0.15)
            }
        }
    }

    /// Solid window discs read as pale bugs. The lamp and the string lights carry the warm light.
    private func drawWarmLights(_ s: GameSession, H: Double) {
        warmGlows.forEach { $0.isHidden = true }
        _ = s
        _ = H
    }

    /// Padlock and the coin price of the next row, above the field. Tap buys it.
    private func drawLock(_ s: GameSession, H: Double) {
        guard s.mode == "yard", let L = s.layout, s.cine.kind != "full" else { lockRoot.isHidden = true; return }
        let i = nextUnlockPlot(s.state)
        guard i >= 0, i < L.plots.count, i < s.state.plots.count, !s.state.plots[i].unlocked else {
            lockRoot.isHidden = true
            return
        }
        if !lockBuilt {
            lockBuilt = true
            lockRoot.zPosition = 60
            let shackle = SKShapeNode()
            let arc = CGMutablePath()
            arc.move(to: CGPoint(x: -11, y: -4))
            arc.addLine(to: CGPoint(x: -11, y: 6))
            arc.addArc(center: CGPoint(x: 0, y: 6), radius: 11, startAngle: .pi, endAngle: 0, clockwise: false)
            arc.addLine(to: CGPoint(x: 11, y: -4))
            shackle.path = arc
            shackle.strokeColor = SKColor(red: 0.22, green: 0.27, blue: 0.32, alpha: 1)
            shackle.lineWidth = 5.5
            shackle.lineCap = .round
            shackle.lineJoin = .round
            shackle.position = CGPoint(x: 0, y: 26)
            shackle.zPosition = 2
            shackle.name = "shackle"
            lockRoot.addChild(shackle)
            let body = SKShapeNode(rectOf: CGSize(width: 34, height: 26), cornerRadius: 6)
            body.fillColor = SKColor(red: 0.93, green: 0.70, blue: 0.28, alpha: 1)
            body.strokeColor = SKColor(red: 0.42, green: 0.27, blue: 0.09, alpha: 1)
            body.lineWidth = 2.5
            body.position = CGPoint(x: 0, y: 8)
            body.zPosition = 1
            body.name = "body"
            lockRoot.addChild(body)
            let hole = SKShapeNode(circleOfRadius: 3.4)
            hole.fillColor = SKColor(red: 0.36, green: 0.24, blue: 0.08, alpha: 1)
            hole.strokeColor = .clear
            hole.position = CGPoint(x: 0, y: 10)
            hole.zPosition = 3
            lockRoot.addChild(hole)
            let slot = SKShapeNode(rectOf: CGSize(width: 3.2, height: 7), cornerRadius: 1)
            slot.fillColor = hole.fillColor
            slot.strokeColor = .clear
            slot.position = CGPoint(x: 0, y: 4)
            slot.zPosition = 3
            lockRoot.addChild(slot)
            lockPill.fillColor = SKColor(red: 1, green: 0.97, blue: 0.84, alpha: 1)
            lockPill.strokeColor = SKColor(red: 0.42, green: 0.27, blue: 0.09, alpha: 1)
            lockPill.lineWidth = 2.5
            lockPill.position = CGPoint(x: 0, y: -30)
            lockPill.name = "pill"
            lockRoot.addChild(lockPill)
            lockCoin.fillColor = SKColor(red: 0.95, green: 0.76, blue: 0.18, alpha: 1)
            lockCoin.strokeColor = SKColor(red: 0.72, green: 0.48, blue: 0.08, alpha: 1)
            lockCoin.lineWidth = 1.5
            lockCoin.position = CGPoint(x: -28, y: -30)
            lockCoin.name = "coin"
            lockRoot.addChild(lockCoin)
            lockPrice.fontSize = 22
            lockPrice.fontColor = SKColor(red: 0.17, green: 0.16, blue: 0.14, alpha: 1)
            lockPrice.verticalAlignmentMode = .center
            lockPrice.horizontalAlignmentMode = .left
            lockPrice.position = CGPoint(x: -14, y: -30)
            lockPrice.name = "price"
            lockRoot.addChild(lockPrice)
        }
        let g = L.plots[i]
        let screenY = g.y - s.camY
        lockRoot.isHidden = false
        lockRoot.position = CGPoint(x: CGFloat(g.x), y: CGFloat(H - screenY))
        let gated = plotGated(s.state, i)
        let cost = nextUnlockCost(s.state)
        let afford = !gated && s.state.coins >= cost
        let label = gated ? tr("完整版") : "\(cost)"
        let priceColor: UIColor = gated ? .white : (afford
            ? UIColor(red: 0.17, green: 0.16, blue: 0.14, alpha: 1)
            : UIColor(red: 0.86, green: 0.33, blue: 0.24, alpha: 1))
        // System font via attributed text: covers Latin, Cyrillic, Thai, Vietnamese, Kana and Hangul alike.
        lockPrice.attributedText = NSAttributedString(string: label, attributes: [
            .font: UIFont.systemFont(ofSize: gated ? 20 : 22, weight: .semibold),
            .foregroundColor: priceColor
        ])
        let textW = lockPrice.frame.width + 18
        let w = max(88, textW + 36)
        lockPill.path = CGPath(roundedRect: CGRect(x: -w / 2, y: -16, width: w, height: 32), cornerWidth: 16, cornerHeight: 16, transform: nil)
        lockPill.fillColor = gated
            ? SKColor(red: 0.25, green: 0.48, blue: 0.54, alpha: 1)
            : SKColor(red: 1, green: 0.97, blue: 0.84, alpha: afford ? 1 : 0.82)
        lockCoin.isHidden = gated
        let bob = CGFloat(sin(Date().timeIntervalSinceReferenceDate * 3 + Double(i)) * 2)
        let pillY = -30 - bob
        lockPrice.position = CGPoint(x: gated ? -textW / 2 : -w / 2 + 28, y: pillY)
        lockPill.position.y = pillY
        lockCoin.position = CGPoint(x: -w / 2 + 16, y: pillY)
    }

    private func drawHero(_ s: GameSession, H: Double) {
        let id = s.state.hero ?? "girl"
        var file = "assets/chars/\(id).png"
        var frame: SpriteFrame?
        if let idle = ArtBook.shared.heroIdle(id) {
            file = idle.file
            frame = idle.frame
        }
        var scaleMul = 1.0
        if let act = s.heroAct, !s.hero.moving, let poses = ArtBook.shared.heroPoses(id) {
            let name: String
            switch act.kind {
            case "sow": name = "dig"; scaleMul = 1.2
            case "water": name = act.t < 0.4 ? "pourA" : "pourC"; scaleMul = 1.08
            case "harvest": name = act.t < 0.2 ? "reach" : (act.t < 0.45 ? "pullB" : "lookA"); scaleMul = act.t < 0.45 ? 1.2 : 1.08
            default: name = "walkA"; scaleMul = 1.08
            }
            if let fr = poses.frames.first(where: { $0.name == name }) ?? poses.frames.first {
                file = poses.file
                frame = fr
            }
        } else if s.hero.moving, let poses = ArtBook.shared.heroPoses(id) {
            let name = Int(s.hero.phase) % 2 == 0 ? "walkA" : "walkB"
            if let fr = poses.frames.first(where: { $0.name == name }) {
                file = poses.file
                frame = fr
                scaleMul = 1.08
            }
        }
        guard let frame else { hero.isHidden = true; return }
        hero.texture = ArtBook.shared.subtexture(file: file, frame: frame)
        hero.anchorPoint = CGPoint(x: frame.ax / frame.w, y: (frame.h - frame.ay) / frame.h)
        hero.xScale = s.hero.face >= 0 ? 1 : -1
        if s.mode == "pier" {
            hero.isHidden = true
            return
        }
        if hero.parent !== stage {
            hero.removeFromParent()
            stage.addChild(hero)
        }
        hero.isHidden = s.mode != "yard"
        let sc = C().chars.heroScale * scaleMul
        hero.size = CGSize(width: frame.w * sc, height: frame.h * sc)
        let c = s.heroCanvas()
        hero.position = CGPoint(x: c.x, y: H - c.y)
        let footWorld = s.hero.pos?.y ?? (s.layout!.hero.y + s.camY)
        hero.zPosition = max(120, CGFloat(footWorld + 8))
        hero.childNode(withName: "rim")?.alpha = 0
        if let rim = hero.childNode(withName: "rim") {
            rim.position = CGPoint(x: 8, y: hero.size.height * 0.55)
        }
    }

    private func drawCat(_ s: GameSession, H: Double) {
        guard let pack = ArtBook.shared.catFrames(), let fr = pack.frames.first, let L = s.layout else { return }
        cat.texture = ArtBook.shared.subtexture(file: pack.file, frame: fr)
        let sc = C().chars.catScale
        cat.size = CGSize(width: fr.w * sc, height: fr.h * sc)
        cat.anchorPoint = CGPoint(x: fr.ax / fr.w, y: (fr.h - fr.ay) / fr.h)
        cat.position = CGPoint(x: L.cat.x, y: H - L.cat.y)
        cat.isHidden = s.mode != "yard"
        cat.zPosition = max(110, CGFloat(L.cat.y + s.camY))
        cat.childNode(withName: "rim")?.alpha = 0
        if let rim = cat.childNode(withName: "rim") {
            rim.position = CGPoint(x: 0, y: cat.size.height * 0.45)
        }
    }

    private func drawBanner(_ s: GameSession, H: Double) {
        guard let b = s.banner, s.mode == "yard" else { banner.isHidden = true; return }
        banner.isHidden = false
        banner.verticalAlignmentMode = .center
        banner.horizontalAlignmentMode = .center
        let shadow = NSShadow()
        shadow.shadowColor = UIColor(white: 0, alpha: 0.72)
        shadow.shadowBlurRadius = 4
        shadow.shadowOffset = CGSize(width: 0, height: 1)
        banner.attributedText = NSAttributedString(string: b.text, attributes: [
            .font: UIFont.systemFont(ofSize: 22, weight: .semibold),
            .foregroundColor: UIColor(red: 1, green: 0.98, blue: 0.9, alpha: 1),
            .shadow: shadow
        ])
        // Sit the count above the fruit, clear of the girl standing to the left of the plant.
        banner.position = CGPoint(x: CGFloat(b.x + 78), y: CGFloat(H - (b.y - 150.0)))
    }

    private func drawWeather(_ s: GameSession, H: Double) {
        let W = s.layout?.W ?? 750
        let raining = s.weatherKind == "rain" && s.mode == "yard"
        for (i, drop) in s.rain.list.enumerated() where i < rainNodes.count {
            let n = rainNodes[i]
            n.isHidden = !raining
            let near = CGFloat(1 - drop.z)
            n.position = CGPoint(x: drop.x, y: H - drop.y)
            n.size = CGSize(width: 1.8 + 2.4 * near, height: CGFloat(drop.len) * 2.6 + 18)
            n.zRotation = -0.62
            n.alpha = 0.45 + 0.5 * near
        }
        for i in s.rain.list.count..<rainNodes.count { rainNodes[i].isHidden = true }
        drawRainGround(s, H: H, raining: raining, W: W)
        for (i, f) in s.snow.list.enumerated() where i < snowNodes.count {
            let n = snowNodes[i]
            n.isHidden = false
            n.position = CGPoint(x: f.x, y: H - f.y)
            n.setScale(CGFloat(f.r / 3))
            n.alpha = 0.8
        }
        for i in s.snow.list.count..<snowNodes.count { snowNodes[i].isHidden = true }
    }

    /// Puddles on the path and short splash rings over the lawn and the beds.
    private func drawRainGround(_ s: GameSession, H: Double, raining: Bool, W: Double) {
        let pathY = s.layout?.cat.y ?? H * 0.82
        // Keep the right puddle off the cat, who sits at the right edge of the path.
        let spots: [(Double, Double, Double)] = [(0.22, 0, 58), (0.46, 6, 42), (0.64, -2, 50)]
        for (i, puddle) in puddles.enumerated() {
            puddle.isHidden = !raining
            guard raining, i < spots.count else { continue }
            let spot = spots[i]
            puddle.position = CGPoint(x: CGFloat(spot.0 * W), y: CGFloat(H - (pathY + spot.1)))
            puddle.xScale = CGFloat(spot.2 / 45)
            puddle.yScale = CGFloat(spot.2 / 45)
        }
        let t = Date().timeIntervalSinceReferenceDate
        for k in splashes.indices {
            let n = splashes[k]
            guard raining else { n.isHidden = true; continue }
            let per = 0.7 + Double(k % 5) * 0.08
            let phase = (t + Double(k) * 0.377) / per
            let ph = phase - floor(phase)
            if ph > 0.62 {
                n.isHidden = true
                continue
            }
            let q = ph / 0.62
            let nn = floor(phase)
            let u = (Double(k) * 0.618 + nn * 0.371).truncatingRemainder(dividingBy: 1.0)
            let v = (Double(k) * 0.283 + nn * 0.529).truncatingRemainder(dividingBy: 1.0)
            let uu = u < 0 ? u + 1 : u
            let vv = v < 0 ? v + 1 : v
            let x = 40 + uu * (W - 80)
            // Bias rings onto the tilled bed, where the prototype's splashes read.
            let y = H * (0.42 + vv * 0.32)
            n.isHidden = false
            n.position = CGPoint(x: CGFloat(x), y: CGFloat(H - y))
            n.lineWidth = 2.2
            let sc = CGFloat(1.1 + 2.2 * q)
            n.xScale = sc
            n.yScale = sc * 0.42
            n.alpha = CGFloat((1 - q) * 0.95)
        }
    }

    private func drawStream(_ s: GameSession, H: Double) {
        let on = s.heroAct?.kind == "water" && s.mode == "yard" && !s.hero.moving
        guard on, let act = s.heroAct, let L = s.layout, act.plot < L.plots.count else {
            stream.forEach { $0.isHidden = true }
            return
        }
        let from = s.heroCanvas()
        let plot = L.plots[act.plot]
        let toX = plot.x
        let toY = plot.y + C().plots.cropBaseDy - s.camY
        for (k, n) in stream.enumerated() {
            let u = (Double(k) + 1) / Double(stream.count + 1)
            let x = from.x + (toX - from.x) * u
            let y = from.y - 80 + (toY - (from.y - 80)) * u + sin(u * .pi) * -30
            n.isHidden = false
            n.position = CGPoint(x: x, y: H - y)
            n.alpha = 0.75
        }
    }

    private func pierFrame(_ L: YardLayout) -> (s: Double, ox: Double, oy: Double, w: Double, h: Double) {
        let img = ArtBook.shared.uiImage(file: "assets/pier.jpg")
        let iw = Double((img?.size.width ?? 750) * (img?.scale ?? 1))
        let ih = Double((img?.size.height ?? 1334) * (img?.scale ?? 1))
        let s = max(L.W / iw, L.H / ih) * 1.2
        let w = iw * s, h = ih * s
        func clamp(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
        let ox = clamp(L.W * 0.5 - 500 * s, L.W - w, 0)
        // Same cover-fit as the prototype: zoom 1.2, focus on the seat-to-float gap.
        let oy = clamp(L.H * 0.56 - 830 * s, L.H - h, 0)
        return (s, ox, oy, w, h)
    }

    private func drawPier(_ s: GameSession, H: Double) {
        guard s.mode == "pier", let L = s.layout else { return }
        if pierLayers.isEmpty {
            for (key, file) in [("base", "assets/pier.jpg"), ("night", "assets/pier_night.jpg"), ("rain", "assets/pier_rain.jpg"), ("snow", "assets/pier_snowy.jpg")] {
                let n = SKSpriteNode(texture: ArtBook.shared.texture(file: file))
                n.zPosition = key == "base" ? 0 : 1
                pierRoot.addChild(n)
                pierLayers[key] = n
            }
            tower.texture = ArtBook.shared.texture(file: "assets/lighthouse.png")
            towerSnow.texture = ArtBook.shared.texture(file: "assets/lighthouse_snow.png")
            tower.zPosition = 3
            towerSnow.zPosition = 3.1
            tower.anchorPoint = CGPoint(x: 0.5, y: 0)
            towerSnow.anchorPoint = CGPoint(x: 0.5, y: 0)
            pierRoot.addChild(tower)
            pierRoot.addChild(towerSnow)
            pierRoot.addChild(beam)
            pierRoot.addChild(beamShape)
            pierRoot.addChild(lampGlow)
            beam.zPosition = 4
        }
        let g = pierFrame(L)
        let center = CGPoint(x: CGFloat(g.ox + g.w / 2), y: CGFloat(H - (g.oy + g.h / 2)))
        let night = s.day.night
        let rainK: CGFloat = s.weatherKind == "rain" ? 1 : 0
        let snowK: CGFloat = s.weatherKind == "snow" ? 1 : 0
        let nightK = CGFloat(night * (s.weatherKind == "snow" ? 0 : 1))
        for (k, n) in pierLayers {
            n.size = CGSize(width: CGFloat(g.w), height: CGFloat(g.h))
            n.position = center
            switch k {
            case "base": n.alpha = 1
            case "rain": n.alpha = rainK
            case "snow": n.alpha = snowK
            case "night": n.alpha = nightK * (rainK > 0.5 ? 0.85 : 1)
            default: break
            }
        }
        let spec = C().lighthouse
        let show = projectDone(s.state, "lighthouse")
        let footX = g.ox + spec.foot[0] * g.s
        let footY = g.oy + spec.foot[1] * g.s
        let th = spec.h * g.s
        let aspect: CGFloat = {
            if let img = tower.texture { return img.size().width / max(img.size().height, 1) }
            return 0.45
        }()
        tower.isHidden = !show
        towerSnow.isHidden = !show
        tower.size = CGSize(width: CGFloat(th) * aspect, height: CGFloat(th))
        towerSnow.size = tower.size
        let pos = CGPoint(x: CGFloat(footX), y: CGFloat(H - footY))
        tower.position = pos
        towerSnow.position = pos
        towerSnow.alpha = snowK
        // Lamp is a fraction down from the top of the sprite.
        let lampFrac = spec.lamp.count > 1 ? spec.lamp[1] : 0.17
        let lamp = CGPoint(x: CGFloat(footX), y: CGFloat(H - (footY - th * (1 - lampFrac))))
        let lit = show && night > 0.05
        beam.isHidden = true
        lampGlow.isHidden = !show
        lampGlow.position = lamp
        lampGlow.alpha = lit ? CGFloat(0.55 + 0.35 * night) : 0
        beamShape.isHidden = !lit
        if lit {
            // The tower stands on the right-hand headland, so the beam sweeps left across the bay
            // instead of into the book and settings buttons.
            let t = Date().timeIntervalSinceReferenceDate
            let on = 0.7 + 0.3 * max(0, sin(t * 0.45))
            // Steep enough that the wedge stays in the bay, under the coin pill.
            let down = 0.95 + 0.08 * (0.5 + 0.5 * sin(t * 0.45))
            let len = 520.0
            let half = 0.05
            func tip(_ delta: Double) -> CGPoint {
                let a = down + delta
                return CGPoint(x: lamp.x - CGFloat(cos(a) * len), y: lamp.y - CGFloat(sin(a) * len))
            }
            let path = CGMutablePath()
            path.move(to: lamp)
            path.addLine(to: tip(-half))
            path.addLine(to: tip(half))
            path.closeSubpath()
            beamShape.path = path
            let snowDim = s.weatherKind == "snow" ? 0.7 : 1.0
            beamShape.fillColor = SKColor(red: 1, green: 0.95, blue: 0.78, alpha: 0.55)
            beamShape.alpha = CGFloat(night * 0.65 * on * snowDim)
        }
        seatFisher(s, H: H, g: g)
    }

    /// Seated fishing pose (the rod is painted into the sprite), plus the line, bobber and fish shadows.
    private func seatFisher(_ s: GameSession, H: Double, g: (s: Double, ox: Double, oy: Double, w: Double, h: Double)) {
        if !fisherBuilt {
            fisherBuilt = true
            fisher.zPosition = 30
            addChild(fisher)
            fishLine.strokeColor = SKColor(white: 0.97, alpha: 0.9)
            fishLine.lineWidth = 1.6
            fishLine.lineCap = .round
            fishLine.zPosition = 31
            addChild(fishLine)
            let upper = SKShapeNode()
            let up = CGMutablePath()
            up.addArc(center: .zero, radius: 8, startAngle: 0, endAngle: .pi, clockwise: false)
            up.closeSubpath()
            upper.path = up
            upper.fillColor = SKColor(red: 0.91, green: 0.28, blue: 0.23, alpha: 1)
            upper.strokeColor = .clear
            let lower = SKShapeNode()
            let down = CGMutablePath()
            down.addArc(center: .zero, radius: 8, startAngle: .pi, endAngle: 0, clockwise: false)
            down.closeSubpath()
            lower.path = down
            lower.fillColor = .white
            lower.strokeColor = SKColor(white: 0.15, alpha: 0.45)
            lower.lineWidth = 1
            bobber.addChild(upper)
            bobber.addChild(lower)
            bobber.zPosition = 32
            addChild(bobber)
            for _ in 0..<4 {
                let sh = SKShapeNode(ellipseOf: CGSize(width: 78, height: 16))
                sh.fillColor = SKColor(red: 0.05, green: 0.23, blue: 0.29, alpha: 0.38)
                sh.strokeColor = .clear
                sh.zPosition = 6
                addChild(sh)
                fishShadows.append(sh)
            }
        }
        let who = s.state.hero ?? "girl"
        guard let pack = ArtBook.shared.fishPose(who), !pack.frames.isEmpty else {
            fisher.isHidden = true
            return
        }
        let phase = s.fish.phase
        var index = 0
        if phase == "casting" && s.fish.t < 0.4 { index = 1 }
        else if phase == "bite" { index = 2 }
        else if phase == "reeling" || phase == "catch" { index = 3 }
        let item = pack.frames[min(index, pack.frames.count - 1)]
        let fr = item.frame
        fisher.texture = ArtBook.shared.subtexture(file: pack.file, frame: fr)
        let sc = g.s * 1.32
        fisher.size = CGSize(width: CGFloat(fr.w * sc), height: CGFloat(fr.h * sc))
        fisher.anchorPoint = CGPoint(x: CGFloat(fr.ax / fr.w), y: CGFloat((fr.h - fr.ay) / fr.h))
        let seatX = g.ox + 446 * g.s
        let seatY = g.oy + 958 * g.s
        fisher.position = CGPoint(x: CGFloat(seatX), y: CGFloat(H - seatY))
        fisher.zPosition = 30
        fisher.isHidden = false
        let tipX = seatX + (item.tx * fr.w - fr.ax) * sc
        let tipY = seatY + (item.ty * fr.h - fr.ay) * sc
        let bobX = g.ox + 548 * g.s
        let bobY = g.oy + 690 * g.s
        let lineOut = phase == "waiting" || phase == "bite" || phase == "reeling"
        fishLine.isHidden = !lineOut
        bobber.isHidden = !lineOut
        if lineOut {
            let sag = phase == "bite" ? 6.0 : 40.0
            let path = CGMutablePath()
            path.move(to: CGPoint(x: CGFloat(tipX), y: CGFloat(H - tipY)))
            path.addQuadCurve(
                to: CGPoint(x: CGFloat(bobX), y: CGFloat(H - (bobY - 6))),
                control: CGPoint(x: CGFloat((tipX + bobX) / 2), y: CGFloat(H - (max(tipY, bobY) + sag)))
            )
            fishLine.path = path
            bobber.position = CGPoint(x: CGFloat(bobX), y: CGFloat(H - bobY))
            bobber.setScale(phase == "bite" ? 1.15 : 1)
        }
        let t = Date().timeIntervalSinceReferenceDate
        let L = s.layout
        let width = L?.W ?? 750
        let spots: [(Double, Double, Double)] = [(0.22, 0.42, 64), (0.48, 0.55, 52), (0.7, 0.36, 70), (0.58, 0.62, 58)]
        for (i, sh) in fishShadows.enumerated() {
            let spot = spots[i % spots.count]
            let a = t * 0.35 + Double(i) * 1.7
            sh.isHidden = false
            sh.position = CGPoint(
                x: CGFloat(width * spot.0 + cos(a) * 40),
                y: CGFloat(H - (g.oy + 690 * g.s + spot.1 * 180 + sin(a) * 24))
            )
            sh.zRotation = CGFloat(sin(a) * 0.6)
            sh.alpha = 0.85
        }
    }

    private func applyCine(_ s: GameSession, H: Double) {
        guard let L = s.layout else { return }
        let focus = s.heroCanvas()
        let plantY: Double
        if s.cine.plot >= 0, s.cine.plot < L.plots.count {
            plantY = L.plots[s.cine.plot].y + C().plots.cropBaseDy - s.camY
        } else { plantY = focus.y - 40 }
        let F = Pt(x: (focus.x + (s.cine.plot >= 0 ? L.plots[s.cine.plot].x : focus.x)) / 2, y: (focus.y + plantY) / 2 - 40)
        if let v = s.cine.view(F, L.W, H) {
            let z = v.z
            stage.position = CGPoint(x: v.ax - z * v.fx, y: H - v.ay - z * H + z * v.fy)
            stage.setScale(CGFloat(z))
        } else {
            stage.position = .zero
            stage.setScale(1)
        }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first, let s = session, s.sheet == nil, s.mode == "yard" else { return }
        let p = canvasPoint(t)
        drag = (p.y, s.camY, false)
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first, var drag, let s = session, let L = s.layout, s.cine.kind != "full" else { return }
        let p = canvasPoint(t)
        if abs(p.y - drag.y) > 10 { drag.moved = true }
        if drag.moved {
            s.camY = min(L.camMax, max(L.camMin, drag.cam - Double(p.y - drag.y)))
        }
        self.drag = drag
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first, let s = session else { drag = nil; return }
        let moved = drag?.moved ?? false
        drag = nil
        if moved || s.sheet != nil || s.mode != "yard" { return }
        if s.cine.blocksInput { s.cine.skip(); return }
        let p = canvasPoint(t)
        let world = CGPoint(x: p.x, y: p.y + s.camY)
        guard let L = s.layout else { return }
        let next = nextUnlockPlot(s.state)
        if next >= 0, next < L.plots.count {
            let g = L.plots[next]
            if abs(world.x - g.x) < 80 && world.y > g.y - 48 && world.y < g.y + 56 {
                s.tapPlot(next)
                return
            }
        }
        for g in L.plots.reversed() where pointInQuad(world, g) {
            s.tapPlot(g.i)
            return
        }
    }

    private func canvasPoint(_ t: UITouch) -> CGPoint {
        let p = t.location(in: stage)
        let H = session?.layout?.H ?? Double(size.height)
        return CGPoint(x: p.x, y: H - p.y)
    }
}
