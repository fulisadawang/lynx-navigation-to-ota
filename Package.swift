// swift-tools-version: 6.0
import Foundation
import PackageDescription

// AlokaLynx (v1.2.0) Swift Package Manager 清单：
// 1. 默认开箱即用导出纯 Swift 源码构建的 `AlokaLynxOTA`（对应 OtaIOSSDK Store v3 与全套单元测试）；
// 2. 支持通过 `ALOKA_LYNX_XCFRAMEWORK_MANIFEST`（远端 URL + checksum 或本地路径 JSON 清单）
//    或 `ALOKA_LYNX_XCFRAMEWORKS_DIR` / `dist/native/ios/xcframeworks` 本地预编译目录动态挂载
//    `AlokaLynxShellKit`、`AlokaLynxCapacitorKit`、`AlokaLynxMapKit` 与可选 WebGL ANGLE `binaryTarget`。

struct BinaryArtifactSpec {
    let targetName: String
    let productName: String?
    let url: String?
    let checksum: String?
    let path: String?
}

func resolveBinaryArtifacts() -> [BinaryArtifactSpec] {
    let env = ProcessInfo.processInfo.environment
    let fileManager = FileManager.default
    let packageRoot = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    var resolved: [BinaryArtifactSpec] = []
    var seenTargets = Set<String>()

    let defaultProductMap: [String: String] = [
        "LynxShellKit": "AlokaLynxShellKit",
        "AlokaLynxShellKit": "AlokaLynxShellKit",
        "LynxCapacitorKit": "AlokaLynxCapacitorKit",
        "AlokaLynxCapacitorKit": "AlokaLynxCapacitorKit",
        "LynxMapKit": "AlokaLynxMapKit",
        "AlokaLynxMapKit": "AlokaLynxMapKit",
    ]

    if let manifestPath = env["ALOKA_LYNX_XCFRAMEWORK_MANIFEST"]?.trimmingCharacters(in: .whitespacesAndNewlines),
       !manifestPath.isEmpty {
        let manifestURL = manifestPath.hasPrefix("/")
            ? URL(fileURLWithPath: manifestPath)
            : packageRoot.appendingPathComponent(manifestPath)
        if let data = try? Data(contentsOf: manifestURL),
           let json = try? JSONSerialization.jsonObject(with: data) {
            let entries: [[String: Any]]
            if let list = json as? [[String: Any]] {
                entries = list
            } else if let dict = json as? [String: Any] {
                if let list = (dict["targets"] ?? dict["artifacts"] ?? dict["xcframeworks"]) as? [[String: Any]] {
                    entries = list
                } else {
                    entries = dict.compactMap { key, value -> [String: Any]? in
                        guard var item = value as? [String: Any] else { return nil }
                        if item["name"] == nil { item["name"] = key }
                        return item
                    }
                }
            } else {
                entries = []
            }

            for item in entries {
                guard let rawName = (item["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
                      !rawName.isEmpty,
                      !seenTargets.contains(rawName) else { continue }
                let product = (item["product"] as? String) ?? defaultProductMap[rawName]
                if let url = item["url"] as? String,
                   let checksum = item["checksum"] as? String,
                   !url.isEmpty, !checksum.isEmpty {
                    seenTargets.insert(rawName)
                    resolved.append(BinaryArtifactSpec(
                        targetName: rawName,
                        productName: product,
                        url: url,
                        checksum: checksum,
                        path: nil
                    ))
                } else if let relPath = item["path"] as? String, !relPath.isEmpty {
                    let full = relPath.hasPrefix("/") ? relPath : packageRoot.appendingPathComponent(relPath).path
                    if fileManager.fileExists(atPath: full) {
                        seenTargets.insert(rawName)
                        resolved.append(BinaryArtifactSpec(
                            targetName: rawName,
                            productName: product,
                            url: nil,
                            checksum: nil,
                            path: relPath
                        ))
                    }
                }
            }
        }
    }

    let localDirRel = env["ALOKA_LYNX_XCFRAMEWORKS_DIR"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        ?? "dist/native/ios/xcframeworks"
    let candidates: [(target: String, file: String, product: String?)] = [
        ("AlokaLynxShellKitBinary", "LynxShellKit.xcframework", "AlokaLynxShellKit"),
        ("AlokaLynxCapacitorKitBinary", "LynxCapacitorKit.xcframework", "AlokaLynxCapacitorKit"),
        ("AlokaLynxMapKitBinary", "LynxMapKit.xcframework", "AlokaLynxMapKit"),
    ]
    for candidate in candidates where !seenTargets.contains(candidate.target) {
        let relPath = "\(localDirRel)/\(candidate.file)"
        let fullPath = packageRoot.appendingPathComponent(relPath).path
        if fileManager.fileExists(atPath: fullPath) {
            seenTargets.insert(candidate.target)
            resolved.append(BinaryArtifactSpec(
                targetName: candidate.target,
                productName: candidate.product,
                url: nil,
                checksum: nil,
                path: relPath
            ))
        }
    }

    if env["ALOKA_LYNX_ENABLE_WEBGL"] == "1" {
        for angle in ["libEGL", "libGLESv2"] where !seenTargets.contains(angle) {
            let relPath = "ios/Frameworks/\(angle).xcframework"
            if fileManager.fileExists(atPath: packageRoot.appendingPathComponent(relPath).path) {
                seenTargets.insert(angle)
                resolved.append(BinaryArtifactSpec(
                    targetName: angle,
                    productName: nil,
                    url: nil,
                    checksum: nil,
                    path: relPath
                ))
            }
        }
    }

    return resolved
}

let binaryArtifacts = resolveBinaryArtifacts()

var products: [Product] = [
    .library(name: "AlokaLynxOTA", targets: ["OtaIOSSDK"]),
]

var targets: [Target] = [
    .target(
        name: "OtaIOSSDK",
        path: "ios/OtaIOSSDK/Sources/OtaIOSSDK"
    ),
    .testTarget(
        name: "OtaIOSSDKTests",
        dependencies: ["OtaIOSSDK"],
        path: "ios/OtaIOSSDK/Tests/OtaIOSSDKTests"
    ),
]

var emittedProducts = Set<String>(["AlokaLynxOTA"])
for artifact in binaryArtifacts {
    if let url = artifact.url, let checksum = artifact.checksum {
        targets.append(.binaryTarget(name: artifact.targetName, url: url, checksum: checksum))
    } else if let path = artifact.path {
        targets.append(.binaryTarget(name: artifact.targetName, path: path))
    } else {
        continue
    }
    if let productName = artifact.productName, !emittedProducts.contains(productName) {
        emittedProducts.insert(productName)
        var productTargets = [artifact.targetName]
        if productName == "AlokaLynxShellKit" {
            for angle in ["libEGL", "libGLESv2"] where binaryArtifacts.contains(where: { $0.targetName == angle }) {
                productTargets.append(angle)
            }
        }
        products.append(.library(name: productName, targets: productTargets))
    }
}

let package = Package(
    name: "AlokaLynx",
    platforms: [
        .iOS(.v14),
        .macOS(.v14),
    ],
    products: products,
    targets: targets
)
