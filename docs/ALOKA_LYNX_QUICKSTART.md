# Aloka Lynx `v1.2.0` 双模式快速上手指南

Aloka Lynx（`com.aloka.lynx` `v1.2.0`）提供**两条黄金接入路径**：

- **路径 A（全新起项目，1 分钟跑起来）**：使用 `create-aloka-lynx` 按需生成 Android + iOS + ReactLynx 三层工程，再运行 `@aloka-lynx/doctor` 静态绿灯自检。
- **路径 B（嵌入已有原生工程，5~10 行接入）**：通过 Android BOM（`com.aloka.lynx:lynx-bom:1.2.0`）与 iOS SwiftPM / 模块化 CocoaPods Subspec 按需引入，调用 `LynxHost.prepare` / `LynxHost.activate` 零胶水完成隐私两阶段初始化，并在端内 Debug `Doctor` Tab 一键查看运行时健康状态。

> 引擎基线：Android / iOS 使用 **Lynx 4.3.0 + PrimJS 4.3.0**；Android `minSdk = 26`、`compileSdk = 36`、JVM target `17`；iOS `14.0+`；前端 `@aloka-lynx/*` `^1.2.0`（声明 `peerNativeSdk: ">=1.2.0 <2.0.0"`）。

---

## 路径 A：全新起项目（1 分钟跑起来）

### 1. 一键生成三层工程

```bash
npx create-aloka-lynx my-app \
  --package com.myorg.app \
  --features core,map,media \
  --yes
```

可选 `--features` 列表（按需勾选，**绝不向未选特性注入冗余依赖或敏感隐私权限**）：

| 特性标识 | Android 依赖 / 权限 | iOS Subspec / 隐私文案 | 前端包 |
| --- | --- | --- | --- |
| `core`（默认） | `lynx-bom` + `lynx-shell-android` + `lynx-capacitor-android`（无危险权限） | `LynxShellKit/Core` + `LynxCapacitorKit/Core`（零 ANGLE、零高德、零敏感框架） | `@aloka-lynx/bridge`、`@aloka-lynx/web-standards`、`@aloka-lynx/ui` |
| `map` | 追加 `lynx-map-android`（SPI 自动发现注册） | `LynxShellKit/Map`（带 `LynxMapKit`） | `@aloka-lynx/map` |
| `webgl` | 系统 GLES（零额外体积） | `LynxShellKit/WebGL`（附带 ANGLE `libEGL`/`libGLESv2`） | `@aloka-lynx/canvas` |
| `media` | 相机/相册按需权限 | `LynxCapacitorKit/Media` + `NSCamera/NSPhotoLibrary/NSMicrophoneUsageDescription` | `@aloka-lynx/capabilities` |
| `location` / `biometrics` / `bluetooth` / `nfc` / `contacts` / `accounts` / `tracking` | 仅向 `AndroidManifest.xml` 注入所选权限 | 仅启用对应 `LynxCapacitorKit` Subspec 并生成对应 `NS*UsageDescription` | `@aloka-lynx/capabilities` |

生成目录结构（默认内置 AI-Ready 协作配置，可使用 `--no-ai` 关闭）：

```text
my-app/
├── AGENTS.md                           # 本工程定制 AI 规范与 PrimJS 铁律
├── CLAUDE.md                           # Claude Code 入口
├── .cursor/rules/aloka-lynx.mdc        # Cursor 持久规则
├── .mcp.json                           # 预配置 @aloka-lynx/mcp MCP Server
├── .agents/skills/aloka-lynx/SKILL.md  # 项目级专属 Skill
├── android/                            # Gradle BOM + 10 行 LynxHost.prepare/activate + 最小权限 Manifest
├── ios/                                # 模块化 Podfile + 匹配权限的 Info.plist & PrivacyInfo.xcprivacy + AppDelegate
├── web/                                # ReactLynx + 所选 @aloka-lynx/* + 自动同步 Bundle 到双端
└── README.md
```

### 2. 一键静态体检（确保 0 Error / 0 Warning）

```bash
npx @aloka-lynx/doctor --dir my-app --strict
# 可选：同时校验 AI 协作文件与版本一致性，或加 --json 输出 targetFile/fixSnippet 供 AI 自动修复
npx @aloka-lynx/doctor --dir my-app --strict --check-ai
```

