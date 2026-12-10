import SpriteKit
import QinghaiCore

final class FarmScene: SKScene {
    weak var session: GameSession?
    private let stage = SKNode()
    private let scroll = SKNode()
    private let bg = SKSpriteNode()
    private let envTint = SKSpriteNode(color: SKColor(red: 0.22, green: 0.32, blue: 0.62, alpha: 1), size: .zero)
    private let skyTint = SKSpriteNode(color: .white, size: .zero)
    private let soilNode = SKNode()
    private var cropNodes: [Int: SKSpriteNode] = [:]
    private let hero = SKSpriteNode()
    private let cat = SKSpriteNode()
    private var decorNodes: [String: SKSpriteNode] = [:]
    private let banner = SKLabelNode(fontNamed: "PingFangSC-Semibold")
    private var rainNodes: [SKSpriteNode] = []
    private var snowNodes: [SKShapeNode] = []
    private var stream: [SKShapeNode] = []
    private let pierRoot = SKNode()
    private var pierLayers: [String: SKSpriteNode] = [:]
    private let beam = SKSpriteNode(color: SKColor(red: 1, green: 0.93, blue: 0.7, alpha: 1), size: CGSize(width: 520, height: 16))
    private let vignette = SKSpriteNode(color: .black, size: .zero)
    private var drag: (y: CGFloat, cam: Double, moved: Bool)?

    override func didMove(to view: SKView) {
        backgroundColor = SKColor(red: 0.53, green: 0.75, blue: 0.86, alpha: 1)
        scaleMode = .aspectFill
        anchorPoint = .zero
        addChild(stage)
        stage.addChild(bg)
        stage.addChild(envTint)
        stage.addChild(scroll)
        scroll.addChild(soilNode)
        stage.addChild(hero)
        stage.addChild(cat)
        stage.addChild(skyTint)
        stage.addChild(banner)
        addChild(pierRoot)
        addChild(vignette)
        banner.fontSize = 28
        banner.fontColor = SKColor(red: 1, green: 0.97, blue: 0.86, alpha: 1)
        banner.zPosition = 800
        envTint.blendMode = .multiply
        envTint.zPosition = 2
        skyTint.blendMode = .multiply
        skyTint.zPosition = 600
        skyTint.alpha = 0
        bg.zPosition = 0
        hero.zPosition = 200
        cat.zPosition = 190
        beam.anchorPoint = CGPoint(x: 0, y: 0.5)
        beam.blendMode = .add
        beam.alpha = 0
        vignette.zPosition = 20
        vignette.alpha = 0
        for _ in 0..<64 {
            let n = SKSpriteNode(color: .white, size: CGSize(width: 2, height: 16))
            n.alpha = 0.55
            n.zPosition = 50
            addChild(n)
            rainNodes.append(n)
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
        skyTint.size = envTint.size
        skyTint.position = envTint.position
        let night = s.day.night
        let golden = s.day.golden
        let dawn = s.day.dawn
        envTint.alpha = CGFloat(min(0.72, night * 0.62 + (s.weatherKind == "rain" ? 0.18 : 0) + (s.weatherKind == "snow" ? 0.08 : 0)))
        if golden > 0.2 {
            skyTint.color = SKColor(red: 1, green: 0.72, blue: 0.42, alpha: 1)
            skyTint.blendMode = .add
            skyTint.alpha = CGFloat(golden * 0.28 * (1 - night))
        } else if dawn > 0.2 {
            skyTint.color = SKColor(red: 1, green: 0.7, blue: 0.72, alpha: 1)
            skyTint.blendMode = .add
            skyTint.alpha = CGFloat(dawn * 0.22)
        } else {
            skyTint.color = SKColor(red: 0.25, green: 0.35, blue: 0.7, alpha: 1)
            skyTint.blendMode = .multiply
            skyTint.alpha = CGFloat(night * 0.18)
        }
        scroll.position = CGPoint(x: 0, y: s.camY)
        drawSoil(s, H: H)
        drawCrops(s, H: H)
        drawDecor(s, H: H)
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
        for n in rainNodes { n.isHidden = s.mode != "yard" }
        for n in snowNodes { n.isHidden = s.mode != "yard" }
    }

    private func drawSoil(_ s: GameSession, H: Double) {
        soilNode.removeAllChildren()
        if s.weatherKind == "snow" { return }
        for p in s.state.plots.enumerated() where p.element.unlocked {
            guard p.offset < (s.layout?.plots.count ?? 0) else { continue }
            let g = s.layout!.plots[p.offset]
            let path = CGMutablePath()
            let pts = [g.tl, g.tr, g.br, g.bl]
            path.move(to: CGPoint(x: pts[0].x, y: H - pts[0].y))
            for q in pts.dropFirst() { path.addLine(to: CGPoint(x: q.x, y: H - q.y)) }
            path.closeSubpath()
            let shape = SKShapeNode(path: path)
            let watered = p.element.wateredAt > 0
            shape.fillColor = watered
                ? SKColor(red: 0.45, green: 0.32, blue: 0.18, alpha: 0.92)
                : SKColor(red: 0.62, green: 0.42, blue: 0.24, alpha: 0.9)
            shape.strokeColor = SKColor(red: 0.35, green: 0.22, blue: 0.1, alpha: 0.35)
            shape.lineWidth = 2
            shape.zPosition = 4
            soilNode.addChild(shape)
        }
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
            let file = "assets/ui/decor.png"
            node.isHidden = false
            if let tex = ArtBook.shared.texture(file: file) {
                node.texture = tex
            }
            let fy = d.fy ?? 0.5
            let fx = d.fx ?? 0.5
            let persp = 0.45 + 0.55 * min(1, max(0, (fy - 0.2) / 0.66))
            let side = d.size * (box.width / 750) * persp
            node.size = CGSize(width: side, height: side)
            let x = d.cat == true ? L.cat.x + 6 : box.minX + fx * box.width
            let y = d.cat == true ? L.cat.y + 8 : box.minY + fy * box.height
            node.position = CGPoint(x: x, y: H - y)
            node.alpha = s.day.night > 0.4 && d.glow ? 1 : 0.95
            if d.glow && s.day.night > 0.3 {
                node.color = SKColor(red: 1, green: 0.85, blue: 0.45, alpha: 1)
                node.colorBlendFactor = CGFloat(s.day.night * 0.35)
            } else { node.colorBlendFactor = 0 }
        }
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
        hero.isHidden = s.mode != "yard"
        hero.texture = ArtBook.shared.subtexture(file: file, frame: frame)
        let sc = C().chars.heroScale * scaleMul
        hero.size = CGSize(width: frame.w * sc, height: frame.h * sc)
        hero.anchorPoint = CGPoint(x: frame.ax / frame.w, y: (frame.h - frame.ay) / frame.h)
        let c = s.heroCanvas()
        hero.position = CGPoint(x: c.x, y: H - c.y)
        hero.xScale = s.hero.face >= 0 ? 1 : -1
        let footWorld = s.hero.pos?.y ?? (s.layout!.hero.y + s.camY)
        hero.zPosition = CGFloat(footWorld + 8)
    }

