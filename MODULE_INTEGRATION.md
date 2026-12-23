# LynxShell Android / iOS / HarmonyOS Module 接入

## 目标

三端采用“可复用 Module + Sample App”结构，统一按 `com.aloka.lynx` `v1.2.0` 交付 AAR（含 Gradle BOM）/ 模块化 Pod + SwiftPM / HAR：

```text
业务 App（5~10 行 LynxHost.prepare / activate）
  -> com.aloka.lynx.LynxHost（双端统一门面 + SPI 自动插件发现）
  -> Runtime / Container / Router / Transition / NativeModules
  -> Lynx 4.3 + Service + XElement（HarmonyOS 为 Lynx 4.2）
```

> 新工程一键起项目与 5~10 行嵌入已有工程示例请优先阅读 **[Aloka Lynx 快速上手指南](docs/ALOKA_LYNX_QUICKSTART.md)**。

Module 内保留当前全部手写 `NativeModules.LynxShellModule`、高级导航、页面级原生转场、
资源 Provider 和 XElement。Sample 只演示初始化、绑定宿主导航器、打开 Bundle 以及
“回业务主页”接线。不使用 `sparkling-method`、`spkPipe`、autolink 或 codegen。

## App 语言与窗口环境

三端 Module 都提供 `setLocale` / `getLocale`。支持 `zh-CN`、`en-US`，App 覆盖优先于系统，
清除覆盖后恢复系统；状态带单调 `revision`。宿主负责把完整状态更新到所有存活页面（包括
隐藏 Native Tab），随后发送 `lynxShellLocaleChanged`。资源内容不放在 Module 中，由每个
Bundle 自己加载；Playground 的接入边界见 [`playground/src/locales/README.md`](playground/src/locales/README.md)。

窗口环境在页面创建和原生布局回调后同步 Lynx 4.1 的 screen metrics、viewport 与完整
GlobalProps；Android 另发送 `lynxShellLayoutChanged`。当前 Playground 使用默认 reactive
GlobalProps 模式，双端 SDK 更新会驱动页面重新渲染，不需要再新增布局订阅。`screen` 是 Window/Scene 尺寸，`viewport`
是具体 LynxView 可用区域；布局更新采用合帧、去重和 revision，不重建页面、不触发 OTA
resolve。没有官方折叠数据的平台只报告 capability，不推导双栏；HarmonyOS 共享元素转场
暂不在本批次接入。

Android/iOS 的 `safeAreaInsets` 与 `__lynxShellLayout.safeAreaInsets` 都表示当前 Lynx
容器仍需避让的 `{top, right, bottom, left}`。Android 内部先以 px 测量，再除 density；
iOS 使用 points。页面直接把结果写入 Lynx 的 `px` 样式，不再次换算像素比。
Android 安全绘制区域包含 systemBars 和 displayCutout，原生已经让出的 Toolbar、Tab
或键盘空间会从剩余边距中消耗；测量采用稳定布局坐标，不跟随转场的 translation/scale。
IME 继续由现有键盘策略处理，不混入 safeAreaInsets。

本次页面按 Lynx 自绘导航接入：背景绘制到边缘，标题、按钮和底栏内容按安全边距避让。
Android fullscreen 保持系统底部导航栏可见；iOS 宿主接管返回手势不再强制显示原生导航栏。
原生页面栈、返回机制和系统手势条继续沿用现有实现。每个边距只由一个内容层消费；
原生底栏已占据的区域不重复 padding，自绘底栏消费 bottom 时滚动内容不再增加同一边距。

## Android

### 目录与依赖

```text
android/
├── lynx-bom/         Gradle java-platform BOM（com.aloka.lynx:lynx-bom:1.2.0）
├── lynx-shell/       Android Library，产物为 AAR（含 com.aloka.lynx.LynxHost 门面与 SPI）
│   ├── build.gradle.kts
│   ├── consumer-rules.pro
│   └── src/main/
├── lynx-map/         可选地图扩展 AAR（通过 ServiceLoader 自动注册 LynxMapPlugin，不强绑 Shell）
├── lynx-capacitor/   独立原生能力 AAR（通过 ServiceLoader 自动注册 LynxCapacitorPlugin）
├── lynx-debug-tool/  仅 Debug 变体 AAR（含第 5 个 Doctor 体检 Tab）
└── app/              可运行 Sample，基于 LynxHost 零胶水接入
```