体检项覆盖：
1. `@aloka-lynx/*` 与 Android `com.aloka.lynx:*`、iOS `Podfile` / `Package.swift` 的版本对齐（`>=1.2.0 <2.0.0`）。
2. iOS 启用的 `LynxCapacitorKit` 权限 Subspec 与 `Info.plist` `NS*UsageDescription` 逐一匹配、`PrivacyInfo.xcprivacy` 存在性及静态链接配置。
3. Android `minSdk >= 26`、BOM 引用、`LynxShellActivity` 未误设 `android:exported="true"`、合规两阶段初始化与无硬编码 Key。

---

## 路径 B：嵌入已有原生工程（5~10 行接入）

### 1. Android：BOM + `LynxHost` 零胶水接入

#### 步骤 1：配置仓库与依赖

支持**开箱即用的免 Token 公网仓库**（`native-maven` 分支）、任意标准私有/公有 Maven 源（如通过 `ALOKA_MAVEN_URL` 发布的 Maven Central / Nexus / 阿里云效源）或 GitHub Packages：

```kotlin
// settings.gradle.kts
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        // 方式 A（推荐，免任何 GitHub Token / 全球 CDN 零配置直连）：
        maven {
            url = uri("https://cdn.jsdelivr.net/gh/fulisadawang/lynx-navigation-to-ota@native-maven")
            content { includeGroup("com.aloka.lynx") }
        }
        // 方式 B：企业私有或自定义标准 Maven（通过 ALOKA_MAVEN_URL 发布）
        // maven { url = uri("https://maven.your-company.example/releases") }
        // 方式 C：GitHub Packages（需提供只读 Token）
        // maven {
        //     url = uri("https://maven.pkg.github.com/fulisadawang/lynx-navigation-to-ota")
        //     credentials {
        //         username = providers.environmentVariable("GITHUB_USERNAME").get()
        //         password = providers.environmentVariable("GITHUB_PACKAGES_READ_TOKEN").get()
        //     }
        // }
    }
}
```

```kotlin
// app/build.gradle.kts
dependencies {
    // 1. 统一版本对齐 BOM（推荐）
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))

    // 2. 核心 Shell 与原生能力模块（不再需要重复写版本号）
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")

    // 3. 可选：仅需要 <lynx-map> 的渠道按需引入（如国内渠道；Google Play 渠道可完全不引）
    implementation("com.aloka.lynx:lynx-map-android")

    // 4. 仅 Debug 引入（内置 Doctor 体检 Tab，绝不进入 Release APK）
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
```

#### 步骤 2：5~10 行两阶段合规初始化

```kotlin
import android.app.Application
import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxPrivacyConsent

class MyApplication : Application() {
    override fun onCreate() {
        super.onCreate()

        // 阶段 0（隐私弹窗同意前）：纯内存保存配置，严格 0 I/O、0 网络、0 ANDROID_ID、0 AMap、0 全局 CookieHandler
        LynxHost.prepare(this) {
            autoDiscoverPlugins = true
            lazyRuntimeInit = true
            installGlobalCookieHandler = false
            // 可选：接入 OTA 与高德地图（均延后至 activate 生效）
            // ota(apiBaseUrl = "https://ota.example.com", hostApp = "my-app", environment = "PROD", clientToken = runtimeToken)
            // amap(apiKey = BuildConfig.AMAP_API_KEY)
        }

        // 阶段 1（用户已同意隐私政策后调用；若已前置同意，可合并为 LynxHost.install(this) { ... }）
        if (PrivacyStore.hasUserConsented(this)) {
            LynxHost.activate(
                LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true)
            )
        }
    }
}
```

打开页面：

```kotlin
LynxHost.open(activity, "assets://bundles/main.lynx.bundle")
```

> 说明：
> - `LynxHost.activate(...)` 通过 `ServiceLoader` 自动发现并装配 `LynxMapPlugin` 与 `LynxCapacitorPlugin`，内置 `ActivityLifecycleCallbacks`、`ComponentCallbacks2`（Fresco 16MB 内存限制与退页回收）及默认 `SystemUIAdapter`，不再需要复制上百行 `DemoHost` 胶水代码。
> - 未 `activate` 前调用 `LynxHost.open(...)` 会被安全拦截并返回结构化 `PRIVACY_CONSENT_REQUIRED`，不会崩溃或偷跑初始化。
> - `LynxShellActivity` 在 SDK Manifest 中默认 `android:exported="false"`；外部 DeepLink 由宿主自有路由校验后转调 `LynxHost.open(...)`。

