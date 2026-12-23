#if LYNX_SHELL_E2E_CORE_ONLY
import LynxShellKitE2ECore
#else
import LynxShellKit
#endif
import UIKit

/** Sample 启动时通过 AlokaLynx 零胶水统一门面 `LynxHost` 准备并激活 Runtime。 */
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    static let amapPrivacyAgreedKey = "lynx.amap.privacyAgreed"

#if DEBUG
    private var diagnosticProvider: LynxMonitorDiagnosticProvider?
    private var diagnosticSnapshotTimer: DispatchSourceTimer?
    private var lastDiagnosticSnapshot = ""
#endif

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let launchURL = launchOptions?[.url] as? URL
        let mapConsentGranted = ProcessInfo.processInfo.arguments.contains("--lynx-map-consent-granted")
            || UserDefaults.standard.bool(forKey: Self.amapPrivacyAgreedKey)

        LynxHost.prepare { config in
            config.launchURL = launchURL
            config.ota(SceneDelegate.makeOtaConfiguration())
            config.hostManagedBackGesture = false
            config.appHome { navigationController, _ in
                navigationController.popToRootViewController(animated: false)
                return true
            }
        }
        LynxHost.activate(
            consent: LynxPrivacyConsent(
                core: true,
                ota: true,
                map: mapConsentGranted,
                capabilities: true
            )
        )

#if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--lynx-monitor-diagnostic") {
            let provider = LynxMonitorDiagnosticProvider()
            diagnosticProvider = provider
            let result = LynxMonitor.install(
                LynxMonitorConfig(enabled: true, provider: provider, performanceSampleRate: 1)
            )
            NSLog("[LynxMonitor] 本地诊断 Provider 安装结果：%@", String(describing: result))
            startDiagnosticSnapshotLogging()
        }
#endif
        return true
    }

    func applicationWillTerminate(_ application: UIApplication) {
#if DEBUG
        stopDiagnosticSnapshotLogging()
#endif
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
    }

    /** APNs 的真实成功或失败结果通过 LynxHost 统一转发给已发现的能力插件。 */
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        LynxHost.handleDeviceToken(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        LynxHost.handlePushRegistrationError(error)
    }

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        LynxHost.handleRemoteNotification(userInfo)
        completionHandler(.noData)
    }

#if DEBUG
    /** 只在显式诊断启动参数下输出有界快照摘要，证明 Provider 实际收到事件。 */
    private func startDiagnosticSnapshotLogging() {
        stopDiagnosticSnapshotLogging()
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "com.lynxshell.monitor.snapshot"))
        timer.schedule(deadline: .now() + .milliseconds(500), repeating: .milliseconds(500))
        timer.setEventHandler { [weak self] in
            guard let self, let provider = self.diagnosticProvider else { return }
            let events = provider.snapshot()
            let grouped = Dictionary(grouping: events, by: { $0.eventType.rawValue })
                .map { "\($0.key)=\($0.value.count)" }
                .sorted()
                .joined(separator: ",")
            let diagnostics = LynxMonitor.diagnostics()
            let summary = "provider=ios.local_diagnostic;state=\(diagnostics.state);events=\(events.count);types=\(grouped.isEmpty ? "none" : grouped)"
            guard summary != self.lastDiagnosticSnapshot else { return }
            self.lastDiagnosticSnapshot = summary
            NSLog("[LynxMonitor] snapshot %@", summary)
            if ProcessInfo.processInfo.environment["LYNX_TEST_OTA_SIDECAR_REPORT"] == "1" {
                do {
                    let destination = FileManager.default.temporaryDirectory.appendingPathComponent("ota-sidecar-monitor.json")
                    try JSONEncoder().encode(events).write(to: destination, options: .atomic)
                } catch {
                    NSLog("[LynxMonitor] 本地 sidecar 报告写入失败")
                }
            }
        }
        diagnosticSnapshotTimer = timer
        timer.resume()
    }

    private func stopDiagnosticSnapshotLogging() {
        diagnosticSnapshotTimer?.cancel()
        diagnosticSnapshotTimer = nil
        lastDiagnosticSnapshot = ""
    }
#endif
}