同一个 Gradle 工程直接引用：

```kotlin
dependencies {
    implementation(project(":lynx-shell"))
    implementation(project(":lynx-capacitor"))
    implementation(project(":lynx-map")) // 可选
    debugImplementation(project(":lynx-debug-tool"))
}
```

跨仓库接入采用版本化 Maven BOM + 按需模块；完整发布流水线（含 `AlokaCustomMaven` 免 PAT 源、iOS Specs/XCFramework 与 Harmony HAR）见
[三端原生 SDK 发布说明](docs/native-github-release.md)。本地联调可将仓库中的模块发布到本地 Staging Maven：

```bash
gradle --no-daemon -p android publishNativeAndroidToStaging
```

正式发布坐标（`com.aloka.lynx` `v1.2.0`）：

```kotlin
dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")
    // 可选：仅需地图的渠道引入，Google Play 渠道可完全不引
    implementation("com.aloka.lynx:lynx-map-android")
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
```

远程 Bundle 不配置 Host 白名单；Android/iOS/HarmonyOS 统一按 HTTPS、响应码、重定向协议和 20 MB 体积上限校验。

### Application 初始化（推荐 `com.aloka.lynx.LynxHost` 两阶段合规门面）

```kotlin
import android.app.Application
import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxPrivacyConsent

class MyApplication : Application() {
    override fun onCreate() {
        super.onCreate()

        // 阶段 0（隐私弹窗同意前）：纯内存记录配置，严格 0 I/O / 0 网络 / 0 ANDROID_ID / 0 AMap / 0 全局 CookieHandler
        LynxHost.prepare(this) {
            autoDiscoverPlugins = true
            lazyRuntimeInit = true
            installGlobalCookieHandler = false
            // ota(...) / amap(...) / appHome { ... } / okHttpClientFactory { ... }
        }

        // 阶段 1（隐私同意后调用；自动发现并安装 LynxMapPlugin / LynxCapacitorPlugin 及生命周期与 Fresco 16MB 治理）
        LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true))
    }
}
```

若宿主需要底层细粒度接入，原有 `LynxRouter.install` / `LynxShell.installAppHomeHandler` / `LynxShell.onTrimMemory` 入口继续作为兼容层保留（`com.aloka.lynx` 包内提供对应 `typealias`）。`LynxShellActivity` 在 Library Manifest 中默认 `android:exported="false"`，外部 DeepLink 应经宿主自有路由校验后转调 `LynxHost.open(...)` 或 `LynxRouter.open(...)`。

如果一个 Lynx session 中间会插入业务原生 Activity，再按业务 Router 注入
`SessionExitHandler`；纯连续 Lynx Activity 栈不需要。

### Lynx 4.1 主题同步

宿主的有效浅色/深色主题同时驱动 Lynx 4.1 的 `prefers-color-scheme` 和页面已有的
`globalProps.theme`。普通 Activity 重建时，容器会在创建 `LynxView` 时读取当前配置；宿主
声明不重建配置变化时，Activity/Native Tab 会在 UI 线程更新存活 View。主题同步不重载 Bundle、
不触发 OTA，也不新增主题 NativeModule；页面已有的显式 Light/Dark/Auto 选择复用现成的
`broadcast`/`GlobalEventEmitter`，让多个存活 LynxView 保持同一偏好。业务页面仍需要使用
`theme`、CSS 变量或 CSS 条件声明自己的颜色。

HarmonyOS 宿主需要把已经解析好的两态主题显式传给 HAR；系统 `ColorMode` 的数值不能直接
透传给 Lynx：

```ts
LynxRouter.install(this.context, ota)
LynxRouter.setTheme('Light')

onConfigurationUpdate(newConfig: Configuration): void {
    if (newConfig.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK) {
        LynxRouter.setTheme('Dark')
    } else if (newConfig.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT) {
        LynxRouter.setTheme('Light')
    }
}
```

`NOT_SET` 不作为 Lynx 枚举传入；首次缺失保持 HAR 的 Light 默认，已有页面保持上次有效
主题。多 Window 或业务自定义 override 由宿主自行解析后再次调用 `setTheme`。

### 原生打开 Lynx

最简字符串入口与页面侧 NativeModules 共用路由协议：

```kotlin
val result = LynxRouter.open(
    context = activity,
    bundle = "assets://bundles/main.lynx.bundle",
    params = mapOf("from" to "home"),
    options = mapOf("fullscreen" to true, "showToolbar" to false),
)
```

