#if LYNX_SHELL_E2E_CORE_ONLY
import LynxShellKitE2ECore
#else
import LynxShellKit
#endif
#if canImport(LynxMapKit)
import LynxMapKit
#endif
#if DEBUG && canImport(LynxShellDebugKit)
import LynxShellDebugKit
#endif
import UIKit
import LynxCapacitorKit

/**
 * iOS Demo 专用的全局导航承载。
 *
 * 业务 App 可以选择自己的 UINavigationController；Sample 只提供原生导航栏，返回手势
 * 由 LynxShell 的统一转场协调器管理，保证普通页、Bottom Sheet 和 Hero Sheet 不互相抢手势。
 */
final class DemoNavigationController: UINavigationController {
    override var childForStatusBarStyle: UIViewController? { topViewController }
    override var childForStatusBarHidden: UIViewController? { topViewController }
    override var childForHomeIndicatorAutoHidden: UIViewController? { topViewController }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { topViewController?.supportedInterfaceOrientations ?? .allButUpsideDown }
}

/** Scene 只负责建立系统导航栈，并把深链交给统一 Router。 */
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var hasEnteredForeground = false
#if canImport(LynxMapKit)
    private var didPresentAMapPrivacyPrompt = false

    private static let amapPrivacyAgreedKey = "lynx.amap.privacyAgreed"
#endif

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let initialURL = connectionOptions.urlContexts.first?.url ??
            connectionOptions.userActivities.first?.webpageURL
        if let initialURL {
            LynxCapacitorModule.setLaunchUrl(initialURL.absoluteString)
            LynxAngularCapabilities.handleIncomingURL(initialURL)
        }
        if let shortcutItem = connectionOptions.shortcutItem {
            LynxAngularCapabilities.handleShortcut(
                id: shortcutItem.type,
                route: shortcutItem.userInfo?["route"] as? String
            )
        }
        // 原生 Launcher 始终作为宿主页锚点；默认冷启动在 Window 就绪后 push OTA 验收首页。
        let rootController = LauncherViewController()
        let navigationController = DemoNavigationController(rootViewController: rootController)
        navigationController.navigationBar.prefersLargeTitles = true
#if DEBUG
        // Demo 只负责原生导航栏；返回手势所有权交给 LynxShell 的统一转场协调器，
        // 避免宿主 delegate 与壳的 edge-pan/system-pop 互相覆盖。
        LynxRouter.setHostManagedBackGesture(false)
#endif
        // 三端统一入口：iOS 端 Native Page Stack 由 UINavigationController 承载。
        // Demo 不硬编码令牌。业务可从 Info.plist 或进程环境注入配置；配置完整时安装
        // Router 内置 OTA 引擎；即使未配置 OTA，仍可验收本地/HTTPS Direct Bundle。
        if let otaConfiguration = Self.makeOtaConfiguration() {
            do {
                try LynxRouter.install(
                    to: navigationController,
                    otaConfiguration: otaConfiguration
                )
            } catch {
                LynxRouter.install(to: navigationController)
                NSLog("[LynxShell] OTA 配置无效：%@", error.localizedDescription)
            }
        } else {
            LynxRouter.install(to: navigationController)
        }
#if DEBUG
        // XCUITest 故障车道显式请求时才替换为 Debug fault runtime；生产运行不会进入。
        if !LynxRouter.installDebugFaultRuntimeIfRequested() {
            _ = LynxRouter.installDebugMockOtaRuntimeIfRequested()
        }
#endif
        LynxShell.installAppHomeHandler { navigationController, _ in
            // 壳工程没有真实 UITabBarController，示例回到原生首页。
            // 业务 App 在 Scene/Coordinator 中覆盖为“选择主 Tab + popToRoot”。
            navigationController.popToRootViewController(animated: false)
            return true
        }

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = navigationController
        window.makeKeyAndVisible()
        self.window = window
#if DEBUG && canImport(LynxShellDebugKit)
        LynxDebugTool.attach(to: windowScene)
#endif

        var shouldOpenBottomSheetDemo = false
        var shouldOpenMapBottomSheetDemo = false
        var shouldOpenHeroSheetDemo = false
        var shouldOpenNativeTabDemo = false
        var shouldOpenEmbeddedDemo = false
#if DEBUG
        shouldOpenBottomSheetDemo = ProcessInfo.processInfo.arguments.contains(
            "--bottom-sheet-demo"
        )
        shouldOpenMapBottomSheetDemo = ProcessInfo.processInfo.arguments.contains(
            "--map-bottom-sheet-demo"
        )
        shouldOpenHeroSheetDemo = ProcessInfo.processInfo.arguments.contains(
            "--hero-sheet-demo"
        )
        shouldOpenNativeTabDemo = ProcessInfo.processInfo.arguments.contains(
            "--native-tab-demo"
        )
        shouldOpenEmbeddedDemo = ProcessInfo.processInfo.arguments.contains(
            "--embedded-demo"
        )
