import Foundation
import StoreKit

/// Non-consumable full unlock. Price always comes from StoreKit (`Product.displayPrice`).
enum IAPID {
    static let bundle = "com.limuye.qinghaixiaoyuan"
    static let full = "com.limuye.qinghaixiaoyuan.fullunlock"
}

final class StoreService: ObservableObject {
    @Published var product: Product?
    @Published var purchased = false
    @Published var buying = false
    @Published var message: String?

    func start() {
        Task { await refresh() }
        Task { await listen() }
    }

    func refresh() async {
        if let products = try? await Product.products(for: [IAPID.full]) {
            product = products.first
        }
        var owned = false
        for await ent in Transaction.currentEntitlements {
            if case .verified(let t) = ent, t.productID == IAPID.full { owned = true }
        }
        purchased = owned
    }

    func listen() async {
        for await update in Transaction.updates {
            if case .verified(let t) = update, t.productID == IAPID.full {
                purchased = true
                await t.finish()
            }
        }
    }

    func buy() async {
        buying = true
        defer { buying = false }
        if product == nil { await refresh() }
        guard let product else { message = "暂时无法连接 App Store"; return }
        do {
            let result = try await product.purchase()
            switch result {
            case .success(let ver):
                if case .verified(let t) = ver {
                    purchased = true
                    await t.finish()
                    message = "完整版已解锁"
                }
            case .userCancelled: break
            case .pending: message = "购买正在等待确认"
            @unknown default: break
            }
        } catch {
            message = "购买没有完成"
        }
    }

    func restore() async {
        try? await AppStore.sync()
        await refresh()
        message = purchased ? "已恢复购买" : "没有找到可恢复的购买"
    }

    /// Screenshot / local StoreKit config fallback. Production UI prefers `product.displayPrice`.
    var priceText: String {
        if let product { return product.displayPrice }
        return "¥18"
    }
}