也可以显式构造 `LynxPageRequest`：

```kotlin
LynxShell.open(
    activity,
    LynxPageRequest(
        bundleUrl = "https://cdn.example.com/product.lynx.bundle",
        routeKey = "product-10001",
        fullscreen = true,
        showToolbar = false,
    ),
)
```

Activity-first 的 `open` 不要求预注册 routeId；Bundle 名称或 HTTPS 地址本身就是资源定位。
`LynxRouter.openScheme(activity, "hybrid://lynxview_page?bundle=pay.lynx.bundle")` 与
直接传 Bundle 共用同一套解析和参数协议。

### Activity-first OTA

OTA 页面只传逻辑身份，不传本地绝对路径，也不需要维护 route registry：

```kotlin
LynxRouter.open(
    context = activity,
    lynxAppId = "10000001",
    bundleName = "pay.lynx.bundle",
    params = mapOf("orderNo" to "A1001"),
)
```

`LynxShellActivity` 在本地没有可用 Bundle 时才显示原生 Loading，等待
`ActivityBundleRuntime.prepare(appId, bundleName)` 完成下载、校验和激活；如果本地有合法旧
版本，会先打开旧版本，再由适配器在后台刷新当前 appId。内置 OTA 默认按 appId 做 30 分钟
页面刷新门控；缺包或 SHA 错误时会绕过门控立即修复。适配器可以覆盖生命周期钩子：

```kotlin
class MyActivityBundleRuntime(...) : ActivityBundleRuntime {
    override fun onApplicationStarted() {
        backgroundExecutor.execute { otaSdk.syncLatestBundleLists() } // 全量 appId
    }

    override fun onApplicationForeground() {
        backgroundExecutor.execute { otaSdk.syncLatestBundleLists() } // 全量 appId
    }
}

// Application 从后台回到前台时调用一次
LynxRouter.onApplicationForeground()
```

页面缺包时，适配器内部应调用 `syncLatestBundleList(appId)`，只同步当前页面所属
appId；不能再次触发宿主全量同步。首屏失败时按 appId 回滚一次后重试。
当前统一工程的 Android Router AAR 已内置 OTA SDK 和默认 `LynxOtaRuntime`，业务只需要
配置 `LynxOtaConfig`。`ActivityBundleRuntime` 仍然作为可选扩展口保留，适合已有 OTA
实现或需要替换网络层的宿主；不是三方接入的必选步骤。实现位置是本仓库的
`android/lynx-shell`。

Sample 的 Bundle 放在 `android/app/src/main/assets/bundles`。Library 不携带业务 Bundle；
接入方应把自己的普通 Bundle 放进最终 App assets；OTA Bundle 由 OTA SDK 存入 App 私有
目录，不放进 `assets/ota`。

Android 诊断页或 Lynx 页面需要主动释放 OTA 磁盘空间时，可直接调用：

```kotlin
LynxRouter.deleteOtaBundles("10000001") { success, message -> /* 指定 appId */ }
LynxRouter.deleteAllOtaBundles { success, message -> /* 全部 appId */ }
```

Lynx 页面侧对应 `NativeModules.LynxShellModule.deleteOtaBundles` /
`deleteAllOtaBundles`。两者永久清除远程引用，不生成隐藏备份目录；活体 lease 保护的对象延后回收，
选择模式保留必要 State/lastDecision，`embedded` 描述和 APK assets 保留，回调必须检查 `code === 0`。

### Android 原生内存诊断

需要排查当前进程内 Lynx 内存时，宿主可以低频调用 4.1 的聚合查询；回调会回到主线程，
结果不包含实例 URL/pageId，也不会发送到 OTA：

```kotlin
LynxRouter.queryMemoryUsage { snapshot ->
    log("${snapshot.collectionStatus}: ${snapshot.totalBytes} bytes")
}
```

`collectionStatus` 为 `completed` 或 `timeout`；超时时 `completedInstanceCount` 可能小于
`expectedInstanceCount`，不能把部分结果包装成完整成功。该接口是基座的原生诊断入口，不是
`LynxShellModule` 页面 Bridge。

## iOS

### 目录与模块化 Pod / SwiftPM 引用