#endif
        let continueStartup: () -> Void = { [weak self] in
            guard let self else { return }
            if let url = connectionOptions.urlContexts.first?.url {
                // 根控制器完成显示后再执行 push，避免冷启动深链出现层级告警。
                DispatchQueue.main.async { [weak self] in self?.openDeepLink(url) }
            } else if let mode = ProcessInfo.processInfo.environment["LYNX_TEST_NATIVE_READINESS_MODE"] {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openNativeReadinessTemplate(mode: mode) }
#endif
            } else if shouldOpenHeroSheetDemo {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openHeroSheetDemo() }
#endif
            } else if shouldOpenMapBottomSheetDemo {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openMapBottomSheetDemo() }
#endif
            } else if shouldOpenBottomSheetDemo {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openBottomSheetDemo() }
#endif
            } else if shouldOpenNativeTabDemo {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openNativeTabDemo() }
#endif
            } else if shouldOpenEmbeddedDemo {
#if DEBUG
                DispatchQueue.main.async { [weak self] in self?.openEmbeddedDemo() }
#endif
            } else if self.presentDebugToolIfRequested(from: rootController) {
            }
        }
#if canImport(LynxMapKit)
        presentAMapPrivacyPromptIfNeeded(completion: continueStartup)
#else
        continueStartup()
#endif
    }

    private func presentDebugToolIfRequested(from rootController: UIViewController) -> Bool {
#if DEBUG && canImport(LynxShellDebugKit)
        guard ProcessInfo.processInfo.arguments.contains("--show-lynx-debug-tool") else {
            return false
        }
        DispatchQueue.main.async {
            LynxDebugTool.present(from: rootController)
        }
        return true
#else
        return false
#endif
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        LynxCapacitorModule.emitAppUrlOpen(url.absoluteString)
        LynxAngularCapabilities.handleIncomingURL(url)
        openDeepLink(url)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        guard userActivity.activityType == NSUserActivityTypeBrowsingWeb,
              let url = userActivity.webpageURL else { return }
        LynxCapacitorModule.emitAppUrlOpen(url.absoluteString)
        LynxAngularCapabilities.handleIncomingURL(url)
        openDeepLink(url)
    }

    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        LynxAngularCapabilities.handleShortcut(
            id: shortcutItem.type,
            route: shortcutItem.userInfo?["route"] as? String
        )
        completionHandler(true)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        LynxShell.sceneDidEnterBackground()
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        guard hasEnteredForeground else { hasEnteredForeground = true; return }
        LynxRouter.onApplicationForeground()
    }

    private func openDeepLink(_ url: URL) {
        do {
            _ = try LynxRouter.openScheme(url.absoluteString)
        } catch {
            (window?.rootViewController as? UINavigationController)?.topViewController?
                .presentShellAlert(title: "无法打开 Lynx 页面", message: error.localizedDescription)
        }
    }

    /**
     * 地图/定位 SDK 共用的宿主隐私同意入口。
     *
     * 真机手动启动不会携带模拟器的启动参数，因此首次启动必须由用户明确选择；
     * 同意结果只保存布尔状态，Key 仍只从构建注入的 Info.plist 读取。
     */
#if canImport(LynxMapKit)
    private func presentAMapPrivacyPromptIfNeeded(completion: @escaping () -> Void) {
        guard !didPresentAMapPrivacyPrompt else {
            completion()
            return
        }
        guard let apiKey = Bundle.main.object(forInfoDictionaryKey: "LynxMapAPIKey") as? String,
              !apiKey.isEmpty,
              !apiKey.contains("$(") else {
            completion()
            return
        }

        let launchedWithConsentFlag = ProcessInfo.processInfo.arguments.contains(
            "--lynx-map-consent-granted"
        )
        if launchedWithConsentFlag || UserDefaults.standard.bool(forKey: Self.amapPrivacyAgreedKey) {
            LynxMapModuleRuntime.configureAMap(apiKey: apiKey, privacyAgreed: true)
            completion()
            return
        }

        guard let presenter = window?.rootViewController else {
            completion()
            return
        }
        didPresentAMapPrivacyPrompt = true
        let alert = UIAlertController(
            title: "高德地图隐私保护提示",
            message: "地图和定位功能会使用设备位置信息。阅读并同意高德地图隐私协议后，才能加载地图和获取当前位置。",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "暂不同意", style: .cancel) { _ in
            LynxMapModuleRuntime.updateAMapPrivacyAgreed(false)
            completion()
        })
        alert.addAction(UIAlertAction(title: "同意并继续", style: .default) { [weak self] _ in
            UserDefaults.standard.set(true, forKey: Self.amapPrivacyAgreedKey)
            LynxMapModuleRuntime.configureAMap(apiKey: apiKey, privacyAgreed: true)
            self?.didPresentAMapPrivacyPrompt = true
            completion()
        })
        presenter.present(alert, animated: true)
    }
