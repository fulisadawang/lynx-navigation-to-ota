# Lynx Navigation to OTA

`lynx-navigation-to-ota` 是一套面向业务 App 的 Lynx 三端原生宿主工程。它把 Runtime、原生页面容器、Router、NativeModules、XElement、OTA Store v3 和页面转场放进可复用的 Android、iOS、HarmonyOS Module，同时保留可以直接运行的三端 Sample 与 ReactLynx Playground。

这个仓库解决的不是“如何打开一个 Lynx Bundle”这么小的问题。它解决完整链路：

```text
业务路由 / 原生 Tab
        ↓
LynxRouter + Native Page Stack
        ↓
Direct Bundle 或 OTA Bundle
        ↓
Provider / Store v3 / NavigationSnapshot
        ↓
LynxView + GlobalProps + NativeModules + XElement
```

Android 与 iOS 使用 Lynx 和 PrimJS 4.3.0，鸿蒙使用 Lynx 4.2.0 和 PrimJS 4.2.1。共享 Bundle 保留 4.1 目标。项目借鉴 Sparkling Playground 的页面组织方式，但不依赖 Sparkling 原生 SDK，不使用 autolink 或 codegen 注册宿主能力。

## 快速开始：Aloka Lynx `v1.2.0` 双模式接入

> 完整一步到位上手手册请看 **[docs/ALOKA_LYNX_QUICKSTART.md](docs/ALOKA_LYNX_QUICKSTART.md)**。

### 路径 A：全新起项目（1 分钟跑起来）

```bash
npx create-aloka-lynx my-app --package com.myorg.app --features core,map,media --yes
npx @aloka-lynx/doctor --dir my-app --strict
```

脚手架按所选 `--features` 生成 Android + iOS + ReactLynx 三层工程，不注入未选特性的冗余依赖或敏感隐私权限；`@aloka-lynx/doctor` 静态校验跨端版本、iOS `NS*UsageDescription` 与 Android 合规基线。

### 路径 B：嵌入已有原生工程（5~10 行接入）

