# 三端原生 SDK 的发布流水线与消费手册（`com.aloka.lynx` `v1.2.0`）

当前自有 SDK 版本为 **`1.2.0`**，Android Maven GroupId 统一为 **`com.aloka.lynx`**，发行 tag 为 **`native-v1.2.0`**；Android / iOS 使用 **Lynx 4.3.0 / PrimJS 4.3.0**，HarmonyOS 使用 **Lynx 4.2.0 / Gfx 4.2.0 / PrimJS 4.2.1**。仓库旧 `v1.0.0` 源码快照保留，此流程不覆盖历史 Release。

> 快速接入（含一键脚手架与嵌入已有工程 5~10 行接入）请优先阅读 **[Aloka Lynx 双模式快速上手指南](ALOKA_LYNX_QUICKSTART.md)**。
> CI 构建通过不替代真机、媒体权限、视觉、性能与 OTA 业务验收。

## 版本维护

唯一维护入口是根 `native-release.json` 与 `scripts/native_release.py`：

```bash
python3 scripts/native_release.py set-version 1.2.1
python3 scripts/native_release.py check --platforms android,ios
# 如需同时校验 HarmonyOS 模块版本：
python3 scripts/native_release.py check --platforms all
```

`set-version` 只同步自有 SDK 版本：根 `native-release.json`、四个 iOS Podspec（兼容所有 Subspec 变量名与 `Pod/Subspec` 自有依赖）及 Harmony HAR 元数据。Android publication 动态从 `native-release.json` 的 `android.modules` 读取模块集合与坐标，包含 `:lynx-bom`。`set-version` 不打 Git tag、不编译、不升级引擎版本、不上传。

## 发布渠道与模块矩阵（`v1.2.0`）

| 平台 | 渠道 | 产物内容 |
| --- | --- | --- |
| Android | 免 Token 公网分支（`native-maven`）+ GitHub Packages Maven + 可选 `AlokaCustomMaven`（Maven Central / Nexus / 任意免 PAT 源） | `com.aloka.lynx:lynx-bom`（`java-platform` POM + `.module`）、`lynx-shell-android`、`lynx-capacitor-android`、`lynx-map-android`（Debug/Release AAR + sources）、`lynx-debug-tool-android`（仅 Debug，含 `Doctor` Tab） |
| iOS | 本仓 `native-specs` 分支 + 原生 tag 源码 + 可选预编译 XCFramework / SwiftPM | `LynxShellKit`（`Core`/`WebGL`/`Map`，`WebGL` 含 `libEGL`/`libGLESv2` 与 `Frameworks/ANGLE/**` `preserve_paths`）、`LynxCapacitorKit`（`Core` + 权限隔离 Subspecs + `All`）、`LynxMapKit`、`LynxShellDebugKit`、根 `Package.swift` 与 `scripts/build_ios_xcframeworks.py` |
| HarmonyOS | GitHub Release HAR（`platforms=all` 且自托管 Runner 就绪时） | `lynx-shell-kit`、`lynx-capacitor-kit`、`lynx-gfx-4.2.0` 及 `native_harmony_release.py` |

前端配套包统一发布在 `@aloka-lynx/*` workspace（`@aloka-lynx/bridge`、`@aloka-lynx/web-standards`、`@aloka-lynx/capabilities`、`@aloka-lynx/canvas`、`@aloka-lynx/map`、`@aloka-lynx/ui`、`create-aloka-lynx`、`@aloka-lynx/doctor`），全部声明 `peerNativeSdk: ">=1.2.0 <2.0.0"`。

## CI 环境与 `--platforms` 策略

工作流为 `.github/workflows/native-release.yml`，仅接受 `workflow_dispatch`，新增 **`platforms`** 参数：

- **`android,ios`（默认）**：仅构建/校验并发布 Android 与 iOS。**不再因未配置 `HARMONY_RUNNER_READY` 而阻塞发布**；Release Notes 与 `native-release.json` 中的 `publishedPlatforms` 会诚实记录 `["android", "ios"]`。
- **`all`**：三端全量构建/发布，要求仓库已配置 `[self-hosted, harmony-native]` Runner 且 `vars.HARMONY_RUNNER_READY == "true"`。

