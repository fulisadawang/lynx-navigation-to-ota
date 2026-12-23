import Foundation
import Lynx

/**
 * AngularLynx iOS 原生能力模块统一注册与宿主事件转发入口。
 *
 * 宿主 App 在 `LynxShell.bootstrap()` 之前遍历 `moduleClasses` 注册到 `LynxRouter`，
 * 并挂接 `destroy(for:)` 确保 `LynxView` 销毁时释放所有监听器、媒体会话与系统控制器。
 */
public enum LynxAngularCapabilities {
    /** 全部 34 个 AngularLynx 原生能力模块类清单（不含已在 LynxShellKit 注册的 Crypto/WebSocket/Shell）。 */
    public static var moduleClasses: [AnyClass] {
        [
            // Storage
            LynxAngularSecureStorageModule.self,
            LynxAngularLocalStorageModule.self,
            LynxAngularSessionStorageModule.self,
            // Hardware
            LynxAngularBluetoothModule.self,
            LynxAngularNfcModule.self,
            LynxAngularWifiModule.self,
            LynxAngularGeolocationModule.self,
            LynxAngularMotionModule.self,
            LynxAngularPedometerModule.self,
            LynxAngularBiometricsModule.self,
            LynxAngularBarcodeScannerModule.self,
            // Audio
            LynxAngularAudioPlayerModule.self,
            LynxAngularAudioRecorderModule.self,
            // Device & Notifications
            LynxAngularNetworkModule.self,
            LynxAngularHapticsModule.self,
            LynxAngularClipboardModule.self,
            LynxAngularNotificationsModule.self,
            LynxAngularPushModule.self,
            // Media, Files & Personal Data
            LynxAngularImagePickerModule.self,
            LynxAngularPhotoLibraryModule.self,
            LynxAngularFilePickerModule.self,
            LynxAngularContactsModule.self,
            LynxAngularContactPickerModule.self,
            LynxAngularCalendarModule.self,
            // Sharing, Links & Shortcuts
            LynxAngularShareModule.self,
            LynxAngularShareTargetModule.self,
            LynxAngularLinkingModule.self,
            LynxAngularShortcutsModule.self,
            // Accounts, Purchases & Tracking
            LynxAngularWebAuthModule.self,
            LynxAngularAppleSignInModule.self,
            LynxAngularPurchasesModule.self,
            LynxAngularStoreReviewModule.self,
            LynxAngularTrackingModule.self,
            LynxAngularGoogleSignInModule.self,
        ]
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
