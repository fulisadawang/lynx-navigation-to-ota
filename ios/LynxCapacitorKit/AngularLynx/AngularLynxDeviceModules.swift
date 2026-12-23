import Foundation
import Lynx
import Network
import UIKit
import UserNotifications

/**
 * AngularLynx 设备与通知类原生能力模块：
 * - AngularLynxNetwork（NWPathMonitor 状态查询与实时事件广播）
 * - AngularLynxHaptics（UIImpact / UINotification / UISelection 震动反馈）
 * - AngularLynxClipboard（UIPasteboard.general 读写与无弹窗检测）
 * - AngularLynxNotifications（UNUserNotificationCenter 本地通知管理）
 * - AngularLynxPush（APNs Token 注册与远程推送事件队列）
 */

// MARK: - Network

@objc(LynxAngularNetworkModule)
public final class LynxAngularNetworkModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxNetwork" }
    private static let eventName = "angularLynxNetwork"

    public static var methodLookup: [String: String] {
        [
            "status": NSStringFromSelector(#selector(status(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.network")
    private var monitor: NWPathMonitor?
    private var currentStatus: [String: Any] = [
        "online": true,
        "connected": true,
        "type": "unknown",
        "expensive": false,
        "constrained": false,
    ]
    private var destroyed = false

    public override init() {
        super.init()
        startMonitor()
    }

    public init(param: Any) {
        super.init()
        startMonitor()
        _ = param
    }

    public required init(lynxContext: LynxContext) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        startMonitor()
    }

    public required init(lynxContext: LynxContext, withParam param: Any) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        startMonitor()
        _ = param
    }

    public func destroy() {
        AngularLynxContextRegistry.shared.unregister(self, for: lynxContext)
        angularLynxDestroy()
    }

    func angularLynxDestroy() {
        queue.async {
            guard !self.destroyed else { return }
            self.destroyed = true
            self.monitor?.cancel()
            self.monitor = nil
            self.lynxContext = nil
        }
    }

    @objc public func status(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            callback(self.currentStatus)
        }
    }

    private func startMonitor() {
        let pathMonitor = NWPathMonitor()
        pathMonitor.pathUpdateHandler = { [weak self] path in
            guard let self, !self.destroyed else { return }
            let online = path.status == .satisfied
            let type: String
            if !online {
                type = "none"
            } else if path.usesInterfaceType(.wifi) {
                type = "wifi"
            } else if path.usesInterfaceType(.cellular) {
                type = "cellular"
            } else if path.usesInterfaceType(.wiredEthernet) {
                type = "wired"
            } else {
                type = "other"
            }
            let payload: [String: Any] = [
                "online": online,
                "connected": online,
                "type": type,
                "expensive": path.isExpensive,
                "constrained": path.isConstrained,
            ]
            self.currentStatus = payload
            AngularLynxUIKitSupport.sendEvent(Self.eventName, payload: payload, context: self.lynxContext)
        }
        monitor = pathMonitor
        pathMonitor.start(queue: queue)
    }
}

// MARK: - Haptics

@objc(LynxAngularHapticsModule)
public final class LynxAngularHapticsModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxHaptics" }

    public static var methodLookup: [String: String] {
        [
            "impact": NSStringFromSelector(#selector(impact(_:callback:))),
            "notification": NSStringFromSelector(#selector(notification(_:callback:))),
            "selection": NSStringFromSelector(#selector(selection(_:))),
        ]
    }

    private var impacts: [UIImpactFeedbackGenerator.FeedbackStyle: UIImpactFeedbackGenerator] = [:]
    private lazy var notificationGenerator = UINotificationFeedbackGenerator()
    private lazy var selectionGenerator = UISelectionFeedbackGenerator()

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func impact(_ style: String, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let feedbackStyle = Self.impactStyle(style)
            let generator = self.impacts[feedbackStyle] ?? UIImpactFeedbackGenerator(style: feedbackStyle)
            self.impacts[feedbackStyle] = generator
            generator.impactOccurred()
            generator.prepare()
            callback([:])
        }
    }

    @objc public func notification(_ type: String, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            self.notificationGenerator.notificationOccurred(Self.notificationType(type))
            self.notificationGenerator.prepare()
            callback([:])
        }
    }

    @objc public func selection(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            self.selectionGenerator.selectionChanged()
            self.selectionGenerator.prepare()
            callback([:])
        }
    }

    private static func impactStyle(_ name: String) -> UIImpactFeedbackGenerator.FeedbackStyle {
        switch name.lowercased() {
        case "light": return .light
        case "heavy": return .heavy
        case "soft": return .soft
        case "rigid": return .rigid
        default: return .medium
        }
    }

    private static func notificationType(_ name: String) -> UINotificationFeedbackGenerator.FeedbackType {
        switch name.lowercased() {
        case "warning": return .warning
        case "error": return .error
        default: return .success
        }
    }
}

