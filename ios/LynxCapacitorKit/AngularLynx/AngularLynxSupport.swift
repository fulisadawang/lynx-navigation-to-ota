import Foundation
import Lynx
import UIKit
import UserNotifications

/**
 * AngularLynx 原生能力模块通用基础设施：
 * - 上下文生命周期销毁注册表（随 LynxView 销毁统一回收监听、定时器与媒体会话）
 * - Info.plist TCC 权限说明键前置守卫（缺键时不触发系统 abort，返回结构化错误）
 * - UIKit 宿主 Window / TopViewController 查找与 GlobalEvent 分发
 * - Link / Shortcut / Push / ShareTarget / NotificationTap 全局事件中心
 */
protocol AngularLynxContextDestroyable: AnyObject {
    func angularLynxDestroy()
}

/** 跟踪每个 LynxContext 下绑定的可销毁模块，确保页面退出时统一清理。 */
final class AngularLynxContextRegistry {
    static let shared = AngularLynxContextRegistry()

    private let lock = NSLock()
    private let contextModules = NSMapTable<LynxContext, NSHashTable<AnyObject>>(
        keyOptions: [.weakMemory, .objectPointerPersonality],
        valueOptions: .strongMemory
    )
    private let activeContexts = NSHashTable<LynxContext>.weakObjects()

    private init() {}

    func register(_ module: AngularLynxContextDestroyable, for context: LynxContext?) {
        guard let context else { return }
        if context.hasLynxViewDestroyed {
            module.angularLynxDestroy()
            return
        }
        lock.lock()
        activeContexts.add(context)
        let bucket: NSHashTable<AnyObject>
        if let existing = contextModules.object(forKey: context) {
            bucket = existing
        } else {
            bucket = NSHashTable<AnyObject>.weakObjects()
            contextModules.setObject(bucket, forKey: context)
        }
        bucket.add(module)
        lock.unlock()
    }

    func unregister(_ module: AngularLynxContextDestroyable, for context: LynxContext?) {
        guard let context else { return }
        lock.lock()
        contextModules.object(forKey: context)?.remove(module)
        lock.unlock()
    }

    func trackContext(_ context: LynxContext?) {
        guard let context, !context.hasLynxViewDestroyed else { return }
        lock.lock()
        activeContexts.add(context)
        lock.unlock()
    }

    func destroy(for context: LynxContext) {
        lock.lock()
        let bucket = contextModules.object(forKey: context)
        contextModules.removeObject(forKey: context)
        activeContexts.remove(context)
        let targets = (bucket?.allObjects ?? []).compactMap { $0 as? AngularLynxContextDestroyable }
        lock.unlock()
        for target in targets {
            target.angularLynxDestroy()
        }
    }

    func broadcastGlobalEvent(_ name: String, params: [Any] = []) {
        lock.lock()
        let contexts = activeContexts.allObjects
        lock.unlock()
        guard !contexts.isEmpty else { return }
        DispatchQueue.main.async {
            for context in contexts {
                guard !context.hasLynxViewDestroyed, let view = context.getLynxView() else { continue }
                view.sendGlobalEvent(name, withParams: params)
            }
        }
    }
}

/** 统一检查 Info.plist 权限声明，防止缺失 UsageDescription 引发 iOS TCC 直接终止进程。 */
enum AngularLynxUsageGuard {
    static func hasUsageDescription(_ key: String) -> Bool {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: key) as? String else {
            return false
        }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && !trimmed.contains("$(")
    }

    static func usageDescription(_ key: String, fallback: String) -> String {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: key) as? String else {
            return fallback
        }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty || trimmed.contains("$(") {
            return fallback
        }
        return trimmed
    }

    static func missingKeyError(_ key: String, feature: String) -> [String: Any] {
        [
            "error": "unavailable",
            "message": "\(feature) requires \(key) in Info.plist.",
        ]
    }
}

