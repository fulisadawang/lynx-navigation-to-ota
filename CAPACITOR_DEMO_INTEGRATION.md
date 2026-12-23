# LynxCapacitorModule 三端接入与装配（`com.aloka.lynx` `v1.2.0`）

Android、iOS、HarmonyOS 继续保持独立的 `LynxCapacitorModule` AAR / Pod / HAR，Shell 核心不强耦合具体能力实现。页面推荐使用 **`@aloka/lynx-bridge`** 与 **`@aloka/lynx-capabilities`**（`^1.2.0`，兼容旧 `@cclx/lynx-native-bridge/capacitor` 协议）；四个 transport 和 40 域 / 146 方法目录保持不变。

> 在 `v1.2.0` 中，Android 与 iOS 已升级为 **`LynxHost.prepare/activate` 自动插件发现**，不再需要宿主手写上百行 `DemoHost` 胶水代码；详见 [Aloka Lynx 快速上手指南](docs/ALOKA_LYNX_QUICKSTART.md)。

## Android（`com.aloka.lynx:lynx-capacitor-android:1.2.0`）

- 推荐通过 `implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))` 与 `implementation("com.aloka.lynx:lynx-capacitor-android")` 引入（统一 `compileSdk 36`、`minSdk 26`、Java/Kotlin `17`）。
- **零胶水自动发现**：`lynx-capacitor` 通过 `META-INF/services/com.aloka.lynx.LynxPlugin` 暴露 `LynxCapacitorPlugin`。宿主只需调用 `LynxHost.prepare` / `LynxHost.activate`，即可自动完成 `LynxCapacitorRuntime.install`、`LynxCapacitorModule` 与全部 `AngularLynx*` 注册、默认 `SystemUIAdapter`、`LynxNativeMediaHost` 挂载及 `destroyForContext` 清理。
- **合规隔离**：Library Manifest 仅保留核心透明桥接组件，FileProvider authority 改为 `${applicationId}.aloka.lynx.fileprovider`、本地通知 Action 改为 `${applicationId}.aloka.lynx.LOCAL_NOTIFICATION`，非核心危险权限（通讯录/日历/蓝牙/NFC/活动识别/BOOT_COMPLETED 等）已迁出 Library Manifest，由业务宿主按实际需求声明。
- Shell Page 与 Tab 在实际显示时转发当前 LynxView，恢复对应 Activity 与 Module 事件出口；请求使用调用 Module 的 Context，不借用后来打开的页面。Tab 的 Motion listener 按事件出口隔离。
- 公开 `LynxCapacitorHostProvider` 仍可由宿主覆盖以自定义 System UI 策略；未覆盖时使用 `LynxCapacitorPlugin` 内置默认实现。旧五媒体方法继续通过 `LynxNativeMediaHost` 中性 SPI 转交共享媒体 Runtime，确保两条释放出口均幂等进入 `destroyForContext`。

## iOS（`LynxCapacitorKit` `1.2.0` 模块化 Subspecs）

- `LynxCapacitorKit.podspec`（`'1.2.0'`）拆分为防 App Store `ITMS-90683` 拒审的权限隔离 Subspec，默认仅安装 **`Core`**（不链接任何敏感权限框架）：
  - `Core`（核心系统/存储/剪贴板/震动/网络/分享/深链等，零敏感权限框架）
  - 按需权限 Subspec：`Media`、`Location`、`Biometrics`、`Bluetooth`、`NFC`、`ContactsCalendar`、`Accounts`、`Tracking`
  - `All`（包含全部 Subspec，供 Sample 或全能力宿主使用）
- 配套补齐 `ios/LynxCapacitorKit/Resources/PrivacyInfo.xcprivacy`，并可使用 `npx @aloka/lynx-doctor --dir . --strict` 自动核对已选 Subspec 与 `Info.plist` `NS*UsageDescription` 是否一一匹配。
- **零胶水自动装配**：`AlokaLynxCapacitorPlugin` 由 `LynxHost.activate(consent:)` 通过运行时反射自动发现并挂载，统一接管 `LynxCapacitorModule` 与已编译 `AngularLynx*` 注册、默认 `SystemUIAdapter`、`handleLegacyMedia`、URL/APNs 转发及 `destroy(for:)`，不再需要手工维护 `LynxCapacitorSampleHost` 注册循环。
- 宿主在 `AppDelegate` / `SceneDelegate` 只需一行透传 `LynxHost.handleOpenURL(_:)`、`LynxHost.handleDeviceToken(_:)` 与 `LynxHost.handleRemoteNotification(_:)`。

## HarmonyOS

- 根 build profile 添加能力 HAR，Entry 显式依赖能力包；Shell HAR 不直接依赖它。
- Ability 在创建页面前注入 `UIAbilityContext` 并安装注册表，普通 Page 和 Native Tab 均应用。
  Context 真正移除/替换时调用 `destroyForContext`，页面被覆盖但保留时不提前销毁。
- 初始/后续 Want URL、App 前后台与 Ability 销毁使用既有模块入口；Page 返回监听仅交给当前
  Context，后台页面不会消费当前页返回。
- Entry 声明源码实际使用的相机、麦克风、粗定位、联系人、日历、震动、提醒和网络权限，
  权限用途资源随 Sample 提供。厂商 push/后台任务等外部能力未自动配置。

## 验证与发布边界

上一轮的 `verification.host=configured_not_run` 仅表示源码已装配。本轮 iOS 已执行 Core、
Host、UI 和资源检查；Android 已完成本地 Debug/Release 构建、JVM、API 26/36 宿主回归，
iOS Host/UI 按测试方法合并最新结果为 67 PASS、1 SKIP；Android API26/API36 各
23 个有效宿主测试方法 PASS，历史批次与补跑分别列于报告。
两端不能互相代替验证，全部能力和硬件也未因部分用例通过而完成验收。
既有 partial/unsupported、缺少平台 owner/provider、APNs entitlement 等结果继续保留真实错误。

上一轮只做源码装配。本轮用户已授权按用例先验证 iOS、生成报告后再实施 Android；Harmony
暂缓。具体结果以 `docs/native-readiness-v1/ios-test-report.html` 和
`docs/native-readiness-v1/android-test-report.html` 的每项证据为准。
真机硬件、生产监控和正式业务 App 验收不以本地测试代替。本轮Git交付由用户随后明确授权；软件报告仍为各阶段冻结证据。
新 Bundle 使用已有 App 版本兼容范围发布，不新增独立协议版本门禁。


## 当前原生媒体统一的验证边界

图片/视频选择、原生视频预览与App内图片列表预览已写入双端源码，并保留旧 Shell 五方法。
每次多选最多16项；真实拍摄权限、codec、多图手势、取消/多View等需对应平台验收。
最终媒体源码已重新构建、安装并显示入口及 iOS 来源菜单；新增媒体完整用例未执行，上面的六项报告是媒体修改前的历史证据，不能
自动解释为新媒体链已运行通过。接线/负载/平台差异与验收规格见 docs/native-media-v1/。

Android宿主接线阶段已把AGP由8.5.2调整到8.9.1以配合compileSdk36，实际构建使用Gradle8.11.1/JDK21；Cap的JVM字节码target由21对齐默认Shell/App的17。Lynx/PrimJS及既有相机等SDK版本保持原锁定值。
