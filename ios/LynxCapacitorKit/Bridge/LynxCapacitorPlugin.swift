import Foundation
import Lynx
import UIKit

/**
 * `LynxCapacitorKit` 对 `LynxHost` 暴露的零编译耦合自动装配桥。
 *
 * `LynxHost.activate()` 通过 `NSClassFromString("AlokaLynxCapacitorPlugin")` 发现本类：
 * 1. 自动安装内置默认 `SystemUIAdapter`（消费 `LynxRouter.systemUIHandle(for:)` 闭包桥，彻底消灭宿主 55 行胶水）；
 * 2. 返回 `LynxCapacitorModule` 与当前已编入 Subspec 的全部 `AngularLynx*` 模块类及统一 `destroy(for:)`；
 * 3. 接管 `handleLegacyMedia`、冷热启动深链、APNs Token / 远程通知与桌面快捷方式转发。
 */
@objc(AlokaLynxCapacitorPlugin)
@objcMembers
public final class LynxCapacitorPlugin: NSObject {
    private static let lock = NSLock()
    private static var installed = false
    private static var defaultHostProvider: DefaultSystemUIHostProvider?

    private override init() {
        super.init()
    }

    /** 由 `LynxHost.activate()` 在主线程反射调用。 */
    @objc(activateWithHostBridge:)
    public static func activate(withHostBridge hostBridge: NSDictionary) -> NSDictionary {
        if let resolver = hostBridge["resolveSystemUI"] as? (LynxView) -> [String: Any]? {
            let provider = DefaultSystemUIHostProvider(resolver: resolver)
            lock.lock()
            defaultHostProvider = provider
            lock.unlock()
            if LynxCapacitorHostRegistry.current() == nil {
                LynxCapacitorModule.installHostProvider(provider)
            }
        }

        if let launchURL = hostBridge["launchURL"] as? URL {
            LynxCapacitorModule.setLaunchUrl(launchURL.absoluteString)
            LynxAngularCapabilities.handleIncomingURL(launchURL)
        } else if LynxNativeCapabilityRuntime.globalLaunchURL() == nil {
            LynxCapacitorModule.setLaunchUrl(nil)
        }

        let angularModules = LynxAngularCapabilities.moduleClasses
        let allModules: [AnyClass] = [LynxCapacitorModule.self] + angularModules

        let destroyHandler: (LynxContext) -> Void = { context in
            LynxCapacitorModule.destroy(for: context)
            LynxAngularCapabilities.destroy(for: context)
        }

        let mediaHandler: (LynxContext, String, String, @escaping LynxCallbackBlock) -> Void = {
            context, method, optionsJSON, callback in
            LynxCapacitorModule.handleLegacyMedia(
                for: context,
                method: method,
                optionsJSON: optionsJSON,
                callback: callback
            )
        }

        lock.lock()
        installed = true
        lock.unlock()

        return [
            "pluginId": "capacitor",
            "moduleClasses": allModules,
            "destroyHandler": destroyHandler,
            "mediaHandler": mediaHandler,
            "angularModulesCount": angularModules.count,
            "subspecs": installedSubspecs(),
        ]
    }

    /** 冷启动 URL 记录（同时写入 getLaunchUrl 与 AngularLynxLinking）。 */
    @objc(handleLaunchURL:)
    public static func handleLaunchURL(_ url: URL) {
        LynxCapacitorModule.setLaunchUrl(url.absoluteString)
        LynxAngularCapabilities.handleIncomingURL(url)
    }

    /** 运行期深链 / Universal Link 转发。 */
    @objc(handleOpenURL:)
    public static func handleOpenURL(_ url: URL) {
        if LynxNativeCapabilityRuntime.globalLaunchURL() == nil {
            LynxCapacitorModule.setLaunchUrl(url.absoluteString)
        }
        LynxCapacitorModule.emitAppUrlOpen(url.absoluteString)
        LynxAngularCapabilities.handleIncomingURL(url)
    }

