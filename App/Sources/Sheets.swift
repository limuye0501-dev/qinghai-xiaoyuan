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
        .foregroundStyle(Cozy.ink)
        .background(Cozy.paper)
    }
}

struct SeedSheet: View {
    var plot: Int
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SheetTitle(title: "种点什么", subtitle: "收获后到仓库卖掉，金币才会回来", session: session)
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(C().crops, id: \.id) { c in
                        let gated = cropGated(session.state, c.id)
                        Button { session.plantCrop(plot, c.id) } label: {
                            HStack(spacing: 10) {
                                ItemIcon(id: c.id, side: 46)
                                Text(tr(c.name)).font(.system(size: 17, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                                Spacer()
                                if gated {
                                    Text(tr("完整版")).font(.system(size: 12, weight: .bold)).foregroundStyle(.white)
                                        .padding(.horizontal, 8).padding(.vertical, 4)
                                        .background(Cozy.sea, in: Capsule())
                                }
                                Text("\(c.seedCost)").font(.system(size: 16, weight: .bold))
                            }
                            .padding(8)
                            .background(Cozy.card, in: RoundedRectangle(cornerRadius: 16))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Cozy.cardEdge, lineWidth: 2))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }
}

struct PantrySheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            SheetTitle(title: "仓库", subtitle: "卖掉的东西不会再回来", session: session)
            let keys = session.state.inventory.keys.sorted()
            if keys.isEmpty {
                Text(tr("仓库还是空的")).font(.system(size: 16, weight: .semibold)).foregroundStyle(Cozy.inkSoft).padding(.top, 24)
            }
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(keys, id: \.self) { id in
                        HStack(spacing: 10) {
                            ItemIcon(id: id, side: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(tr(itemDef(id)?.name ?? id)).font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                                Text("×\(session.state.inventory[id] ?? 0)").font(.system(size: 14, weight: .semibold)).foregroundStyle(Cozy.inkSoft)
                            }
                            Spacer()
                            Button(tr("卖1个")) { session.sellItem(id, false) }
                                .font(.system(size: 14, weight: .bold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.75)
                                .layoutPriority(1)
                                .padding(.horizontal, 10).frame(minHeight: 40)
                                .background(Cozy.leaf, in: Capsule())
                            Button(tr("全卖")) { session.sellItem(id, true) }
                                .font(.system(size: 14, weight: .bold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.75)
                                .layoutPriority(1)
                                .padding(.horizontal, 10).frame(minHeight: 40)
                                .background(Cozy.orange, in: Capsule())
                        }
                        .padding(8)
                        .background(Cozy.card, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Cozy.cardEdge, lineWidth: 2))
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }
}

struct OrdersSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SheetTitle(title: "村里的订单", subtitle: session.state.orders.list.isEmpty ? "今天的订单都送完啦" : "仓库里备齐了，就能送过去", session: session)
            if session.state.orders.list.isEmpty {
                Text(tr("过一会儿村里人还会来订，先去种地、钓鱼吧。"))
                    .font(.system(size: 15, weight: .semibold)).foregroundStyle(Cozy.inkSoft)
            }
            ScrollView {
                VStack(spacing: 10) {
                    ForEach(session.state.orders.list, id: \.id) { o in
                        orderCard(o)
                    }
                    Text(tr("送订单比直接卖给收购站多赚一些。"))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Cozy.inkSoft)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 4)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }

    private func orderCard(_ o: Order) -> some View {
        let have = stockOf(session.state, o.cropId)
        let ok = have >= o.qty
        let name = tr(itemDef(o.cropId)?.name ?? o.cropId)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 10) {
                VillagerFace(id: o.face ?? "granny", side: 54)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        ItemIcon(id: o.cropId, side: 28)
                        Text("\(name) ×\(o.qty)").font(.system(size: 17, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        Spacer(minLength: 4)
                        Text("+\(o.payout)").font(.system(size: 16, weight: .heavy)).foregroundStyle(Cozy.orangeLip)
                    }
                    Text(o.note.isEmpty ? tr(o.who) : trf("%1$@：%2$@", tr(o.who), tr(o.note)))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Cozy.inkSoft)
                        .lineLimit(2)
                    Text(trf("仓库里有 %ld/%ld", have, o.qty))
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(ok ? Cozy.leafDark : Cozy.tomato)
                }
            }
            HStack {
                Spacer()
                Button(ok ? tr("送过去") : trf("还差%ld", max(0, o.qty - have))) { session.deliver(o.id) }
                    .font(.system(size: 16, weight: .bold))
                    .lineLimit(1)
                    .foregroundStyle(ok ? Color(red: 0.16, green: 0.28, blue: 0.12) : Cozy.inkSoft)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 44)
                    .background(ok ? Cozy.leaf : Color(red: 0.73, green: 0.77, blue: 0.74), in: RoundedRectangle(cornerRadius: 14))
                    .disabled(!ok)
            }
        }
        .padding(12)
        .background(ok ? Color(red: 0.98, green: 0.99, blue: 0.97) : Color(red: 0.93, green: 0.95, blue: 0.92), in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(ok ? Color(red: 0.73, green: 0.83, blue: 0.66) : Color(red: 0.86, green: 0.89, blue: 0.84), lineWidth: 2))
    }
}