各平台 Runner 配置：

- **Android**：GitHub `ubuntu-24.04`，固定 Gradle `8.11.1`、Temurin JDK `21`、Android SDK `36`（AGP `8.9.1`、Kotlin `1.9.24`、JVM target `17`）。
  - 执行 `gradle --no-daemon -p android publishNativeAndroidToStaging` 产出全部 5 个模块（含 `:lynx-bom`）。
  - 使用 `scripts/native_release.py android-consumer` 生成独立外部消费工程（消费 `implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))` 并编译 `import com.aloka.lynx.LynxHost`），验证 `:app:assembleDebug` 与 `:app:assembleRelease`。
  - `package_android` 严格校验 BOM 的 POM + `.module`（无 `.aar`）及 4 个 AAR 模块的 Debug/Release 变体、sources 与 `check_debug_tool_release.py` 隔离门禁（同步检测 `com/example/lynxshell/debug/` 与 `com/aloka/lynx/debug/`）。
- **iOS**：GitHub `macos-15-intel`，固定 CocoaPods `1.16.2`。对全部 4 个 Podspec（含所有 Subspec）执行 `pod lib lint`，校验 `scripts/build_ios_xcframeworks.py --dry-run`，并由 `export_ios` 递归检查所有 Subspec 的 `source_files`、`public_header_files`、`vendored_frameworks`、`preserve_paths`（放行 `ios/Frameworks/` 白名单）、`resource_bundles` 与同版自有依赖。
- **HarmonyOS**（仅 `platforms=all`）：仓库专用 `[self-hosted, harmony-native]` Runner，预装 Harmony SDK `6.1.1(API 24)` 及环境变量 `DEVECO_SDK_HOME`、`NATIVE_OHPM_BIN`、`NATIVE_HVIGOR_BIN`。

## 自定义标准 Maven 源发布（`AlokaCustomMaven`）

除 GitHub Packages 外，`android/native-publishing.gradle.kts` 内置 **`AlokaCustomMaven`** 仓库，便于一键发布到 Maven Central、Nexus、阿里云效 Packages 或任意免个人 PAT 的内部/公共 Maven 源：

```bash
export ALOKA_MAVEN_URL="https://maven.your-company.example/releases"
export ALOKA_MAVEN_USERNAME="ci-publisher"
export ALOKA_MAVEN_PASSWORD="***"

# 直接从源码发布全部模块（含 BOM）：
gradle --no-daemon -p android :publishNativeAndroidToAlokaCustomMaven

# 或复核并直接上传已验收的 Staging Maven 字节（不重新编译）：
export NATIVE_MAVEN_INPUT="$(pwd)/dist/native/android/maven"
gradle --no-daemon -p android :publishNativeAndroidToAlokaCustomMaven
```

在 GitHub Actions 中配置仓库变量 `vars.ALOKA_MAVEN_URL` 以及密钥 `secrets.ALOKA_MAVEN_USERNAME` / `secrets.ALOKA_MAVEN_PASSWORD` 后，`maven` job 会自动将同一份已验收字节同步推送至 `AlokaCustomMaven`。

## iOS 预编译 XCFramework 与 SwiftPM 清单

需要向消费方提供预编译二进制 XCFramework（用于 SwiftPM `binaryTarget` 或二进制 Pod 提速编译）时，运行：

```bash
# 1. 任何平台均可预览构建矩阵与校验仓库输入：
python3 scripts/build_ios_xcframeworks.py --dry-run

# 2. 在安装了 Xcode 的 macOS 环境一键构建全部 XCFramework 归档与 checksum 清单：
python3 scripts/build_ios_xcframeworks.py \
  --output dist/native/ios/xcframeworks \
  --base-url "https://github.com/fulisadawang/lynx-navigation-to-ota/releases/download/native-v1.2.0"

# 3. 校验已产出的 xcframework-manifest.json 与全部 *.xcframework.zip SHA-256：
python3 scripts/build_ios_xcframeworks.py \
  --verify-manifest dist/native/ios/xcframeworks/xcframework-manifest.json
```