    /** APNs DeviceToken `Data` 转发（自动格式化为小写十六进制字符串，不伪造 token）。 */
    @objc(handleDeviceToken:)
    public static func handleDeviceToken(_ data: Data) {
        let token = data.map { String(format: "%02x", $0) }.joined()
        LynxCapacitorModule.emitPushRegistration(token: token)
        LynxAngularCapabilities.handlePushToken(token)
    }

    /** APNs 注册失败转发。 */
    @objc(handlePushError:)
    public static func handlePushError(_ message: String) {
        LynxCapacitorModule.emitPushRegistrationError(message)
        LynxAngularCapabilities.handlePushError(message)
    }

    /** 远程通知载荷转发。 */
    @objc(handleRemoteNotification:)
    public static func handleRemoteNotification(_ userInfo: NSDictionary) {
        let payload = (userInfo as? [AnyHashable: Any]) ?? [:]
        LynxCapacitorModule.emitPushNotification(payload)
        LynxAngularCapabilities.handlePushNotification(payload)
    }

    /** 桌面快捷方式转发。 */
    @objc(handleShortcutPayload:)
    public static func handleShortcutPayload(_ payload: NSDictionary) {
        guard let id = payload["id"] as? String, !id.isEmpty else { return }
        LynxAngularCapabilities.handleShortcut(id: id, route: payload["route"] as? String)
    }

    /** 返回当前已编译进二进制的 `LynxCapacitorKit` Subspec 列表。 */
    public static func installedSubspecs() -> [String] {
        var list = ["Core"]
        let probes: [(subspec: String, className: String)] = [
            ("Media", "LynxAngularImagePickerModule"),
            ("Location", "LynxAngularGeolocationModule"),
            ("Biometrics", "LynxAngularBiometricsModule"),
            ("Bluetooth", "LynxAngularBluetoothModule"),
            ("NFC", "LynxAngularNfcModule"),
            ("ContactsCalendar", "LynxAngularContactsModule"),
            ("Accounts", "LynxAngularAppleSignInModule"),
            ("Tracking", "LynxAngularTrackingModule"),
        ]
        for probe in probes where NSClassFromString(probe.className) != nil {
            list.append(probe.subspec)
        }
        return list
    }

    /** 诊断快照（供 `LynxHost.diagnose()` 与 `Doctor` Tab 读取）。 */
    @objc(diagnose)
    public static func diagnose() -> NSDictionary {
        lock.lock()
        let isInstalled = installed
        lock.unlock()
        return [
            "id": "capacitor",
            "installed": isInstalled,
            "angularModulesCount": LynxAngularCapabilities.moduleClasses.count,
            "subspecs": installedSubspecs(),
            "hostConfigured": LynxCapacitorHostRegistry.current() != nil,
        ]
    }
}

// MARK: - Built-in Default SystemUIAdapter

private final class DefaultSystemUIHostProvider: LynxCapacitorHostProvider {
    let supportedMethods: [String: [String]] = [
        "StatusBar": ["getInfo", "setStyle", "hide", "show"],
        "SystemBars": ["setStyle"],
        "SafeArea": ["setSystemBarsStyle", "hideSystemBars", "showSystemBars"],
        "ScreenOrientation": ["orientation", "lock", "unlock"],
        "Keyboard": ["setStyle"],
    ]

    private let resolver: (LynxView) -> [String: Any]?
    private let hosts = NSMapTable<LynxContext, DefaultSystemUIAdapter>.weakToStrongObjects()

    init(resolver: @escaping (LynxView) -> [String: Any]?) {
        self.resolver = resolver
    }