struct ShopSheet: View {
    @ObservedObject var session: GameSession
    private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center) {
                Text(tr("院子小店")).font(.system(size: 28, weight: .bold)).lineLimit(1).minimumScaleFactor(0.55)
                Spacer()
                if !session.ownedFull {
                    Button(tr("完整版")) { session.open(.paywall) }
                        .font(.system(size: 14, weight: .bold))
                        .lineLimit(1)
                        .padding(.horizontal, 12).frame(height: 36)
                        .background(Cozy.orange, in: Capsule())
                }
                Button { session.closeSheet() } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).foregroundStyle(Cozy.inkSoft)
                        .frame(width: 36, height: 36).background(Color.white.opacity(0.7), in: Circle())
                }.buttonStyle(.plain)
            }
            HStack(spacing: 8) {
                ItemIcon(id: "tomato", side: 28)
                Text(tr("收的菜、钓的鱼，在仓库里卖")).font(.system(size: 14, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.75)
                Spacer(minLength: 4)
                Button(tr("去卖东西")) { session.open(.pantry) }
                    .font(.system(size: 13, weight: .bold))
                    .lineLimit(1)
                    .fixedSize()
                    .padding(.horizontal, 10).frame(height: 36)
                    .background(Cozy.leaf, in: Capsule())
            }
            .padding(8)
            .background(Color(red: 0.96, green: 0.97, blue: 0.93), in: RoundedRectangle(cornerRadius: 14))
            ScrollView {
                Text(tr("院子摆件 · 买下就自动摆好")).lineLimit(2).minimumScaleFactor(0.8)
                    .font(.system(size: 14, weight: .bold)).foregroundStyle(Cozy.inkSoft)
                    .frame(maxWidth: .infinity, alignment: .leading)
                LazyVGrid(columns: columns, spacing: 10) {
                    ForEach(shopList(session.state, Calendar.current.component(.month, from: Date()) - 1), id: \.id) { d in
                        decorCard(d)
                    }
                }
                Text(tr("村里的心愿 · 出钱帮村里办件事")).lineLimit(2).minimumScaleFactor(0.8)
                    .font(.system(size: 14, weight: .bold)).foregroundStyle(Cozy.inkSoft)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 8)
                VStack(spacing: 8) {
                    ForEach(C().projects, id: \.id) { p in
                        projectCard(p)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }

    private func decorCard(_ d: GameConfig.Decor) -> some View {
        let owned = isPlaced(session.state, d.id)
        return VStack(spacing: 4) {
            ZStack(alignment: .topTrailing) {
                ItemIcon(id: d.id, side: 72).frame(maxWidth: .infinity).padding(.top, 8)
                if owned {
                    Text(tr("已摆好")).font(.system(size: 11, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(.white)
                        .padding(.horizontal, 6).padding(.vertical, 3)
                        .background(Cozy.leafDark, in: Capsule())
                }
            }
            HStack {
                Text(tr(d.name)).font(.system(size: 15, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                Spacer()
                if !owned { Text("\(d.price)").font(.system(size: 14, weight: .heavy)).foregroundStyle(session.state.coins >= d.price ? Cozy.ink : Cozy.tomato) }
            }
            Text(tr(d.desc)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Cozy.inkSoft).lineLimit(2).minimumScaleFactor(0.75).frame(maxWidth: .infinity, alignment: .leading)
            if owned {
                Text(tr("已经摆在院子里")).font(.system(size: 12, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(Cozy.leafDark).frame(maxWidth: .infinity, minHeight: 36)
            } else if d.isFull && !session.ownedFull {
                Button(tr("完整版专享")) { session.open(.paywall) }
                    .font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, minHeight: 36)
                    .background(Cozy.sea, in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(.white)
            } else if !d.isReward {
                Button(tr(session.state.coins >= d.price ? "买下摆好" : "金币不够")) { session.buyDecorItem(d.id) }
                    .font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, minHeight: 36)
                    .background(session.state.coins >= d.price ? Cozy.orange : Color(red: 0.69, green: 0.73, blue: 0.71), in: RoundedRectangle(cornerRadius: 12))
                    .disabled(session.state.coins < d.price)
            }
        }
        .padding(8)
        .background(owned ? Color(red: 0.93, green: 0.95, blue: 0.92) : Cozy.card, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Cozy.cardEdge, lineWidth: 2))
    }

    private func projectCard(_ p: GameConfig.Project) -> some View {
        let done = projectDone(session.state, p.id)
        return HStack(spacing: 10) {
            ItemIcon(id: p.icon, side: 48)
            VStack(alignment: .leading, spacing: 2) {
                Text(tr(p.name)).font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                Text(tr(p.desc)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Cozy.inkSoft).lineLimit(3).minimumScaleFactor(0.8)
            }
            Spacer()
            if done {
                Text(tr("已经办好")).font(.system(size: 13, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(.white)
                    .padding(.horizontal, 8).frame(height: 32).background(Cozy.leafDark, in: Capsule())
            } else {
                Button("\(p.price)") { session.fund(p.id) }
                    .font(.system(size: 15, weight: .bold))
                    .padding(.horizontal, 12).frame(height: 40)
                    .background(Cozy.orange, in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .padding(10)
        .background(Cozy.card, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color(red: 0.90, green: 0.83, blue: 0.66), lineWidth: 2))
    }
}

struct PaywallSheet: View {
    @ObservedObject var session: GameSession
    @ObservedObject var store: StoreService
    var body: some View {
        GeometryReader { geo in
            paywallBody
                .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
        }
        .background(Cozy.paper)
    }

    private var paywallBody: some View {
        VStack(spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(tr("完整版")).font(.system(size: 28, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6).layoutPriority(1)
                Spacer(minLength: 8)
                Text(tr(session.ownedFull ? "已解锁，谢谢支持" : "让小院再大一点、再热闹一点"))
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(session.ownedFull ? Cozy.leafDark : Cozy.inkSoft)
                    .lineLimit(3)
                    .minimumScaleFactor(0.7)
                Button { session.closeSheet() } label: {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Cozy.inkSoft)
                        .frame(width: 32, height: 32).background(Color.white.opacity(0.8), in: Circle())
                }.buttonStyle(.plain)
            }
            previewGrid
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Text(tr("村里人的故事继续到 5 颗心，学会 5 道家传菜 · 小院扩到 17 块地"))
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Cozy.inkSoft)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
            if !session.ownedFull {
                Text(tr("一次购买，永久拥有 · 没有广告 · 没有体力"))
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Cozy.inkSoft)
                WoodButton(title: store.buying ? tr("处理中…") : trf("解锁完整版  %@", store.priceText), font: 18, height: 54) {
                    Task { await store.buy() }
                }
                .disabled(store.buying)
                Button { Task { await store.restore() } } label: {
                    Text(tr("恢复购买"))
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Cozy.inkSoft)
                        .underline()
                }
                .buttonStyle(.plain)
                .frame(minHeight: 28)
                if let m = store.message {
                    Text(tr(m))
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Cozy.inkSoft)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }

    private var previewGrid: some View {
        let tiles = C().iap.preview
        let rows = stride(from: 0, to: tiles.count, by: 5).map { Array(tiles[$0..<min($0 + 5, tiles.count)]) }
        return VStack(spacing: 6) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(spacing: 6) {
                    ForEach(Array(row.enumerated()), id: \.offset) { _, tile in
                        previewTile(tile).frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
                .frame(maxHeight: .infinity)
            }
        }
    }

    private func previewTile(_ tile: [String]) -> some View {
        let id = tile.first ?? ""
        let name = tile.count > 1 ? tile[1] : id
        let tag = tile.count > 2 ? tile[2] : ""
        return VStack(spacing: 2) {
            ZStack {
                Circle().fill(Color(red: 1, green: 0.93, blue: 0.75).opacity(0.55)).frame(width: 46, height: 46)
                tileArt(id)
            }
            .frame(maxHeight: .infinity)
            Text(tr(name))
                .font(.system(size: 11, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
            if !tag.isEmpty {
                Text(tr(tag))
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .padding(.horizontal, 5)
                    .padding(.vertical, 1)
                    .background(Cozy.tag(tag), in: Capsule())
            }
        }
        .padding(4)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Cozy.card, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Cozy.cardEdge, lineWidth: 1.5))
    }

    @ViewBuilder private func tileArt(_ id: String) -> some View {
        if id == "plots" {
            HStack(spacing: 2) {
                ForEach(0..<5, id: \.self) { i in
                    RoundedRectangle(cornerRadius: 3)
                        .fill(Color(red: 0.69, green: 0.48, blue: 0.27))
                        .frame(width: 7, height: 16 + CGFloat(i % 2) * 4)
                }
            }
        } else if id == "hearts" {
            HStack(spacing: -6) {
                VillagerFace(id: "granny", side: 26)
                VillagerFace(id: "fisher", side: 26)
            }
        } else {
            ItemIcon(id: id, side: 40)
        }
    }
}

struct BookSheet: View {
    @ObservedObject var session: GameSession
    private let columns = [GridItem(.adaptive(minimum: 86), spacing: 8)]
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SheetTitle(title: "收集册", subtitle: "种过、钓过、做过、捡过的，都记在这里", session: session)
            ScrollView {
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(bookIds, id: \.self) { id in
                        VStack(spacing: 4) {
                            ItemIcon(id: id, side: 48)
                            Text(tr(itemDef(id)?.name ?? id))
                                .font(.system(size: 12, weight: .bold))
                                .lineLimit(2)
                                .multilineTextAlignment(.center)
                                .minimumScaleFactor(0.6)
                        }
                        .padding(6)
                        .frame(maxWidth: .infinity, minHeight: 84)
                        .background(Cozy.card, in: RoundedRectangle(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Cozy.cardEdge, lineWidth: 1.5))
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }
    private var bookIds: [String] {
        C().crops.map(\.id) + C().fish.map(\.id) + C().dishes.map(\.id) + C().finds.map(\.id)
    }
}

struct SettingsSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SheetTitle(title: "设置", subtitle: "声音和收获时的镜头", session: session)
            Text(tr("环境与音乐")).font(.system(size: 15, weight: .bold))
            Slider(value: Binding(get: { session.settings.volume }, set: { session.settings.set("volume", $0); session.revision += 1 }), in: 0...1)
                .tint(Cozy.leafDark)
            Toggle(tr("音效"), isOn: bind("sound", session.settings.sound)).font(.system(size: 16, weight: .semibold))
            Toggle(tr("触感"), isOn: bind("haptics", session.settings.haptics)).font(.system(size: 16, weight: .semibold))
            Toggle(tr("收获特写"), isOn: bind("closeUp", session.settings.closeUp)).font(.system(size: 16, weight: .semibold))
            Text(tr("收成时镜头会轻轻拉近")).font(.system(size: 13, weight: .semibold)).foregroundStyle(Cozy.inkSoft)
            Spacer()
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
        .tint(Cozy.leafDark)
    }
    private func bind(_ key: String, _ value: Bool) -> Binding<Bool> {
        Binding(get: { value }, set: { session.settings.set(key, $0); session.revision += 1; Haptics.play("select", enabled: true) })
    }
}

struct CookSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SheetTitle(title: "灶台", subtitle: "选一道菜，用仓库里的食材做出来", session: session)
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(C().dishes, id: \.id) { d in
                        recipeCard(d)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }

    private func recipeCard(_ d: GameConfig.Dish) -> some View {
        let ok = canCook(session.state, d.id).ok
        return HStack(spacing: 10) {
            ItemIcon(id: d.id, side: 56)
            VStack(alignment: .leading, spacing: 4) {
                Text(tr(d.name)).font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.65)
                HStack(spacing: 4) {
                    ForEach(d.ingredients.keys.sorted(), id: \.self) { iid in
                        let need = d.ingredients[iid] ?? 0
                        let have = stockOf(session.state, iid)
                        HStack(spacing: 2) {
                            ItemIcon(id: iid, side: 18)
                            Text("\(have)/\(need)").font(.system(size: 12, weight: .bold))
                                .foregroundStyle(have >= need ? Cozy.leafDark : Cozy.tomato)
                        }
                        .padding(.horizontal, 4).padding(.vertical, 2)
                        .background(have >= need ? Color(red: 0.90, green: 0.95, blue: 0.86) : Color(red: 0.97, green: 0.89, blue: 0.86), in: Capsule())
                    }
                }
            }
            Spacer(minLength: 4)
            if d.isFull && !session.ownedFull {
                Button(tr("完整版")) { session.open(.paywall) }
                    .font(.system(size: 13, weight: .bold)).foregroundStyle(.white)
                    .lineLimit(2).minimumScaleFactor(0.6).multilineTextAlignment(.center)
                    .frame(width: 72, height: 40).background(Cozy.sea, in: RoundedRectangle(cornerRadius: 12))
            } else {
                Button(tr(ok ? "开始做" : "缺食材")) { session.startCook(d.id) }
                    .font(.system(size: 14, weight: .bold))
                    .lineLimit(2).minimumScaleFactor(0.6).multilineTextAlignment(.center)
                    .frame(width: 76, height: 40)
                    .background(ok ? Cozy.orange : Color(red: 0.69, green: 0.73, blue: 0.71), in: RoundedRectangle(cornerRadius: 12))
                    .disabled(!ok)
            }
        }
        .padding(8)
        .background(Cozy.card, in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Cozy.cardEdge, lineWidth: 2))
    }
}

struct UnlockSheet: View {
    @ObservedObject var session: GameSession
    var body: some View {
        let cost = nextUnlockCost(session.state)
        let gated = nextUnlockRow(session.state).contains { plotGated(session.state, $0) }
        return VStack(alignment: .leading, spacing: 12) {
            SheetTitle(title: "开垦新的一排地", subtitle: "清掉杂草，田里多出一整排。", session: session)
            Text(gated ? tr("靠近屋子的五块地在完整版里") : trf("%ld 金币", cost))
                .font(.system(size: gated ? 22 : 28, weight: .bold))
                .lineLimit(3)
                .minimumScaleFactor(0.6)
            WoodButton(title: gated ? "看看完整版" : "开垦", fill: gated ? Cozy.sea : Cozy.orange, lip: gated ? Color(red: 0.14, green: 0.32, blue: 0.37) : Cozy.orangeLip) {
                if gated { session.open(.paywall) } else { session.confirmUnlock() }
            }
            Spacer()
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Cozy.paper)
    }
}

struct KitchenView: View {
    @ObservedObject var session: GameSession
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                kitchenArt(geo.size)
                if let dish = session.cook.recipeId.flatMap({ DISH_BY_ID($0) }) {
                    namePlaque(dish.name, geo: geo.size)
                    if session.cook.step >= 2 || session.cook.done {
                        plated(dish, geo: geo.size)
                    } else {
                        board(dish, geo: geo.size)
                    }
                }
                panel(geo: geo.size)
            }
            .background(Color(red: 0.91, green: 0.84, blue: 0.71))
        }
        .ignoresSafeArea()
    }

    private func kitchenArt(_ size: CGSize) -> some View {
        Group {
            if let img = ArtBook.shared.uiImage(file: "assets/kitchen.jpg") {
                Image(uiImage: img).resizable().scaledToFill()
                    .frame(width: size.width, height: size.height)
                    .clipped()
            } else {
                Color(red: 0.55, green: 0.38, blue: 0.22)
            }
        }
        .ignoresSafeArea()
    }

    private func namePlaque(_ name: String, geo: CGSize) -> some View {
        VStack {
            HStack {
                Button { leave() } label: {
                    Text(tr("回院子")).font(.system(size: 15, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        .padding(.horizontal, 12).frame(height: 36)
                        .background(Color.white.opacity(0.92), in: Capsule())
                }.buttonStyle(.plain)
                Spacer()
                Text(tr(name))
                    .font(.system(size: 18, weight: .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.55)
                    .foregroundStyle(Color(red: 1, green: 0.96, blue: 0.88))
                    .padding(.horizontal, 16).frame(height: 40)
                    .background(Color(red: 0.36, green: 0.24, blue: 0.12).opacity(0.88), in: Capsule())
                Spacer()
                Button { leave() } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .bold))
                        .frame(width: 36, height: 36)
                        .background(Color.white.opacity(0.92), in: Circle())
                }.buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.top, 64)
            Spacer()
        }
    }

    private func board(_ dish: GameConfig.Dish, geo: CGSize) -> some View {
        let ids = dish.ingredients.keys.sorted()
        return VStack {
            Spacer()
            ZStack {
                RoundedRectangle(cornerRadius: 18).fill(Color(red: 0.86, green: 0.68, blue: 0.45))
                    .frame(width: min(geo.width - 48, 340), height: 92)
                    .shadow(color: .black.opacity(0.2), radius: 6, y: 4)
                HStack(spacing: 16) {
                    ForEach(ids, id: \.self) { id in
                        ItemIcon(id: id, side: session.cook.step == 0 ? 64 : 36)
                    }
                }
            }
            .padding(.bottom, geo.height * 0.34)
        }
    }

    private func plated(_ dish: GameConfig.Dish, geo: CGSize) -> some View {
        VStack {
            Spacer()
            ZStack {
                Ellipse().fill(Color(red: 0.98, green: 0.96, blue: 0.91))
                    .frame(width: 210, height: 78)
                    .overlay(Ellipse().stroke(Color(red: 0.44, green: 0.62, blue: 0.78), lineWidth: 3))
                    .shadow(color: .black.opacity(0.18), radius: 6, y: 4)
                ItemIcon(id: dish.id, side: 150)
                    .offset(y: -28)
            }
            .padding(.bottom, geo.height * 0.30)
        }
    }

    private func panel(geo: CGSize) -> some View {
        let steps = COOK_STEPS
        let step = min(session.cook.step, max(0, steps.count - 1))
        let label = tr(session.cook.done ? "做好啦" : "正在\(steps[step].label)…")
        let dish = session.cook.recipeId.flatMap { DISH_BY_ID($0) }
        return VStack(spacing: 8) {
            Text(label).font(.system(size: 18, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
            if let dish, session.cook.step >= 2 || session.cook.done {
                HStack(spacing: 6) {
                    ForEach(dish.ingredients.keys.sorted(), id: \.self) { id in
                        ItemIcon(id: id, side: 22)
                    }
                    Text(session.cook.done ? trf("能卖 %ld 金币", dish.sell) : tr(dish.name))
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Cozy.inkSoft)
                }
            }
            HStack(spacing: 0) {
                ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                    VStack(spacing: 4) {
                        Circle()
                            .fill(i <= step || session.cook.done ? Cozy.orange : Color(red: 0.77, green: 0.82, blue: 0.75))
                            .frame(width: 16, height: 16)
                        Text(tr(s.label)).font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.6)
                            .foregroundStyle(i == step && !session.cook.done ? Cozy.ink : Cozy.inkSoft)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            ProgressView(value: session.cook.done ? 1 : session.cook.progress)
                .tint(Cozy.leaf)
            let title = session.cook.done ? "放入仓库" : (session.cook.canAdvance ? steps[step].cta : tr(steps[step].label + "中"))
            WoodButton(title: title, fill: session.cook.done ? Cozy.leaf : (session.cook.canAdvance ? Cozy.orange : Color(red: 0.79, green: 0.73, blue: 0.63)), font: 18, height: 52) {
                if session.cook.done { leave() } else { session.cookAdvance() }
            }
            .disabled(!session.cook.done && !session.cook.canAdvance)
        }
        .padding(16)
        .frame(maxWidth: .infinity)
        .background(Cozy.paper, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .padding(.horizontal, 10)
        .padding(.bottom, 18)
    }

    private func leave() {
        session.cook = CookSession()
        session.mode = "yard"
        session.sheet = nil
    }
}