    private func drawCat(_ s: GameSession, H: Double) {
        guard let pack = ArtBook.shared.catFrames(), let fr = pack.frames.first, let L = s.layout else { return }
        cat.texture = ArtBook.shared.subtexture(file: pack.file, frame: fr)
        let sc = C().chars.catScale
        cat.size = CGSize(width: fr.w * sc, height: fr.h * sc)
        cat.anchorPoint = CGPoint(x: fr.ax / fr.w, y: (fr.h - fr.ay) / fr.h)
        cat.position = CGPoint(x: L.cat.x, y: H - L.cat.y)
        cat.isHidden = s.mode != "yard"
        cat.zPosition = CGFloat(L.cat.y + s.camY)
    }

    private func drawBanner(_ s: GameSession, H: Double) {
        guard let b = s.banner, s.mode == "yard" else { banner.isHidden = true; return }
        banner.isHidden = false
        banner.text = b.text
        banner.position = CGPoint(x: b.x + 54, y: H - b.y)
    }

    private func drawWeather(_ s: GameSession, H: Double) {
        let W = s.layout?.W ?? 750
        for (i, drop) in s.rain.list.enumerated() where i < rainNodes.count {
            let n = rainNodes[i]
            n.isHidden = false
            n.position = CGPoint(x: drop.x, y: H - drop.y)
            n.size = CGSize(width: 2.2, height: drop.len)
            n.zRotation = -0.35
            n.alpha = 0.45
        }
        for i in s.rain.list.count..<rainNodes.count { rainNodes[i].isHidden = true }
        for (i, f) in s.snow.list.enumerated() where i < snowNodes.count {
            let n = snowNodes[i]
            n.isHidden = false
            n.position = CGPoint(x: f.x, y: H - f.y)
            n.setScale(CGFloat(f.r / 3))
            n.alpha = 0.8
        }
        for i in s.snow.list.count..<snowNodes.count { snowNodes[i].isHidden = true }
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

    private func drawPier(_ s: GameSession, H: Double) {
        guard s.mode == "pier", let L = s.layout else { return }
        if pierLayers.isEmpty {
            for (key, file) in [("base", "assets/pier.jpg"), ("night", "assets/pier_night.jpg"), ("rain", "assets/pier_rain.jpg"), ("snow", "assets/pier_snowy.jpg")] {
                let n = SKSpriteNode(texture: ArtBook.shared.texture(file: file))
                n.zPosition = key == "base" ? 0 : 1
                pierRoot.addChild(n)
                pierLayers[key] = n
            }
            if let light = ArtBook.shared.texture(file: "assets/lighthouse.png") {
                let n = SKSpriteNode(texture: light)
                n.name = "tower"
                n.zPosition = 3
                pierRoot.addChild(n)
            }
            pierRoot.addChild(beam)
            beam.zPosition = 4
        }
        let night = s.day.night
        let rainK: CGFloat = s.weatherKind == "rain" ? 1 : 0
        let snowK: CGFloat = s.weatherKind == "snow" ? 1 : 0
        let nightK = CGFloat(night * (s.weatherKind == "snow" ? 0 : 1))
        for (k, n) in pierLayers {
            n.size = CGSize(width: L.W * 1.18, height: L.H * 1.18)
            n.position = CGPoint(x: L.W / 2, y: H / 2)
            switch k {
            case "base": n.alpha = 1
            case "rain": n.alpha = rainK
            case "snow": n.alpha = snowK
            case "night": n.alpha = nightK * (rainK > 0.5 ? 0.85 : 1)
            default: break
            }
        }
        if let tower = pierRoot.childNode(withName: "tower") as? SKSpriteNode {
            tower.size = CGSize(width: 70, height: 110)
            tower.position = CGPoint(x: L.W * 0.72, y: H * 0.78)
            let show = projectDone(s.state, "lighthouse")
            beam.isHidden = !show
            beam.position = CGPoint(x: tower.position.x, y: tower.position.y + 36)
            beam.zRotation = CGFloat(sin(Date().timeIntervalSinceReferenceDate * 0.35) * 0.55 - 0.4)
            beam.alpha = show ? CGFloat(0.15 + night * 0.55) : 0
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