```text
Package.swift                  根目录 SwiftPM 清单（AlokaLynx，iOS 14+）
ios/
├── LynxShellKit/              Shell Runtime、LynxHost 门面、Router、Container、Bridge、转场
├── LynxShellKit.podspec       v1.2.0：Core（默认）/ WebGL（ANGLE）/ Map Subspec 拆分
├── LynxCapacitorKit.podspec   v1.2.0：Core（默认）+ 权限隔离 Subspecs + All
├── LynxMapKit/                地图 Element、AMap Provider、Search、Location（v1.2.0）
├── LynxShellDebugKit.podspec  v1.2.0：仅 Debug 使用（含 Doctor Tab）
└── LynxShellSample/           可运行 App，基于 LynxHost 极简接入
```

`LynxShellKit` 默认仅引入 **`Core`**（无 20MB ANGLE、无高德，支持 Apple Silicon 模拟器秒编）；需要 WebGL2 或地图时按需勾选 `subspecs`：

```ruby
target 'MyApp' do
  use_frameworks! :linkage => :static
  pod 'LynxShellKit', '1.2.0', :subspecs => ['Core', 'Map']      # 按需加 'WebGL'
  pod 'LynxCapacitorKit', '1.2.0', :subspecs => ['Core', 'Media'] # 按实际权限勾选，或 'All'
  pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']
end
```

本地源码联调同样可使用 `:path => '../lynx-navigation-to-ota/ios'` 并搭配相同 `:subspecs`；如需预编译二进制分发，运行 `python3 scripts/build_ios_xcframeworks.py` 生成 `*.xcframework.zip` 与 SwiftPM `checksum` 清单。

`LynxShellKit/WebGL` 包含 `Frameworks/libEGL.xcframework`、`libGLESv2.xcframework` 与 `Frameworks/ANGLE/**` `preserve_paths`；`LynxMapKit` 放宽兼容 `AMap3DMap >= 10.1.0, < 12.0`、`AMapLocation >= 2.10.0, < 3.0`、`AMapSearch >= 9.3.1, < 10.0` 与 `SDWebImage ~> 5.15`。由于 XElement AutoRegistry 位于 Objective-C 静态 Framework，最终 App Target 仍需：

```text
OTHER_LDFLAGS = $(inherited) -ObjC
```

### App 与导航器初始化（推荐 `LynxHost` 两阶段门面）

```swift
import LynxShellKit

final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        // 阶段 0（隐私同意前）：纯内存配置，0 LynxEnv / 0 AMap Key / 0 OTA 联网
        LynxHost.prepare { config in
            config.navigationControllerProvider = { activeNavigationController }
        }
        // 阶段 1（隐私同意后激活，自动发现并装配 LynxCapacitorKit、默认 SystemUIAdapter 与 Debug 工具）
        LynxHost.activate(consent: .all)
        return true
    }
}
```

OC 工程可通过 `@objc(AlokaLynxHost)` 调用相同门面；若需底层细粒度接线，原有 `LynxShell.bootstrap()` 与 `LynxRouter.install(to:otaConfiguration:)` 继续兼容保留。

在业务 Scene/Coordinator 创建真实导航器后绑定：

```swift
let navigationController = mainTabNavigationController
// iOS Native Page Stack = UINavigationController + LynxContainerViewController。
LynxRouter.install(to: navigationController)

LynxShell.installAppHomeHandler { navigationController, options in
    tabBarController.selectedIndex = 0
    navigationController.popToRootViewController(animated: false)
    return true
}
```

如果业务使用 OTA，初始化时一次性把配置传给 Router；令牌由业务安全配置提供：

```swift
let ota = LynxOtaConfiguration(
    apiBaseURL: URL(string: "https://ota.example.com")!,
    hostApp: "capp",
    defaultLynxAppId: "10000001",
    environment: "PROD",
    clientToken: secureRuntimeToken
)
try LynxRouter.install(to: navigationController, otaConfiguration: ota)

// App 启动和每次回前台都可调用；重叠同步会由 Runtime 合并。
LynxRouter.onApplicationForeground()
```

### 原生打开 Lynx

