import CoreLocation
import CoreMotion
import Foundation
import UIKit

/** 定位与运动传感器能力（`LynxCapacitorKit/Location` Subspec）。 */
extension LynxNativeProviderCapabilities {
    private static var locationOwner: LocationOwner?
    private static var motionState = MotionState()

    static func dispatchLocationMotionSubspec(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: EventSender?,
        completion: @escaping Completion
    ) -> Bool {
        switch call.pluginId {
        case "Geolocation":
            dispatchGeolocation(call, presenter: presenter, completion: completion)
            return true
        case "Motion":
            dispatchMotion(call, presenter: presenter, eventSender: eventSender, completion: completion)
            return true
        default:
            return false
        }
    }

    static func releaseLocationMotionSubspec(ownerID: String) {
        if locationOwner?.ownerID == ownerID {
            locationOwner?.cancel()
            locationOwner = nil
        }
        motionState.removeListeners(ownerID: ownerID)
    }

    private static func locationAccuracyState(_ manager: CLLocationManager) -> String {
        if #available(iOS 14.0, *) {
            return manager.accuracyAuthorization == .fullAccuracy ? "full" : "reduced"
        }
        return "full"
    }

    // MARK: - Geolocation / CoreLocation

    private static func dispatchGeolocation(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        switch call.methodName {
        case "checkPermissions":
            completion(locationPermissionResult())
        case "requestPermissions":
            requestLocationPermission(ownerID: call.ownerID, options: call.options, presenter: presenter, completion: completion)
        case "getCurrentPosition":
            requestCurrentPosition(call.ownerID, call.options, presenter: presenter, completion: completion)
        default:
            completion(.failure("UNSUPPORTED", "Geolocation.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    private static func locationManagerStatus() -> CLAuthorizationStatus {
        CLLocationManager().authorizationStatus
    }

    private static func locationPermissionState(
        _ status: CLAuthorizationStatus,
        manager: CLLocationManager? = nil
    ) -> String {
        switch status {
        case .notDetermined:
            return "prompt"
        case .restricted:
            return "restricted"
        case .denied:
            return "denied"
        case .authorizedAlways, .authorizedWhenInUse:
            if #available(iOS 14.0, *), manager?.accuracyAuthorization == .reducedAccuracy {
                return "limited"
            }
            return "granted"
        @unknown default:
            return "unknown"
        }
    }

    private static func locationPermissionResult() -> LynxNativeCapabilityResult {
        guard locationUsageDescriptionPresent(always: false) else {
            return .failure(
                "PERMISSION_NOT_DECLARED",
                "宿主 Info.plist 未声明 NSLocationWhenInUseUsageDescription"
            )
        }
        let manager = CLLocationManager()
        let state = locationPermissionState(manager.authorizationStatus, manager: manager)
        return .success([
            "location": state,
            "accuracyAuthorization": locationAccuracyState(manager),
        ])
    }

    private static func requestLocationPermission(
        ownerID: String?,
        options: [String: Any],
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        guard requireScene(presenter, completion: completion) else { return }
        let requestAlways = requestedPermissionNames(
            options,
            defaults: ["wheninuse"],
            accepted: ["wheninuse", "always", "location"]
        )?.contains { $0 == "always" } ?? false
        let manager = CLLocationManager()
        let status = manager.authorizationStatus
        if status != .notDetermined && !(requestAlways && status == .authorizedWhenInUse) {
            completion(locationPermissionResult())
            return
        }
        guard locationUsageDescriptionPresent(always: requestAlways) else {
            completion(.failure(
                "PERMISSION_NOT_DECLARED",
                requestAlways
                    ? "宿主 Info.plist 未声明定位 Always/WhenInUse 使用说明"
                    : "宿主 Info.plist 未声明 NSLocationWhenInUseUsageDescription"
            ))
            return
        }

        var requestID = ""
        let owner = LocationAuthorizationOwner(ownerID: ownerID, manager: manager) { result in
            finishPending(requestID, result: result)
        }
        requestID = makePending(
            ownerID: ownerID,
            timeout: 30,
            timeoutResult: { .failure("PERMISSION_REQUEST_TIMEOUT", "定位权限请求超时") },
            cancelResource: { owner.cancel() },
            completion: completion
        )
        owner.requestID = requestID
        manager.delegate = owner
        if requestAlways {
            manager.requestAlwaysAuthorization()
        } else {
            manager.requestWhenInUseAuthorization()
        }
    }

    private static func requestCurrentPosition(
        _ ownerID: String?,
        _ options: [String: Any],
        presenter: UIViewController?,
        completion: @escaping Completion
    ) {
        guard requireScene(presenter, completion: completion) else { return }
        let manager = CLLocationManager()
        let status = manager.authorizationStatus
        guard status == .authorizedAlways || status == .authorizedWhenInUse else {
            let state = locationPermissionState(status, manager: manager)
            let code: String
            switch state {
            case "restricted": code = "PERMISSION_RESTRICTED"
            case "prompt": code = "PERMISSION_NOT_REQUESTED"
            default: code = "PERMISSION_DENIED"
            }
            completion(.failure(code, "未授予定位权限", details: [
                "location": state,
                "accuracyAuthorization": locationAccuracyState(manager),
            ]))
            return
        }
        guard CLLocationManager.locationServicesEnabled() else {
            completion(.failure("LOCATION_SERVICES_DISABLED", "系统定位服务已关闭"))
            return
        }

        let maximumAge = max(0, doubleValue(options["maximumAge"], default: 0))
        if maximumAge > 0, let cached = manager.location,
           Date().timeIntervalSince(cached.timestamp) * 1000 <= maximumAge {
            completion(.success(locationJSON(cached)))
            return
        }

        pendingLock.lock()
        let requestInProgress = locationOwner != nil
        pendingLock.unlock()
        guard !requestInProgress else {
            completion(.failure("LOCATION_REQUEST_IN_PROGRESS", "当前 iOS Module 已有定位请求未完成"))
            return
        }

        let highAccuracy = boolValue(options["enableHighAccuracy"], default: false)
        manager.desiredAccuracy = highAccuracy ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
        manager.distanceFilter = kCLDistanceFilterNone
        let timeout = boundedTimeout(options["timeout"], default: 10)
        var requestID = ""
        let owner = LocationOwner(ownerID: ownerID, manager: manager) { result in
            locationOwner = nil
            finishPending(requestID, result: result)
        }
        requestID = makePending(
            ownerID: ownerID,
            timeout: timeout,
            timeoutResult: {
                .failure(
                    "NO_LOCATION_FIX",
                    "CoreLocation 在超时时间内没有返回位置",
                    details: ["timeout": timeout * 1000]
                )
            },
            cancelResource: {
                owner.cancel()
                if locationOwner?.requestID == requestID { locationOwner = nil }
            },
            completion: completion
        )
        owner.requestID = requestID
        pendingLock.withProviderLock { locationOwner = owner }
        manager.delegate = owner
        manager.requestLocation()
    }

    private final class LocationAuthorizationOwner: NSObject, CLLocationManagerDelegate {
        let ownerID: String?
        let manager: CLLocationManager
        let callback: (LynxNativeCapabilityResult) -> Void
        var requestID = ""

        init(ownerID: String?, manager: CLLocationManager, callback: @escaping (LynxNativeCapabilityResult) -> Void) {
            self.ownerID = ownerID
            self.manager = manager
            self.callback = callback
        }

        func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
            let status = manager.authorizationStatus
            guard status != .notDetermined else { return }
            callback(.success([
                "location": locationPermissionState(status, manager: manager),
                "accuracyAuthorization": locationAccuracyState(manager),
            ]))
            cancel()
        }

        func cancel() {
            manager.delegate = nil
        }
    }

    private final class LocationOwner: NSObject, CLLocationManagerDelegate {
        let ownerID: String?
        let manager: CLLocationManager
        let callback: (LynxNativeCapabilityResult) -> Void
        var requestID = ""

        init(ownerID: String?, manager: CLLocationManager, callback: @escaping (LynxNativeCapabilityResult) -> Void) {
            self.ownerID = ownerID
            self.manager = manager
            self.callback = callback
        }

        func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
            guard let location = locations.last else { return }
            callback(.success(locationJSON(location)))
            cancel()
        }

        func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
            let nsError = error as NSError
            let code = nsError.code == CLError.denied.rawValue ? "PERMISSION_DENIED" : "LOCATION_REQUEST_FAILED"
            callback(.failure(code, nsError.localizedDescription, details: [
                "domain": nsError.domain,
                "code": nsError.code,
            ]))
            cancel()
        }

        func cancel() {
            manager.stopUpdatingLocation()
            manager.delegate = nil
        }
    }

    private static func locationJSON(_ location: CLLocation) -> [String: Any] {
        let coords: [String: Any] = [
            "latitude": location.coordinate.latitude,
            "longitude": location.coordinate.longitude,
            "accuracy": location.horizontalAccuracy >= 0 ? location.horizontalAccuracy : NSNull(),
            "altitude": location.verticalAccuracy >= 0 ? location.altitude : NSNull(),
            "altitudeAccuracy": location.verticalAccuracy >= 0 ? location.verticalAccuracy : NSNull(),
            "heading": location.course >= 0 ? location.course : NSNull(),
            "speed": location.speed >= 0 ? location.speed : NSNull(),
        ]
        return [
            "coords": coords,
            "timestamp": location.timestamp.timeIntervalSince1970 * 1000,
        ]
    }

    // MARK: - Motion / CoreMotion

    private static func dispatchMotion(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: EventSender?,
        completion: @escaping Completion
    ) {
        switch call.methodName {
        case "addListener":
            guard requireScene(presenter, completion: completion) else { return }
            completion(motionState.addListener(call.options, eventSender: eventSender, ownerID: call.ownerID))
        case "removeListener":
            completion(motionState.removeListener(call.options, ownerID: call.ownerID))
        case "removeAllListeners":
            completion(motionState.removeAllListeners(ownerID: call.ownerID))
        case "start":
            guard requireScene(presenter, completion: completion) else { return }
            completion(motionState.start(ownerID: call.ownerID))
        case "stop":
            completion(motionState.stop(ownerID: call.ownerID))
        default:
            completion(.failure("UNSUPPORTED", "Motion.\(call.methodName) 尚未接入当前 iOS Module"))
        }
    }

    final class MotionState {
        private let lock = NSLock()
        private let manager: CMMotionManager
        init(manager: CMMotionManager = CMMotionManager()) { self.manager = manager }
        private var listeners: [String: MotionListener] = [:]
        private var started = false
        private var pausedOwners = Set<String>()
        private var lastTimestamp: TimeInterval?

        private struct MotionListener { let listenerID: String; let eventName: String; let eventSender: EventSender?; let ownerID: String? }

        func addListener(_ options: [String: Any], eventSender: EventSender?, ownerID: String?) -> LynxNativeCapabilityResult {
            let eventName = stringValue(options["eventName"])
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .lowercased()
            guard eventName == "accel" || eventName == "orientation" else {
                return .failure("UNSUPPORTED", "Motion.addListener 只支持 accel 或 orientation")
            }
            guard manager.isDeviceMotionAvailable else {
                return .failure("UNSUPPORTED", "当前设备不支持 CoreMotion device motion")
            }
            let listenerID = stringValue(options["listenerId"] ?? options["callbackId"])
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .isEmpty
                ? "motion-\(UUID().uuidString)"
                : stringValue(options["listenerId"] ?? options["callbackId"])

            lock.lock()
            let key = "\(ownerID ?? "-1"):\(listenerID)"
            pausedOwners.remove(ownerID ?? "-1")
            listeners[key] = MotionListener(listenerID: listenerID, eventName: eventName, eventSender: eventSender, ownerID: ownerID)
            let needsStart = !started
            lock.unlock()
            if needsStart {
                let startedResult = start()
                if startedResult.error != nil {
                    lock.withProviderLock { listeners.removeValue(forKey: key) }
                    return startedResult
                }
            }
            return .success([
                "listenerId": listenerID,
                "eventName": eventName,
                "pending": true,
            ], save: true)
        }

        func removeListener(_ options: [String: Any], ownerID: String?) -> LynxNativeCapabilityResult {
            let listenerID = stringValue(options["listenerId"] ?? options["callbackId"])
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard !listenerID.isEmpty else {
                return .failure("INVALID_ARGUMENT", "Motion.removeListener 需要 listenerId")
            }
            let removed = lock.withProviderLock { listeners.removeValue(forKey: "\(ownerID ?? "-1"):\(listenerID)") != nil }
            let count = lock.withProviderLock { listeners.count }
            if count == 0 || lock.withProviderLock({ listeners.values.allSatisfy { pausedOwners.contains($0.ownerID ?? "-1") } }) { stop() }
            return .success([
                "listenerId": listenerID,
                "removed": removed,
                "pending": false,
            ])
        }

        func removeAllListeners(ownerID: String?) -> LynxNativeCapabilityResult {
            let removed = lock.withProviderLock { () -> Int in
                let count = listeners.count
                listeners = listeners.filter { $0.value.ownerID != ownerID }
                pausedOwners.remove(ownerID ?? "-1")
                return count - listeners.count
            }
            if lock.withProviderLock({ listeners.values.allSatisfy { pausedOwners.contains($0.ownerID ?? "-1") } }) { stop() }
            return .success(["removed": removed, "pending": false])
        }

        func removeListeners(ownerID: String) {
            let shouldStop = lock.withProviderLock { () -> Bool in
                listeners = listeners.filter { $0.value.ownerID != ownerID }
                pausedOwners.remove(ownerID)
                return listeners.values.allSatisfy { pausedOwners.contains($0.ownerID ?? "-1") }
            }
            if shouldStop { stop() }
        }

        func start(ownerID: String?) -> LynxNativeCapabilityResult {
            lock.withProviderLock { pausedOwners.remove(ownerID ?? "-1") }
            return start()
        }

        func start() -> LynxNativeCapabilityResult {
            guard manager.isDeviceMotionAvailable else {
                return .failure("UNSUPPORTED", "当前设备不支持 CoreMotion device motion")
            }
            let listenerCount = lock.withProviderLock { listeners.values.filter { !pausedOwners.contains($0.ownerID ?? "-1") }.count }
            guard listenerCount > 0 else {
                return .success(["started": false, "listenerCount": 0])
            }
            if lock.withProviderLock({ started }) {
                return .success(["started": true, "listenerCount": listenerCount])
            }
            manager.deviceMotionUpdateInterval = 0.02
            manager.startDeviceMotionUpdates(to: OperationQueue.main) { [weak self] motion, error in
                guard let self else { return }
                if let error {
                    self.lock.withProviderLock { self.started = false }
                    _ = error
                    return
                }
                guard let motion else { return }
                self.emit(motion)
            }
            lock.withProviderLock {
                started = manager.isDeviceMotionActive
                if started { lastTimestamp = nil }
            }
            guard lock.withProviderLock({ started }) else {
                return .failure("UNSUPPORTED", "无法启动 CoreMotion device motion")
            }
            return .success(["started": true, "listenerCount": listenerCount])
        }

        func stop(ownerID: String?) -> LynxNativeCapabilityResult {
            let activeCount = lock.withProviderLock { () -> Int in
                pausedOwners.insert(ownerID ?? "-1")
                return listeners.values.filter { !pausedOwners.contains($0.ownerID ?? "-1") }.count
            }
            if activeCount == 0 { stop(clearListeners: false) }
            return .success(["stopped": true, "listenerCount": activeCount])
        }

        func stop() -> LynxNativeCapabilityResult {
            let listenerCount = lock.withProviderLock { listeners.count }
            stop(clearListeners: false)
            return .success(["stopped": true, "listenerCount": listenerCount])
        }

        func stop(clearListeners: Bool) {
            manager.stopDeviceMotionUpdates()
            lock.withProviderLock {
                started = false
                lastTimestamp = nil
                if clearListeners { listeners.removeAll(); pausedOwners.removeAll() }
            }
        }

        private func emit(_ motion: CMDeviceMotion) {
            let snapshot: [(String, MotionListener)] = lock.withProviderLock {
                guard started else { return [] }
                return listeners.values.filter { !pausedOwners.contains($0.ownerID ?? "-1") }.map { ($0.listenerID, $0) }
            }
            guard !snapshot.isEmpty else { return }
            let interval: Double = lock.withProviderLock {
                let previous = lastTimestamp
                lastTimestamp = motion.timestamp
                guard let previous, motion.timestamp >= previous else { return 0 }
                return (motion.timestamp - previous) * 1000
            }
            snapshot.forEach { listenerID, listener in
                guard let sender = listener.eventSender else { return }
                let eventName = listener.eventName
                let data: [String: Any]
                if eventName == "accel" {
                    data = [
                        "acceleration": vector(
                            x: motion.userAcceleration.x,
                            y: motion.userAcceleration.y,
                            z: motion.userAcceleration.z
                        ),
                        "accelerationIncludingGravity": vector(
                            x: motion.userAcceleration.x + motion.gravity.x,
                            y: motion.userAcceleration.y + motion.gravity.y,
                            z: motion.userAcceleration.z + motion.gravity.z
                        ),
                        "rotationRate": NSNull(),
                        "interval": interval,
                    ]
                } else {
                    data = [
                        "rotationRate": [
                            "alpha": motion.rotationRate.x,
                            "beta": motion.rotationRate.y,
                            "gamma": motion.rotationRate.z,
                        ],
                        "interval": interval,
                    ]
                }
                let envelope: [String: Any] = [
                    "callbackId": listenerID,
                    "pluginId": "Motion",
                    "methodName": "addListener",
                    "eventName": eventName,
                    "listenerId": listenerID,
                    "success": true,
                    "data": data,
                    "save": true,
                    "pending": false,
                ]
                guard let raw = LynxNativeJSON.encode(envelope) else { return }
                dispatchOnMain { sender(raw) }
            }
        }
        private func vector(x: Double, y: Double, z: Double) -> [String: Any] {
            ["x": x, "y": y, "z": z]
        }
    }

}

@objc(AlokaLynxCapLocationSubspecAdapter)
final class LynxCapLocationSubspecAdapter: LynxCapabilitySubspecAdapter {
    override class func dispatch(
        _ call: LynxNativeCapabilityCall,
        presenter: UIViewController?,
        eventSender: LynxNativeCapabilityDispatcher.EventSender?,
        completion: @escaping LynxNativeCapabilityDispatcher.Completion
    ) -> Bool {
        LynxNativeProviderCapabilities.dispatchLocationMotionSubspec(
            call,
            presenter: presenter,
            eventSender: eventSender,
            completion: completion
        )
    }

    override class func release(ownerID: String) {
        LynxNativeProviderCapabilities.releaseLocationMotionSubspec(ownerID: ownerID)
    }
}
