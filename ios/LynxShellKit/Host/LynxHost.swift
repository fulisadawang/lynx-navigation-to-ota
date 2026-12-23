import Foundation
import Lynx
import UIKit
#if canImport(LynxMapKit)
import LynxMapKit
#endif

/** 两阶段隐私合规状态机：未准备 -> 仅内存配置（0 I/O、0 Engine、0 Key） -> 已激活。 */
@objc(AlokaLynxPrivacyStage)
public enum LynxPrivacyStage: Int {
    case unprepared = 0
    case prepared = 1
    case activated = 2

    public var name: String {
        switch self {
        case .unprepared: return "UNPREPARED"
        case .prepared: return "PREPARED"
        case .activated: return "ACTIVATED"
        }
    }
}

/** 宿主隐私同意快照，按能力域细粒度控制激活边界。 */
@objc(AlokaLynxPrivacyConsent)
@objcMembers
public final class LynxPrivacyConsent: NSObject {
    public let core: Bool
    public let ota: Bool
    public let map: Bool
    public let capabilities: Bool
    public let deviceId: String?

    public init(
        core: Bool = true,
        ota: Bool = true,
        map: Bool = false,
        capabilities: Bool = true,
        deviceId: String? = nil
    ) {
        self.core = core
        self.ota = ota
        self.map = map
        self.capabilities = capabilities
        self.deviceId = deviceId
        super.init()
    }

    public static let all = LynxPrivacyConsent(core: true, ota: true, map: true, capabilities: true)
    public static let standard = LynxPrivacyConsent(core: true, ota: true, map: false, capabilities: true)
    public static let coreOnly = LynxPrivacyConsent(core: true, ota: false, map: false, capabilities: false)
    public static let none = LynxPrivacyConsent(core: false, ota: false, map: false, capabilities: false)
}

/** 可选外部插件扩展协议（内置 LynxCapacitorKit 通过 NSClassFromString 零耦合自动发现）。 */
@objc(AlokaLynxHostPlugin)
public protocol LynxHostPlugin: NSObjectProtocol {
    @objc var pluginId: String { get }
    @objc optional func onPrepare(_ config: LynxHostConfig)
    @objc func onActivate(consent: LynxPrivacyConsent)
    @objc optional func handleOpenURL(_ url: URL)
    @objc optional func handleDeviceToken(_ data: Data)
    @objc optional func handlePushRegistrationError(_ message: String)
    @objc optional func handleRemoteNotification(_ userInfo: [AnyHashable: Any])
    @objc optional func handleShortcut(id: String, route: String?)
    @objc func diagnose() -> [String: Any]
}

/**
 * `LynxHost.prepare` 的纯内存配置对象。
 *
 * 修改本对象绝不触发 `LynxEnv`、高德 `AMapServices`、OTA 网络请求或磁盘读写。
 */
@objc(AlokaLynxHostConfig)
@objcMembers
public final class LynxHostConfig: NSObject {
    public weak var navigationController: UINavigationController?
    @nonobjc public var otaConfiguration: LynxOtaConfiguration?
    public var amapAPIKey: String?
    public var autoReadInfoPlistAMapKey: Bool = true
    public var appHomeHandler: LynxShell.AppHomeHandler?
    public var hostManagedBackGesture: Bool = false
    public var autoDiscoverPlugins: Bool = true
    public var autoAttachDebugTool: Bool = true
    public var launchURL: URL?
    public private(set) var customPlugins: [LynxHostPlugin] = []

    public override init() {
        super.init()
    }

    @nonobjc
    public func ota(_ configuration: LynxOtaConfiguration?) {
        self.otaConfiguration = configuration
    }

    public func configureOTA(
        apiBaseURL: URL,
        hostApp: String,
        defaultLynxAppId: String,
        environment: String = "PROD",
        clientToken: String
    ) {
        self.otaConfiguration = LynxOtaConfiguration(
            apiBaseURL: apiBaseURL,
            hostApp: hostApp,
            defaultLynxAppId: defaultLynxAppId,
            environment: environment,
            clientToken: clientToken
        )
    }

    public func amap(apiKey: String?) {
        self.amapAPIKey = apiKey
    }

    public func appHome(_ handler: @escaping LynxShell.AppHomeHandler) {
        self.appHomeHandler = handler
    }

