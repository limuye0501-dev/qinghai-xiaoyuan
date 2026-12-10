import CoreGraphics
import QinghaiCore

struct PlotGeom {
    var i, row, col: Int
    var tl, tr, br, bl: CGPoint
    var x, y: Double
}

struct YardLayout {
    var W, H, scale, safeTop, safeBottom: Double
    var plots: [PlotGeom]
    var buttons: [(id: String, x: Double, y: Double, r: Double)]
    var coin: CGRect
    var gear: CGPoint
    var gearR: Double
    var board: CGRect
    var hero: CGPoint
    var cat: CGPoint
    var pier: CGPoint
    var camMin, camMax, camDefault: Double
    var lawnBox: CGRect
    var fieldBot: Double
    var rowTop: [Double]
    var ridgeX: (Int, Double) -> Double
    var ridgeY: (Int, Double) -> Double
    var innerX: (Double, Int) -> Double
}

func computeYardLayout(viewW: CGFloat, viewH: CGFloat, safeTop: CGFloat, safeBottom: CGFloat) -> YardLayout {
    let cfg = C()
    let D = cfg.design
    let P = cfg.plots
    let scale = min(Double(viewW) / D.width, Double(viewH) / D.minHeight)
    let W = Double(viewW) / scale
    let H = Double(viewH) / scale
    let sTop = Double(safeTop) / scale
    let sBot = Double(safeBottom) / scale
    let bgW = 750.0, bgH = 1334.0
    let sq = cfg.bg.xSqueeze
    let ky = max(H / bgH, W / bgW)
    let kx = max(W / bgW, ky * sq)
    let bw = bgW * kx, bh = bgH * ky
    let box = CGRect(x: (W - bw) / 2, y: 0, width: bw, height: bh)

    let rows = P.rows
    let nRows = rows.count
    let nCols = rows.max() ?? 3
    let border = P.fieldBorder
    var rowTop: [Double] = []
    var rowBot: [Double] = []
    var y = border
    for r in 0..<nRows {
        let h = P.rowH0 * pow(P.rowGrow, Double(r))
        rowTop.append(y)
        y += h
        rowBot.append(y)
    }
    let fieldBot = y + border
    let T = rowBot[min(2, nRows - 1)]
    func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }
    func clamp01(_ v: Double) -> Double { min(1, max(0, v)) }
    func Lx(_ yy: Double) -> Double { lerp(150, 100, clamp01(yy / T)) }
    func Rx(_ yy: Double) -> Double { lerp(622, 654, clamp01(yy / T)) }
    func innerX(_ yy: Double, _ side: Int) -> Double { side < 0 ? Lx(yy) + border : Rx(yy) - border }
    let RPH = [0.8, 3.1, 5.0, 1.7]
    var RSL: [Double] = []
    for r in 0..<nRows { RSL.append(0.017 * sin(Double(r) * 2.7 + 1.0)) }
    let ridgeX: (Int, Double) -> Double = { c, yy in
        if c <= 0 { return innerX(yy, -1) }
        if c >= nCols { return innerX(yy, 1) }
        return lerp(innerX(yy, -1), innerX(yy, 1), Double(c) / Double(nCols)) + 7 * sin(yy * 0.0045 + RPH[c % 4]) + 3 * sin(yy * 0.013 + Double(c))
    }
    let ridgeY: (Int, Double) -> Double = { r, x in
        guard r >= 0, r < nRows else { return 0 }
        return rowTop[r] + (x - 375) * RSL[r] + 3 * sin(x * 0.011 + Double(r))
    }
    var plots: [PlotGeom] = []
    var idx = 0
    for r in 0..<nRows {
        let n = rows[r]
        for c in 0..<n {
            let y0 = rowTop[r], y1 = rowBot[r]
            let l0 = innerX(y0, -1), r0 = innerX(y0, 1), l1 = innerX(y1, -1), r1 = innerX(y1, 1)
            let tl = CGPoint(x: lerp(l0, r0, Double(c) / Double(nCols)), y: y0)
            let tr = CGPoint(x: lerp(l0, r0, Double(c + 1) / Double(nCols)), y: y0)
            let br = CGPoint(x: lerp(l1, r1, Double(c + 1) / Double(nCols)), y: y1)
            let bl = CGPoint(x: lerp(l1, r1, Double(c) / Double(nCols)), y: y1)
            let px = (tl.x + tr.x + br.x + bl.x) / 4
            let py = (tl.y + bl.y) / 2 + (y1 - y0) * 0.12
            plots.append(PlotGeom(i: idx, row: r, col: c, tl: tl, tr: tr, br: br, bl: bl, x: px, y: py))
            idx += 1
        }
    }
    let btnD = 116.0
    let btnY = H - sBot - 22 - btnD / 2
    let ids = ["water", "fish", "pot", "shop"]
    let buttons = ids.enumerated().map { k, id in
        (id: id, x: W / 2 + (Double(k) - 1.5) * 160, y: btnY, r: btnD / 2)
    }
    let coin = CGRect(x: 24, y: sTop + 10, width: 230, height: 68)
    let gearR = 32.0
    let gear = CGPoint(x: W - 24 - gearR, y: coin.midY)
    let hero = CGPoint(x: cfg.bg.stand.heroX, y: box.minY + cfg.bg.stand.fy * box.height)
    let cat = CGPoint(x: W - cfg.bg.stand.catDx, y: box.minY + cfg.bg.stand.catFy * box.height)
    let board = CGRect(x: box.minX + 0.25 * box.width - 75, y: box.minY + 0.205 * box.height - 70, width: 150, height: 172)
    let pier = CGPoint(x: box.minX + cfg.fishing.pier.fx * box.width, y: box.minY + cfg.fishing.pier.fy * box.height)
    let lawnBot = cfg.bg.lawn.map { box.minY + $0[1] * box.height }.max() ?? H
    let camDefault = -P.fieldTopY
    let camMax = max(camDefault, fieldBot - (lawnBot - 10))
    return YardLayout(
        W: W, H: H, scale: scale, safeTop: sTop, safeBottom: sBot,
        plots: plots, buttons: buttons, coin: coin, gear: gear, gearR: gearR,
        board: board, hero: hero, cat: cat, pier: pier,
        camMin: camDefault, camMax: camMax, camDefault: camDefault,
        lawnBox: box, fieldBot: fieldBot, rowTop: rowTop,
        ridgeX: ridgeX, ridgeY: ridgeY, innerX: innerX
    )
}

func pointInQuad(_ p: CGPoint, _ q: PlotGeom) -> Bool {
    func cross(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint) -> Double {
        (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    }
    let pts = [q.tl, q.tr, q.br, q.bl]
    var sign = 0.0
    for i in 0..<4 {
        let cr = cross(pts[i], pts[(i + 1) % 4], p)
        if abs(cr) < 0.001 { continue }
        if sign == 0 { sign = cr } else if cr * sign < 0 { return false }
    }
    return true
}

func quadPath(_ q: PlotGeom) -> CGPath {
    let p = CGMutablePath()
    p.move(to: q.tl)
    p.addLine(to: q.tr)
    p.addLine(to: q.br)
    p.addLine(to: q.bl)
    p.closeSubpath()
    return p
}
