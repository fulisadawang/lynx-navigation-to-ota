import BackgroundTasks
import Foundation
import UIKit
import UserNotifications

/**
 * iOS 自研核心通知与后台能力（`LynxCapacitorKit/Core` Subspec）。
 *
 * `Contacts` / `Calendar` 拆入 `ContactsCalendar` Subspec，`Geolocation` / `Motion`
 * 拆入 `Location` Subspec，保持 `Core` 零敏感 TCC 框架链接。
 */
enum LynxNativeProviderCapabilities {
    typealias Completion = (LynxNativeCapabilityResult) -> Void
    typealias EventSender = (String) -> Void

    static let pendingLock = NSLock()
    private static var pendingOperations: [String: PendingOperation] = [:]
    private static var notificationPermissionRequestID: String?

    private static let notificationQueue = DispatchQueue(label: "lynx.native.notifications", qos: .utility)

    private static var backgroundIdentifiers = Set<String>()
    private static var notificationSenders: [String: EventSender] = [:]

    private static let localNotificationMarkerKey = "_lynx_native_owner"
    private static let localNotificationMarkerValue = "local"
    private static let localNotificationOwnerIDKey = "_lynx_native_owner_id"
    private static let localNotificationIDKey = "_lynx_native_notification_id"
    private static let localNotificationIdentifierPrefix = "lynx.native.local."
    private static let backgroundPayloadPrefix = "lynx.native.background."

    private static let coreSupportedMethods: [String: Set<String>] = [
        "LocalNotifications": ["checkPermissions", "requestPermissions", "schedule", "getPending", "cancel", "getDeliveredNotifications", "createChannel", "listChannels"],
        "PushNotifications": ["checkPermissions", "requestPermissions", "register"],
        "BackgroundRunner": ["checkPermissions", "requestPermissions", "dispatchEvent"],
    ]

    static func dispatch(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: EventSender?,
        completion: @escaping Completion
    ) -> Bool {
        guard coreSupportedMethods[call.pluginId] != nil else { return false }
        guard coreSupportedMethods[call.pluginId]?.contains(call.methodName) == true else {
            completion(.failure(
                "UNSUPPORTED",
                "\(call.pluginId).\(call.methodName) 尚未接入当前 iOS Module"
            ))
            return true
        }

        switch call.pluginId {
        case "LocalNotifications":
            dispatchLocalNotifications(call, presenter: presenter, eventSender: eventSender, completion: completion)
        case "PushNotifications":
            dispatchPushNotifications(call, presenter: presenter, completion: completion)
        case "BackgroundRunner":
            dispatchBackgroundRunner(call, presenter: presenter, eventSender: eventSender, completion: completion)
        default:
            return false
        }
        return true
    }

    static func release(ownerID: String) {
        let operations: [PendingOperation] = pendingLock.withProviderLock {
            let matching = pendingOperations.filter { $0.value.ownerID == ownerID }
            matching.keys.forEach { pendingOperations.removeValue(forKey: $0) }
            if let permissionID = notificationPermissionRequestID,
               matching[permissionID] != nil {
                notificationPermissionRequestID = nil
            }
            return Array(matching.values)
        }
        operations.forEach { operation in
            operation.timeout?.cancel()
            operation.cancelResource()
            operation.completion.call(.failure("MODULE_DESTROYED", "iOS Native Module 已销毁，请求已取消"))
        }
        notificationSenders.removeValue(forKey: ownerID)
    }

    static func releaseAll() {
        let operations: [PendingOperation] = pendingLock.withProviderLock {
            let values = Array(pendingOperations.values)
            pendingOperations.removeAll()
            notificationPermissionRequestID = nil
            return values
        }
        operations.forEach { operation in
            operation.timeout?.cancel()
            operation.cancelResource()
            operation.completion.call(.failure("MODULE_DESTROYED", "iOS Native Module 已销毁，请求已取消"))
        }
        if let delegate = notificationDelegate,
           UNUserNotificationCenter.current().delegate === delegate {
            UNUserNotificationCenter.current().delegate = nil
        }
        notificationDelegate = nil
        notificationSenders.removeAll()
    }