    public func registerPlugin(_ plugin: LynxHostPlugin) {
        if !customPlugins.contains(where: { $0.pluginId == plugin.pluginId }) {
            customPlugins.append(plugin)
        }
    }
}

public typealias AlokaLynxHost = LynxHost

/**
 * AlokaLynx (`v1.2.0`, `com.aloka.lynx`) 零胶水统一宿主门面。
 *
 * - `prepare`: 隐私弹窗前纯内存记录配置（0 `LynxEnv`、0 AMap Key、0 OTA 联网）。
 * - `activate`: 隐私同意后幂等启动引擎、按需激活 OTA/高德、自动通过 `NSClassFromString`
 *   发现并装配 `LynxCapacitorKit`（含默认 `SystemUIAdapter`）、挂载前后台/内存通知与 Debug 面板。
 */
@objc(AlokaLynxHost)
@objcMembers
public final class LynxHost: NSObject {
    public static let sdkVersion = "1.2.0"
    public static let namespace = "com.aloka.lynx"
    public static let privacyRequiredCode = 1403

    private static let lock = NSLock()
    private static var stage: LynxPrivacyStage = .unprepared
    private static var config = LynxHostConfig()
    private static var activeConsent: LynxPrivacyConsent?
    private static var capacitorActivated = false
    private static var activatedPluginIds: [String] = []
    private static var customActivatedIds = Set<String>()
    private static var otaActivated = false
    private static var mapConfigured = false
    private static var lifecycleObservers: [NSObjectProtocol] = []
    private static var hasObservedInitialForeground = false
    private static var pendingOpenURL: URL?
    private static var pendingDeviceToken: Data?
    private static var pendingShortcut: (id: String, route: String?)?

    private override init() {
        super.init()
    }

    public static var privacyStage: LynxPrivacyStage {
        lock.withHostLock { stage }
    }

    public static var isActivated: Bool {
        lock.withHostLock { stage == .activated && activeConsent?.core == true }
    }

    /**
     * 第一阶段：纯内存记录配置，严格不触碰 `LynxEnv`、`AMapServices` 或 OTA 网络。
     */
    @objc(prepare:)
    public static func prepare(_ configure: (LynxHostConfig) -> Void) {
        lock.withHostLock {
            configure(config)
            if let launchURL = config.launchURL {
                pendingOpenURL = launchURL
            }
            for plugin in config.customPlugins {
                plugin.onPrepare?(config)
            }
            if stage == .unprepared {
                stage = .prepared
            }
        }
    }

    /** Objective-C 无参默认全量激活入口。 */
    @objc(activateAll)
    public static func activateAll() {
        activate(consent: .all)
    }