```swift
let result = try LynxRouter.open(
    bundle: "main.lynx.bundle",
    params: ["from": "home"],
    options: [
        "title": "首页",
        "fullscreen": true,
        "showNavigationBar": false,
    ]
)

// HTTPS Bundle 和 Sparkling 兼容 Scheme 使用同一个入口。
_ = try LynxRouter.openScheme(
    "hybrid://lynxview_page?bundle=pay.lynx.bundle&title=支付",
    params: ["orderId": "10001"]
)

_ = LynxRouter.pop()
_ = LynxRouter.popTo("main.lynx.bundle")
_ = LynxRouter.closeAll()
_ = try LynxRouter.reLaunch(
    bundle: "login.lynx.bundle",
    params: ["from": "expired-session"]
)

// OTA 页面只传 appId + bundleName + params。
_ = try LynxRouter.open(
    lynxAppId: "10000001",
    bundleName: "pay.lynx.bundle",
    params: ["orderId": "10001"],
    options: ["title": "支付"]
)

try await LynxRouter.deleteOtaBundles(lynxAppId: "10000001")
try await LynxRouter.deleteAllOtaBundles()

LynxRouter.queryMemoryUsage { snapshot in
    print("\(snapshot.collectionStatus): \(snapshot.totalBytes) bytes")
}
```

OTA 命中合法 `current` 时立即打开，并按 appId 做 30 分钟后台检查；缺包或校验失败会显示
原生 Loading，等待定向下载、size/SHA 校验、staging 和原子激活。首屏失败最多回滚一次。
直接 `https://...lynx.bundle` 仍然绕过 OTA，不写入 OTA Store。

iOS 的主题会从每个容器自身 `traitCollection` 解析，并在外观变化时更新存活的
`LynxView`；宿主不需要增加主题 NativeModule。内存查询同样是原生低频诊断入口，回调会
回到主线程，保留 `completed/timeout` 和实例计数，不暴露实例明细。

调试表单也可使用便捷入口：

```swift
try LynxShell.open(
    bundleURL: "https://cdn.example.com/product.lynx.bundle",
    title: "商品详情",
    initialDataJSON: #"{"id":"10001"}"#,
    globalPropsJSON: "{}",
    fullscreen: true
)
```

Sample Bundle 位于 `ios/LynxShellSample/Resources/Bundles`。Provider 从最终
`Bundle.main` 读取，所以业务工程应把自己的 `.lynx.bundle` 作为 folder reference
加入 App Target，而不是塞进 `LynxShellKit`。

## OTA 用户注册、版本来源与本地选择

用户只由原生登录系统注册，不新增用户注册 Bridge。install 前注册值（包括显式匿名）优先于配置中的 userId：

```kotlin
// Android：在原生主线程，登录态恢复后、install 前或运行期间调用。
LynxRouter.registerOtaUserId(restoredUserId)
LynxRouter.clearOtaUserId() // 退出时调用，不要在同一次登录初始化中同时调用二者
```

```swift
// iOS：MainActor。Router 校验失败返回 false，不改变当前身份。
LynxRouter.registerOtaUserId(restoredUserId)
LynxRouter.clearOtaUserId() // 等价于注册 nil
```

```ts
// HarmonyOS：UI 线程。
LynxRouter.registerOtaUserId(restoredUserId)
LynxRouter.clearOtaUserId() // 等价于注册 undefined
```

这些示例分别表示登录/退出事件，不是要求紧接着执行。重复注册相同规范化身份不重建 Tab、不重复同步。
Android/Harmony Router boolean 表示是否变化；iOS Router boolean 表示参数是否被接受，不能统一当作 changed，更不能当作网络完成结果。
需要等待身份变更触发的同步时复用现有主动刷新入口，同 epoch 在途全量任务会合并。userId raw 输入先拒绝控制字符，再 trim，最多 256 UTF-8 字节；不写原始账号到 State/日志。

所有新版 latest 全量/定向/repair/主动刷新都发送 `versioncode`、`lynxSdkVersion`，有用户才发送 userId。
`versionCode` 配置可显式覆盖合法原生构建码，但不从版本名称、去掉小数点或固定 BUILD_NUMBER 推导。

| 平台 | 默认构建码 | Lynx SDK 版本及边界 |
|---|---|---|
| Android | PackageInfo.longVersionCode（旧 API 用 versionCode） | Library 当前 resolved variant 生成 `BuildConfig.LYNX_RUNTIME_VERSION`；不是误报的 JNI getter。宿主强换预编译 AAR 的 Runtime 未认证，必须重建/验证组合 |
| iOS | 整数 CFBundleVersion；如 1.2.3 必须显式提供正整数 versionCode | 可信 `org.cocoapods.LynxResources` / `org.cocoapods.Lynx` metadata；多源或显式值不一致则配置失败 |
| HarmonyOS | 自身 BundleInfo.versionCode | 实际 `@lynx/lynx` HAR 的 `LynxEnv.getLynxVersion()`；显式 SDK 值也须与实际值一致；platform 固定 harmony |