/** UIKit 与 Lynx 事件派发辅助方法。 */
enum AngularLynxUIKitSupport {
    static func activeWindowScene() -> UIWindowScene? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first(where: { $0.activationState == .foregroundActive })
            ?? scenes.first(where: { $0.activationState == .foregroundInactive })
            ?? scenes.first
    }

    static func keyWindow() -> UIWindow? {
        if let scene = activeWindowScene() {
            if let key = scene.windows.first(where: { $0.isKeyWindow }) {
                return key
            }
            if let visible = scene.windows.first(where: { !$0.isHidden }) {
                return visible
            }
            return scene.windows.first
        }
        return nil
    }

    static func topViewController(from root: UIViewController? = nil) -> UIViewController? {
        var current = root ?? keyWindow()?.rootViewController
        while let vc = current {
            if let presented = vc.presentedViewController, !presented.isBeingDismissed {
                current = presented
            } else if let nav = vc as? UINavigationController, let visible = nav.visibleViewController {
                current = visible
            } else if let tab = vc as? UITabBarController, let selected = tab.selectedViewController {
                current = selected
            } else {
                break
            }
        }
        return current
    }

    static func sendEvent(_ name: String, payload: [String: Any], context: LynxContext?) {
        guard let context else { return }
        DispatchQueue.main.async {
            guard !context.hasLynxViewDestroyed, let view = context.getLynxView() else { return }
            view.sendGlobalEvent(name, withParams: [payload])
        }
    }

    static func sendEventParams(_ name: String, params: [Any], context: LynxContext?) {
        guard let context else { return }
        DispatchQueue.main.async {
            guard !context.hasLynxViewDestroyed, let view = context.getLynxView() else { return }
            view.sendGlobalEvent(name, withParams: params)
        }
    }

    static func parseHexColor(_ hex: String?) -> UIColor? {
        guard var text = hex?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else {
            return nil
        }
        if text.hasPrefix("#") { text.removeFirst() }
        if text.count == 3 {
            text = text.map { "\($0)\($0)" }.joined()
        }
        guard text.count == 6 || text.count == 8, let value = UInt64(text, radix: 16) else {
            return nil
        }
        if text.count == 6 {
            let r = CGFloat((value >> 16) & 0xFF) / 255.0
            let g = CGFloat((value >> 8) & 0xFF) / 255.0
            let b = CGFloat(value & 0xFF) / 255.0
            return UIColor(red: r, green: g, blue: b, alpha: 1.0)
        } else {
            let r = CGFloat((value >> 24) & 0xFF) / 255.0
            let g = CGFloat((value >> 16) & 0xFF) / 255.0
            let b = CGFloat((value >> 8) & 0xFF) / 255.0
            let a = CGFloat(value & 0xFF) / 255.0
            return UIColor(red: r, green: g, blue: b, alpha: a)
        }
    }

    static func safeFileName(_ raw: String?, fallback: String = "file") -> String {
        let base = URL(fileURLWithPath: raw ?? "").lastPathComponent
        let cleaned = base.replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: ":", with: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.isEmpty || cleaned == "." || cleaned == ".." {
            return fallback
        }
        return cleaned
    }
}

/** 外部深链与 Universal Link 队列中心。 */
final class AngularLynxLinkCenter {
    static let shared = AngularLynxLinkCenter()
    static let eventName = "angularLynxURL"

    private let lock = NSLock()
    private var queue: [String] = []
    private static let maxEntries = 50

    private init() {}

    func handleIncomingURL(_ url: URL) {
        let value = url.absoluteString
        guard !value.isEmpty else { return }
        lock.lock()
        queue.append(value)
        if queue.count > Self.maxEntries {
            queue.removeFirst(queue.count - Self.maxEntries)
        }
        lock.unlock()
        AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [["url": value]])
    }

    func takeURLs() -> [String] {
        lock.lock()
        defer { lock.unlock() }
        let items = queue
        queue.removeAll()
        return items
    }
}

/** 应用快捷方式队列中心。 */
final class AngularLynxShortcutCenter {
    static let shared = AngularLynxShortcutCenter()
    static let eventName = "angularLynxShortcut"

    private let lock = NSLock()
    private var queue: [[String: String]] = []
    private static let maxEntries = 50

    private init() {}

    func handleShortcut(id: String, route: String?) {
        guard !id.isEmpty else { return }
        var item = ["id": id]
        if let route, !route.isEmpty {
            item["route"] = route
        }
        lock.lock()
        queue.append(item)
        if queue.count > Self.maxEntries {
            queue.removeFirst(queue.count - Self.maxEntries)
        }
        lock.unlock()
        AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [item])
    }

    func takeShortcuts() -> [[String: String]] {
        lock.lock()
        defer { lock.unlock() }
        let items = queue
        queue.removeAll()
        return items
    }
}

/** APNs Token 与远程推送消息队列中心。 */
final class AngularLynxPushCenter {
    static let shared = AngularLynxPushCenter()
    static let eventName = "angularLynxPush"
    private static let timeoutSeconds: TimeInterval = 30
    private static let maxMessages = 50

    private let lock = NSLock()
    private var currentToken: String?
    private var tokenChanged = false
    private var round = 0
    private var waiters: [(round: Int, done: (String?, String?) -> Void)] = []
    private var messages: [[String: Any]] = []