    /**
     * 第二阶段：幂等激活 Lynx 引擎、插件、OTA、地图隐私与生命周期监听。
     *
     * 支持增量升级同意（例如首次 `activate(consent: .standard)` 暂未授地图权限，
     * 用户在地图隐私弹窗点击同意后再次调用 `activate(consent: .all)` 即可无缝激活高德）。
     */
    @objc(activateWithConsent:)
    public static func activate(consent: LynxPrivacyConsent = .all) {
        let performActivation = {
            let snapshot: (
                config: LynxHostConfig,
                needCapacitor: Bool,
                pendingURL: URL?,
                pendingToken: Data?,
                pendingShortcut: (id: String, route: String?)?
            ) = lock.withHostLock {
                activeConsent = consent
                guard consent.core else {
                    if stage == .unprepared { stage = .prepared }
                    return (config, false, nil, nil, nil)
                }
                stage = .activated
                let needCap = config.autoDiscoverPlugins && consent.capabilities && !capacitorActivated
                let url = pendingOpenURL
                let token = pendingDeviceToken
                let shortcut = pendingShortcut
                if consent.capabilities {
                    pendingOpenURL = nil
                    pendingDeviceToken = nil
                    pendingShortcut = nil
                }
                return (config, needCap, url, token, shortcut)
            }

            guard consent.core else { return }

            if let deviceId = consent.deviceId, !deviceId.isEmpty {
                MainActor.assumeIsolated {
                    _ = LynxRouter.registerOtaUserId(deviceId)
                }
            }

            // 1. 在 LynxShell.bootstrap() 创建全局 LynxConfig 前发现并注册 Capacitor / AngularLynx 模块。
            if snapshot.needCapacitor {
                activateCapacitorPluginIfPresent(launchURL: snapshot.pendingURL)
            } else if consent.capabilities, let url = snapshot.pendingURL {
                forwardOpenURLToCapacitor(url, isColdLaunch: true)
            }

            // 2. 激活外部自定义插件（仅首次）。
            for plugin in snapshot.config.customPlugins {
                let shouldRun = lock.withHostLock { () -> Bool in
                    guard !customActivatedIds.contains(plugin.pluginId) else { return false }
                    customActivatedIds.insert(plugin.pluginId)
                    if !activatedPluginIds.contains(plugin.pluginId) {
                        activatedPluginIds.append(plugin.pluginId)
                    }
                    return true
                }
                if shouldRun {
                    plugin.onActivate(consent: consent)
                }
            }

            // 3. Debug 构建下在首个 LynxView 创建前自动挂载 LynxDebugTool（由 LynxDebugBridge 彻底隔离 Release）。
#if DEBUG
            if snapshot.config.autoAttachDebugTool {
                LynxDebugBridge.autoInstallToolIfAvailable()
            }
#endif

            // 4. 幂等初始化 Lynx 4.3 Runtime。
            LynxShell.bootstrap()
            LynxRouter.setHostManagedBackGesture(snapshot.config.hostManagedBackGesture)
            if let appHome = snapshot.config.appHomeHandler {
                LynxShell.installAppHomeHandler(appHome)
            }

            // 5. 绑定导航控制器（若已就绪）并按 consent.ota 安装 OTA 或内置 Bundle Runtime。
            configureNavigationAndOTA(config: snapshot.config, consent: consent)

            // 6. 按 consent.map 激活高德隐私协议与 API Key；未同意时绝不写入 AMapServices.apiKey。
            configureMapIfConsented(config: snapshot.config, consent: consent)

            // 7. 注册前后台生命周期观察者（幂等单次）。
            installLifecycleObserversIfNeeded()

            // 8. 回放准备阶段暂存的 APNs Token / Shortcut。
            if consent.capabilities {
                if let token = snapshot.pendingToken {
                    forwardDeviceTokenToCapacitor(token)
                    snapshot.config.customPlugins.forEach { $0.handleDeviceToken?(token) }
                }
                if let shortcut = snapshot.pendingShortcut {
                    forwardShortcutToCapacitor(id: shortcut.id, route: shortcut.route)
                    snapshot.config.customPlugins.forEach { $0.handleShortcut?(id: shortcut.id, route: shortcut.route) }
                }
            }
        }

        if Thread.isMainThread {
            performActivation()
        } else {
            DispatchQueue.main.sync(execute: performActivation)
        }
    }

    /** 一步快捷接入：`prepare` + `activate`。 */
    @objc(installWithConsent:configure:)
    public static func install(
        consent: LynxPrivacyConsent = .all,
        configure: (LynxHostConfig) -> Void = { _ in }
    ) {
        prepare(configure)
        activate(consent: consent)
    }

    /** Scene 就绪后绑定或切换承载 Lynx 页面的 `UINavigationController`。 */
    @objc(attachToNavigationController:)
    public static func attach(to navigationController: UINavigationController) {
        let state: (activated: Bool, config: LynxHostConfig, consent: LynxPrivacyConsent?) = lock.withHostLock {
            config.navigationController = navigationController
            return (stage == .activated && activeConsent?.core == true, config, activeConsent)
        }
        guard state.activated, let consent = state.consent else { return }
        let bind = {
            LynxShell.attach(to: navigationController)
            configureNavigationAndOTA(config: state.config, consent: consent)
        }
        if Thread.isMainThread {
            bind()
        } else {
            DispatchQueue.main.sync(execute: bind)
        }
    }

