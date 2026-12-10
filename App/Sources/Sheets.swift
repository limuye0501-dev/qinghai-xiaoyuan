import SwiftUI
import QinghaiCore

struct SheetHost: View {
    var kind: SheetKind
    @ObservedObject var session: GameSession
    var body: some View {
        Group {
            switch kind {
            case .seeds(let i): SeedSheet(plot: i, session: session)
            case .pantry: PantrySheet(session: session)
            case .orders: OrdersSheet(session: session)
            case .shop: ShopSheet(session: session)
            case .paywall: PaywallSheet(session: session, store: session.shop)
            case .book: BookSheet(session: session)
            case .settings: SettingsSheet(session: session)
            case .cook: CookSheet(session: session)
            case .unlock: UnlockSheet(session: session)
            }
        }
        .foregroundStyle(Color(red: 0.17, green: 0.23, blue: 0.21))
    }
}

private struct Paper<Content: View>: View {
    var title: String
    var subtitle: String? = nil
    var content: Content
    init(title: String, subtitle: String? = nil, @ViewBuilder content: () -> Content) {
        self.title = title
        self.subtitle = subtitle
        self.content = content()
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(.system(size: 22, weight: .bold))
            if let subtitle { Text(subtitle).font(.system(size: 14)).foregroundStyle(.secondary) }
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Color(red: 0.95, green: 0.97, blue: 0.93))
    }
}

struct SeedSheet: View {
    var plot: Int
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "种点什么", subtitle: "收获后到仓库卖掉，金币才会回来") {
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(C().crops, id: \.id) { c in
                        let gated = cropGated(session.state, c.id)
                        Button {
                            session.plantCrop(plot, c.id)
                        } label: {
                            HStack {
                                Text(c.name).font(.system(size: 17, weight: .semibold)).lineLimit(1)
                                Spacer()
                                if gated { Text("完整版").font(.system(size: 12, weight: .bold)).padding(.horizontal, 8).padding(.vertical, 4).background(Color(red: 0.25, green: 0.48, blue: 0.54), in: Capsule()).foregroundStyle(.white) }
                                Text("\(c.seedCost)").font(.system(size: 16, weight: .bold))
                            }
                            .padding(.horizontal, 12)
                            .frame(minHeight: 48)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }
}

struct PantrySheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "仓库", subtitle: "卖掉的东西不会再回来") {
            let keys = session.state.inventory.keys.sorted()
            if keys.isEmpty { Text("还是空的。先去收一茬吧。").foregroundStyle(.secondary) }
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(keys, id: \.self) { id in
                        HStack {
                            Text(itemDef(id)?.name ?? id).lineLimit(1).minimumScaleFactor(0.8)
                            Text("×\(session.state.inventory[id] ?? 0)").font(.system(.body, design: .rounded).weight(.bold))
                            Spacer()
                            Button("卖1个") { session.sellItem(id, false) }.buttonStyle(.bordered)
                            Button("全卖") { session.sellItem(id, true) }.buttonStyle(.borderedProminent)
                        }
                        .frame(minHeight: 44)
                    }
                }
            }
        }
    }
}

struct OrdersSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "村子的订单", subtitle: "比集市多给一点，人也会记住你") {
            ScrollView {
                VStack(spacing: 10) {
                    if session.state.orders.list.isEmpty { Text("今天的单子都送完了。").foregroundStyle(.secondary) }
                    ForEach(session.state.orders.list, id: \.id) { o in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(o.who).font(.system(size: 16, weight: .bold)).lineLimit(1)
                                Spacer()
                                Text("+\(o.payout)")
                                    .font(.system(size: 16, weight: .bold))
                                    .foregroundStyle(Color(red: 0.72, green: 0.48, blue: 0.08))
                            }
                            Text("\(itemDef(o.cropId)?.name ?? o.cropId) ×\(o.qty)").lineLimit(1)
                            Text(o.note).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(2)
                            Button(stockOf(session.state, o.cropId) >= o.qty ? "送去" : "还缺一点") {
                                session.deliver(o.id)
                            }
                            .frame(minHeight: 44)
                            .buttonStyle(.borderedProminent)
                        }
                        .padding(12)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 14))
                    }
                }
            }
        }
    }
}