产物位于 `dist/native/ios/xcframeworks/`：
- `LynxShellKit-1.2.0.xcframework.zip`、`LynxCapacitorKit-1.2.0.xcframework.zip`、`LynxMapKit-1.2.0.xcframework.zip`、`LynxShellDebugKit-1.2.0.xcframework.zip`
- 可选 WebGL ANGLE：`libEGL-1.2.0.xcframework.zip`、`libGLESv2-1.2.0.xcframework.zip`
- `xcframework-manifest.json`（含 SHA-256 `checksum` 与可直接粘贴到 `Package.swift` 的 `.binaryTarget(...)` 片段）

## 手动验证与发布流程

1. 先合入已审 SDK 源码与发布配置到 `main`。
2. 在 GitHub Actions 选择 **Native SDK verification and release**，先执行 `mode=verify`、`platforms=android,ios`（或 `all`）。
3. 核对产物构建、Android 独立消费工程（BOM + `LynxHost`）的 Debug/Release 编译、iOS Podspec 与 Subspec lint 结果。
4. 升级版本时先执行 `python3 scripts/native_release.py set-version <semver>` 并合入 `main`。
5. 从当前 `main` 手动触发 `mode=publish`、`platforms=android,ios`（或 `all`）。流程绑定唯一 `sourceSHA` 与同一次构建 `runId/attempt`，依次创建 Draft Release、同字节上传 Maven（GitHub Packages + 可选 `AlokaCustomMaven`）、更新 `native-specs` 分支、复核 Draft 远端字节后公开 Release。

## 消费示例速查

### Android（BOM + 按需模块）

```kotlin
dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")
    // 可选：需要地图的渠道按需引入；Google Play 渠道可不引入
    implementation("com.aloka.lynx:lynx-map-android")
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
```

### iOS（模块化 CocoaPods Subspecs 或 SwiftPM）

```bash
pod repo add lynx-native-specs https://github.com/fulisadawang/lynx-navigation-to-ota.git native-specs
```

```ruby
source 'https://github.com/fulisadawang/lynx-navigation-to-ota.git'
source 'https://github.com/lynx-family/Specs.git'
source 'https://cdn.cocoapods.org/'

platform :ios, '14.0'
use_modular_headers!
use_frameworks! :linkage => :static

target 'YourApp' do
  pod 'LynxShellKit', '1.2.0', :subspecs => ['Core']             # 按需追加 'WebGL', 'Map'
  pod 'LynxCapacitorKit', '1.2.0', :subspecs => ['Core', 'Media'] # 按需勾选权限 Subspec 或 'All'
  pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']
end
```

### HarmonyOS（`platforms=all` 发行时）

```bash
gh release download native-v1.2.0 \
  --repo fulisadawang/lynx-navigation-to-ota \
  --pattern native_harmony_release.py

python3 native_harmony_release.py install \
  --version 1.2.0 \
  --destination vendor/native \
  --config-root .
```

根工程 `oh-package.json5` 配置 `"overrides": { "@lynx/gfx": "file:./vendor/native/lynx-gfx-4.2.0.har" }`，`entry/oh-package.json5` 按相对路径配置 `@lynx/lynx-shell-kit` 与 `@lynx/lynx-capacitor-kit`。

## 失败与重复发布保障

- `verify` 模式永不上传；任一已启用平台失败，后续发布阶段不执行。
- 同名 tag 指向另一 SHA、已公开 Release 或已有不同字节资产时立即停止，禁止覆盖或 retag。
- Draft 同字节资产、已完整上传的同字节 Maven 模块与同内容 Specs 可幂等复用；部分写入或字节冲突立即停止。
- `native-specs` 隔离分支只允许 `Specs/**` 路径，采用显式 fast-forward 推送，不修改 `main`。
- Release 正文与 `native-release.json` 诚实记录 `publishedPlatforms`，绝不把仅含 `android,ios` 的发行伪标为三端全量通过。