    func host(for context: LynxContext) -> AnyObject? {
        precondition(Thread.isMainThread, "SystemUI host 必须在主线程解析")
        if let existing = hosts.object(forKey: context) {
            return existing.isAvailable ? existing : nil
        }
        guard let view = context.getLynxView(),
              let actions = resolver(view) else {
            return nil
        }
        let adapter = DefaultSystemUIAdapter(actions: actions)
        guard adapter.isAvailable else { return nil }
        hosts.setObject(adapter, forKey: context)
        return adapter
    }

    func releaseHost(for context: LynxContext) {
        precondition(Thread.isMainThread, "SystemUI host 必须在主线程释放")
        hosts.object(forKey: context)?.restore()
        hosts.removeObject(forKey: context)
    }
}

private final class DefaultSystemUIAdapter: LynxCapacitorStatusBarHost,
    LynxCapacitorSystemBarsHost,
    LynxCapacitorOrientationHost,
    LynxCapacitorKeyboardHost
{
    private let actions: [String: Any]

    init(actions: [String: Any]) {
        self.actions = actions
    }

    var isAvailable: Bool {
        (actions["isAvailable"] as? () -> Bool)?() ?? false
    }

    func restore() {
        (actions["restore"] as? () -> Void)?()
    }

    func capacitorStatusBarInfo() -> [String: Any] {
        (actions["statusBarInfo"] as? () -> [String: Any])?() ?? ["available": false]
    }

    func setCapacitorStatusBarVisible(_ visible: Bool) {
        _ = (actions["setStatusBarVisible"] as? (Bool) -> Bool)?(visible)
    }

    func setCapacitorStatusBarStyle(_ value: String) -> Bool {
        (actions["setSystemBarsStyle"] as? (String) -> Bool)?(value) ?? false
    }

    func setCapacitorStatusBarColor(_ value: String) -> Bool {
        _ = value
        return false
    }

    func setCapacitorStatusBarOverlay(_ overlay: Bool) {
        _ = overlay
    }

    func setCapacitorSystemBarsStyle(_ value: String) -> Bool {
        (actions["setSystemBarsStyle"] as? (String) -> Bool)?(value) ?? false
    }

    func setCapacitorSystemBarsVisible(_ visible: Bool) {
        _ = (actions["setSystemBarsVisible"] as? (Bool, String) -> Bool)?(visible, "all")
    }

    func setCapacitorSafeAreaVisible(_ visible: Bool, type: String) -> Bool {
        (actions["setSystemBarsVisible"] as? (Bool, String) -> Bool)?(visible, type) ?? false
    }

    func applyCapacitorOrientation(
        _ value: String,
        completion: @escaping (Result<[String: Any], Error>) -> Void
    ) {
        guard let fn = actions["setOrientation"] as? (String, @escaping ([String: Any]?, Error?) -> Void) -> Void else {
            completion(.failure(NSError(
                domain: "LynxSystemUI",
                code: 1002,
                userInfo: [NSLocalizedDescriptionKey: "SystemUI handle 不可用"]
            )))
            return
        }
        fn(value) { payload, error in
            if let error {
                completion(.failure(error))
            } else {
                completion(.success(payload ?? [:]))
            }
        }
    }

    func clearCapacitorOrientation(completion: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let fn = actions["clearOrientation"] as? (@escaping ([String: Any]?, Error?) -> Void) -> Void else {
            completion(.failure(NSError(
                domain: "LynxSystemUI",
                code: 1002,
                userInfo: [NSLocalizedDescriptionKey: "SystemUI handle 不可用"]
            )))
            return
        }
        fn { payload, error in
            if let error {
                completion(.failure(error))
            } else {
                completion(.success(payload ?? ["unlocked": true]))
            }
        }
    }

    func setCapacitorKeyboardStyle(_ value: String) -> Bool {
        (actions["setKeyboardStyle"] as? (String) -> Bool)?(value) ?? false
    }

    func showCapacitorKeyboard() -> Bool { false }

    func setCapacitorKeyboardAccessoryBarVisible(_ visible: Bool) -> Bool {
        _ = visible
        return false
    }
}