struct ShopSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "院子小店", subtitle: "摆件买下就留在院子里，不能退") {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Button("去仓库卖掉") { session.open(.pantry) }.buttonStyle(.bordered)
                        Button("完整版") { session.open(.paywall) }.buttonStyle(.bordered)
                    }
                    Text("院子摆件").font(.system(size: 15, weight: .bold))
                    ForEach(shopList(session.state, Calendar.current.component(.month, from: Date()) - 1), id: \.id) { d in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(d.name).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                                Text(d.desc).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(2)
                            }
                            Spacer()
                            if isPlaced(session.state, d.id) {
                                Text("已摆好").font(.system(size: 13, weight: .bold)).foregroundStyle(.secondary)
                            } else if d.isFull && !session.ownedFull {
                                Button("完整版") { session.open(.paywall) }.buttonStyle(.bordered)
                            } else if !d.isReward {
                                Button("\(d.price)") { session.buyDecorItem(d.id) }.buttonStyle(.borderedProminent)
                            }
                        }
                        .frame(minHeight: 52)
                    }
                    Text("村子的心愿").font(.system(size: 15, weight: .bold)).padding(.top, 6)
                    ForEach(C().projects, id: \.id) { p in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(p.name).font(.system(size: 16, weight: .semibold))
                                Spacer()
                                if projectDone(session.state, p.id) { Text("办好了").foregroundStyle(.secondary) }
                                else { Button("\(p.price)") { session.fund(p.id) }.buttonStyle(.bordered) }
                            }
                            Text("\(p.who)：\(p.desc)").font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(3)
                        }
                        .frame(minHeight: 52)
                    }
                }
            }
        }
    }
}

struct PaywallSheet: View {
    @ObservedObject var session: GameSession
    @ObservedObject var store: StoreService
    private let cols = Array(repeating: GridItem(.flexible(), spacing: 6), count: 5)
    var body: some View {
        Paper(title: "完整版", subtitle: "一次买下这些，没有广告，也没有体力") {
            if session.ownedFull {
                Text("已经是完整版了。院子里的后头几块地、家传菜和祭典都开着。")
                    .font(.system(size: 16))
            } else {
                ScrollView {
                    LazyVGrid(columns: cols, spacing: 8) {
                        ForEach(C().iap.preview, id: \.self) { tile in
                            VStack(spacing: 3) {
                                Text(tile.count > 1 ? tile[1] : tile[0])
                                    .font(.system(size: 11, weight: .semibold))
                                    .multilineTextAlignment(.center)
                                    .lineLimit(2)
                                    .minimumScaleFactor(0.65)
                                    .frame(maxWidth: .infinity, minHeight: 32)
                                Text(tile.count > 2 ? tile[2] : "")
                                    .font(.system(size: 9, weight: .medium))
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                            .padding(4)
                            .frame(maxWidth: .infinity, minHeight: 64)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }
                Button {
                    Task { await store.buy() }
                } label: {
                    Text(store.buying ? "正在购买…" : "解锁完整版  \(store.priceText)")
                        .font(.system(size: 17, weight: .bold))
                        .frame(maxWidth: .infinity, minHeight: 50)
                }
                .buttonStyle(.borderedProminent)
                .disabled(store.buying)
                Button("恢复购买") { Task { await store.restore() } }
                    .frame(minHeight: 44)
                if let msg = store.message { Text(msg).font(.system(size: 13)).foregroundStyle(.secondary) }
            }
        }
    }
}

struct BookSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "收集册", subtitle: "种过、钓过、做过、捡过的，都记在这里") {
            let names = (C().crops.map(\.name) + C().fish.map(\.name) + C().dishes.map(\.name) + C().finds.map(\.name))
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 72), spacing: 8)], spacing: 8) {
                    ForEach(names, id: \.self) { name in
                        Text(name)
                            .font(.system(size: 12, weight: .semibold))
                            .lineLimit(2)
                            .minimumScaleFactor(0.7)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .padding(4)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 8))
                    }
                }
            }
        }
    }
}

