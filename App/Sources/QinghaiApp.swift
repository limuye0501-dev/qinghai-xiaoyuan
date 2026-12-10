import SwiftUI
import SpriteKit
import QinghaiCore

@main
struct QinghaiApp: App {
    @StateObject private var session = GameSession()
    var body: some Scene {
        WindowGroup {
            RootView(session: session)
        }
    }
}

private func sheetFills(_ kind: SheetKind) -> Bool {
    switch kind {
    case .paywall, .cook, .orders, .shop, .book: return true
    default: return false
    }
}

struct RootView: View {
    @ObservedObject var session: GameSession
    @State private var scene = FarmScene()
    @Environment(\.scenePhase) private var phase

    var body: some View {
        GeometryReader { geo in
            // ignoresSafeArea() below reports insets of 0, which parked the coin on the clock.
            let top = max(geo.safeAreaInsets.top, 59)
            let bot = max(geo.safeAreaInsets.bottom, 34)
            ZStack(alignment: .topLeading) {
                SpriteView(scene: scene)
                    .ignoresSafeArea()
                if session.showSelect {
                    CharacterSelect { session.choose($0) }
                } else if session.mode == "kitchen" {
                    KitchenView(session: session)
                } else {
                    HudOverlay(session: session, top: top, bottom: bot, size: geo.size)
                    if session.mode == "yard" {
                        OrderBoard(session: session, top: top, bottom: bot, size: geo.size)
                            .opacity(session.boardAlpha)
                            .allowsHitTesting(session.boardAlpha > 0.2)
                    }
                    if session.mode == "pier" { PierChrome(session: session) }
                    if let toast = session.toast {
                        Text(tr(toast))
                            .multilineTextAlignment(.center)
                            .lineLimit(3)
                            .minimumScaleFactor(0.8)
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(Color(red: 0.17, green: 0.23, blue: 0.21))
                            .padding(.horizontal, 16)
                            .padding(.vertical, 10)
                            .background(Color(red: 0.95, green: 0.97, blue: 0.93), in: Capsule())
                            .shadow(radius: 4)
                            .frame(maxWidth: geo.size.width - 48)
                            .position(x: geo.size.width / 2, y: top + 120)
                            .allowsHitTesting(false)
                    }
                }
            }
            .onAppear {
                scene.session = session
                scene.scaleMode = .aspectFill
                relayout(geo.size, top, bot)
                session.shop.start()
            }
            .onChange(of: geo.size) { _, newSize in relayout(newSize, top, bot) }
        }
        .ignoresSafeArea()
        .sheet(item: $session.sheet) { kind in
            SheetHost(kind: kind, session: session)
                .presentationDetents(sheetFills(kind) ? [.large] : [.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Cozy.paper)
                .presentationCornerRadius(28)
        }
        .onChange(of: phase) { _, p in
            if p == .background { session.saveNow() }
            if p == .active {
                let back = resume(session.state, session.wallNow())
                if back.awayMs > 30_000 && !back.ripened.isEmpty {
                    session.toast = trf("欢迎回来！有 %ld 株作物等你收获", back.ripened.count)
                }
            }
        }
        .onChange(of: session.shop.purchased) { _, owned in
            if owned { session.setPurchased() }
        }
    }

    private func relayout(_ size: CGSize, _ top: CGFloat, _ bot: CGFloat) {
        session.bootstrap(width: size.width, height: size.height, safeTop: top, safeBottom: bot)
        if let L = session.layout {
            scene.size = CGSize(width: L.W, height: L.H)
        }
    }
}

struct CharacterSelect: View {
    var pick: (String) -> Void
    var body: some View {
        ZStack {
            Color(red: 0.62, green: 0.8, blue: 0.9).ignoresSafeArea()
            VStack(spacing: 22) {
                Text(tr("晴海小院"))
                    .font(.system(size: 40, weight: .bold))
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.6)
                    .foregroundStyle(Color(red: 0.2, green: 0.28, blue: 0.26))
                Text(tr("选一个孩子，开始照看这块院子"))
                    .font(.system(size: 16))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(Color(red: 0.36, green: 0.43, blue: 0.4))
                HStack(spacing: 18) {
                    charButton("girl", "小芽")
                    charButton("boy", "小河")
                }
            }
            .padding(24)
        }
    }
    private func charButton(_ id: String, _ name: String) -> some View {
        Button { pick(id) } label: {
            VStack(spacing: 8) {
                portrait(id)
                Text(tr(name)).font(.system(size: 22, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                Text(tr(id == "girl" ? "女孩" : "男孩")).font(.system(size: 14, weight: .semibold)).foregroundStyle(Cozy.inkSoft)
            }
            .frame(width: 140, height: 210)
            .background(Color(red: 0.95, green: 0.97, blue: 0.93), in: RoundedRectangle(cornerRadius: 22))
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color(red: 0.17, green: 0.23, blue: 0.21))
    }
    @ViewBuilder private func portrait(_ id: String) -> some View {
        if let idle = ArtBook.shared.heroIdle(id), let img = ArtBook.shared.uiImage(file: idle.file) {
            Image(uiImage: crop(img, idle.frame)).resizable().scaledToFit().frame(height: 140)
        } else {
            Circle().fill(Color(red: 0.85, green: 0.7, blue: 0.5)).frame(width: 100, height: 140)
        }
    }
}

struct HudOverlay: View {
    @ObservedObject var session: GameSession
    var top: CGFloat
    var bottom: CGFloat
    var size: CGSize
    var body: some View {
        let L = session.layout
        let s = CGFloat(L?.scale ?? 0.5)
        ZStack(alignment: .topLeading) {
            coinPill
                .position(x: CGFloat(L?.coin.midX ?? 120) * s, y: CGFloat(L?.coin.midY ?? 60) * s)
            gear
            book
            if session.mode == "yard" {
                ForEach(Array((L?.buttons ?? []).enumerated()), id: \.offset) { idx, b in
                    Button { tap(b.id) } label: {
                        VStack(spacing: 2) {
                            buttonArt(idx).frame(width: CGFloat(b.r) * s * 1.7, height: CGFloat(b.r) * s * 1.7)
                            Text(tr(label(b.id)))
                                .font(.system(size: 12, weight: .semibold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                                .frame(maxWidth: CGFloat(b.r) * s * 2.6)
                                .foregroundStyle(.white)
                                .shadow(color: .black.opacity(0.45), radius: 1, y: 1)
                        }
                    }
                    .buttonStyle(.plain)
                    .position(x: CGFloat(b.x) * s, y: CGFloat(b.y) * s)
                    .opacity(session.hudAlpha)
                }
            }
        }
        .allowsHitTesting(true)
    }
    private var coinPill: some View {
        HStack(spacing: 6) {
            Circle().fill(Color(red: 0.97, green: 0.78, blue: 0.18)).frame(width: 22, height: 22)
                .overlay(Circle().stroke(Color(red: 0.79, green: 0.54, blue: 0.07), lineWidth: 2))
            Text(coinText(session.state.coins))
                .font(.system(size: 20, weight: .bold, design: .rounded))
                .foregroundStyle(Color(red: 1, green: 0.96, blue: 0.85))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .padding(.horizontal, 12)
        .frame(minWidth: 108, minHeight: 44)
        .background(Color(red: 0.36, green: 0.23, blue: 0.12), in: Capsule())
        .overlay(Capsule().stroke(Color(red: 0.18, green: 0.11, blue: 0.05), lineWidth: 3))
    }
    private var gear: some View {
        let L = session.layout
        let s = CGFloat(L?.scale ?? 0.5)
        return Button { session.open(.settings) } label: {
            Image(systemName: "gearshape.fill")
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(Color(red: 1, green: 0.96, blue: 0.85))
                .frame(width: 44, height: 44)
                .background(Color(red: 0.36, green: 0.23, blue: 0.12), in: Circle())
        }
        .buttonStyle(.plain)
        .position(x: CGFloat(L?.gear.x ?? 300) * s, y: CGFloat(L?.gear.y ?? 50) * s)
        .opacity(session.hudAlpha)
    }
    private var book: some View {
        let L = session.layout
        let s = CGFloat(L?.scale ?? 0.5)
        let x = (L?.gear.x ?? 300) - (L?.gearR ?? 32) * 2 - 18
        return Button { session.open(.book) } label: {
            Image(systemName: "book.closed.fill")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Color(red: 1, green: 0.96, blue: 0.85))
                .frame(width: 44, height: 44)
                .background(Color(red: 0.36, green: 0.23, blue: 0.12), in: Circle())
        }
        .buttonStyle(.plain)
        .position(x: CGFloat(x) * s, y: CGFloat(L?.gear.y ?? 50) * s)
        .opacity(session.hudAlpha)
    }
    private func tap(_ id: String) {
        switch id {
        case "water":
            if let i = thirstyPlots(session.state, session.now()).first { session.tapPlot(i) }
            else { session.toast = "眼下没有要浇的苗" }
        case "fish": session.goPier()
        case "pot": session.open(.cook)
        case "shop": session.open(.shop)
        default: break
        }
    }
    private func label(_ id: String) -> String {
        switch id {
        case "water": return "浇水"
        case "fish": return "钓鱼"
        case "pot": return "灶台"
        case "shop": return "小店"
        default: return ""
        }
    }
    @ViewBuilder private func buttonArt(_ index: Int) -> some View {
        if let pack = ArtBook.shared.buttonFrames(), index < pack.frames.count, let img = ArtBook.shared.uiImage(file: pack.file) {
            Image(uiImage: crop(img, pack.frames[index])).resizable().scaledToFit()
        } else {
            Circle().fill(Color(red: 0.55, green: 0.34, blue: 0.16))
        }
    }
}

struct OrderBoard: View {
    @ObservedObject var session: GameSession
    var top: CGFloat
    var bottom: CGFloat
    var size: CGSize
    var body: some View {
        let L = session.layout
        let s = CGFloat(L?.scale ?? 0.5)
        let rect = L?.board ?? CGRect(x: 40, y: 180, width: 150, height: 172)
        let orders = session.state.orders.list
        Button { session.open(.orders) } label: {
            VStack(spacing: 2) {
                Text(tr("订单"))
                    .font(.system(size: 15, weight: .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .foregroundStyle(Color(red: 0.95, green: 0.94, blue: 0.89))
                Rectangle().fill(Color.white.opacity(0.45)).frame(width: 40, height: 1)
                if orders.isEmpty {
                    Text(tr("今日已清"))
                        .font(.system(size: 13, weight: .semibold))
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.6)
                        .foregroundStyle(Color.white.opacity(0.8))
                        .padding(.top, 8)
                } else {
                    ForEach(Array(orders.prefix(2).enumerated()), id: \.element.id) { _, o in
                        HStack(spacing: 2) {
                            ItemIcon(id: o.cropId, side: 26)
                            Text("×\(o.qty)")
                                .font(.system(size: 15, weight: .heavy))
                                .foregroundStyle(Color(red: 0.95, green: 0.94, blue: 0.89))
                            if stockOf(session.state, o.cropId) >= o.qty {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(Color(red: 1, green: 0.83, blue: 0.42))
                                    .font(.system(size: 13))
                            }
                        }
                    }
                    if orders.count > 2 {
                        Text("+\(orders.count - 2)")
                            .font(.system(size: 13, weight: .heavy))
                            .foregroundStyle(Color(red: 0.23, green: 0.36, blue: 0.28))
                            .frame(width: 26, height: 26)
                            .background(Color(red: 0.95, green: 0.94, blue: 0.89), in: Circle())
                    }
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 6)
            .frame(width: rect.width * s, height: rect.height * s)
            .background(Color(red: 0.23, green: 0.36, blue: 0.28), in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(red: 0.54, green: 0.33, blue: 0.15), lineWidth: 5))
            .background(alignment: .bottom) {
                HStack(spacing: rect.width * s * 0.45) {
                    RoundedRectangle(cornerRadius: 2).fill(Color(red: 0.42, green: 0.26, blue: 0.14)).frame(width: 8, height: 22)
                    RoundedRectangle(cornerRadius: 2).fill(Color(red: 0.42, green: 0.26, blue: 0.14)).frame(width: 8, height: 22)
                }
                .offset(y: 16)
            }
        }
        .buttonStyle(.plain)
        .position(x: rect.midX * s, y: rect.midY * s)
        .opacity(session.hudAlpha)
    }
}

struct PierChrome: View {
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(spacing: 10) {
            Text(tr("码头钓鱼"))
                .font(.system(size: 15, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .frame(height: 32)
                .background(Color(red: 0.16, green: 0.27, blue: 0.35).opacity(0.55), in: Capsule())
                .padding(.top, 62)
            Spacer()
            if let name = session.catchName {
                Text(name)
                    .font(.system(size: 18, weight: .bold))
                    .padding(12)
                    .background(Cozy.paper, in: RoundedRectangle(cornerRadius: 16))
            }
            if session.fish.phase == "bite" {
                Text(tr("咬钩了！快收竿！"))
                    .font(.system(size: 16, weight: .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14)
                    .frame(height: 36)
                    .background(Color(red: 0.84, green: 0.47, blue: 0.12).opacity(0.92), in: Capsule())
            }
            WoodButton(title: castTitle, fill: castFill, lip: castLip, font: 20, height: 52) {
                session.castLine()
            }
            .frame(width: 200)
            Button(tr("回院子")) { session.leavePier() }
                .font(.system(size: 15, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .foregroundStyle(Color(red: 0.95, green: 0.96, blue: 0.94))
                .frame(width: 120, height: 40)
                .background(Color(red: 0.56, green: 0.60, blue: 0.58), in: RoundedRectangle(cornerRadius: 14))
                .padding(.bottom, 28)
        }
        .frame(maxWidth: .infinity)
    }
    private var castTitle: String {
        if session.fish.canReel { return "收竿！" }
        if session.fish.phase == "waiting" { return "收竿" }
        return "抛竿"
    }
    private var castFill: Color {
        if session.fish.canReel { return Cozy.orange }
        if session.fish.phase == "waiting" { return Color(red: 0.54, green: 0.71, blue: 0.78) }
        return Color(red: 0.35, green: 0.63, blue: 0.78)
    }
    private var castLip: Color {
        if session.fish.canReel { return Cozy.orangeLip }
        return Color(red: 0.18, green: 0.42, blue: 0.54)
    }
}

func crop(_ image: UIImage, _ f: SpriteFrame) -> UIImage {
    guard let cg = image.cgImage else { return image }
    let r = CGRect(x: f.x, y: f.y, width: f.w, height: f.h).integral
    let bounds = CGRect(x: 0, y: 0, width: cg.width, height: cg.height)
    let clipped = r.intersection(bounds)
    guard clipped.width > 1, clipped.height > 1, let part = cg.cropping(to: clipped) else { return image }
    return UIImage(cgImage: part, scale: image.scale, orientation: .up)
}