#endif

    private func openPlaygroundHome() {
        do {
            _ = try LynxRouter.openEmbedded(
                bundleName: "main.lynx.bundle",
                params: ["source": "ios-playground-home"],
                options: [
                    "title": "Sparkling Go",
                    "fullscreen": true,
                    "showNavigationBar": false,
                ]
            )
        } catch {
            (window?.rootViewController as? UINavigationController)?.topViewController?
                .presentShellAlert(
                    title: "无法打开 Playground 首页",
                    message: error.localizedDescription
                )
        }
    }

#if DEBUG
    /** 测试复用模板真实页面；仅本地测试环境启用，不向正式业务入口加入测试 UI。 */
    private func openNativeReadinessTemplate(mode: String) {
        Task { [weak self] in
            _ = await LynxRouter.refreshAllOtaBundles()
            await MainActor.run { self?.presentNativeReadinessTemplate(mode: mode) }
        }
    }

    private func presentNativeReadinessTemplate(mode: String) {
        if mode == "tabs" { openNativeTabDemo(); return }
        do {
            _ = try LynxRouter.open(
                lynxAppId: "10020000",
                bundleName: mode == "ecommerce" ? "OtaEcommercePage.lynx.bundle" : "HomePage.lynx.bundle",
                params: ["source": "native-readiness-template"],
                options: ["title": "模板测试", "fullscreen": true, "showNavigationBar": false]
            )
        } catch { presentLaunchError(error) }
    }
#endif

    private func openOtaAcceptanceHome() {
        do {
            _ = try LynxRouter.openEmbedded(
                bundleName: "home.lynx.bundle",
                params: [
                    "source": "ios-ota-acceptance-home",
                    "acceptance": true,
                ],
                options: [
                    "title": "OTA 验收首页",
                    "fullscreen": true,
                    "showNavigationBar": false,
                ]
            )
        } catch {
            (window?.rootViewController as? UINavigationController)?.topViewController?
                .presentShellAlert(
                    title: "无法打开 OTA 验收首页",
                    message: error.localizedDescription
                )
        }
    }

    private func openNativeTabDemo() {
        guard let navigationController = window?.rootViewController as? UINavigationController else {
            return
        }
        navigationController.pushViewController(
            NativeTabBarDemoViewController(),
            animated: false
        )
    }

    private func openEmbeddedDemo() {
        do {
            _ = try LynxRouter.openFirstEmbedded(
                params: ["source": "ios-embedded-manifest-debug"],
                options: ["title": "内置 Bundle Demo"]
            )
        } catch {
            (window?.rootViewController as? UINavigationController)?.topViewController?
                .presentShellAlert(
                    title: "无法打开内置 Bundle",
                    message: error.localizedDescription
                )
        }
    }

#if DEBUG
    /** 自动化验收入口：直接打开全屏高德地图 + Lynx BottomSheet Demo。 */
    private func openMapBottomSheetDemo() {
        do {
            _ = try LynxRouter.openEmbedded(
                bundleName: "map-bottom-sheet.lynx.bundle",
                params: ["source": "ios-map-bottom-sheet-demo"],
                options: [
                    "title": "滴滴式地图 BottomSheet",
                    "fullscreen": true,
                    "showNavigationBar": false,
                ]
            )
        } catch {
            presentLaunchError(error)
        }
    }

    /** 自动化验收入口：先建立来源页面，再由公开 Router 打开 iOS 系统 Page Sheet。 */
    private func openBottomSheetDemo() {
        do {
            _ = try LynxRouter.open(
                bundle: "assets://bundles/transition-gallery.lynx.bundle",
                params: ["source": "ios-bottom-sheet-demo"],
                options: [
                    "title": "原生容器转场",
                    "fullscreen": true,
                    "showNavigationBar": false,
                ]
            )
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                do {
                    _ = try LynxRouter.open(
                        bundle: "assets://bundles/transition-detail.lynx.bundle",
                        params: [
                            "title": "bottomSheet",
                            "transition_kind": "bottomSheet",
                            "force_theme_style": "light",
                            "container_bg_color": "#F4F4F5",
                        ],
                        options: [
                            "routeKey": "transition-bottomSheet",
                            "routeType": "wx://bottom-sheet",
                        ]
                    )
                } catch {
                    self?.presentLaunchError(error)
                }
            }
        } catch {
            presentLaunchError(error)
        }
    }

    /** 自动化验收入口：直接打开 Lynx 自己控制滚动的透明 heroSheet。 */
    private func openHeroSheetDemo() {
        do {
            _ = try LynxRouter.open(
                bundle: "assets://bundles/transition-gallery.lynx.bundle",
                params: ["source": "ios-hero-sheet-demo"],
                options: [
                    "title": "原生容器转场",
                    "fullscreen": true,
                    "showNavigationBar": false,
                ]
            )
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                do {
                    _ = try LynxRouter.open(
                        bundle: "assets://bundles/transition-detail.lynx.bundle",
                        params: [
                            "title": "heroSheet",
                            "transition_kind": "heroSheet",
                            "force_theme_style": "light",
                            "container_bg_color": "#F4F4F5",
                        ],
                        options: [
                            "routeKey": "transition-heroSheet",
                            "routeType": "wx://hero-sheet",
                            "transparent": true,
                            "animated": false,
                            "transition": [
                                "popGesture": [
                                    "enabled": true,
                                    "direction": "vertical",
                                    "fullScreen": true,
                                ],
                            ],
                            "routeOptions": [
                                "detents": [28, 56, 100],
                                "initialDetent": 56,
                            ],
                        ]
                    )
                } catch {
                    self?.presentLaunchError(error)
                }
            }
        } catch {
            presentLaunchError(error)
        }
    }

    private func presentLaunchError(_ error: Error) {
        (window?.rootViewController as? UINavigationController)?.topViewController?
            .presentShellAlert(
                title: "无法打开 Bottom Sheet 验收页",
                message: error.localizedDescription
            )
    }