构建码是十进制字符串 `1..9223372036854775807`，SDK 是 1–3 段稳定数字版本，二者与 appVersion/versionName/buildNumber 独立。
非法配置不能发送伪造的 0 或悄悄省略新参数；Shell 保留独立 embedded 加载能力并报告 OTA 配置错误。
Android/iOS Core 的 `versionCode=null/nil` 只为旧低层调用保留，不是新版 Router 的默认接线方式。

Server 在用户资格及范围过滤后比较 releaseSequence，因此 full7 胜 gray6；较高 policyRevision 可回滚到较低 releaseSequence。
State v3 的 current/previous/candidate ref 保存 selection，lastDecision 保存 audience/context 摘要、revision/action/target；CAS 只按 App ID/SHA 保存一份 bytes。
旧 v3 unknown 引用须重新确认；所有新入口重检用户及 native/SDK 范围，旧用户 gray 不能作为 previous 回退。
Harmony 没有 candidate/trial。Android/iOS 首屏回调携带捕获的 releaseId/epoch，旧回调不能确认或清除新 candidate。

Native Tab 普通切换 cache-only；普通后台更新保持实例。身份变化或主动刷新完成后，在有效 epoch 下 reset Snapshot、更新 generation 并重读已提交 State。
即使整批 partial failure，其他 App 已完成的更新或 embedded 指令也必须可见；只给成功 App 更新刷新门控，不把 partialResult 视作全量成功。
full/gray metadata 或用户变更不复制 CAS。100→1 只下载缺失 1、复制 0；有界 GC 后旧回滚对象不在磁盘时允许补下载，不能无限保留历史。

### 三端匿名内置 baseline 下载

三端共用 `android/app/scripts/sync_ota_bundles_to_assets.mjs`。从仓库根运行，事先由安全环境提供
`LYNX_OTA_CLIENT_TOKEN`；下面的构建码是示例，必须替换为本次目标原生包的实际值：

```bash
node android/app/scripts/sync_ota_bundles_to_assets.mjs \
  --base-url https://ota.example.com --env TEST --host-app capp \
  --target android --platform android --versioncode 120 --lynx-sdk-version 4.3.0

node android/app/scripts/sync_ota_bundles_to_assets.mjs \
  --base-url https://ota.example.com --env TEST --host-app capp \
  --target ios --platform ios --versioncode 800 --lynx-sdk-version 4.3.0

node android/app/scripts/sync_ota_bundles_to_assets.mjs \
  --base-url https://ota.example.com --env TEST --host-app capp \
  --target harmony --platform harmony --versioncode 25 --lynx-sdk-version 4.2.0
```

`--versioncode` 与 `--lynx-sdk-version` 必填，SDK 值也必须对应实际打包依赖。`--platform` 默认等于 target，显式提供也必须一致。
脚本始终匿名，不接收 userId，只接受兼容 full 完整快照；gray/directive/校验失败不覆盖既有内置目录。
可加 `--dry-run` 下载校验但不替换资源，或用 `--output-dir` 指向专用测试目录。普通 `sync_bundle.sh` 只复制本地 dist，不能用来代替上述 Server 选择校验。

## 三端默认承载与页面侧协议

三端均采用 Native Page Stack：

```text
Android  -> Activity-first（LynxShellActivity）
iOS     -> UINavigationController + UIViewController
Harmony -> ArkUI Router + LynxContainer Page（NavPathStack 可替换适配层）
```

页面侧仍只依赖 `NativeModules.LynxShellModule` 的 `open/redirect/close/back/popTo/closeAll`
等语义，不读取 Activity、UIViewController 或 ArkUI 的实现细节。中性身份字段、生命周期
事件和双向消息见 [ROUTER_CONTRACT_V1.md](ROUTER_CONTRACT_V1.md)。

## 页面侧 NativeModules 不变

Module 化只改变原生代码的打包与宿主入口，不改变 Lynx 页面协议：