---

### 2. iOS：SwiftPM 或模块化 CocoaPods Subspec + `LynxHost`

#### 方式 1：CocoaPods 按需 Subspec（防 App Store `ITMS-90683` 拒审）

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

target 'MyApp' do
  # 默认 Core：零 20MB ANGLE、零高德、Apple Silicon 模拟器秒编
  # 按需增加 'WebGL'（ANGLE Metal）或 'Map'（LynxMapKit）
  pod 'LynxShellKit', '1.2.0', :subspecs => ['Core', 'Map']

  # 按业务实际权限勾选，避免未声明 Info.plist 权限文案触发 App Store 机审拒审
  # 可选：Core, Media, Location, Biometrics, Bluetooth, NFC, ContactsCalendar, Accounts, Tracking, All
  pod 'LynxCapacitorKit', '1.2.0', :subspecs => ['Core', 'Media']

  # 仅 Debug 引入（内置 Doctor Tab，Release 彻底剥离）
  pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']
end
```

App Target 的 `Build Settings` 需保留 `OTHER_LDFLAGS = $(inherited) -ObjC`（供 XElement AutoRegistry 注册）。

#### 方式 2：Swift Package Manager（`Package.swift` + 预编译 XCFramework）

仓库根目录已提供 `Package.swift`（`AlokaLynx`，支持 `iOS(.v14)`），并配套预编译脚本一键生成 `*.xcframework.zip` 与 SwiftPM `checksum` 清单：

```bash
# 预览构建矩阵与 SwiftPM binaryTarget 片段
python3 scripts/build_ios_xcframeworks.py --dry-run

# 在 macOS + Xcode 环境产出 dist/native/ios/xcframeworks/*.xcframework.zip 与 xcframework-manifest.json
python3 scripts/build_ios_xcframeworks.py
```

#### 5~10 行两阶段合规初始化（支持 Swift 与 `@objc(AlokaLynxHost)`）

```swift
import UIKit
import LynxShellKit