#endif

    /**
     * Sample 配置入口：优先读取进程环境，随后读取 Info.plist。
     *
     * 不提供默认 token，避免把真实凭据提交到仓库；正式 App 应接自己的安全配置层。
     */
    private static func makeOtaConfiguration() -> LynxOtaConfiguration? {
        let environment = ProcessInfo.processInfo.environment
        let info = Bundle.main.infoDictionary ?? [:]
        var testStorageDirectory: URL?
#if DEBUG
        if let runId = environment["LYNX_OTA_TEST_STORE_ID"],
           runId.range(of: "^[a-zA-Z0-9-]{1,80}$", options: .regularExpression) != nil {
            testStorageDirectory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("lynx-ota-test-stores", isDirectory: true)
                .appendingPathComponent(runId, isDirectory: true)
        }
#endif
        let baseValue = Self.configurationValue(
            environment["LYNX_OTA_API_BASE_URL"]
                ?? info["LynxOtaAPIBaseURL"] as? String
        )
        let token = Self.configurationValue(
            environment["LYNX_OTA_CLIENT_TOKEN"]
                ?? info["LynxOtaClientToken"] as? String
        )
        let otaEnvironment = environment["LYNX_OTA_ENV"]
            ?? info["LynxOtaEnvironment"] as? String
            ?? "TEST"
        guard let baseValue,
              let apiBaseURL = URL(string: baseValue) else {
            return nil
        }
        let allowLocalHTTP = Self.booleanValue(
            environment["LYNX_OTA_ALLOW_LOCAL_HTTP"]
                ?? info["LynxOtaAllowLocalHTTPForTest"] as? String
        )
        let isLocalHTTP = allowLocalHTTP &&
            otaEnvironment.uppercased() == "TEST" &&
            Self.isLoopbackHost(apiBaseURL.host)
        guard let token,
              apiBaseURL.scheme?.lowercased() == "https" || isLocalHTTP,
              apiBaseURL.host?.isEmpty == false else {
            return nil
        }
        return LynxOtaConfiguration(
            apiBaseURL: apiBaseURL,
            hostApp: environment["LYNX_OTA_HOST_APP"]
                ?? info["LynxOtaHostApp"] as? String
                ?? "capp",
            defaultLynxAppId: "10000001",
            environment: otaEnvironment,
            userId: Self.configurationValue(environment["LYNX_OTA_USER_ID"]),
            clientToken: token,
            storageDirectory: testStorageDirectory,
            candidateActivationEnabled: Self.booleanValue(
                environment["LYNX_OTA_CANDIDATE_MODE"]
                    ?? info["LynxOtaCandidateActivationEnabled"] as? String
            ),
            allowLocalHTTPForTest: isLocalHTTP,
            versionCode: Self.configurationValue(environment["LYNX_OTA_VERSIONCODE"])
        )
    }

    private static func configurationValue(_ value: String?) -> String? {
        guard let value else { return nil }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !trimmed.contains("$(") else { return nil }
        return trimmed
    }

    private static func booleanValue(_ value: String?) -> Bool {
        guard let value else { return false }
        return ["1", "true", "yes", "on"].contains(value.lowercased())
    }

    private static func isLoopbackHost(_ host: String?) -> Bool {
        guard let host else { return false }
        let normalized = host.lowercased()
        return normalized == "localhost" || normalized == "127.0.0.1" || normalized == "::1"
    }

}