    /**
     * 统一页面打开入口。
     *
     * 未调用 `activate` 前绝不触发 `LynxEnv` 初始化或崩溃，返回结构化 `PRIVACY_CONSENT_REQUIRED`。
     */
    @nonobjc
    @discardableResult
    public static func open(
        url: String,
        from navigationController: UINavigationController? = nil,
        options: [String: Any] = [:]
    ) -> LynxShellResult {
        let snapshot: (stage: LynxPrivacyStage, coreConsented: Bool) = lock.withHostLock {
            if let navigationController {
                config.navigationController = navigationController
            }
            return (stage, activeConsent?.core == true)
        }
        guard snapshot.stage == .activated, snapshot.coreConsented else {
            return LynxShellResult(
                code: privacyRequiredCode,
                message: "PRIVACY_CONSENT_REQUIRED: LynxHost.activate(consent:) must be called before opening pages.",
                affectedCount: 0,
                data: [
                    "error": "PRIVACY_CONSENT_REQUIRED",
                    "reasonCode": "PRIVACY_CONSENT_REQUIRED",
                    "privacyStage": snapshot.stage.name,
                    "url": url,
                ]
            )
        }
        if let navigationController {
            LynxShell.attach(to: navigationController)
        }
        let params = (options["params"] as? [String: Any]) ?? [:]
        var routeOptions = options
        routeOptions.removeValue(forKey: "params")
        do {
            let trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.hasPrefix("hybrid://") || trimmed.hasPrefix("lynxshell://") {
                return try LynxRouter.openScheme(trimmed, params: params, options: routeOptions)
            }
            if let lynxAppId = routeOptions["lynxAppId"] as? String,
               !lynxAppId.isEmpty {
                let bundleName = (routeOptions["bundleName"] as? String) ?? trimmed
                return try LynxRouter.open(
                    lynxAppId: lynxAppId,
                    bundleName: bundleName,
                    params: params,
                    options: routeOptions
                )
            }
            if !trimmed.contains("://"),
               trimmed.hasSuffix(".lynx.bundle"),
               LynxRouter.embeddedIdentity(bundleName: trimmed) != nil {
                return try LynxRouter.openEmbedded(
                    bundleName: trimmed,
                    params: params,
                    options: routeOptions
                )
            }
            return try LynxRouter.open(bundle: trimmed, params: params, options: routeOptions)
        } catch {
            let nsError = error as NSError
            return LynxShellResult(
                code: nsError.code == 0 ? -1 : nsError.code,
                message: nsError.localizedDescription,
                affectedCount: 0,
                data: [
                    "domain": nsError.domain,
                    "url": url,
                ]
            )
        }
    }

    /** Objective-C 字典返回值版本的 `open`。 */
    @discardableResult
    @objc(openURL:fromNavigationController:options:)
    public static func openObjC(
        url: String,
        from navigationController: UINavigationController?,
        options: [String: Any]
    ) -> [String: Any] {
        let result = open(url: url, from: navigationController, options: options)
        return [
            "code": result.code,
            "isSuccess": result.isSuccess,
            "message": result.message,
            "affectedCount": result.affectedCount,
            "data": result.data,
        ]
    }

    /** 转发深链 / Universal Link 给能力插件；未激活前仅暂存于内存。 */
    @objc(handleOpenURL:)
    public static func handleOpenURL(_ url: URL) {
        let state: (canForward: Bool, plugins: [LynxHostPlugin]) = lock.withHostLock {
            let ready = stage == .activated && activeConsent?.capabilities == true
            if !ready {
                pendingOpenURL = url
            }
            return (ready, config.customPlugins)
        }
        guard state.canForward else { return }
        forwardOpenURLToCapacitor(url, isColdLaunch: false)
        state.plugins.forEach { $0.handleOpenURL?(url) }
    }

    /** 转发 APNs DeviceToken `Data` 给能力插件；未激活前仅暂存于内存。 */
    @objc(handleDeviceToken:)
    public static func handleDeviceToken(_ data: Data) {
        let state: (canForward: Bool, plugins: [LynxHostPlugin]) = lock.withHostLock {
            let ready = stage == .activated && activeConsent?.capabilities == true
            if !ready {
                pendingDeviceToken = data
            }
            return (ready, config.customPlugins)
        }
        guard state.canForward else { return }
        forwardDeviceTokenToCapacitor(data)
        state.plugins.forEach { $0.handleDeviceToken?(data) }
    }

    /** 转发 APNs 注册失败给能力插件。 */
    @objc(handlePushRegistrationError:)
    public static func handlePushRegistrationError(_ error: Error) {
        let message = error.localizedDescription
        let state: (canForward: Bool, plugins: [LynxHostPlugin]) = lock.withHostLock {
            (stage == .activated && activeConsent?.capabilities == true, config.customPlugins)
        }
        guard state.canForward else { return }
        if let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type {
            let selector = NSSelectorFromString("handlePushError:")
            if pluginClass.responds(to: selector) {
                _ = pluginClass.perform(selector, with: message)
            }
        }
        state.plugins.forEach { $0.handlePushRegistrationError?(message) }
    }