**先确认下载的是源码快照还是已发布的原生 SDK。** `v1.0.0` 是三端源码快照；`native-v<版本>`（当前目标 `native-v1.2.0`）是本仓原生 SDK 分发流程的 tag，支持默认 `platforms=android,ios`（不阻塞于 Harmony 自托管 Runner）或 `platforms=all`（三端全量）。最新实际版本请查看 [Releases](https://github.com/fulisadawang/lynx-navigation-to-ota/releases)。

| 平台 | 当前可用的源码接入 | SDK `v1.2.0` 远程接入 |
| --- | --- | --- |
| Android | 在 `android/` 引入 `:lynx-bom`、`:lynx-shell`、`:lynx-capacitor`、按需 `:lynx-map` 与 Debug 专属 `:lynx-debug-tool` | 通过 `AlokaCustomMaven`（免 PAT 私有/公共 Maven）或 GitHub Packages 引入 `com.aloka.lynx:lynx-bom:1.2.0` + 按需模块 |
| iOS | 在 `ios/` 使用本地 `:path` Pod（支持 Subspec 按需拆分）或根目录 `Package.swift`（`AlokaLynx`） | 注册 `native-specs` 分支按 Subspec 引用，或使用 `scripts/build_ios_xcframeworks.py` 产出的预编译 XCFramework / SwiftPM |
| Harmony | DevEco 打开完整 `harmony/`，依赖本地 Shell/Cap/Gfx 模块 | 当发布包含 Harmony（`platforms=all`）时，从同一 Release 安装三份 HAR |

源码方式先阅读 [双模式快速上手](docs/ALOKA_LYNX_QUICKSTART.md)、[三端模块接入](MODULE_INTEGRATION.md) 与 [能力模块宿主装配](CAPACITOR_DEMO_INTEGRATION.md)。

### Android：`com.aloka.lynx` BOM + `LynxHost`（5~10 行）

在业务工程 `settings.gradle.kts` 中配置企业标准 Maven（通过 `ALOKA_MAVEN_URL` 发布，免个人 GitHub PAT）或 GitHub Packages：

```kotlin
dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")
    // 可选：按需引入地图模块，SPI 自动发现注册，不强绑 Google Play 渠道
    implementation("com.aloka.lynx:lynx-map-android")
    // 仅 Debug 引入（内置第 5 个 Doctor 体检 Tab，绝不进入 Release）
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
```

```kotlin
// 两阶段隐私合规初始化（prepare 阶段 0 I/O / 0 网络 / 0 ANDROID_ID / 0 AMap）
LynxHost.prepare(this) { autoDiscoverPlugins = true }
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true))
```

保留 Gradle `.module` 元数据以正确选择 Debug/Release；当前统一接入基线为 `minSdk 26`、`compileSdk 36`、Java/Kotlin `17`。

### iOS：SwiftPM 或模块化 CocoaPods Subspec + `LynxHost`

首次发布成功后注册 Specs 分支（或直接通过根目录 `Package.swift` / 预编译 XCFramework 接入）：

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
  # 默认 Core：零 ANGLE、零高德、纯 Apple Silicon 模拟器秒编；按需加 'WebGL' / 'Map'
  pod 'LynxShellKit', '1.2.0', :subspecs => ['Core', 'Map']
  # 按权限拆分的 Subspec（Core/Media/Location/Biometrics/Bluetooth/NFC/ContactsCalendar/Accounts/Tracking/All），防 App Store ITMS-90683 拒审
  pod 'LynxCapacitorKit', '1.2.0', :subspecs => ['Core', 'Media']
  pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']
end
```

```swift
LynxHost.prepare { config in
    config.navigationController = activeNavController
    // 可选：config.configureOTA(apiBaseURL: ..., hostApp: ..., defaultLynxAppId: ..., clientToken: ...)
    // 可选：config.amap(apiKey: amapApiKey)
}
LynxHost.activate(consent: .all)
```

### 前端：`@aloka-lynx/*` 按需包

在 ReactLynx 工程按需安装 `@aloka-lynx/bridge`、`@aloka-lynx/web-standards`、`@aloka-lynx/capabilities`、`@aloka-lynx/canvas`、`@aloka-lynx/map`、`@aloka-lynx/ui`（统一 `^1.2.0`，声明 `peerNativeSdk: ">=1.2.0 <2.0.0"`）。

### Harmony：Release HAR 依赖（`platforms=all` 发布时）

在业务 Harmony 工程根目录执行（需要已有 `gh` 认证及 Python）：

```bash
gh release download native-v1.2.0 \
  --repo fulisadawang/lynx-navigation-to-ota \
  --pattern native_harmony_release.py
python3 native_harmony_release.py install \
  --version 1.2.0 --destination vendor/native --config-root .
```

工具验证描述、SHA256 与 Gfx 双 ABI，保留已有不同文件，只输出配置片段。**`file:` 路径相对每份 `oh-package.json5`，根工程与 Entry 模块的相对路径不同。** 对于根目录的 `vendor/native/` 和 `entry/`，配置为：

```json5
// 工程根 oh-package.json5
"overrides": {
  "@lynx/gfx": "file:./vendor/native/lynx-gfx-4.2.0.har"
}
```

```json5
// entry/oh-package.json5
"dependencies": {
  "@lynx/lynx-shell-kit": "file:../vendor/native/lynx-shell-kit-1.2.0.har",
  "@lynx/lynx-capacitor-kit": "file:../vendor/native/lynx-capacitor-kit-1.2.0.har"
}
```

按业务工程目录调整路径后再执行正常 OHPM 安装；工具不会自动修改业务配置或执行编译。Harmony 当前基线为 API 13，构建目标 SDK 24；地图与项目自有 Debug HAR 未提供。

### 端内 Debug `Doctor` Tab 与发布手册

Android (`lynx-debug-tool-android`) 与 iOS (`LynxShellDebugKit`) 的 Debug 面板新增第 5 个 **`Doctor`** Tab，直接渲染 `LynxHost.diagnose()` 的实时绿灯自检快照。发布流水线、自定义 Maven 源（`AlokaCustomMaven`）、`--platforms android,ios` 及预编译 XCFramework 脚本见 [发布与消费手册](docs/native-github-release.md)。

## AI Agent 零幻觉接入（Skills / MCP / `llms.txt`）

> 完整配置片段、7 个 MCP Tools 速查表与 5 条即拷即用 Prompt 模板见 **[docs/AI_AGENT_INTEGRATION.md](docs/AI_AGENT_INTEGRATION.md)**。

Aloka Lynx `v1.2.0` 原生支持 **Claude Code、Cursor、Antigravity、Codex** 及任意通用 LLM，用 **4 种姿势**即可让 AI 助手精准生成双端合规接入代码并自动规避 PrimJS 暗雷：

1. **安装官方 Agent Skills（4 套渐进式技能）**：
   ```bash
   npx skills add fulisadawang/lynx-navigation-to-ota
   # 或使用零依赖官方安装器（自动无损合并 .mcp.json / .cursor/mcp.json）
   npx @aloka-lynx/skills install --dir . --agent all --with-mcp
   ```
2. **挂载零依赖本地 MCP Server（`@aloka-lynx/mcp`）**：在 `.mcp.json` / `.cursor/mcp.json` / `mcp_config.json` 中贴入：
   ```json
   { "mcpServers": { "aloka-lynx": { "command": "npx", "args": ["-y", "@aloka-lynx/mcp"] } } }
   ```
   即时获得 `aloka_search_docs`、`aloka_list_capabilities`、`aloka_get_component_spec`、`aloka_generate_host_integration`、`aloka_scaffold_project`、`aloka_run_doctor`、`aloka_check_primjs_code` 7 个确定性工具。
3. **一键生成 AI-Ready 新项目**：`npx create-aloka-lynx my-app` 默认随项目生成定制化 `AGENTS.md`、`CLAUDE.md`、`.cursor/rules/aloka-lynx.mdc`、`.mcp.json` 与 `.agents/skills/aloka-lynx/SKILL.md`（支持 `--no-ai` 关闭），并配合 `npx @aloka-lynx/doctor --dir my-app --strict --check-ai --json` 自动自愈修复。
4. **直接喂给任意 LLM / Cursor `@Docs` / Context7**：引用根目录的 [`llms.txt`](llms.txt)（`llmstxt.org` 索引）、[`llms-full.txt`](llms-full.txt)（全量单文件 API 圣经）与 [`AGENTS.md`](AGENTS.md)。

## 现在包含什么

- Android Activity-first、iOS `UINavigationController`、HarmonyOS `Navigation/NavPathStack` 三套原生页面栈。
- 本地资源、直接 HTTPS Bundle 和 OTA Bundle 三种明确加载路径。
- Store v3：完整 Manifest、App ID 作用域 SHA-256 CAS、原子 State、回滚、lease 和 Mark-and-Sweep GC。
- 原生用户注册、full/gray 选择、原生构建号与 Lynx Runtime 兼容校验；兼容 full V7 胜过 gray V6。
- 原生 Tab 承载：Android Fragment、iOS UIViewController、HarmonyOS ArkUI Tabs。
- 三端原生转场源码：基础转场、Skyline routeType、共享元素、Open Container、BottomSheet、heroSheet 和跟手返回；Harmony本轮仍需构建及设备验收。
- `LynxShellModule`：导航、页面结果、消息、隔离存储、AppInfo、媒体和 OTA 诊断。
- Lynx XElement 全量接入和统一 Runtime 初始化，包含实验性 Video。Android AnimaX 宿主适配
  单独维护在 `codex/lynx-4.1-animax` 分支，当前升级分支不显式接入 `animax-view`。
- 本地 OTA Server、100 Bundle Golden Fixture、故障注入、三端测试报告和磁盘 Inspector。
- 三端 `LynxCapacitorModule` 源码，覆盖 40 个能力域、146 个方法的统一调用契约。

## 平台矩阵

| 平台 | Shell Module | 默认页面模型 | Native Tab Demo | OTA Store | LynxCapacitor 当前状态 |
|---|---|---|---|---|---|
| Android | `android/lynx-shell` AAR | 一页一个 `LynxShellActivity` | Fragment + BottomNavigation | v3，Android/iOS 可选 candidate | 默认 Sample 已加入构建图并注册；Page/Tab 转发生命周期，Android 媒体 Demo 已构建运行 |
| iOS | `LynxShellKit` CocoaPods Module | `UINavigationController + LynxContainerViewController` | UITabBarController + UIViewController | v3，Android/iOS 可选 candidate | 独立 Pod 已接普通/Core E2E Sample 并注册；Core E2E 媒体 Demo 已构建运行 |
| HarmonyOS | `@lynx/lynx-shell-kit` HAR | `Navigation/NavPathStack + LynxContainer` | ArkUI Tabs | v3，候选默认关闭，可显式开启 | 已接默认 build profile、Entry/Page/Tab 注册；新增能力仅源码复核，未构建或设备验收 |

`LynxCapacitorModule` 仍是独立原生能力模块，默认三端 Sample 已显式接入构建图、注册、权限和生命周期；Shell Core 不依赖它。正式业务宿主仍需完成同样接线，方法是否可用以实际 capability/权限/厂商配置为准。Android/iOS 已构建并显示媒体 Demo；Harmony的软件能力、候选流程和高级转场已有新增源码，运行边界见 [Harmony报告](docs/harmony-native-parity-v1/implementation-report.html)。详见 [宿主接入说明](CAPACITOR_DEMO_INTEGRATION.md) 与 [媒体验收边界](docs/native-media-v1/implementation-report.md)。

开发期调试能力见 [Lynx Debug Tool](docs/LYNX_DEBUG_TOOL.md)：Android 使用仅 Debug 的
`android/lynx-debug-tool`，iOS 使用仅 Debug configuration 的 `LynxShellDebugKit`。
它们是本项目自有的原生 Debug Module，交互形态参考 Sparkling 但不引入 Sparkling SDK；
Android/iOS 都提供 App 内全局可拖动入口，当前覆盖页面筛选、容器、Bundle、GlobalProps、Console、真实 Lynx HTTP Network/cURL 和已接入的 Native Method；不宣称
完整 Lynx DevTool 或 HarmonyOS Debug HAR 已接通。
生产隔离在编译前完成：Android Release 使用移除调试块后的源码，iOS 使用条件编译与源码排除；
独立 Debug Module、采集 Bridge 和网络 hook 不进入生产产物。产物检查入口为 `scripts/check_debug_tool_release.py`。

## 项目结构

```text
lynx-navigation-to-ota/
├── android/
│   ├── lynx-shell/                 Router、Activity 容器、Bridge、转场、OTA AAR
│   ├── lynx-capacitor/             独立原生能力 Module 源码
│   └── app/                        Android Sample
├── ios/
│   ├── LynxShellKit/               Router、UIViewController、Bridge、转场
│   ├── OtaIOSSDK/                  编进 LynxShellKit 的内部 OTA 源码与 Swift Tests
│   ├── LynxCapacitorKit/           独立原生能力 Module 源码
│   └── LynxShellSample/            iOS Sample
├── harmony/
│   ├── lynx_shell_kit/             可复用 Shell HAR
│   ├── lynx_capacitor_kit/         独立原生能力 HAR 源码
│   └── lynx_shell/                 HarmonyOS Entry Demo
├── playground/                     ReactLynx 多 Bundle Playground
├── examples/                       页面侧 NativeModules 类型声明与接入示例
├── scripts/                        静态门禁、Bundle 同步、OTA Fixture 与故障脚本
├── docs/                           API 页面、测试用例、截图和三端报告
├── PROJECT_MAP.md                  代码与数据流索引
├── MODULE_INTEGRATION.md           三端 Shell Module 接入
├── ROUTER_CONTRACT_V1.md           Native Page Stack 语义
├── BRIDGE_CONTRACT.md              LynxShellModule 协议
├── TRANSITIONS_README.md           Android/iOS 原生转场协议
├── OTA_SERVER_API_CONTRACT.md      OTA 服务端接口契约
└── VALIDATION.md                   分层验证入口
```

三端 Shell 与 Capacitor Module 都有面向 AI 编程代理的局部规则。Shell 规则负责 Router、Container、OTA 和转场，Capacitor 规则负责原生能力协议、生命周期与宿主接线边界：

- Android：[Shell AGENTS.md](android/lynx-shell/AGENTS.md) / [Capacitor AGENTS.md](android/lynx-capacitor/AGENTS.md)
- iOS：[Shell AGENTS.md](ios/LynxShellKit/AGENTS.md) / [Capacitor AGENTS.md](ios/LynxCapacitorKit/AGENTS.md)
- HarmonyOS：[Shell AGENTS.md](harmony/lynx_shell_kit/AGENTS.md) / [Capacitor AGENTS.md](harmony/lynx_capacitor_kit/AGENTS.md)

## 快速开始

### 环境

| 任务 | 建议环境 |
|---|---|
| Playground | Node.js 22/24、pnpm 10.26 |
| Android Shell | Android Studio、Gradle 8.11.1 / AGP 8.9.1、JDK 17+（本地用21验证）、minSdk 26 |
| Android LynxCapacitor | JDK 17+、JVM target 17、minSdk 26、compileSdk 36，默认 Sample 已加入构建图 |
| iOS | Xcode、CocoaPods；当前公开 Shell/Cap/Map/Debug Pod最低 iOS14 |
| HarmonyOS | DevEco Studio、HarmonyOS SDK 6.1.1(24)、OHPM/Hvigor |

### 1. Playground 开发闭环

Playground 的 `dev` 只启动 ReactLynx/Rspeedy 开发服务器，页面必须由已经接好
`LynxShellModule` 的原生宿主承载。开始扫码前，先安装并启动 Android
`LynxShellSample` 或 iOS `LynxShellSample` 的 Debug 版本。宿主需要注册
`hybrid://lynxview_page` 路由并允许 Debug 开发服务器的 HTTP Bundle。浏览器打开开发服务器
只能证明 HTTP 文件可访问，不能证明 Lynx 页面可以在原生 Runtime 中渲染。

#### 任务 A：启动开发服务器并扫码

```bash
cd playground
pnpm install --frozen-lockfile
pnpm dev
```

`lynx.config.ts` 将开发服务器固定在 **5969** 端口。设备和电脑需要在同一可达网络中，
扫码输出里不能使用设备无法访问的 `localhost`。`pluginQRCode` 会为每个 entry 打印二维码和
URL，当前 `lynx.shared.config.ts` 的 `schema` 会把开发 URL 包装成下面这种形式。

```text
hybrid://lynxview_page?url=<URL 编码后的 http://<电脑地址>:5969/<entry>.lynx.bundle?fullscreen=true>
```

扫码应在已启动的原生宿主中完成。这个 `hybrid` 地址是宿主路由输入，不是浏览器页面地址。
也可以把终端打印的完整地址交给宿主的调试入口。开发服务器退出后，二维码地址不再提供 Bundle。

#### 任务 B：构建并做类型检查

```bash
cd playground
pnpm verify                 # 等价于 pnpm exec tsc --noEmit
pnpm build
```

`pnpm build` 生成 `playground/dist/*.lynx.bundle`，并通过当前 Rspeedy 插件同步到 Android 和
iOS Sample。构建会更新这些宿主资源目录：

```text
ios/LynxShellSample/Resources/Bundles
android/app/src/main/assets/bundles
```

需要把单个主 Bundle 同步到三端时，可以使用：

```bash
./scripts/sync_bundle.sh /absolute/path/to/main.lynx.bundle
```

三端统一逻辑地址：

```text
assets://bundles/main.lynx.bundle
```

`pnpm verify` 只做 TypeScript 静态检查，`pnpm build` 只证明 Rspeedy 产物和同步钩子完成。
它们都不代表 Android/iOS 宿主已安装、二维码已打开、NativeModules 已注册或真机页面已验收。

### 2. Android

仓库没有提交 Gradle Wrapper。推荐用 Android Studio 打开 `android/`，或使用已验证的本机 Gradle 8.11.1（AGP 8.9.1，JDK 17+）：

```bash
cd android
gradle :lynx-shell:testDebugUnitTest --no-daemon
gradle :app:assembleDebug --no-daemon
```

Sample 显式组合 Shell 与独立能力 Module，Shell Core 不反向依赖 Cap：

```kotlin
dependencies {
    implementation(project(":lynx-shell"))
    implementation(project(":lynx-capacitor"))
}
```

### 3. iOS

```bash
cd ios
pod install
open LynxShell.xcworkspace
```

Sample 显式加入 Shell 与 Cap 核心 Pod；地图和 Debug 等其他依赖见 Podfile：

```ruby
target 'LynxShell' do
  pod 'LynxShellKit', :path => '.'
  pod 'LynxCapacitorKit', :path => '.'
end
```

`LynxShellKit.podspec` 会把 Lynx 4.3、Service、XElement 和 `OtaIOSSDK/Sources` 一起编进同一个 Module。业务方不需要再引入独立 OTA Pod。

### 4. HarmonyOS

用 DevEco Studio 打开 `harmony/`，或执行：

```bash
cd harmony
DEVECO_SDK_HOME=/Applications/DevEco-Studio.app/Contents/sdk \
NODE_HOME=/Applications/DevEco-Studio.app/Contents/tools/node \
/Applications/DevEco-Studio.app/Contents/tools/hvigor/bin/hvigorw \
  assembleHar --mode module -p module=lynx_shell_kit@default --no-daemon

/Applications/DevEco-Studio.app/Contents/tools/hvigor/bin/hvigorw \
  assembleApp --no-daemon
```

Entry Demo 显式组合两个独立 HAR：

```json5
"@lynx/lynx-shell-kit": "file:../lynx_shell_kit",
"@lynx/lynx-capacitor-kit": "file:../lynx_capacitor_kit"
```

不要只安装旧 HAP。涉及 rawfile Bundle 或 Module 更新时，应重新构建完整 App。

## 在业务 App 中安装 Shell

### Android

```kotlin
class App : Application() {
    override fun onCreate() {
        super.onCreate()

        LynxRouter.install(
            this,
            LynxOtaConfig(
                apiBaseUri = URI.create("https://ota.example.com"),
                hostApp = "capp",
                environment = "PROD",
                platform = "android",
                clientToken = secureRuntimeToken,
            ),
        )
    }
}
```

### iOS

```swift
let ota = LynxOtaConfiguration(
    apiBaseURL: URL(string: "https://ota.example.com")!,
    hostApp: "capp",
    environment: "PROD",
    clientToken: secureRuntimeToken
)

try LynxRouter.install(
    to: navigationController,
    otaConfiguration: ota
)
```

### HarmonyOS

```ts
const ota = new LynxOtaConfig('https://ota.example.com')
ota.hostApp = 'capp'
ota.environment = 'PROD'
ota.platform = 'harmony'
ota.clientToken = secureRuntimeToken

LynxRouter.install(this.context, ota)
```

如果业务不需要 OTA，可以不传 OTA 配置，只使用本地或直接 HTTPS Bundle。没有 client token 时，Runtime 保持 embedded-only，不会偷偷请求 OTA。

### 用户与原生版本上下文

三端原生宿主使用 `LynxRouter.registerOtaUserId(userId)` 注册、`clearOtaUserId()` 清除，可在 install 前恢复身份，避免先匿名请求再重复同步。
相同规范化身份不重复同步/重建 Tab；身份变化立即递增 epoch，旧请求、导航 session 和候选回调不能修改新身份 State。
注册不等待网络，返回值不代表下载完成；等待同步使用既有主动刷新入口。

新版 latest 的精确 query 为 `versioncode`、`lynxSdkVersion`、可选 `userId`，匿名省略 userId。
构建码是 `1..9223372036854775807` 的十进制字符串，与版本名称和 `buildNumber` 上报字段独立。

| 平台 | 构建码默认来源 | 实际 Lynx Runtime 来源 |
|---|---|---|
| Android | PackageInfo.longVersionCode / versionCode | Library resolved variant 生成 `BuildConfig.LYNX_RUNTIME_VERSION`；预编译 AAR 被宿主强换 Runtime 后不属于已认证组合 |
| iOS | 纯整数 CFBundleVersion；分段值须显式覆盖 | 可信 LynxResources.bundle / Lynx framework metadata，多个来源必须一致 |
| HarmonyOS | 宿主自身 BundleInfo.versionCode | 实际 HAR 的 `LynxEnv.getLynxVersion()`；请求固定 harmony，不再降级为 Android |

Server 先按用户资格和兼容范围过滤，再比较 releaseSequence：full7 胜 gray6，gray8 仅对有资格用户胜 full7。
policyRevision 控制决定新旧，更高修订可以授权更低序号的回滚。注册及匿名内置下载示例见
[Module 接入](MODULE_INTEGRATION.md)，wire 见 [OTA API 契约](OTA_SERVER_API_CONTRACT.md)。

## Bundle 的两种业务身份

Router 不猜 App ID，也不把 HTTPS URL 自动改造成 OTA Bundle。

| 模式 | 调用输入 | 加载方式 | 进入 OTA Store |
|---|---|---|---|
| Direct Bundle | App 内资源或完整 HTTPS URL | Provider 直接读取 | 否 |
| OTA Bundle | `lynxAppId + bundleName` | Store v3 解析已提交 current | 是 |

Android：

```kotlin
LynxRouter.open(
    context = activity,
    bundle = "assets://bundles/main.lynx.bundle",
    params = mapOf("from" to "native"),
)

LynxRouter.open(
    context = activity,
    lynxAppId = "10000001",
    bundleName = "main.lynx.bundle",
    params = mapOf("from" to "ota"),
)
```

iOS：

```swift
try LynxRouter.open(
    bundle: "main.lynx.bundle",
    params: ["from": "native"]
)

try LynxRouter.open(
    lynxAppId: "10000001",
    bundleName: "main.lynx.bundle",
    params: ["from": "ota"]
)
```

HarmonyOS：

```ts
await LynxRouter.open('assets://bundles/main.lynx.bundle', { from: 'native' })
await LynxRouter.openOta('10000001', 'main.lynx.bundle', { from: 'ota' })
```

完整 HTTPS URL 属于 Direct Bundle，不参与 Manifest、current/previous、页面 30 分钟检查或 OTA 回滚。

## OTA Store v3

### 更新时序

```text
App 启动 / 回到前台
        ↓
全量 latest-bundle-list
        ↓
整批校验 selection/directives，逐 App 先提交 lastDecision
        ↓
完整 Release Manifest（selected App）
        ↓
按 App ID 查询 SHA-256 CAS
        ↓
只下载缺失对象，校验 size 与 SHA
        ↓
原子发布 Object 和 Manifest
        ↓
最后提交 State.current，旧版本成为 previous
```

页面打开时：

- 本地 current 或 embedded baseline 有效，立即创建 LynxView。
- 命中远程 current 后，当前 App ID 按默认 30 分钟间隔做后台检查，不阻塞当前页面。
- 本地缺包、文件损坏或 SHA/size 不匹配时，跳过门控，显示原生 Loading 并定向修复。
- 首屏失败最多回滚一次，不做无限循环。
- Native Tab 普通切换 cache-only，不联网；普通后台检查不重建实例。身份变化和主动刷新完成后按有效 epoch 重读 State，partial failure 不能遮蔽其他 App 已提交的更新或撤销。

### 磁盘结构

```text
<private-app-storage>/lynx-ota-store/apps/<lynxAppId>/
├── state.json
├── embedded.json                  # 逻辑身份，不含 Bundle bytes
├── manifests/<manifestId>.json    # 完整 Manifest
├── objects/<sha前两位>/<sha>.lynx.bundle
└── transactions/<transactionId>/  # .part 与事务日志
```

关键规则：

- CAS 按 App ID 物理隔离，不跨 App ID 共享对象。
- Manifest 是完整快照，不让客户端维护长期 patch 链。
- embedded Bundle 直接读取 APK assets、iOS App Bundle 或 HarmonyOS rawfile，不复制进 Store。
- State 是唯一激活点，页面永远不读取未完成 transaction。
- State v3 的引用保存 selection，State 保存 selectionSchemaVersion 与 lastDecision（audience/context 摘要、revision、action、目标）；不写原始 userId，不创建用户 Bundle 副本目录。
- 新模式下旧 v3 unknown 引用须等 Server 确认；所有 remote 读取都校验身份与 code/SDK 范围。明确 embedded 指令在冷启动后仍阻断旧 remote。
- `current + previous + candidate + active lease + transaction` 组成 GC roots。
- 三端都有可选 candidate/trial 源码；Harmony默认关闭，显式开启后由真实首屏与业务健康双信号确认。

100 个 Bundle 只有一个变化时，V2 Manifest 仍有 100 条，但网络/对象只新增 1，未变对象复制 0 次。
GC 保留有界，不无限保存历史版本；回滚目标旧 050 已被回收时，允许补下缺失 1 个并复用其余 99 个。
基础用例见 [OTA Store v3 测试用例](docs/lynx-ota-store-v3-test-cases.md)，本次选择证据见下方当前报告。

## Native Tab

Module 提供容器能力，不接管业务 TabBar 设计：

| 平台 | Demo 承载 |
|---|---|
| Android | `Fragment + BottomNavigation` |
| iOS | `UITabBarController + UIViewController` |
| HarmonyOS | `ArkUI Tabs + LynxTabContainer` |

共同规则：

- Tab 实例第一次创建时只读已提交 current 或 embedded baseline。
- Home/Settings 普通切换不触发 latest、Manifest 或 Bundle 请求。
- 后台发现新版本时，当前实例继续使用旧 Snapshot。
- 身份变化及主动刷新完成后，宿主在有效 epoch 内 reset Snapshot、递增 generation，从已提交 State 重读；部分失败仍显示已提交决定，但不伪报整批成功。
- 页面和 Snapshot 分别持有 lease，GC 不会删除仍在显示的对象。

## Router 与页面通信

三端统一的是语义，不是平台对象：

```text
Android    Activity Task
iOS        UINavigationController
HarmonyOS  Navigation/NavPathStack
```

公共能力包括：

- `open`、`replace/redirect`、`pop/back`、`popTo`、`closeAll`、`reLaunch`
- `push`、`singleTop`、`clearTop`、`singleTask`
- `activePages`、`getNavigationState`
- `closeWithResult`、`consumeNavigationResult`
- `broadcast`、`sendToPage`、`emitToNative`
- `prepareRoute`、`cancelPreparedRoute`
- `markTransitionReady`、`getTransitionState`
- `deleteOtaBundles`、`deleteAllOtaBundles`、磁盘 Inspector

ReactLynx 页面优先使用 [playground/src/lib/navigation.ts](playground/src/lib/navigation.ts) 的 typed wrapper。原始 NativeModule 以 `code=0` 表示成功，Playground wrapper 会归一化为 `code=1` 并保留 `nativeCode`，不要混用两套判断。

完整协议：

- [Router Contract](ROUTER_CONTRACT_V1.md)
- [高级导航](NAVIGATION_README.md)
- [Bridge Contract](BRIDGE_CONTRACT.md)
- [Scheme 与参数](ROUTING.md)

## 原生转场

Android/iOS 保持一页一个真实 Activity/UIViewController，并由原生协调器统一管理：

- `fade`、`slide`、`slideUp`、`zoom`、`none`
- `wx://upwards`、`wx://zoom`
- `wx://bottom-sheet`、`wx://hero-sheet`
- `wx://cupertino-modal`、`wx://cupertino-modal-inside`
- `wx://modal-navigation`、`wx://modal`
- 最多 8 个共享元素、shuttle、内置 rect tween
- Open Container 的矩形、圆角、颜色、阴影和双内容裁剪
- Android Predictive Back、兼容 edge 手势、iOS interactive pop

显式自定义转场只有一个动画所有者。目标 selector、快照、几何和进度都由原生主线程处理，不让普通 NativeModules 每帧往返 JS。

`heroSheet` 使用透明全屏 Activity/UIViewController，Lynx 页面自己控制底部入场、连续上滑到全屏、顶部导航渐变和下拉关闭。它不是把普通 BottomSheet 拉高。

HarmonyOS 当前使用 Navigation/NavPathStack 与真实 proxy，已有共享元素/OpenContainer、preset和交互取消源码；它的 heroSheet 使用透明全屏原生承载、内部surface由Lynx控制。复杂快照背景与系统曲线仍有平台边界，新增源码尚未运行验收。详见 [TRANSITIONS_README.md](TRANSITIONS_README.md)。

## LynxCapacitor 原生能力 Module

仓库提供三个独立源码目录：

```text
android/lynx-capacitor
ios/LynxCapacitorKit
harmony/lynx_capacitor_kit
```

它们实现自有 `LynxCapacitorModule` transport，不链接上游 Capacitor Runtime。三端统一入口：

```text
getPlatform()
getPluginHeaders()
getCapabilityStatus()
handleCall(payloadJSON, callback)
```

能力目录以 Android 契约为基准，覆盖 40 个域、146 个方法，包括 Device、App、Preferences、Filesystem、Camera、Audio、Geolocation、Haptics、Notifications、StatusBar、SQLite 等。平台没有等价实现时返回结构化 `UNSUPPORTED` 或 `UNAVAILABLE`，不返回假成功。

三端语义字段、方法级状态、错误原因码和 retained event 约束见
[LynxCapacitor 三端语义契约 v1.1](docs/lynx-capacitor-semantics-v1/README.md)；
使用 python3 scripts/verify_lynx_capacitor_semantics.py 可在不构建宿主的情况下校验
40/146 目录和三端协议标记。

当前边界：

- 三端源码、能力目录和诊断 Bundle 已进入仓库。
- 默认三端 Sample 已显式接入能力 Module 的构建图、注册及生命周期；正式宿主仍需同样接线，不能把 Sample 证明扩大为全部能力已验收。
- 默认 Sample 已注册 `LynxCapacitorModule` 并连接权限/生命周期；平台无等价或未配置厂商能力仍返回真实 partial/unsupported。
- `capacitor-module.lynx.bundle` 和 `capacitor-bridge-diagnostic.lynx.bundle` 已放入三端 Sample 资源，可在已接线宿主查询真实状态；不是146方法全部运行验收。

这是一条独立接入工作，不属于 OTA Store v3 或 `LynxShellModule` 的隐式能力。

## XElement 与版本

| 项目 | Android | iOS | HarmonyOS |
|---|---|---|---|
| Lynx | 4.3.0 | 4.3.0 | 4.2.0 |
| PrimJS | 4.3.0 | 4.3.0 | 4.2.1 |
| 完整SDK接入最低系统 | Android 26 | iOS 14 | compatibleSdk 13 |
| XElement | 11/11 Maven 产物 | 11/11 CocoaPods subspec | 10 类平台能力 |

HarmonyOS 的 Markdown、SVG、WebView 按官方 Harmony 接入方式独立注册，其余能力由核心 Registry 提供。完整列表见 [XELEMENT_INTEGRATION.md](XELEMENT_INTEGRATION.md)。

Android 4.1 的官方 `xelement` 聚合 AAR 仍可能传递携带 AnimaX 二进制；升级主分支只保留
现有 XElement 和 Video 的宿主注册，并在聚合结果中过滤 `animax-view`。需要 AnimaX JSON、字体、
图片或视频资源链路时，使用独立的 Android AnimaX 分支。

## 验证

先运行静态门禁：

```bash
python3 scripts/static_check.py
python3 scripts/static_check_android_ios.py --quiet
python3 harmony/scripts/check_harmony_shell.py --quiet
```

再按改动范围运行：

```bash
# Playground
cd playground
pnpm verify                 # 等价于 pnpm exec tsc --noEmit
pnpm build

# OTA Golden Fixture
pnpm ota:v3:fixture
pnpm ota:v3:fixture:verify

# Android
cd ../android
gradle :lynx-shell:testDebugUnitTest --no-daemon
gradle :app:assembleDebug --no-daemon

# iOS OTA
cd ../ios/OtaIOSSDK
swift test --no-parallel

# HarmonyOS HAR
cd ../../harmony
DEVECO_SDK_HOME=/Applications/DevEco-Studio.app/Contents/sdk \
NODE_HOME=/Applications/DevEco-Studio.app/Contents/tools/node \
/Applications/DevEco-Studio.app/Contents/tools/hvigor/bin/hvigorw \
  assembleHar --mode module -p module=lynx_shell_kit@default --no-daemon
```

静态、单测、构建、模拟器和真机是不同证据层。某一层通过不能替代另一层。
本次 user-gray/versioncode 证据快照（2026-09-06）：

- [iOS 当前报告](docs/ios-ota-user-gray-test-report.html)：Core 83 项、最终 UI run 4/4、19 张截图。
- [Android 当前报告](docs/android-ota-user-gray-test-report.html)：87 tests、0 failure/error/skipped＋APK；HTML 已验收，不代表设备测试。
- [HarmonyOS 当前报告](docs/harmony-ota-user-gray-test-report.html)：host-final3 mode=all 为18/18（5项真实HTTP），Core25/25，均0失败/跳过；release HAR/App 构建通过，静态90/0/0。HTML展示验收与自动测试分开记录。
- Server：实际 npm pack Contracts 本地产物联编重跑125/125、0 skipped；只读 backfill preview 核实44 scopes/372条本地记录，不重排已有不可变序号。未发布npm、未连接远程DB、未部署。

用户已取消本次 Android/Harmony 模拟器测试，按代码、自动/真实 HTTP 协议测试、构建和 HTML 验收；真机本轮未验收。逐项证据和未覆盖边界见 [最终验收索引](docs/ota-user-gray-acceptance-matrix.md)，可运行 `node scripts/ota-user-gray/verify-delivery.mjs` 只读复核报告资源和产物哈希。
复现带真实 Server 的门禁时按 [fixture 联调说明](scripts/ota-user-gray/README.md) 配置专用 loopback 环境；未设置真实 Server 环境而出现 skipped，不能沿用报告的零跳过结论。
以下是**历史 Store v3 基础报告**，不是本次灰度功能的设备通过证明：

- [iOS Store v3 报告](docs/ios-ota-store-v3-test-report.html)
- [Android Store v3 报告](docs/android-ota-store-v3-test-report.html)
- [HarmonyOS Store v3 报告](docs/harmony-ota-store-v3-test-report.html)

## 文档入口

### 先读

- [docs/ALOKA_LYNX_QUICKSTART.md](docs/ALOKA_LYNX_QUICKSTART.md)，`com.aloka.lynx` `v1.2.0` 双模式快速上手（全新脚手架 + 嵌入已有工程）。
- [docs/AI_AGENT_INTEGRATION.md](docs/AI_AGENT_INTEGRATION.md)，AI Agent 接入指南（Skills / MCP Server / AI-Ready 脚手架 / `llms.txt` / Prompt 模板）。
- [AGENTS.md](AGENTS.md)，仓库根级 AI Agent 路由规则（外部接入指南 + 仓内子模块门禁）。
- [llms.txt](llms.txt) / [llms-full.txt](llms-full.txt)，面向大模型与 `@Docs` 的标准索引与全量 API 圣经。
- [PROJECT_MAP.md](PROJECT_MAP.md)，代码入口与数据流。
- [ARCHITECTURE.md](ARCHITECTURE.md)，三端分层和平台 owner。
- [MODULE_INTEGRATION.md](MODULE_INTEGRATION.md)，Shell Module 接入步骤。
- [原生 SDK 下载、三端引入与发布流水线](docs/native-github-release.md)。
- [VALIDATION.md](VALIDATION.md)，验证层级和命令。

### 协议

- [ROUTER_CONTRACT_V1.md](ROUTER_CONTRACT_V1.md)
- [BRIDGE_CONTRACT.md](BRIDGE_CONTRACT.md)
- [NAVIGATION_README.md](NAVIGATION_README.md)
- [TRANSITIONS_README.md](TRANSITIONS_README.md)
- [OTA_SERVER_API_CONTRACT.md](OTA_SERVER_API_CONTRACT.md)

### 平台与依赖

- [Android README](android/README.md)
- [iOS README](ios/README.md)
- [HarmonyOS README](harmony/README.md)
- [XElement 集成](XELEMENT_INTEGRATION.md)
- [兼容性](COMPATIBILITY.md)
- [安全边界](SECURITY.md)
- [官方源码映射](SOURCE_MAPPING.md)

### 可视化与测试报告

- [GitHub Pages API 文档](docs/index.html)
- [Bundle 路径说明](docs/lynx-bundle-paths.html)
- [OTA Candidate 指南](docs/lynx-ota-candidate-version-guide.html)
- [OTA Store v3 测试用例](docs/lynx-ota-store-v3-test-cases.md)
- 在线文档：<https://fulisadawang.github.io/lynx-navigation-to-ota/>

## 当前边界

- OTA 本地 Fixture 和 TEST 环境通过，不等于生产 CDN/TLS、签名发布包和所有物理设备已经认证。
- HarmonyOS Store v3、候选与共享元素/OpenContainer已完成源码实施；新增源码仍需构建、运行及视觉验收，不能沿用旧报告当作新结果。
- Demo 以新 Store v3 schema 为主，不负责线上 Store v2 沙盒的自动迁移。
- LynxCapacitor 已接入三端默认 Sample；Bundle 按钮存在仍不代表对应硬件/厂商能力或全部146方法已经验收。
- `worklet:onframe` 当前映射为原生声明式曲线，不执行任意 Skyline Worklet closure。
- 构建产物、本机 OTA token、OSS 凭证、签名配置和生成 Fixture 二进制不进入仓库。

要接入业务 App，先读 [MODULE_INTEGRATION.md](MODULE_INTEGRATION.md)。要改 OTA，先跑 Store v3 测试用例。要接入 LynxCapacitor，先完成三端构建图、Module 注册、权限和生命周期接线，再谈页面验收。