// MARK: - Clipboard

@objc(LynxAngularClipboardModule)
public final class LynxAngularClipboardModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxClipboard" }

    public static var methodLookup: [String: String] {
        [
            "getText": NSStringFromSelector(#selector(getText(_:))),
            "setText": NSStringFromSelector(#selector(setText(_:callback:))),
            "hasText": NSStringFromSelector(#selector(hasText(_:))),
            "getString": NSStringFromSelector(#selector(getString(_:))),
            "setString": NSStringFromSelector(#selector(setString(_:callback:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func getText(_ callback: @escaping LynxCallbackBlock) {
        getString(callback)
    }

    @objc public func getString(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let pasteboard = UIPasteboard.general
            let value = pasteboard.hasStrings ? (pasteboard.string ?? "") : ""
            callback(["value": value, "text": value])
        }
    }

    @objc public func setText(_ text: String, callback: @escaping LynxCallbackBlock) {
        setString(text, callback: callback)
    }

    @objc public func setString(_ text: String, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            callback([:])
        }
    }

    @objc public func hasText(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let has = UIPasteboard.general.hasStrings
            callback(["hasText": has, "value": has])
        }
    }
}

// MARK: - Local Notifications

@objc(LynxAngularNotificationsModule)
public final class LynxAngularNotificationsModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxNotifications" }

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "schedule": NSStringFromSelector(#selector(schedule(_:callback:))),
            "cancel": NSStringFromSelector(#selector(cancel(_:callback:))),
            "cancelAll": NSStringFromSelector(#selector(cancelAll(_:))),
            "pending": NSStringFromSelector(#selector(pending(_:))),
            "setBadgeCount": NSStringFromSelector(#selector(setBadgeCount(_:callback:))),
            "take": NSStringFromSelector(#selector(take(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    public required init(lynxContext: LynxContext) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
    }

    public required init(lynxContext: LynxContext, withParam param: Any) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        _ = param
    }

    public func destroy() {
        AngularLynxContextRegistry.shared.unregister(self, for: lynxContext)
        angularLynxDestroy()
    }

    func angularLynxDestroy() {
        lynxContext = nil
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            callback(["permission": Self.permissionName(settings.authorizationStatus)])
        }
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { _, _ in
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                callback(["permission": Self.permissionName(settings.authorizationStatus)])
            }
        }
    }

    @objc public func schedule(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let identifier = (options["id"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? UUID().uuidString
        let content = UNMutableNotificationContent()
        content.title = (options["title"] as? String) ?? ""
        content.body = (options["body"] as? String) ?? ""
        if let subtitle = options["subtitle"] as? String { content.subtitle = subtitle }
        if (options["sound"] as? Bool) ?? true { content.sound = .default }
        if let badge = options["badge"] as? NSNumber { content.badge = badge }
        var userInfo: [String: Any] = ["angularLynxNotification": true]
        if let route = options["route"] as? String { userInfo["angularLynxNotificationRoute"] = route }
        if let data = options["data"] as? String { userInfo["angularLynxNotificationData"] = data }
        content.userInfo = userInfo

        let trigger: UNNotificationTrigger?
        if let delaySeconds = (options["delaySeconds"] as? NSNumber)?.doubleValue, delaySeconds > 0 {
            trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, delaySeconds), repeats: false)
        } else if let atMs = (options["at"] as? NSNumber)?.doubleValue {
            let interval = (atMs / 1000.0) - Date().timeIntervalSince1970
            trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, interval), repeats: false)
        } else {
            trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
        }

        let request = UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { error in
            if let error {
                callback(["error": "failed", "message": error.localizedDescription])
            } else {
                callback(["id": identifier])
            }
        }
    }

    @objc public func cancel(_ target: Any, callback: @escaping LynxCallbackBlock) {
        let id: String?
        if let str = target as? String {
            id = str
        } else if let dict = target as? [String: Any] {
            id = dict["id"] as? String
        } else {
            id = nil
        }
        if let id, !id.isEmpty {
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
            UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
        }
        callback([:])
    }

    @objc public func cancelAll(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        callback([:])
    }

    @objc public func pending(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
            let items: [[String: Any]] = requests.map { req in
                [
                    "id": req.identifier,
                    "title": req.content.title,
                    "body": req.content.body,
                ]
            }
            callback(["notifications": items])
        }
    }

    @objc public func setBadgeCount(_ count: Double, callback: @escaping LynxCallbackBlock) {
        let value = max(0, Int(count))
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(value) { error in
                if let error {
                    callback(["error": "failed", "message": error.localizedDescription])
                } else {
                    callback([:])
                }
            }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = value
                callback([:])
            }
        }
    }

    @objc public func take(_ callback: @escaping LynxCallbackBlock) {
        callback(["taps": AngularLynxNotificationTapCenter.shared.takeTaps()])
    }

    private static func permissionName(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .authorized, .provisional, .ephemeral: return "granted"
        case .denied: return "denied"
        case .notDetermined: return "undetermined"
        @unknown default: return "denied"
        }
    }
}