```ts
const module = NativeModules.LynxShellModule

module.open('product-detail.lynx.bundle', JSON.stringify({
  routeKey: 'product-10001',
  transition: { preset: 'slideFromRight' },
}), callback)

module.close(callback)
module.closeAll(callback)
module.reLaunch(JSON.stringify({ path: 'main.lynx.bundle' }), callback)

module.broadcast('orderUpdated', { orderId: '10001' }, callback)
module.sendToPage(pageId, 'refresh', {}, callback)
module.emitToNative('log', { action: 'pay' }, callback)
```

完整方法、错误码、路由栈语义见 [BRIDGE_CONTRACT.md](BRIDGE_CONTRACT.md) 和
[NAVIGATION_README.md](NAVIGATION_README.md)；转场参数见
[TRANSITIONS_README.md](TRANSITIONS_README.md)。

## Module 边界

- Module 负责：Lynx Runtime、Service、XElement、Container、NativeModules、资源加载、
  路由状态机、页面转场、媒体桥和 consumer keep rules。
- `LynxMapKit` 负责：`lynx-map` Native Element、AMap Provider、Search、Location、地图生命周期
  和地图隐私配置。Shell 仅通过 `LynxMapModuleRuntime` 注册地图 UI/Module，不直接依赖地图实现。
- 业务 App 负责：Application/Scene 生命周期入口、真实首页/TabBar Router、Bundle
  资源、Release 域名、权限文案、签名和发布配置。
- Android `Application` 与 iOS `AppDelegate/SceneDelegate` 不进入 Module，避免 SDK
  抢占业务宿主生命周期。
- 当前 Module 仍是一页一个 Activity / UIViewController；Module 化没有改成单
  Activity/单 VC，也没有改变已有转场动画所有权。

## HarmonyOS HAR Module

HarmonyOS 现已补齐与 Android AAR / iOS Pod 对应的可复用 Module：

```text
harmony/
├── lynx_shell_kit/                 HAR Module：Runtime / Container / Provider / Bridge
└── lynx_shell/                     Entry Demo：Ability、首页、Bundle rawfile、@Entry 包装
```

`lynx_shell/oh-package.json5` 现在只显式依赖 `@lynx/lynx-shell-kit`，Demo 的页面入口、路由
和 Runtime 初始化均从该包导入；Lynx、Service、XElement 和 OTA 不需要在 Entry 中重复声明。
HAR 构建命令：

```bash
cd harmony
DEVECO_SDK_HOME=/Applications/DevEco-Studio.app/Contents/sdk \
  /Applications/DevEco-Studio.app/Contents/tools/hvigor/bin/hvigorw \
  assembleHar --mode module -p module=lynx_shell_kit@default --no-daemon
```

产物为 `harmony/lynx_shell_kit/build/default/outputs/default/lynx_shell_kit.har`。
Demo 使用根工程 `assembleApp` 打包，避免只安装旧的单 HAP 导致 rawfile Bundle 缺失。

Playground `dist/` 的 16 个 `.lynx.bundle` 与 `static/` 已全量同步到
`harmony/lynx_shell/src/main/resources/rawfile/bundles`。Lynx 页面默认不显示原生标题栏，
页面标题、返回和导航由 Bundle 自己绘制。

## 本次验证

2026-09-06 user-gray/versioncode：

- [iOS 当前报告](docs/ios-ota-user-gray-test-report.html)：83 Core、最终 4/4 UI、19 图，Pod/宿主链已有当前证据。
- [Android 当前报告](docs/android-ota-user-gray-test-report.html)：87 tests，0 failure/error/skipped，APK 构建及 HTML 验收通过。
- [Harmony 当前报告](docs/harmony-ota-user-gray-test-report.html)：host-final3 mode=all 18/18（5真实HTTP）＋Core25/25，0失败/跳过；release HAR 3.981s、App 6.565s 构建成功，静态90/0/0。HTML展示验收独立于这些门禁。
- Server：实际 npm pack Contracts 本地产物联编125/125、0 skipped；只读 backfill preview 44 scopes/372 local rows。没有npm发布、远程DB操作或部署。

本次 Android/Harmony 设备测试已由用户取消，只采用自动/协议测试、构建与 HTML 层级，不写成设备通过。
此前 Module 化阶段的 16 项 Swift、OnePlus/旧 HDC、172 项静态等记录属于历史，不再代表当前结果。
历史基础证据另见 [iOS v3](docs/ios-ota-store-v3-test-report.html)、[Android v3](docs/android-ota-store-v3-test-report.html)、[Harmony v3](docs/harmony-ota-store-v3-test-report.html)。
