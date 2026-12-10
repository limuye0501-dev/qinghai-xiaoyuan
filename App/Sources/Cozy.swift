import SwiftUI

enum Cozy {
    static let ink = Color(red: 0.17, green: 0.23, blue: 0.21)
    static let inkSoft = Color(red: 0.36, green: 0.43, blue: 0.41)
    static let paper = Color(red: 0.965, green: 0.945, blue: 0.90)
    static let card = Color(red: 1, green: 0.98, blue: 0.94)
    static let cardEdge = Color(red: 0.93, green: 0.85, blue: 0.72)
    static let leaf = Color(red: 0.50, green: 0.72, blue: 0.35)
    static let leafDark = Color(red: 0.31, green: 0.54, blue: 0.20)
    static let orange = Color(red: 0.94, green: 0.65, blue: 0.24)
    static let orangeLip = Color(red: 0.70, green: 0.42, blue: 0.08)
    static let tomato = Color(red: 0.91, green: 0.28, blue: 0.23)
    static let wood = Color(red: 0.54, green: 0.33, blue: 0.15)
    static let sea = Color(red: 0.25, green: 0.48, blue: 0.54)

    static func tag(_ name: String) -> Color {
        switch name {
        case "作物": return Color(red: 0.50, green: 0.72, blue: 0.35)
        case "鱼": return Color(red: 0.31, green: 0.60, blue: 0.77)
        case "菜": return Color(red: 0.94, green: 0.65, blue: 0.24)
        case "摆件": return Color(red: 0.71, green: 0.52, blue: 0.79)
        case "冬季": return Color(red: 0.50, green: 0.66, blue: 0.85)
        case "小院": return Color(red: 0.69, green: 0.48, blue: 0.27)
        case "故事": return Color(red: 0.88, green: 0.44, blue: 0.54)
        case "活动": return Color(red: 0.82, green: 0.38, blue: 0.23)
        default: return inkSoft
        }
    }
}

struct ItemIcon: View {
    var id: String
    var side: CGFloat = 48
    var body: some View {
        Group {
            if let img = ArtBook.shared.iconImage(id) {
                Image(uiImage: img).resizable().scaledToFit()
            } else {
                RoundedRectangle(cornerRadius: 8).fill(Color(red: 0.93, green: 0.86, blue: 0.72))
            }
        }
        .frame(width: side, height: side)
    }
}

struct VillagerFace: View {
    var id: String
    var side: CGFloat = 52
    var body: some View {
        Group {
            if let img = ArtBook.shared.villagerImage(id) {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                Circle().fill(Color(red: 0.89, green: 0.95, blue: 0.96))
            }
        }
        .frame(width: side, height: side)
        .clipShape(Circle())
        .overlay(Circle().stroke(Color(red: 0.56, green: 0.75, blue: 0.43), lineWidth: 3))
    }
}

struct WoodButton: View {
    var title: String
    var fill: Color = Cozy.orange
    var lip: Color = Cozy.orangeLip
    var font: CGFloat = 18
    var height: CGFloat = 52
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(tr(title))
                .font(.system(size: max(11, font), weight: .bold))
                .foregroundStyle(Color(red: 0.22, green: 0.13, blue: 0.05))
                .lineLimit(1)
                .minimumScaleFactor(0.55)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: height)
                .background(fill, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(lip, lineWidth: 3))
                .background(alignment: .bottom) {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .fill(lip)
                        .offset(y: 4)
                }
        }
        .buttonStyle(.plain)
    }
}

struct SheetTitle: View {
    var title: String
    var subtitle: String?
    var session: GameSession
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(tr(title)).font(.system(size: 28, weight: .bold)).foregroundStyle(Cozy.ink).lineLimit(1).minimumScaleFactor(0.55)
                Spacer(minLength: 8)
                Button { session.closeSheet() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(Cozy.inkSoft)
                        .frame(width: 36, height: 36)
                        .background(Color.white.opacity(0.7), in: Circle())
                }
                .buttonStyle(.plain)
            }
            if let subtitle {
                Text(tr(subtitle))
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Cozy.inkSoft)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