// MARK: - Push Notifications

@objc(LynxAngularPushModule)
public final class LynxAngularPushModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxPush" }

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "register": NSStringFromSelector(#selector(register(_:))),
            "unregister": NSStringFromSelector(#selector(unregister(_:))),
            "takeNotifications": NSStringFromSelector(#selector(takeNotifications(_:))),
            "take": NSStringFromSelector(#selector(take(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    public required init(lynxContext: LynxContext) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
    }

    public required init(lynxContext: LynxContext, withParam param: Any) {
        self.lynxContext = lynxContext
        super.init()
        AngularLynxContextRegistry.shared.register(self, for: lynxContext)
        _ = param
    }

    public func destroy() {
        AngularLynxContextRegistry.shared.unregister(self, for: lynxContext)
        angularLynxDestroy()
    }

    func angularLynxDestroy() {
        lynxContext = nil
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let permission: String
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral: permission = "granted"
            case .denied: permission = "denied"
            case .notDetermined: permission = "undetermined"
            @unknown default: permission = "denied"
            }
            callback(["permission": permission])
        }
    }

    @objc public func register(_ callback: @escaping LynxCallbackBlock) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { granted, error in
            if let error {
                callback(["error": "failed", "message": error.localizedDescription])
                return
            }
            guard granted else {
                callback(["error": "denied", "message": "Push notification permission was denied."])
                return
            }
            AngularLynxPushCenter.shared.register { token, regError in
                if let token {
                    callback(["token": token])
                } else {
                    callback(["error": "failed", "message": regError ?? "Push registration failed."])
                }
            }
        }
    }

    @objc public func unregister(_ callback: @escaping LynxCallbackBlock) {
        AngularLynxPushCenter.shared.unregister()
        callback([:])
    }

    @objc public func takeNotifications(_ callback: @escaping LynxCallbackBlock) {
        callback(AngularLynxPushCenter.shared.take())
    }

    @objc public func take(_ callback: @escaping LynxCallbackBlock) {
        callback(AngularLynxPushCenter.shared.take())
    }
}