    /** 转发远程推送载荷给能力插件。 */
    @objc(handleRemoteNotification:)
    public static func handleRemoteNotification(_ userInfo: [AnyHashable: Any]) {
        let state: (canForward: Bool, plugins: [LynxHostPlugin]) = lock.withHostLock {
            (stage == .activated && activeConsent?.capabilities == true, config.customPlugins)
        }
        guard state.canForward else { return }
        if let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type {
            let selector = NSSelectorFromString("handleRemoteNotification:")
            if pluginClass.responds(to: selector) {
                _ = pluginClass.perform(selector, with: userInfo as NSDictionary)
            }
        }
        state.plugins.forEach { $0.handleRemoteNotification?(userInfo) }
    }

    /** 转发桌面快捷方式给能力插件。 */
    @objc(handleShortcutItem:)
    public static func handleShortcutItem(_ shortcutItem: UIApplicationShortcutItem) {
        handleShortcut(
            id: shortcutItem.type,
            route: shortcutItem.userInfo?["route"] as? String
        )
    }

    @objc(handleShortcutWithId:route:)
    public static func handleShortcut(id: String, route: String? = nil) {
        let state: (canForward: Bool, plugins: [LynxHostPlugin]) = lock.withHostLock {
            let ready = stage == .activated && activeConsent?.capabilities == true
            if !ready {
                pendingShortcut = (id, route)
            }
            return (ready, config.customPlugins)
        }
        guard state.canForward else { return }
        forwardShortcutToCapacitor(id: id, route: route)
        state.plugins.forEach { $0.handleShortcut?(id: id, route: route) }
    }

