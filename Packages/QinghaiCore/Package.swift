// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "QinghaiCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "QinghaiCore", targets: ["QinghaiCore"])
    ],
    targets: [
        .target(
            name: "QinghaiCore",
            resources: [.process("Resources")]
        ),
        .testTarget(
            name: "QinghaiCoreTests",
            dependencies: ["QinghaiCore"]
        )
    ]
)
