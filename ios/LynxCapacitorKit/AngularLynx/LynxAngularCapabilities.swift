import Foundation
import Lynx

/**
 * AngularLynx iOS 原生能力模块统一注册与宿主事件转发入口。
 *
 * 通过 `NSClassFromString` 反射发现当前已编入 Subspec 的模块类，确保 `LynxCapacitorKit/Core`
 * 单独编译时零敏感权限符号耦合，安装 `All` 时完整返回全部 34 个模块。
 */
public enum LynxAngularCapabilities {
    /** 全部 34 个 AngularLynx 原生能力模块 Objective-C 运行时类名清单。 */
    public static let allKnownModuleClassNames: [String] = [
        // Storage (Core)
        "LynxAngularSecureStorageModule",
        "LynxAngularLocalStorageModule",
        "LynxAngularSessionStorageModule",
        // Hardware (Bluetooth / NFC / Location / Biometrics / Media)
        "LynxAngularBluetoothModule",
        "LynxAngularNfcModule",
        "LynxAngularWifiModule",
        "LynxAngularGeolocationModule",
        "LynxAngularMotionModule",
        "LynxAngularPedometerModule",
        "LynxAngularBiometricsModule",
        "LynxAngularBarcodeScannerModule",
        // Audio (Media)
        "LynxAngularAudioPlayerModule",
        "LynxAngularAudioRecorderModule",
        // Device & Notifications (Core)
        "LynxAngularNetworkModule",
        "LynxAngularHapticsModule",
        "LynxAngularClipboardModule",
        "LynxAngularNotificationsModule",
        "LynxAngularPushModule",
        // Media, Files & Personal Data (Media / ContactsCalendar)
        "LynxAngularImagePickerModule",
        "LynxAngularPhotoLibraryModule",
        "LynxAngularFilePickerModule",
        "LynxAngularContactsModule",
        "LynxAngularContactPickerModule",
        "LynxAngularCalendarModule",
        // Sharing, Links & Shortcuts (Core)
        "LynxAngularShareModule",
        "LynxAngularShareTargetModule",
        "LynxAngularLinkingModule",
        "LynxAngularShortcutsModule",
        // Accounts, Purchases & Tracking (Accounts / Tracking / Core)
        "LynxAngularWebAuthModule",
        "LynxAngularAppleSignInModule",
        "LynxAngularPurchasesModule",
        "LynxAngularStoreReviewModule",
        "LynxAngularTrackingModule",
        "LynxAngularGoogleSignInModule",
    ]

    /** 当前进程内已编入 Subspec 的全部 AngularLynx 原生能力模块类清单。 */
    public static var moduleClasses: [AnyClass] {
        allKnownModuleClassNames.compactMap { NSClassFromString($0) }
    }

    /** LynxView 销毁时由 LynxRouter.onViewDestroy 触发，幂等清理该上下文下所有模块资源。 */
    public static func destroy(for context: LynxContext) {
        AngularLynxContextRegistry.shared.destroy(for: context)
    }

    /** 转发冷启动或运行期深链 / Universal Link 给 AngularLynxLinking。 */
    public static func handleIncomingURL(_ url: URL) {
        AngularLynxLinkCenter.shared.handleIncomingURL(url)
    }

    /** 转发应用快捷方式给 AngularLynxShortcuts。 */
    public static func handleShortcut(id: String, route: String? = nil) {
        AngularLynxShortcutCenter.shared.handleShortcut(id: id, route: route)
    }

    /** 转发 APNs 成功注册的十六进制 Device Token 给 AngularLynxPush。 */
    public static func handlePushToken(_ token: String) {
        AngularLynxPushCenter.shared.handlePushToken(token)
    }

    /** 转发 APNs 注册失败原因给 AngularLynxPush。 */
    public static func handlePushError(_ message: String) {
        AngularLynxPushCenter.shared.handlePushError(message)
    }

    /** 转发远程推送载荷给 AngularLynxPush。 */
    public static func handlePushNotification(_ userInfo: [AnyHashable: Any]) {
        AngularLynxPushCenter.shared.handlePushNotification(userInfo)
    }

    /** 转发外部入站共享数据给 AngularLynxShareTarget。 */
    public static func handleIncomingShare(_ payload: [String: Any]) {
        AngularLynxShareTargetCenter.shared.enqueue(payload)
    }

    /** 注入宿主自定义 Google Sign-In Provider（默认 nil，调用返回 unavailable）。 */
    public static func installGoogleSignInProvider(_ provider: AngularLynxGoogleSignInProvider?) {
        AngularLynxGoogleSignInRegistry.shared.install(provider)
    }
}