    /**
     * 生成实时脱敏健康体检快照（供宿主监控与端内 Debug `Doctor` Tab 消费）。
     *
     * 绝不输出任何 API Key、clientToken 或用户标识，且在未激活阶段调用绝不触发 `LynxEnv`。
     */
    @objc(diagnose)
    public static func diagnose() -> [String: Any] {
        let snapshot = lock.withHostLock {
            (
                stage: stage,
                consent: activeConsent,
                plugins: activatedPluginIds,
                customPlugins: config.customPlugins,
                mapConfiguredByHost: mapConfigured,
                hasOtaConfig: config.otaConfiguration != nil,
                hasNav: config.navigationController != nil
            )
        }

        let engineReady = LynxNativeRuntime.isBootstrapped()
        let webglEnabled = LynxNativeRuntime.isWebGLEnabled()
        let mapCompiled = LynxNativeRuntime.isMapEnabled() || NSClassFromString("LynxMapModuleRuntime") != nil
        let mapPrivacyAgreed = queryMapPrivacyAgreed()
        let mapReady = mapCompiled && (mapPrivacyAgreed || snapshot.mapConfiguredByHost)
        let otaReady = LynxRouter.isOtaInstalled || LynxShell.otaRuntime() != nil
        let modulesCount = Int(LynxNativeRuntime.registeredModulesCount())

        var pluginNames = snapshot.plugins
        var capacitorDetail = "未链接 LynxCapacitorKit"
        var capacitorStatus = "info"
        if let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type {
            let selector = NSSelectorFromString("diagnose")
            if pluginClass.responds(to: selector),
               let diag = pluginClass.perform(selector)?.takeUnretainedValue() as? [String: Any] {
                let angularCount = (diag["angularModulesCount"] as? Int) ?? 0
                let subspecs = (diag["subspecs"] as? [String]) ?? ["Core"]
                let hostConfigured = (diag["hostConfigured"] as? Bool) ?? false
                if !pluginNames.contains("capacitor"), (diag["installed"] as? Bool) == true {
                    pluginNames.insert("capacitor", at: 0)
                }
                capacitorStatus = (diag["installed"] as? Bool) == true ? "pass" : "warn"
                capacitorDetail = "Subspecs=[\(subspecs.joined(separator: ", "))] · AngularModules=\(angularCount) · SystemUI=\(hostConfigured ? "ready" : "pending")"
            } else {
                capacitorStatus = "warn"
                capacitorDetail = "已链接 LynxCapacitorKit（待激活）"
            }
        }

        let checks: [[String: Any]] = [
            [
                "id": "sdk_version",
                "title": "AlokaLynx SDK 版本与命名空间",
                "status": "pass",
                "detail": "\(namespace) v\(sdkVersion) (iOS \(UIDevice.current.systemVersion))",
            ],
            [
                "id": "privacy_stage",
                "title": "两阶段隐私合规状态机",
                "status": snapshot.stage == .activated ? "pass" : "warn",
                "detail": snapshot.stage == .activated
                    ? "ACTIVATED (core=\(snapshot.consent?.core ?? false), ota=\(snapshot.consent?.ota ?? false), map=\(snapshot.consent?.map ?? false), capabilities=\(snapshot.consent?.capabilities ?? false))"
                    : "\(snapshot.stage.name)（尚未调用 LynxHost.activate，已阻断预初始化）",
            ],
            [
                "id": "lynx_engine",
                "title": "Lynx 4.3 Engine & XElement",
                "status": engineReady ? "pass" : "warn",
                "detail": engineReady
                    ? "LynxEnv 已就绪 · 已注册 \(modulesCount) 个 NativeModules"
                    : "Engine 尚未初始化（0 pre-main / 0 抢跑开销）",
            ],
            [
                "id": "webgl_angle",
                "title": "Canvas 2D & WebGL2 (ANGLE Metal)",
                "status": webglEnabled ? "pass" : "info",
                "detail": webglEnabled
                    ? "Core Canvas2D + WebGL2/ANGLE Metal 已启用"
                    : "纯 Core 轻量模式（Canvas2D 可用，已剥离 ANGLE 动态库）",
            ],
            [
                "id": "amap_sdk",
                "title": "高德地图模块 (LynxMapKit)",
                "status": !mapCompiled ? "info" : (mapReady ? "pass" : "warn"),
                "detail": !mapCompiled
                    ? "未引入 LynxShellKit/Map Subspec（纯 Core 无地图依赖）"
                    : (mapReady ? "LynxMapKit 已链接且隐私协议已授权（Key 已脱敏）" : "LynxMapKit 已链接，等待地图隐私授权（未写入 AMap APIKey）"),
            ],
            [
                "id": "ota_runtime",
                "title": "OTA Store v3 & 内置 Bundle",
                "status": otaReady ? "pass" : "warn",
                "detail": LynxRouter.isOtaInstalled
                    ? "远端 OTA Store v3 + 内置 Bundle 回退均已就绪"
                    : (otaReady ? "Embedded-only 本地 Bundle 模式已就绪（未配置远端 OTA 凭据）" : "OTA Runtime 尚未安装"),
            ],
            [
                "id": "capacitor_plugins",
                "title": "原生能力桥 (LynxCapacitorKit)",
                "status": capacitorStatus,
                "detail": capacitorDetail,
            ],
        ]

        return [
            "sdkVersion": sdkVersion,
            "namespace": namespace,
            "platform": "ios",
            "privacyStage": snapshot.stage.name,
            "engineReady": engineReady,
            "webglEnabled": webglEnabled,
            "mapEnabled": mapCompiled,
            "mapConfigured": mapReady,
            "otaReady": otaReady,
            "navigationAttached": snapshot.hasNav,
            "plugins": pluginNames,
            "registeredModulesCount": modulesCount,
            "checks": checks,
        ]
    }

    // MARK: - Internal Helpers

    /** 仅供单测重置进程内状态机（不反注册已进入 LynxEnv 的底层单例）。 */
    static func resetStateForTesting() {
        lock.withHostLock {
            stage = .unprepared
            config = LynxHostConfig()
            activeConsent = nil
            capacitorActivated = false
            activatedPluginIds.removeAll()
            customActivatedIds.removeAll()
            otaActivated = false
            mapConfigured = false
            pendingOpenURL = nil
            pendingDeviceToken = nil
            pendingShortcut = nil
        }
    }