struct SettingsSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "设置") {
            VStack(alignment: .leading, spacing: 16) {
                Text("环境与音乐")
                Slider(value: Binding(get: { session.settings.volume }, set: { session.settings.set("volume", $0); session.revision += 1 }), in: 0...1)
                    .frame(minHeight: 44)
                Toggle("音效", isOn: bind("sound", session.settings.sound))
                Toggle("触感", isOn: bind("haptics", session.settings.haptics))
                Toggle("收获特写", isOn: bind("closeUp", session.settings.closeUp))
                Text("收成时镜头会轻轻拉近").font(.system(size: 13)).foregroundStyle(.secondary)
            }
        }
    }
    private func bind(_ key: String, _ value: Bool) -> Binding<Bool> {
        Binding(get: { value }, set: { session.settings.set(key, $0); session.revision += 1; Haptics.play("select", enabled: true) })
    }
}

struct CookSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        Paper(title: "灶台", subtitle: session.cook.active ? "\(session.cook.recipeId.flatMap { DISH_BY_ID($0)?.name } ?? "")" : "用仓库里的菜做一盘") {
            if session.cook.active {
                VStack(spacing: 12) {
                    Text(stepTitle).font(.system(size: 20, weight: .bold))
                    ProgressView(value: session.cook.progress)
                    Button(session.cook.canAdvance ? "下一步" : "…") { session.cookAdvance() }
                        .font(.system(size: 18, weight: .bold))
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .buttonStyle(.borderedProminent)
                        .disabled(!session.cook.canAdvance)
                }
            } else {
                ScrollView {
                    VStack(spacing: 8) {
                        ForEach(C().dishes, id: \.id) { d in
                            Button { session.startCook(d.id) } label: {
                                HStack {
                                    Text(d.name).lineLimit(1).minimumScaleFactor(0.8)
                                    Spacer()
                                    if d.isFull && !session.ownedFull { Text("完整版").font(.system(size: 12, weight: .bold)) }
                                    else if d.teach != nil && !dishLearned(session.state, d) { Text("未学会").font(.system(size: 12)) }
                                }
                                .frame(minHeight: 46)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }
    private var stepTitle: String {
        let steps = ["切菜", "翻炒", "装盘"]
        return steps[min(session.cook.step, steps.count - 1)]
    }
}

struct UnlockSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        let cost = nextUnlockCost(session.state)
        let gated = nextUnlockRow(session.state).contains { plotGated(session.state, $0) }
        return Paper(title: "再开一片地", subtitle: gated ? "靠近屋子的五块地在完整版里" : "这一排一起翻开") {
            Text(gated ? "完整版" : "\(cost) 金币")
                .font(.system(size: 28, weight: .bold))
            Button(gated ? "看看完整版" : "翻开") {
                if gated { session.open(.paywall) } else { session.confirmUnlock() }
            }
            .font(.system(size: 18, weight: .bold))
            .frame(maxWidth: .infinity, minHeight: 50)
            .buttonStyle(.borderedProminent)
        }
    }
}

struct KitchenView: View {
    @ObservedObject var session: GameSession
    var body: some View {
        ZStack {
            if let img = ArtBook.shared.uiImage(file: "assets/kitchen.jpg") {
                Image(uiImage: img).resizable().scaledToFill().ignoresSafeArea()
            } else {
                Color(red: 0.45, green: 0.28, blue: 0.16).ignoresSafeArea()
            }
            VStack {
                HStack {
                    Button("回院子") { session.mode = "yard"; session.sheet = nil }
                        .padding(.horizontal, 12).frame(height: 44)
                        .background(.white.opacity(0.92), in: Capsule())
                    Spacer()
                    Button("菜谱") { session.sheet = .cook }
                        .padding(.horizontal, 12).frame(height: 44)
                        .background(.white.opacity(0.92), in: Capsule())
                }
                .padding(.horizontal, 16)
                .padding(.top, 56)
                Spacer()
                if session.cook.active {
                    VStack(spacing: 8) {
                        Text(["切菜", "翻炒", "装盘"][min(session.cook.step, 2)])
                            .font(.system(size: 22, weight: .bold))
                        Button(session.cook.canAdvance ? "好了" : "…") { session.cookAdvance() }
                            .font(.system(size: 18, weight: .bold))
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(Color(red: 0.98, green: 0.86, blue: 0.45), in: Capsule())
                            .disabled(!session.cook.canAdvance)
                    }
                    .padding(16)
                    .background(.white.opacity(0.92), in: RoundedRectangle(cornerRadius: 18))
                    .padding(.horizontal, 20)
                    .padding(.bottom, 28)
                }
            }
            .foregroundStyle(Color(red: 0.17, green: 0.23, blue: 0.21))
        }
    }
}
