// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "HayalCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "HayalCore", targets: ["HayalCore"]),
    ],
    targets: [
        .target(
            name: "HayalCore",
            resources: [.copy("Resources/world.json")]
        ),
        .testTarget(name: "HayalCoreTests", dependencies: ["HayalCore"]),
    ]
)