    private static func activateCapacitorPluginIfPresent(launchURL: URL?) {
        guard let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type else {
            return
        }
        let selector = NSSelectorFromString("activateWithHostBridge:")
        guard pluginClass.responds(to: selector) else { return }

        let resolveSystemUI: (LynxView) -> [String: Any]? = { view in
            guard Thread.isMainThread,
                  let handle = LynxRouter.systemUIHandle(for: view),
                  handle.isAvailable else {
                return nil
            }
            return [
                "isAvailable": { handle.isAvailable } as () -> Bool,
                "statusBarInfo": { handle.statusBarInfo } as () -> [String: Any],
                "setStatusBarVisible": { (visible: Bool) in handle.setStatusBarVisible(visible) } as (Bool) -> Bool,
                "setSystemBarsStyle": { (style: String) in handle.setSystemBarsStyle(style) } as (String) -> Bool,
                "setSystemBarsVisible": { (visible: Bool, type: String) in
                    handle.setSystemBarsVisible(visible, type: type)
                } as (Bool, String) -> Bool,
                "setOrientation": { (value: String, done: @escaping ([String: Any]?, Error?) -> Void) in
                    handle.setOrientation(value) { result in
                        switch result {
                        case let .success(payload): done(payload, nil)
                        case let .failure(err): done(nil, err)
                        }
                    }
                } as (String, @escaping ([String: Any]?, Error?) -> Void) -> Void,
                "clearOrientation": { (done: @escaping ([String: Any]?, Error?) -> Void) in
                    handle.clearOrientation { result in
                        switch result {
                        case let .success(payload): done(payload, nil)
                        case let .failure(err): done(nil, err)
                        }
                    }
                } as (@escaping ([String: Any]?, Error?) -> Void) -> Void,
                "setKeyboardStyle": { (style: String) in handle.setKeyboardStyle(style) } as (String) -> Bool,
                "restore": { handle.restore() } as () -> Void,
            ]
        }

        var hostBridge: [String: Any] = ["resolveSystemUI": resolveSystemUI]
        if let launchURL {
            hostBridge["launchURL"] = launchURL
        }

        guard let response = pluginClass.perform(selector, with: hostBridge as NSDictionary)?
            .takeUnretainedValue() as? [String: Any] else {
            return
        }

        let classes = (response["moduleClasses"] as? [AnyClass]) ?? []
        let destroyHandler = response["destroyHandler"] as? (LynxContext) -> Void
        let mediaHandler = response["mediaHandler"] as? LynxShellMediaHandler

        MainActor.assumeIsolated {
            for moduleClass in classes {
                LynxRouter.registerNativeModule(moduleClass, onViewDestroy: destroyHandler)
            }
            if let mediaHandler {
                LynxRouter.installMediaHandler(mediaHandler)
            }
        }

        lock.withHostLock {
            capacitorActivated = true
            if !activatedPluginIds.contains("capacitor") {
                activatedPluginIds.insert("capacitor", at: 0)
            }
        }
    }

    private static func forwardOpenURLToCapacitor(_ url: URL, isColdLaunch: Bool) {
        guard let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type else { return }
        let selector = NSSelectorFromString(isColdLaunch ? "handleLaunchURL:" : "handleOpenURL:")
        if pluginClass.responds(to: selector) {
            _ = pluginClass.perform(selector, with: url)
        } else if pluginClass.responds(to: NSSelectorFromString("handleOpenURL:")) {
            _ = pluginClass.perform(NSSelectorFromString("handleOpenURL:"), with: url)
        }
    }

    private static func forwardDeviceTokenToCapacitor(_ data: Data) {
        guard let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type else { return }
        let selector = NSSelectorFromString("handleDeviceToken:")
        if pluginClass.responds(to: selector) {
            _ = pluginClass.perform(selector, with: data)
        }
    }

    private static func forwardShortcutToCapacitor(id: String, route: String?) {
        guard let pluginClass = NSClassFromString("AlokaLynxCapacitorPlugin") as? NSObject.Type else { return }
        let selector = NSSelectorFromString("handleShortcutPayload:")
        if pluginClass.responds(to: selector) {
            var payload: [String: Any] = ["id": id]
            if let route { payload["route"] = route }
            _ = pluginClass.perform(selector, with: payload as NSDictionary)
        }
    }

    private static func configureNavigationAndOTA(
        config: LynxHostConfig,
        consent: LynxPrivacyConsent
    ) {
        if let nav = config.navigationController {
            LynxShell.attach(to: nav)
        }
        if consent.ota, let otaConfig = config.otaConfiguration {
            let shouldInstallOta = lock.withHostLock { () -> Bool in
                guard !otaActivated else { return false }
                otaActivated = true
                return true
            }
            if shouldInstallOta {
                if let nav = config.navigationController {
                    do {
                        _ = try LynxRouter.install(to: nav, otaConfiguration: otaConfig)
                    } catch {
                        LynxRouter.install(to: nav)
                        NSLog("[AlokaLynxHost] OTA 配置无效，已回退内置 Bundle：%@", error.localizedDescription)
                    }
                } else {
                    do {
                        let runtime = try LynxOtaRuntime(configuration: otaConfig)
                        LynxShell.installOtaRuntime(runtime)
#if DEBUG
                        if ProcessInfo.processInfo.environment["LYNX_TEST_SKIP_STARTUP_SYNC"] != "1" {
                            Task {
                                await runtime.registerEmbeddedReleases()
                                _ = await runtime.synchronizeAllBundles(coalesce: true)
                            }
                        }
#else
                        Task {
                            await runtime.registerEmbeddedReleases()
                            _ = await runtime.synchronizeAllBundles(coalesce: true)
                        }
#endif
                    } catch {
                        LynxShell.installOtaRuntime(LynxEmbeddedOnlyRuntime())
                        NSLog("[AlokaLynxHost] OTA 配置无效，已回退内置 Bundle：%@", error.localizedDescription)
                    }
                }
            }
        } else if LynxShell.otaRuntime() == nil {
            LynxShell.installOtaRuntime(LynxEmbeddedOnlyRuntime())
        }
    }