    private init() {}

    func register(_ completion: @escaping (String?, String?) -> Void) {
        lock.lock()
        let shouldStart = waiters.isEmpty
        if shouldStart { round += 1 }
        let currentRound = round
        waiters.append((currentRound, completion))
        lock.unlock()

        guard shouldStart else { return }
        DispatchQueue.main.async {
            UIApplication.shared.registerForRemoteNotifications()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.timeoutSeconds) { [weak self] in
            self?.finish(round: currentRound, token: nil, error: "APNs registration timed out.")
        }
    }

    func unregister() {
        lock.lock()
        currentToken = nil
        tokenChanged = false
        lock.unlock()
        DispatchQueue.main.async {
            UIApplication.shared.unregisterForRemoteNotifications()
        }
    }

    func handlePushToken(_ token: String) {
        guard !token.isEmpty else { return }
        lock.lock()
        let changed = currentToken != nil && currentToken != token
        currentToken = token
        if changed { tokenChanged = true }
        lock.unlock()
        finish(round: nil, token: token, error: nil)
        if changed {
            AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [["token": token]])
        }
    }

    func handlePushError(_ message: String) {
        finish(round: nil, token: nil, error: message.isEmpty ? "Push registration failed." : message)
    }

    func handlePushNotification(_ userInfo: [AnyHashable: Any]) {
        var entry: [String: Any] = ["id": UUID().uuidString]
        if let aps = userInfo["aps"] as? [String: Any] {
            if let alert = aps["alert"] as? String {
                entry["body"] = alert
            } else if let alertDict = aps["alert"] as? [String: Any] {
                if let title = alertDict["title"] as? String { entry["title"] = title }
                if let body = alertDict["body"] as? String { entry["body"] = body }
            }
        }
        var customData: [String: Any] = [:]
        for (k, v) in userInfo {
            let key = String(describing: k)
            if key == "aps" { continue }
            if JSONSerialization.isValidJSONObject([key: v]) {
                customData[key] = v
            } else {
                customData[key] = String(describing: v)
            }
        }
        if !customData.isEmpty {
            entry["data"] = customData
        }
        lock.lock()
        messages.append(entry)
        if messages.count > Self.maxMessages {
            messages.removeFirst(messages.count - Self.maxMessages)
        }
        lock.unlock()
        AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [entry])
    }

    func take() -> [String: Any] {
        lock.lock()
        let takenMessages = messages
        messages.removeAll()
        let token = tokenChanged ? currentToken : nil
        tokenChanged = false
        lock.unlock()
        var result: [String: Any] = [
            "messages": takenMessages,
            "notifications": takenMessages,
        ]
        if let token {
            result["token"] = token
        }
        return result
    }

    private func finish(round targetRound: Int?, token: String?, error: String?) {
        lock.lock()
        let callbacks: [(round: Int, done: (String?, String?) -> Void)]
        if let targetRound {
            callbacks = waiters.filter { $0.round == targetRound }
            waiters.removeAll { $0.round == targetRound }
        } else {
            callbacks = waiters
            waiters.removeAll()
        }
        lock.unlock()
        for item in callbacks {
            item.done(token, error)
        }
    }
}

/** 本地通知点击事件队列中心。 */
final class AngularLynxNotificationTapCenter {
    static let shared = AngularLynxNotificationTapCenter()
    static let eventName = "angularLynxNotificationTap"

    private let lock = NSLock()
    private var taps: [[String: String]] = []

    private init() {}

    func recordTap(_ tap: [String: String]) {
        lock.lock()
        taps.append(tap)
        lock.unlock()
        AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [tap])
    }

    func takeTaps() -> [[String: String]] {
        lock.lock()
        defer { lock.unlock() }
        let items = taps
        taps.removeAll()
        return items
    }
}

/** 外部系统分享入站队列中心（同时支持 App Group 分享扩展目录与进程内转发）。 */
final class AngularLynxShareTargetCenter {
    static let shared = AngularLynxShareTargetCenter()
    static let eventName = "angularLynxShare"
    private static let folderName = "AngularLynxShares"
    private static let maxBytesPerTake = 20 * 1024 * 1024

    private let lock = NSLock()
    private var inMemoryShares: [[String: Any]] = []
    private var takenFolders = Set<String>()

    private init() {}