final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let navigationController = window?.rootViewController as? UINavigationController

        // 阶段 0（隐私同意前）：纯内存配置，0 LynxEnv、0 AMap Key、0 OTA 联网
        // 若使用 SceneDelegate，可在 Scene 就绪后调用 LynxHost.attach(to: navigationController)
        LynxHost.prepare { config in
            config.navigationController = navigationController
            // 可选：接入 OTA 与高德地图（均延后至 activate 生效）
            // config.configureOTA(
            //     apiBaseURL: URL(string: "https://ota.example.com")!,
            //     hostApp: "my-app",
            //     defaultLynxAppId: "demo-app",
            //     environment: "PROD",
            //     clientToken: runtimeToken
            // )
            // config.amap(apiKey: amapApiKey)
        }

        // 阶段 1（用户已同意隐私后激活；未同意前可在弹窗确认后再调）
        if PrivacyStore.hasUserConsented {
            LynxHost.activate(consent: .all)
        }
        return true
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        LynxHost.handleOpenURL(url)
        return true
    }
}
```

打开页面：

```swift
LynxHost.open(url: "main.lynx.bundle", from: navigationController)
```

---

### 3. 前端：按需安装 `@aloka-lynx/*`

按页面实际能力安装对应 `@aloka-lynx/*` 包（全部统一 `^1.2.0` 并声明 `peerNativeSdk: ">=1.2.0 <2.0.0"`）：

```bash
pnpm add @aloka-lynx/bridge@^1.2.0
# 按需扩展：
pnpm add @aloka-lynx/web-standards@^1.2.0 @aloka-lynx/capabilities@^1.2.0
pnpm add @aloka-lynx/canvas@^1.2.0 @aloka-lynx/map@^1.2.0 @aloka-lynx/ui@^1.2.0
```

| 包名 | 职责 |
| --- | --- |
| `@aloka-lynx/bridge` | `LynxShellModule`（导航/OTA/Locale/Layout/Storage/Media）、`LynxCapacitorModule`（40 域/146 方法）及 `assertNativeSdkCompatibility()` |
| `@aloka-lynx/web-standards` | `crypto`、`LynxWebSocket`、`LynxTextEncoder`/`LynxTextDecoder`、`LynxReadableStream`、`streamFetch`、`LynxEventSource` |
| `@aloka-lynx/capabilities` | 38 个 `AngularLynx*` 原生硬件/账号/媒体/分享/安全存储客户端 |
| `@aloka-lynx/canvas` | `<Canvas>`、Canvas 2D、WebGL2、`OffscreenCanvas`、`createThreeExternalBundleConfig()` |
| `@aloka-lynx/map` | `<LynxMap>`、`<LynxMapMarker>` 与高德搜索/定位类型客户端 |
| `@aloka-lynx/ui` | 纯 SVG 矢量图表（Area/Line/Bar/Candlestick/Scatter/Pie）与 `GlassSurface`/`GlassContainer` |

---

### 4. 双层一键绿灯自检（构建期 CLI + 端内 Debug `Doctor` Tab）

1. **构建期静态体检**：
   ```bash
   npx @aloka-lynx/doctor --dir /path/to/your-app --strict
   ```
2. **运行期端内自检（Debug 专属）**：
   - 启动 Debug 包，点击屏幕悬浮的 **Lynx Debug** 入口。
   - 切换到第 5 个 **`Doctor`** Tab，实时查看 `LynxHost.diagnose()` 的结构化体检项：
     - `sdkVersion` (`1.2.0`)、`namespace` (`com.aloka.lynx`)、`privacyStage` (`ACTIVATED`)
     - `engineReady`、`xelementReady`、`webglReady` / `webglEnabled`、`mapReady`、`otaReady`
     - Android `frescoMaxBitmapMb = 16`、自动发现的 `plugins` 列表与 `registeredModulesCount`
   - 点击 **复制报告** 可导出脱敏 JSON，便于研发排查与联调。

---

## AI Agent 快速接入（Claude Code / Cursor / Antigravity / Codex）

不想手翻文档？Aloka Lynx `v1.2.0` 提供 **4 种即插即用的 AI 赋能方式**（完整配置与 5 条高命中率 Prompt 模板见 **[docs/AI_AGENT_INTEGRATION.md](AI_AGENT_INTEGRATION.md)**）：

1. **安装官方 Agent Skills**：
   ```bash
   npx skills add fulisadawang/lynx-navigation-to-ota
   # 或使用官方零依赖 CLI（自动无损合并 .mcp.json / .cursor/mcp.json）
   npx @aloka-lynx/skills install --dir . --agent all --with-mcp
   ```
2. **挂载零依赖本地 MCP Server（`@aloka-lynx/mcp`）**：在 `.mcp.json` / `.cursor/mcp.json` / `mcp_config.json` 中配置 `{ "command": "npx", "args": ["-y", "@aloka-lynx/mcp"] }`，立即可用 7 个工具（查文档、查 38 原生能力、查组件 Specs、生成双端接入代码、建项目、跑 Doctor、静态扫描 PrimJS 暗雷）。
3. **一键生成 AI-Ready 新项目**：`npx create-aloka-lynx my-app` 默认生成 `AGENTS.md`、`CLAUDE.md`、`.cursor/rules/aloka-lynx.mdc`、`.mcp.json` 与 `.agents/skills/aloka-lynx/SKILL.md`（支持 `--no-ai` 关闭）。
4. **直接喂给任意 LLM / `@Docs`**：引用根目录的 [`llms.txt`](../llms.txt) 与全量单文件 API 圣经 [`llms-full.txt`](../llms-full.txt)。

---

## 延伸阅读

- [AI Agent 接入指南（Skills / MCP / AI-Ready / Prompt 模板）](AI_AGENT_INTEGRATION.md)
- [仓库根 AGENTS.md](../AGENTS.md) · [llms.txt](../llms.txt) · [llms-full.txt](../llms-full.txt)
- [原生 SDK 发布流水线与多渠道消费手册](native-github-release.md)
- [三端 Shell Module 深入接入与 OTA / 转场协议](../MODULE_INTEGRATION.md)
- [LynxCapacitor 能力模块与宿主装配细节](../CAPACITOR_DEMO_INTEGRATION.md)