    private static func configureMapIfConsented(
        config: LynxHostConfig,
        consent: LynxPrivacyConsent
    ) {
        let rawKey = config.amapAPIKey ?? (
            config.autoReadInfoPlistAMapKey
                ? (Bundle.main.object(forInfoDictionaryKey: "LynxMapAPIKey") as? String)
                : nil
        )
        let trimmedKey = rawKey?.trimmingCharacters(in: .whitespacesAndNewlines)
        let usableKey = (trimmedKey?.isEmpty == false && trimmedKey?.contains("$(") == false) ? trimmedKey : nil

        guard consent.map else {
            return
        }

#if canImport(LynxMapKit)
        LynxMapModuleRuntime.configureAMap(apiKey: usableKey, privacyAgreed: true)
        lock.withHostLock { mapConfigured = usableKey != nil }
#else
        if let mapRuntime = NSClassFromString("LynxMapModuleRuntime") as? NSObject.Type {
            let selector = NSSelectorFromString("configureAMapWithAPIKey:privacyAgreed:")
            if mapRuntime.responds(to: selector) {
                typealias ConfigureFn = @convention(c) (AnyObject, Selector, NSString?, Bool) -> Void
                if let method = class_getClassMethod(mapRuntime, selector) {
                    let imp = method_getImplementation(method)
                    let fn = unsafeBitCast(imp, to: ConfigureFn.self)
                    fn(mapRuntime, selector, usableKey as NSString?, true)
                    lock.withHostLock { mapConfigured = usableKey != nil }
                }
            }
        }
#endif
    }

    private static func queryMapPrivacyAgreed() -> Bool {
#if canImport(LynxMapKit)
        return LynxMapModuleRuntime.isAMapPrivacyAgreed()
#else
        guard let mapRuntime = NSClassFromString("LynxMapModuleRuntime") as? NSObject.Type else {
            return false
        }
        let selector = NSSelectorFromString("isAMapPrivacyAgreed")
        guard let method = class_getClassMethod(mapRuntime, selector) else { return false }
        typealias CheckFn = @convention(c) (AnyObject, Selector) -> Bool
        let fn = unsafeBitCast(method_getImplementation(method), to: CheckFn.self)
        return fn(mapRuntime, selector)
#endif
    }

    private static func installLifecycleObserversIfNeeded() {
        let shouldInstall = lock.withHostLock { lifecycleObservers.isEmpty }
        guard shouldInstall else { return }
        let center = NotificationCenter.default
        let bgToken = center.addObserver(
            forName: UIApplication.didEnterBackgroundNotification,
            object: nil,
            queue: .main
        ) { _ in
            LynxShell.sceneDidEnterBackground()
        }
        let fgToken = center.addObserver(
            forName: UIApplication.willEnterForegroundNotification,
            object: nil,
            queue: .main
        ) { _ in
            let shouldSync = lock.withHostLock { () -> Bool in
                if !hasObservedInitialForeground {
                    hasObservedInitialForeground = true
                    return true
                }
                return true
            }
            if shouldSync {
                LynxRouter.onApplicationForeground()
            }
        }
        lock.withHostLock {
            if lifecycleObservers.isEmpty {
                lifecycleObservers = [bgToken, fgToken]
            } else {
                center.removeObserver(bgToken)
                center.removeObserver(fgToken)
            }
        }
    }
}

private extension NSLock {
    func withHostLock<T>(_ body: () throws -> T) rethrows -> T {
        lock()
        defer { unlock() }
        return try body()
    }
}