    func enqueue(_ share: [String: Any]) {
        lock.lock()
        inMemoryShares.append(share)
        lock.unlock()
        AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [share])
    }

    func take() -> ([[String: Any]], Bool) {
        lock.lock()
        var shares = inMemoryShares
        inMemoryShares.removeAll()
        lock.unlock()

        var more = false
        if let group = Bundle.main.object(forInfoDictionaryKey: "AngularLynxShareGroup") as? String,
           let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) {
            let folder = container.appendingPathComponent(Self.folderName, isDirectory: true)
            if let names = try? FileManager.default.contentsOfDirectory(atPath: folder.path) {
                var bytes = 0
                for name in names.sorted() where !name.hasPrefix(".") {
                    lock.lock()
                    let alreadyTaken = takenFolders.contains(name)
                    lock.unlock()
                    if alreadyTaken { continue }
                    let shareDir = folder.appendingPathComponent(name, isDirectory: true)
                    let size = Self.folderSize(shareDir)
                    if !shares.isEmpty, bytes + size > Self.maxBytesPerTake {
                        more = true
                        break
                    }
                    bytes += size
                    lock.lock()
                    takenFolders.insert(name)
                    lock.unlock()
                    if let read = Self.readShareFolder(shareDir) {
                        shares.append(read)
                    }
                    try? FileManager.default.removeItem(at: shareDir)
                }
            }
        }
        return (shares, more)
    }

    private static func folderSize(_ dir: URL) -> Int {
        let files = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { total, url in
            total + ((try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
        }
    }

    private static func readShareFolder(_ dir: URL) -> [String: Any]? {
        let metaURL = dir.appendingPathComponent("share.json")
        guard let data = try? Data(contentsOf: metaURL),
              let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return nil
        }
        var result: [String: Any] = [:]
        if let title = json["title"] as? String { result["title"] = title }
        if let text = json["text"] as? String { result["text"] = text }
        if let url = json["url"] as? String { result["url"] = url }
        var encodedFiles: [[String: Any]] = []
        if let files = json["files"] as? [[String: Any]] {
            for entry in files {
                guard let stored = entry["stored"] as? String ?? entry["name"] as? String else { continue }
                let fileURL = dir.appendingPathComponent(stored)
                guard let fileData = try? Data(contentsOf: fileURL) else { continue }
                encodedFiles.append([
                    "base64": fileData.base64EncodedString(),
                    "name": (entry["name"] as? String) ?? stored,
                    "type": (entry["type"] as? String) ?? "application/octet-stream",
                ])
            }
        }
        result["files"] = encodedFiles
        return result
    }
}

// MARK: - Google Sign-In (Pluggable Host SPI, zero third-party / TCC dependency)

/** 可选宿主 Google Sign-In 提供者协议；未注入第三方 SDK 时模块安全返回 unavailable。 */
public protocol AngularLynxGoogleSignInProvider: AnyObject {
    func signIn(options: [String: Any], completion: @escaping ([String: Any]) -> Void)
    func signOut(completion: @escaping ([String: Any]) -> Void)
}

final class AngularLynxGoogleSignInRegistry {
    static let shared = AngularLynxGoogleSignInRegistry()
    private let lock = NSLock()
    private var provider: AngularLynxGoogleSignInProvider?

    private init() {}

    func install(_ provider: AngularLynxGoogleSignInProvider?) {
        lock.lock()
        self.provider = provider
        lock.unlock()
    }

    func current() -> AngularLynxGoogleSignInProvider? {
        lock.lock()
        defer { lock.unlock() }
        return provider
    }
}

@objc(LynxAngularGoogleSignInModule)
public final class LynxAngularGoogleSignInModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxGoogleSignIn" }

    public static var methodLookup: [String: String] {
        [
            "available": NSStringFromSelector(#selector(available(_:))),
            "signIn": NSStringFromSelector(#selector(signIn(_:callback:))),
            "signOut": NSStringFromSelector(#selector(signOut(_:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func available(_ callback: @escaping LynxCallbackBlock) {
        callback(["available": AngularLynxGoogleSignInRegistry.shared.current() != nil])
    }

    @objc public func signIn(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard let provider = AngularLynxGoogleSignInRegistry.shared.current() else {
            callback(["error": "unavailable", "message": "Google Sign-In host provider is not configured."])
            return
        }
        provider.signIn(options: options) { result in
            callback(result)
        }
    }

    @objc public func signOut(_ callback: @escaping LynxCallbackBlock) {
        guard let provider = AngularLynxGoogleSignInRegistry.shared.current() else {
            callback(["error": "unavailable", "message": "Google Sign-In host provider is not configured."])
            return
        }
        provider.signOut { result in
            callback(result)
        }
    }
}