    // MARK: - Pending owner

    final class CompletionOnce {
        private let lock = NSLock()
        private var finished = false
        private let callback: Completion

        init(_ callback: @escaping Completion) {
            self.callback = callback
        }

        func call(_ result: LynxNativeCapabilityResult) {
            let shouldCall = lock.withProviderLock { () -> Bool in
                guard !finished else { return false }
                finished = true
                return true
            }
            guard shouldCall else { return }
            callback(result)
        }
    }

    final class PendingOperation {
        let ownerID: String?
        let completion: CompletionOnce
        let cancelResource: () -> Void
        var timeout: DispatchWorkItem?

        init(ownerID: String?, completion: @escaping Completion, cancelResource: @escaping () -> Void) {
            self.ownerID = ownerID
            self.completion = CompletionOnce(completion)
            self.cancelResource = cancelResource
        }
    }

    @discardableResult
    static func makePending(
        ownerID: String? = nil,
        timeout: TimeInterval,
        timeoutResult: @escaping () -> LynxNativeCapabilityResult,
        cancelResource: @escaping () -> Void,
        completion: @escaping Completion
    ) -> String {
        let id = UUID().uuidString
        let operation = PendingOperation(ownerID: ownerID, completion: completion, cancelResource: cancelResource)
        pendingLock.withProviderLock {
            pendingOperations[id] = operation
        }
        let timeoutWork = DispatchWorkItem {
            finishPending(id, result: timeoutResult(), cancelResource: true)
        }
        operation.timeout = timeoutWork
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout, execute: timeoutWork)
        return id
    }

    static func finishPending(
        _ id: String,
        result: LynxNativeCapabilityResult,
        cancelResource: Bool = false
    ) {
        let operation = pendingLock.withProviderLock { pendingOperations.removeValue(forKey: id) }
        guard let operation else { return }
        operation.timeout?.cancel()
        if cancelResource { operation.cancelResource() }
        let deliver = { operation.completion.call(result) }
        if Thread.isMainThread {
            deliver()
        } else {
            DispatchQueue.main.async(execute: deliver)
        }
    }

    static func sceneAvailable(_ presenter: UIViewController?) -> Bool {
        if let scene = presenter?.viewIfLoaded?.window?.windowScene,
           scene.activationState == .foregroundActive {
            return true
        }
        return UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .contains { $0.activationState == .foregroundActive && !$0.windows.isEmpty }
    }

    static func requireScene(
        _ presenter: UIViewController?,
        completion: @escaping Completion
    ) -> Bool {
        guard sceneAvailable(presenter) else {
            completion(.failure("SCENE_UNAVAILABLE", "没有可用的前台 iOS scene，无法完成系统请求"))
            return false
        }
        return true
    }

    static func dispatchOnMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread {
            work()
        } else {
            DispatchQueue.main.async(execute: work)
        }
    }

    // MARK: - LocalNotifications / UserNotifications

    private static func dispatchLocalNotifications(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: EventSender?,
        completion: @escaping Completion
    ) {
        configureNotificationDelegate(eventSender, ownerID: call.ownerID ?? call.callbackId)
        switch call.methodName {
        case "checkPermissions":
            getNotificationPermission(ownerID: call.ownerID, field: "display", completion: completion)
        case "requestPermissions":
            requestNotificationPermission(ownerID: call.ownerID, field: "display", presenter: presenter, completion: completion)
        case "schedule":
            scheduleLocalNotifications(call.options, ownerID: call.ownerID, completion: completion)
        case "getPending":
            getPendingLocalNotifications(ownerID: call.ownerID, completion: completion)
        case "cancel":
            cancelLocalNotifications(call.options, completion: completion)
        case "getDeliveredNotifications":
            getDeliveredLocalNotifications(ownerID: call.ownerID, completion: completion)
        case "createChannel", "listChannels":
            completion(.failure(
                "UNSUPPORTED",
                "iOS UserNotifications 没有 Android NotificationChannel；请使用 notification category",
                details: ["platform": "ios", "equivalent": "UNNotificationCategory"]
            ))
        default:
            completion(.failure("UNSUPPORTED", "LocalNotifications.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func dispatchPushNotifications(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        switch call.methodName {
        case "checkPermissions":
            getNotificationPermission(ownerID: call.ownerID, field: "receive", completion: completion)
        case "requestPermissions":
            requestNotificationPermission(ownerID: call.ownerID, field: "receive", presenter: presenter, completion: completion)
        case "register":
            registerForRemoteNotifications(presenter: presenter, completion: completion)
        default:
            completion(.failure("UNSUPPORTED", "PushNotifications.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func notificationPermissionState(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined:
            return "prompt"
        case .denied:
            return "denied"
        case .authorized:
            return "granted"
        case .provisional:
            return "provisional"
        case .ephemeral:
            return "ephemeral"
        @unknown default:
            return "unknown"
        }
    }

    private static func notificationPermissionData(
        _ settings: UNNotificationSettings,
        field: String
    ) -> [String: Any] {
        [
            field: notificationPermissionState(settings.authorizationStatus),
            "authorizationStatus": notificationPermissionState(settings.authorizationStatus),
            "alertsEnabled": settings.alertSetting == .enabled,
            "soundEnabled": settings.soundSetting == .enabled,
            "badgeEnabled": settings.badgeSetting == .enabled,
        ]
    }

    private static func getNotificationPermission(
        ownerID: String?,
        field: String,
        completion: @escaping Completion
    ) {
        let center = UNUserNotificationCenter.current()
        var requestID = ""
        requestID = makePending(
            ownerID: ownerID,
            timeout: 10,
            timeoutResult: { .failure("PERMISSION_STATUS_TIMEOUT", "通知权限状态查询超时") },
            cancelResource: {},
            completion: completion
        )
        center.getNotificationSettings { settings in
            finishPending(
                requestID,
                result: .success(notificationPermissionData(settings, field: field))
            )
        }
    }

    private static func requestNotificationPermission(
        ownerID: String?,
        field: String,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        guard requireScene(presenter, completion: completion) else { return }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            dispatchOnMain {
                guard settings.authorizationStatus == .notDetermined else {
                    completion(.success(notificationPermissionData(settings, field: field)))
                    return
                }
                let inProgress = pendingLock.withProviderLock { notificationPermissionRequestID != nil }
                guard !inProgress else {
                    completion(.failure("PERMISSION_REQUEST_IN_PROGRESS", "当前 iOS Module 已有通知权限请求未完成"))
                    return
                }
                var requestID = ""
                requestID = makePending(
                    ownerID: ownerID,
                    timeout: 30,
                    timeoutResult: {
                        clearNotificationPermissionOwner(requestID)
                        return .failure("PERMISSION_REQUEST_TIMEOUT", "通知权限请求超时")
                    },
                    cancelResource: { clearNotificationPermissionOwner(requestID) },
                    completion: completion
                )
                pendingLock.withProviderLock { notificationPermissionRequestID = requestID }
                center.requestAuthorization(options: [.alert, .sound, .badge]) { _, error in
                    if let error {
                        finishNotificationPermission(
                            requestID,
                            result: .failure(
                                "PERMISSION_REQUEST_FAILED",
                                error.localizedDescription,
                                details: ["domain": (error as NSError).domain, "code": (error as NSError).code]
                            )
                        )
                        return
                    }
                    center.getNotificationSettings { updated in
                        finishNotificationPermission(
                            requestID,
                            result: .success(notificationPermissionData(updated, field: field))
                        )
                    }
                }
            }
        }
    }

    private static func clearNotificationPermissionOwner(_ id: String) {
        pendingLock.withProviderLock {
            if notificationPermissionRequestID == id { notificationPermissionRequestID = nil }
        }
    }

    private static func finishNotificationPermission(
        _ id: String,
        result: LynxNativeCapabilityResult
    ) {
        clearNotificationPermissionOwner(id)
        finishPending(id, result: result)
    }

    private static func scheduleLocalNotifications(
        _ options: [String: Any],
        ownerID: String?,
        completion: @escaping Completion
    ) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            let state = notificationPermissionState(settings.authorizationStatus)
            guard state == "granted" || state == "provisional" || state == "ephemeral" else {
                finishNotificationResult(
                    .failure(
                        "PERMISSION_DENIED",
                        "未授予本地通知权限",
                        details: notificationPermissionData(settings, field: "display")
                    ),
                    completion: completion
                )
                return
            }
            let built = buildNotificationRequests(options, ownerID: ownerID ?? "")
            switch built {
            case .failure(let result):
                finishNotificationResult(result, completion: completion)
            case .success(let value):
                let requestIDs = value.requests.map(\.identifier)
                var pendingID = ""
                let batch = NotificationBatch(
                    center: center,
                    requests: value.requests,
                    response: value.response,
                    finish: { result in finishPending(pendingID, result: result) }
                )
                pendingID = makePending(
                    ownerID: ownerID,
                    timeout: 30,
                    timeoutResult: { .failure("NOTIFICATION_REQUEST_TIMEOUT", "本地通知调度超时") },
                    cancelResource: {
                        center.removePendingNotificationRequests(withIdentifiers: requestIDs)
                        batch.cancel()
                    },
                    completion: completion
                )
                batch.start()
            }
        }
    }

    private static func finishNotificationResult(
        _ result: LynxNativeCapabilityResult,
        completion: @escaping Completion
    ) {
        if Thread.isMainThread {
            completion(result)
        } else {
            DispatchQueue.main.async { completion(result) }
        }
    }

    private struct BuiltNotificationRequests {
        let requests: [UNNotificationRequest]
        let response: [String: Any]
    }

    private enum NotificationBuildResult {
        case success(BuiltNotificationRequests)
        case failure(LynxNativeCapabilityResult)
    }

    private static func buildNotificationRequests(
        _ options: [String: Any],
        ownerID: String
    ) -> NotificationBuildResult {
        guard let rawNotifications = options["notifications"] as? [[String: Any]], !rawNotifications.isEmpty else {
            return .failure(LynxNativeCapabilityResult.failure("INVALID_ARGUMENT", "notifications 不能为空"))
        }
        var requests: [UNNotificationRequest] = []
        var responseNotifications: [[String: Any]] = []
        for (index, notification) in rawNotifications.enumerated() {
            guard let id = intValue(notification["id"]) else {
                return .failure(LynxNativeCapabilityResult.failure("INVALID_ARGUMENT", "notifications[\(index)].id 必须是整数"))
            }
            guard let schedule = notification["schedule"] as? [String: Any] else {
                return .failure(LynxNativeCapabilityResult.failure("INVALID_ARGUMENT", "notifications[\(index)].schedule.at/in 无法解析"))
            }
            let now = Date()
            let triggerDate: Date
            if let at = schedule["at"], let parsed = dateValue(at) {
                triggerDate = parsed
            } else if let interval = nonNegativeSeconds(schedule["in"]) {
                triggerDate = now.addingTimeInterval(interval)
            } else {
                return .failure(LynxNativeCapabilityResult.failure("INVALID_ARGUMENT", "notifications[\(index)].schedule.at/in 无法解析"))
            }
            guard triggerDate.timeIntervalSinceNow >= -1 else {
                return .failure(LynxNativeCapabilityResult.failure("INVALID_ARGUMENT", "notifications[\(index)] 的触发时间不能早于当前时间"))
            }
            let content = UNMutableNotificationContent()
            content.title = stringValue(notification["title"])
            content.body = stringValue(notification["body"] ?? notification["subtitle"])
            content.subtitle = stringValue(notification["subtitle"])
            if boolValue(notification["silent"], default: false) {
                content.sound = nil
            } else {
                content.sound = .default
            }
            if let badge = intValue(notification["badge"]), badge >= 0 {
                content.badge = NSNumber(value: badge)
            }
            content.userInfo = [
                localNotificationMarkerKey: localNotificationMarkerValue,
                localNotificationOwnerIDKey: ownerID,
                localNotificationIDKey: id,
                "_lynx_native_payload": notification,
            ]
            let interval = max(1, triggerDate.timeIntervalSinceNow)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
            let identifier = localNotificationIdentifierPrefix + String(id)
            requests.append(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
            responseNotifications.append([
                "id": id,
                "triggerAt": triggerDate.timeIntervalSince1970 * 1000,
                "exact": false,
            ])
        }
        return .success(BuiltNotificationRequests(
            requests: requests,
            response: [
                "notifications": responseNotifications,
                "scheduledBy": "UserNotifications",
                "exactAlarm": false,
                "deliveryBoundary": "system_managed_best_effort",
            ]
        ))
    }

    private final class NotificationBatch {
        private let lock = NSLock()
        private let center: UNUserNotificationCenter
        private let requests: [UNNotificationRequest]
        private let response: [String: Any]
        private let finish: (LynxNativeCapabilityResult) -> Void
        private var remaining: Int
        private var firstError: NSError?
        private var finished = false

        init(
            center: UNUserNotificationCenter,
            requests: [UNNotificationRequest],
            response: [String: Any],
            finish: @escaping (LynxNativeCapabilityResult) -> Void
        ) {
            self.center = center
            self.requests = requests
            self.response = response
            self.finish = finish
            self.remaining = requests.count
        }

        func start() {
            requests.enumerated().forEach { index, request in
                center.add(request) { [weak self] error in
                    self?.complete(index: index, error: error as NSError?)
                }
            }
        }

        func cancel() {
            center.removePendingNotificationRequests(withIdentifiers: requests.map(\.identifier))
        }

        private func complete(index: Int, error: NSError?) {
            _ = index
            let result: LynxNativeCapabilityResult? = lock.withProviderLock {
                guard !finished else { return nil }
                if let error, firstError == nil { firstError = error }
                remaining -= 1
                guard remaining == 0 else { return nil }
                finished = true
                if let firstError {
                    return .failure(
                        "NOTIFICATION_SCHEDULING_FAILED",
                        firstError.localizedDescription,
                        details: ["domain": firstError.domain, "code": firstError.code]
                    )
                }
                return .success(response)
            }
            if let result { finish(result) }
        }
    }

    private static func getPendingLocalNotifications(ownerID: String?, completion: @escaping Completion) {
        let center = UNUserNotificationCenter.current()
        var requestID = ""
        requestID = makePending(
            ownerID: ownerID,
            timeout: 10,
            timeoutResult: { .failure("NOTIFICATION_QUERY_TIMEOUT", "本地通知 pending 查询超时") },
            cancelResource: {},
            completion: completion
        )
        center.getPendingNotificationRequests { requests in
            let notifications = requests
                .filter(isOwnedLocalNotification)
                .compactMap(notificationPayload)
            finishPending(requestID, result: .success(["notifications": notifications]))
        }
    }

    private static func getDeliveredLocalNotifications(ownerID: String?, completion: @escaping Completion) {
        let center = UNUserNotificationCenter.current()
        var requestID = ""
        requestID = makePending(
            ownerID: ownerID,
            timeout: 10,
            timeoutResult: { .failure("NOTIFICATION_QUERY_TIMEOUT", "本地通知 delivered 查询超时") },
            cancelResource: {},
            completion: completion
        )
        center.getDeliveredNotifications { notifications in
            let values = notifications
                .filter { isOwnedLocalNotification($0.request) }
                .compactMap { notificationPayload($0.request) }
            finishPending(requestID, result: .success(["notifications": values]))
        }
    }

    private static func cancelLocalNotifications(
        _ options: [String: Any],
        completion: @escaping Completion
    ) {
        guard let rawNotifications = options["notifications"] as? [[String: Any]], !rawNotifications.isEmpty else {
            completion(.failure("INVALID_ARGUMENT", "notifications 不能为空"))
            return
        }
        var ids: [Int] = []
        for (index, notification) in rawNotifications.enumerated() {
            guard let id = intValue(notification["id"]) else {
                completion(.failure("INVALID_ARGUMENT", "notifications[\(index)].id 必须是整数"))
                return
            }
            ids.append(id)
        }
        let identifiers = ids.map { localNotificationIdentifierPrefix + String($0) }
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: identifiers)
        center.removeDeliveredNotifications(withIdentifiers: identifiers)
        completion(.success(["notifications": ids]))
    }

    private static func isOwnedLocalNotification(_ request: UNNotificationRequest) -> Bool {
        guard let owner = request.content.userInfo[localNotificationMarkerKey] as? String else { return false }
        return owner == localNotificationMarkerValue
    }

    private static func notificationPayload(_ request: UNNotificationRequest) -> [String: Any]? {
        if let payload = request.content.userInfo["_lynx_native_payload"] as? [String: Any] {
            return payload
        }
        let identifier = request.content.userInfo[localNotificationIDKey] ?? request.identifier.replacingOccurrences(of: localNotificationIdentifierPrefix, with: "")
        guard let id = intValue(identifier) else { return nil }
        return [
            "id": id,
            "title": request.content.title,
            "body": request.content.body,
        ]
    }

    private static var notificationDelegate: NativeNotificationDelegate?

    private static func configureNotificationDelegate(_ sender: EventSender?, ownerID: String) {
        if let sender { notificationSenders[ownerID] = sender }
        let center = UNUserNotificationCenter.current()
        if let existing = notificationDelegate {
            if center.delegate == nil || center.delegate === existing {
                center.delegate = existing
            }
            return
        }
        guard center.delegate == nil else {
            // 宿主已有 delegate 时不覆盖它；宿主可把回调转发到 emitNotificationEvent。
            return
        }
        let delegate = NativeNotificationDelegate()
        notificationDelegate = delegate
        center.delegate = delegate
    }

    private final class NativeNotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
        func userNotificationCenter(
            _ center: UNUserNotificationCenter,
            willPresent notification: UNNotification,
            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
        ) {
            if isOwnedLocalNotification(notification.request) {
                emitNotificationEvent(
                    eventName: "localNotificationReceived",
                    data: notificationPayload(notification.request) ?? [:],
                    senders: sendersForNotification(notification.request)
                )
            }
            completionHandler([.banner, .sound])
        }

        func userNotificationCenter(
            _ center: UNUserNotificationCenter,
            didReceive response: UNNotificationResponse,
            withCompletionHandler completionHandler: @escaping () -> Void
        ) {
            if isOwnedLocalNotification(response.notification.request) {
                emitNotificationEvent(
                    eventName: "localNotificationActionPerformed",
                    data: [
                        "actionId": response.actionIdentifier,
                        "notification": notificationPayload(response.notification.request) ?? [:],
                    ],
                    senders: sendersForNotification(response.notification.request)
                )
            }
            completionHandler()
        }
    }

    private static func emitNotificationEvent(
        eventName: String,
        data: [String: Any],
        senders: [EventSender]
    ) {
        let envelope: [String: Any] = [
            "callbackId": "local-notification-\(UUID().uuidString)",
            "pluginId": "LocalNotifications",
            "methodName": "addListener",
            "eventName": eventName,
            "success": true,
            "data": data,
            "save": true,
        ]
        guard let raw = LynxNativeJSON.encode(envelope) else { return }
        dispatchOnMain { senders.forEach { $0(raw) } }
    }

    private static func sendersForNotification(_ request: UNNotificationRequest) -> [EventSender] {
        if let ownerID = request.content.userInfo[localNotificationOwnerIDKey] as? String,
           let sender = notificationSenders[ownerID] {
            return [sender]
        }
        return Array(notificationSenders.values)
    }

    // MARK: - Push / BackgroundRunner

    private static func dispatchBackgroundRunner(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: EventSender?,
        completion: @escaping Completion
    ) {
        _ = presenter
        _ = eventSender
        switch call.methodName {
        case "checkPermissions", "requestPermissions":
            completion(.success([
                "background": "notRequired",
                "execution": "systemManaged",
            ]))
        case "dispatchEvent":
            completion(.failure(
                "UNSUPPORTED_BACKGROUND_RUNNER",
                "iOS BGTask 只能提交系统调度任务，不能提供 Android Runner 的即时 dispatchEvent",
                details: ["platform": "ios", "execution": "systemManaged"]
            ))
        default:
            completion(.failure("UNSUPPORTED", "BackgroundRunner.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func registerForRemoteNotifications(
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        _ = presenter
        completion(.failure(
            "UNSUPPORTED",
            "当前 iOS Module 未配置 APNs provider/entitlement，PushNotifications.register 尚未接入",
            details: ["providerConfigured": false]
        ))
    }


    // MARK: - Shared parsing / permission helpers

    static func infoString(_ key: String) -> String? {
        Bundle.main.object(forInfoDictionaryKey: key) as? String
    }

    static func stringValue(_ value: Any?) -> String {
        guard let value, !(value is NSNull) else { return "" }
        if let string = value as? String { return string }
        if let number = value as? NSNumber { return number.stringValue }
        return String(describing: value)
    }

    static func boolValue(_ value: Any?, default defaultValue: Bool) -> Bool {
        guard let value, !(value is NSNull) else { return defaultValue }
        if let bool = value as? Bool { return bool }
        if let number = value as? NSNumber { return number.boolValue }
        switch stringValue(value).lowercased() {
        case "1", "true", "yes", "on": return true
        case "0", "false", "no", "off": return false
        default: return defaultValue
        }
    }

    static func intValue(_ value: Any?) -> Int? {
        guard let value, !(value is NSNull) else { return nil }
        if let int = value as? Int { return int }
        if let number = value as? NSNumber {
            let converted = number.doubleValue
            guard converted.isFinite, converted.rounded() == converted else { return nil }
            return Int(exactly: converted)
        }
        return Int(stringValue(value).trimmingCharacters(in: .whitespacesAndNewlines))
    }

    static func doubleValue(_ value: Any?, default defaultValue: Double) -> Double {
        guard let value, !(value is NSNull) else { return defaultValue }
        if let number = value as? NSNumber, number.doubleValue.isFinite { return number.doubleValue }
        if let converted = Double(stringValue(value)), converted.isFinite { return converted }
        return defaultValue
    }

    static func boundedTimeout(_ value: Any?, default defaultValue: TimeInterval) -> TimeInterval {
        min(max(doubleValue(value, default: defaultValue), 0.1), 120)
    }

    static func dateValue(_ value: Any?) -> Date? {
        guard let value, !(value is NSNull) else { return nil }
        if let date = value as? Date { return date }
        if let number = value as? NSNumber { return dateFromEpoch(number.doubleValue) }
        let raw = stringValue(value).trimmingCharacters(in: .whitespacesAndNewlines)
        if let number = Double(raw) { return dateFromEpoch(number) }
        return ISO8601DateFormatter().date(from: raw)
    }

    static func dateFromEpoch(_ value: Double) -> Date? {
        guard value.isFinite else { return nil }
        return Date(timeIntervalSince1970: abs(value) > 100_000_000_000 ? value / 1000 : value)
    }

    static func nonNegativeSeconds(_ value: Any?) -> TimeInterval? {
        let seconds = doubleValue(value, default: -1)
        return seconds.isFinite && seconds >= 0 ? seconds : nil
    }

    static func stringArray(_ value: Any?) -> [String] {
        if let values = value as? [String] { return values }
        if let values = value as? [Any] { return values.map(stringValue) }
        let single = stringValue(value).trimmingCharacters(in: .whitespacesAndNewlines)
        return single.isEmpty ? [] : [single]
    }

    static func requestedPermissionNames(
        _ options: [String: Any],
        defaults: [String],
        accepted: [String]
    ) -> Set<String>? {
        let raw = options["permissions"] ?? options["permission"]
        let values = raw == nil ? defaults : stringArray(raw)
        let normalize: (String) -> String = {
            $0.lowercased()
                .replacingOccurrences(of: "_", with: "")
                .replacingOccurrences(of: "-", with: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let normalized = Set(values.map(normalize).filter { !$0.isEmpty })
        guard !normalized.isEmpty else { return nil }
        return normalized.isSubset(of: Set(accepted.map(normalize))) ? normalized : nil
    }

    static func calendarUsageDescriptionPresent(read: Bool, write: Bool) -> Bool {
        let legacy = infoString("NSCalendarsUsageDescription")?.isEmpty == false
        let readDescription = infoString("NSCalendarsFullAccessUsageDescription")?.isEmpty == false
        let writeDescription = infoString("NSCalendarsWriteOnlyAccessUsageDescription")?.isEmpty == false
        if #available(iOS 17.0, *) { return read ? readDescription : (!write || writeDescription) }
        return legacy
    }

    static func locationUsageDescriptionPresent(always: Bool) -> Bool {
        let whenInUse = infoString("NSLocationWhenInUseUsageDescription")?.isEmpty == false
        let alwaysDescription = infoString("NSLocationAlwaysAndWhenInUseUsageDescription")?.isEmpty == false
        return whenInUse && (!always || alwaysDescription)
    }

    static func compactDictionary(_ values: [String: Any?]) -> [String: Any] {
        values.reduce(into: [String: Any]()) { result, item in
            guard let value = item.value, !(value is NSNull) else { return }
            if let string = value as? String, string.isEmpty { return }
            result[item.key] = value
        }
    }

    static func parseUIColor(_ value: String) -> UIColor? {
        let raw = value.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        guard raw.count == 6 || raw.count == 8, let number = UInt64(raw, radix: 16) else { return nil }
        let alpha: UInt64 = raw.count == 8 ? number >> 24 : 0xff
        let red: UInt64 = raw.count == 8 ? (number >> 16) & 0xff : number >> 16
        let green: UInt64 = (number >> 8) & 0xff
        let blue: UInt64 = number & 0xff
        return UIColor(
            red: CGFloat(red) / 255,
            green: CGFloat(green) / 255,
            blue: CGFloat(blue) / 255,
            alpha: CGFloat(alpha) / 255
        )
    }

    static func hexColor(_ color: CGColor?) -> String {
        guard let color else { return "" }
        let uiColor = UIColor(cgColor: color)
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        var alpha: CGFloat = 0
        guard uiColor.getRed(&red, green: &green, blue: &blue, alpha: &alpha) else { return "" }
        return String(format: "#%02X%02X%02X%02X", Int(alpha * 255), Int(red * 255), Int(green * 255), Int(blue * 255))
    }
}

extension NSLock {
    func withProviderLock<T>(_ body: () throws -> T) rethrows -> T {
        lock()
        defer { unlock() }
        return try body()
    }
}
