import CoreLocation
import CoreMotion
import Foundation
import Lynx
import UIKit

/** AngularLynx 定位、传感器与计步模块（`LynxCapacitorKit/Location` Subspec）。 */

// MARK: - Geolocation

@objc(LynxAngularGeolocationModule)
public final class LynxAngularGeolocationModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    CLLocationManagerDelegate
{
    public static var name: String { "AngularLynxGeolocation" }
    private static let eventName = "angularLynxGeolocation"

    public static var methodLookup: [String: String] {
        [
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "getState": NSStringFromSelector(#selector(getState(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "requestAlwaysPermission": NSStringFromSelector(#selector(requestAlwaysPermission(_:))),
            "getCurrentPosition": NSStringFromSelector(#selector(getCurrentPosition(_:callback:))),
            "watchPosition": NSStringFromSelector(#selector(watchPosition(_:callback:))),
            "startWatch": NSStringFromSelector(#selector(startWatch(_:callback:))),
            "clearWatch": NSStringFromSelector(#selector(clearWatch(_:callback:))),
            "stopWatch": NSStringFromSelector(#selector(stopWatch(_:))),
            "watchRegion": NSStringFromSelector(#selector(watchRegion(_:callback:))),
            "startRegionWatch": NSStringFromSelector(#selector(startRegionWatch(_:callback:))),
            "clearRegionWatch": NSStringFromSelector(#selector(clearRegionWatch(_:callback:))),
            "stopRegionWatch": NSStringFromSelector(#selector(stopRegionWatch(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private var authManager: CLLocationManager?
    private var permissionWaiters: [(String) -> Void] = []
    private var pendingRequests: [ObjectIdentifier: (manager: CLLocationManager, callback: LynxCallbackBlock, timer: DispatchWorkItem?)] = [:]
    private var watches: [Int: CLLocationManager] = [:]
    private var watchIDByManager: [ObjectIdentifier: Int] = [:]
    private var regions: [Int: CLCircularRegion] = [:]
    private var nextWatchID = 1
    private var destroyed = false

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
        DispatchQueue.main.async {
            guard !self.destroyed else { return }
            self.destroyed = true
            self.permissionWaiters.removeAll()
            for item in self.pendingRequests.values {
                item.timer?.cancel()
                item.manager.stopUpdatingLocation()
                item.manager.delegate = nil
            }
            self.pendingRequests.removeAll()
            for manager in self.watches.values {
                manager.stopUpdatingLocation()
                manager.delegate = nil
            }
            self.watches.removeAll()
            self.watchIDByManager.removeAll()
            if let manager = self.authManager {
                for region in self.regions.values {
                    manager.stopMonitoring(for: region)
                }
                manager.delegate = nil
                self.authManager = nil
            }
            self.regions.removeAll()
            self.lynxContext = nil
        }
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        getState(callback)
    }

    @objc public func getState(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
                callback(["permission": "unavailable", "state": "unavailable"])
                return
            }
            let manager = self.ensureAuthManager()
            let state = Self.stateName(manager.authorizationStatus)
            callback([
                "permission": state,
                "state": state,
                "always": manager.authorizationStatus == .authorizedAlways,
                "precise": manager.accuracyAuthorization == .fullAccuracy,
            ])
        }
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSLocationWhenInUseUsageDescription", feature: "Geolocation"))
                return
            }
            let manager = self.ensureAuthManager()
            if manager.authorizationStatus == .notDetermined {
                self.permissionWaiters.append { status in
                    callback(["permission": status, "state": status])
                }
                manager.requestWhenInUseAuthorization()
            } else {
                let status = Self.stateName(manager.authorizationStatus)
                callback(["permission": status, "state": status])
            }
        }
    }

    @objc public func requestAlwaysPermission(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationAlwaysAndWhenInUseUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSLocationAlwaysAndWhenInUseUsageDescription", feature: "Always Geolocation"))
                return
            }
            let manager = self.ensureAuthManager()
            if manager.authorizationStatus == .authorizedAlways {
                callback(["permission": "granted", "state": "granted", "always": true])
                return
            }
            self.permissionWaiters.append { status in
                callback(["permission": status, "state": status, "always": manager.authorizationStatus == .authorizedAlways])
            }
            manager.requestAlwaysAuthorization()
        }
    }

    @objc public func getCurrentPosition(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSLocationWhenInUseUsageDescription", feature: "Geolocation"))
                return
            }
            let auth = self.ensureAuthManager().authorizationStatus
            guard auth == .authorizedWhenInUse || auth == .authorizedAlways else {
                callback(["error": "denied", "message": "Location permission is not granted."])
                return
            }
            let manager = CLLocationManager()
            manager.delegate = self
            let highAccuracy = (options["highAccuracy"] as? Bool) ?? true
            manager.desiredAccuracy = highAccuracy ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
            let timeoutMs = (options["timeout"] as? NSNumber)?.doubleValue ?? 15000
            let key = ObjectIdentifier(manager)
            let timer = DispatchWorkItem { [weak self] in
                guard let self, let pending = self.pendingRequests.removeValue(forKey: key) else { return }
                pending.manager.stopUpdatingLocation()
                pending.manager.delegate = nil
                pending.callback(["error": "timeout", "message": "Timed out waiting for location fix."])
            }
            self.pendingRequests[key] = (manager, callback, timer)
            DispatchQueue.main.asyncAfter(deadline: .now() + max(timeoutMs, 1000) / 1000.0, execute: timer)
            manager.requestLocation()
        }
    }

    @objc public func watchPosition(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        startWatch(options, callback: callback)
    }

    @objc public func startWatch(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSLocationWhenInUseUsageDescription", feature: "Geolocation"))
                return
            }
            let auth = self.ensureAuthManager().authorizationStatus
            guard auth == .authorizedWhenInUse || auth == .authorizedAlways else {
                callback(["error": "denied", "message": "Location permission is not granted."])
                return
            }
            let id = (options["watch"] as? NSNumber)?.intValue ?? self.allocateWatchID()
            self.stopWatchInternal(id)
            let manager = CLLocationManager()
            manager.delegate = self
            let highAccuracy = (options["highAccuracy"] as? Bool) ?? true
            manager.desiredAccuracy = highAccuracy ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
            if let distance = (options["distanceFilter"] as? NSNumber)?.doubleValue, distance > 0 {
                manager.distanceFilter = distance
            }
            self.watches[id] = manager
            self.watchIDByManager[ObjectIdentifier(manager)] = id
            manager.startUpdatingLocation()
            callback(["watch": id, "id": id])
        }
    }

    @objc public func clearWatch(_ watchId: Double, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            if let id = Int(exactly: watchId) {
                self.stopWatchInternal(id)
            }
            callback([:])
        }
    }

    @objc public func stopWatch(_ watchId: Double) {
        DispatchQueue.main.async {
            if let id = Int(exactly: watchId) {
                self.stopWatchInternal(id)
            }
        }
    }

    @objc public func watchRegion(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        startRegionWatch(options, callback: callback)
    }

    @objc public func startRegionWatch(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSLocationWhenInUseUsageDescription", feature: "Geofencing"))
                return
            }
            guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else {
                callback(["error": "unavailable", "message": "Region monitoring is unavailable on this device."])
                return
            }
            guard let lat = (options["latitude"] as? NSNumber)?.doubleValue,
                  let lon = (options["longitude"] as? NSNumber)?.doubleValue,
                  let radius = (options["radius"] as? NSNumber)?.doubleValue else {
                callback(["error": "failed", "message": "latitude, longitude and radius are required."])
                return
            }
            let id = (options["watch"] as? NSNumber)?.intValue ?? self.allocateWatchID()
            let manager = self.ensureAuthManager()
            if let old = self.regions.removeValue(forKey: id) {
                manager.stopMonitoring(for: old)
            }
            let region = CLCircularRegion(
                center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
                radius: min(max(radius, 1), manager.maximumRegionMonitoringDistance),
                identifier: "com.lynxshell.angularlynx.region.\(id)"
            )
            region.notifyOnEntry = true
            region.notifyOnExit = true
            self.regions[id] = region
            manager.startMonitoring(for: region)
            callback(["watch": id, "id": id])
        }
    }

    @objc public func clearRegionWatch(_ watchId: Any, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            if let num = watchId as? NSNumber, let region = self.regions.removeValue(forKey: num.intValue) {
                self.authManager?.stopMonitoring(for: region)
            } else if let str = watchId as? String {
                if let intKey = Int(str), let region = self.regions.removeValue(forKey: intKey) {
                    self.authManager?.stopMonitoring(for: region)
                } else if let pair = self.regions.first(where: { $0.value.identifier.hasSuffix(".\(str)") }) {
                    self.regions.removeValue(forKey: pair.key)
                    self.authManager?.stopMonitoring(for: pair.value)
                }
            }
            callback([:])
        }
    }

    @objc public func stopRegionWatch(_ watchId: Double) {
        DispatchQueue.main.async {
            if let id = Int(exactly: watchId), let region = self.regions.removeValue(forKey: id) {
                self.authManager?.stopMonitoring(for: region)
            }
        }
    }

    private func allocateWatchID() -> Int {
        let id = nextWatchID
        nextWatchID += 1
        return id
    }

    private func ensureAuthManager() -> CLLocationManager {
        if let existing = authManager { return existing }
        let manager = CLLocationManager()
        manager.delegate = self
        authManager = manager
        return manager
    }

    private func stopWatchInternal(_ id: Int) {
        if let manager = watches.removeValue(forKey: id) {
            watchIDByManager.removeValue(forKey: ObjectIdentifier(manager))
            manager.stopUpdatingLocation()
            manager.delegate = nil
            AngularLynxUIKitSupport.sendEvent(Self.eventName, payload: ["type": "watchStopped", "watch": id], context: lynxContext)
        }
    }

    private static func stateName(_ status: CLAuthorizationStatus) -> String {
        switch status {
        case .authorizedAlways, .authorizedWhenInUse: return "granted"
        case .denied, .restricted: return "denied"
        case .notDetermined: return "undetermined"
        @unknown default: return "denied"
        }
    }

    private static func encodeLocation(_ location: CLLocation) -> [String: Any] {
        [
            "latitude": location.coordinate.latitude,
            "longitude": location.coordinate.longitude,
            "accuracy": location.horizontalAccuracy,
            "altitude": location.altitude,
            "altitudeAccuracy": location.verticalAccuracy,
            "heading": location.course,
            "speed": location.speed,
            "timestamp": location.timestamp.timeIntervalSince1970 * 1000,
        ]
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager === authManager else { return }
        let state = Self.stateName(manager.authorizationStatus)
        if manager.authorizationStatus != .notDetermined {
            let waiters = permissionWaiters
            permissionWaiters.removeAll()
            waiters.forEach { $0(state) }
        }
        AngularLynxUIKitSupport.sendEvent(
            Self.eventName,
            payload: ["type": "state", "state": state, "always": manager.authorizationStatus == .authorizedAlways],
            context: lynxContext
        )
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        let key = ObjectIdentifier(manager)
        let encoded = Self.encodeLocation(location)
        if let pending = pendingRequests.removeValue(forKey: key) {
            pending.timer?.cancel()
            pending.manager.stopUpdatingLocation()
            pending.manager.delegate = nil
            pending.callback(["position": encoded])
            return
        }
        if let watchID = watchIDByManager[key] {
            AngularLynxUIKitSupport.sendEvent(
                Self.eventName,
                payload: ["type": "position", "watch": watchID, "position": encoded],
                context: lynxContext
            )
        }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let key = ObjectIdentifier(manager)
        if let pending = pendingRequests.removeValue(forKey: key) {
            pending.timer?.cancel()
            pending.manager.stopUpdatingLocation()
            pending.manager.delegate = nil
            pending.callback(["error": "failed", "message": error.localizedDescription])
            return
        }
        if let watchID = watchIDByManager[key] {
            AngularLynxUIKitSupport.sendEvent(
                Self.eventName,
                payload: ["type": "error", "watch": watchID, "error": "failed", "message": error.localizedDescription],
                context: lynxContext
            )
        }
    }

    public func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        emitRegionEvent(region, state: "enter")
    }

    public func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        emitRegionEvent(region, state: "exit")
    }

    private func emitRegionEvent(_ region: CLRegion, state: String) {
        guard let pair = regions.first(where: { $0.value.identifier == region.identifier }) else { return }
        AngularLynxUIKitSupport.sendEvent(
            Self.eventName,
            payload: ["type": "region", "watch": pair.key, "event": state],
            context: lynxContext
        )
    }
}

// MARK: - Motion

@objc(LynxAngularMotionModule)
public final class LynxAngularMotionModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    CLLocationManagerDelegate
{
    public static var name: String { "AngularLynxMotion" }
    private static let eventName = "angularLynxMotion"

    public static var methodLookup: [String: String] {
        [
            "availability": NSStringFromSelector(#selector(availability(_:))),
            "start": NSStringFromSelector(#selector(start(_:callback:))),
            "stop": NSStringFromSelector(#selector(stop(_:callback:))),
            "addWatch": NSStringFromSelector(#selector(addWatch(_:sensor:interval:))),
            "removeWatch": NSStringFromSelector(#selector(removeWatch(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.motion")
    private lazy var opQueue: OperationQueue = {
        let q = OperationQueue()
        q.underlyingQueue = queue
        q.maxConcurrentOperationCount = 1
        return q
    }()
    private let motionManager = CMMotionManager()
    private var headingManager: CLLocationManager?
    private var watches: [Int: (sensor: String, intervalMs: Double)] = [:]
    private var lastShakeTime: TimeInterval = 0
    private var destroyed = false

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
        queue.async {
            guard !self.destroyed else { return }
            self.destroyed = true
            self.watches.removeAll()
            self.stopAllSensors()
            self.lynxContext = nil
        }
    }

    @objc public func availability(_ callback: @escaping LynxCallbackBlock) {
        callback([
            "accelerometer": motionManager.isAccelerometerAvailable,
            "acceleration": motionManager.isAccelerometerAvailable,
            "gyroscope": motionManager.isGyroAvailable,
            "rotation": motionManager.isDeviceMotionAvailable || motionManager.isGyroAvailable,
            "magnetometer": motionManager.isMagnetometerAvailable,
            "deviceMotion": motionManager.isDeviceMotionAvailable,
            "orientation": motionManager.isDeviceMotionAvailable,
            "heading": CLLocationManager.headingAvailable(),
            "compass": CLLocationManager.headingAvailable(),
            "shake": motionManager.isAccelerometerAvailable,
        ])
    }

    @objc public func start(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let sensor = (options["sensor"] as? String) ?? "deviceMotion"
        let intervalMs = (options["interval"] as? NSNumber)?.doubleValue
            ?? (options["intervalMs"] as? NSNumber)?.doubleValue
            ?? 100
        let watchID = (options["id"] as? NSNumber)?.intValue ?? 0
        addWatch(Double(watchID), sensor: sensor, interval: intervalMs)
        callback(["started": true, "sensor": sensor])
    }

    @objc public func stop(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let sensor = options["sensor"] as? String
        queue.async {
            if let sensor, !sensor.isEmpty {
                self.watches = self.watches.filter { $0.value.sensor != sensor }
                self.applySensors()
            } else {
                self.watches.removeAll()
                self.stopAllSensors()
            }
            callback([:])
        }
    }

    @objc public func addWatch(_ id: Double, sensor: String, interval: Double) {
        guard let watchID = Int(exactly: id) else { return }
        queue.async {
            guard !self.destroyed else { return }
            self.watches[watchID] = (sensor, max(interval, 16))
            self.applySensors()
        }
    }

    @objc public func removeWatch(_ id: Double) {
        guard let watchID = Int(exactly: id) else { return }
        queue.async {
            self.watches.removeValue(forKey: watchID)
            self.applySensors()
        }
    }

    private func applySensors() {
        let activeSensors = Set(watches.values.map(\.sensor))
        let needAccel = activeSensors.contains("accelerometer") || activeSensors.contains("acceleration") || activeSensors.contains("shake")
        if needAccel && motionManager.isAccelerometerAvailable {
            let minInterval = watches.values
                .filter { $0.sensor == "accelerometer" || $0.sensor == "acceleration" || $0.sensor == "shake" }
                .map { $0.sensor == "shake" ? 0.02 : ($0.intervalMs / 1000.0) }
                .min() ?? 0.05
            motionManager.accelerometerUpdateInterval = max(minInterval, 0.016)
            if !motionManager.isAccelerometerActive {
                motionManager.startAccelerometerUpdates(to: opQueue) { [weak self] data, _ in
                    guard let self, let data else { return }
                    let g = 9.80665
                    let ax = data.acceleration.x * g
                    let ay = data.acceleration.y * g
                    let az = data.acceleration.z * g
                    let magnitude = sqrt(data.acceleration.x * data.acceleration.x + data.acceleration.y * data.acceleration.y + data.acceleration.z * data.acceleration.z)
                    let ts = Date().timeIntervalSince1970 * 1000
                    if self.watches.values.contains(where: { $0.sensor == "accelerometer" || $0.sensor == "acceleration" }) {
                        AngularLynxUIKitSupport.sendEvent(
                            Self.eventName,
                            payload: ["sensor": "acceleration", "x": ax, "y": ay, "z": az, "timestamp": ts],
                            context: self.lynxContext
                        )
                    }
                    if self.watches.values.contains(where: { $0.sensor == "shake" }), magnitude > 2.3 {
                        let now = ProcessInfo.processInfo.systemUptime
                        if now - self.lastShakeTime > 0.6 {
                            self.lastShakeTime = now
                            AngularLynxUIKitSupport.sendEvent(
                                Self.eventName,
                                payload: ["sensor": "shake", "magnitude": magnitude, "timestamp": ts],
                                context: self.lynxContext
                            )
                        }
                    }
                }
            }
        } else if motionManager.isAccelerometerActive {
            motionManager.stopAccelerometerUpdates()
        }

        if activeSensors.contains("gyroscope") && motionManager.isGyroAvailable {
            let minInterval = watches.values.filter { $0.sensor == "gyroscope" }.map { $0.intervalMs / 1000.0 }.min() ?? 0.05
            motionManager.gyroUpdateInterval = max(minInterval, 0.016)
            if !motionManager.isGyroActive {
                motionManager.startGyroUpdates(to: opQueue) { [weak self] data, _ in
                    guard let self, let data else { return }
                    AngularLynxUIKitSupport.sendEvent(
                        Self.eventName,
                        payload: [
                            "sensor": "gyroscope",
                            "x": data.rotationRate.x,
                            "y": data.rotationRate.y,
                            "z": data.rotationRate.z,
                            "timestamp": Date().timeIntervalSince1970 * 1000,
                        ],
                        context: self.lynxContext
                    )
                }
            }
        } else if motionManager.isGyroActive {
            motionManager.stopGyroUpdates()
        }

        if activeSensors.contains("magnetometer") && motionManager.isMagnetometerAvailable {
            let minInterval = watches.values.filter { $0.sensor == "magnetometer" }.map { $0.intervalMs / 1000.0 }.min() ?? 0.1
            motionManager.magnetometerUpdateInterval = max(minInterval, 0.02)
            if !motionManager.isMagnetometerActive {
                motionManager.startMagnetometerUpdates(to: opQueue) { [weak self] data, _ in
                    guard let self, let data else { return }
                    AngularLynxUIKitSupport.sendEvent(
                        Self.eventName,
                        payload: [
                            "sensor": "magnetometer",
                            "x": data.magneticField.x,
                            "y": data.magneticField.y,
                            "z": data.magneticField.z,
                            "timestamp": Date().timeIntervalSince1970 * 1000,
                        ],
                        context: self.lynxContext
                    )
                }
            }
        } else if motionManager.isMagnetometerActive {
            motionManager.stopMagnetometerUpdates()
        }

        let needDeviceMotion = activeSensors.contains("deviceMotion") || activeSensors.contains("orientation") || activeSensors.contains("rotation")
        if needDeviceMotion && motionManager.isDeviceMotionAvailable {
            let minInterval = watches.values
                .filter { $0.sensor == "deviceMotion" || $0.sensor == "orientation" || $0.sensor == "rotation" }
                .map { $0.intervalMs / 1000.0 }
                .min() ?? 0.05
            motionManager.deviceMotionUpdateInterval = max(minInterval, 0.016)
            if !motionManager.isDeviceMotionActive {
                motionManager.startDeviceMotionUpdates(using: .xMagneticNorthZVertical, to: opQueue) { [weak self] data, _ in
                    guard let self, let data else { return }
                    AngularLynxUIKitSupport.sendEvent(
                        Self.eventName,
                        payload: [
                            "sensor": "deviceMotion",
                            "heading": data.heading,
                            "pitch": data.attitude.pitch,
                            "roll": data.attitude.roll,
                            "yaw": data.attitude.yaw,
                            "rotationRate": [
                                "x": data.rotationRate.x,
                                "y": data.rotationRate.y,
                                "z": data.rotationRate.z,
                            ],
                            "timestamp": Date().timeIntervalSince1970 * 1000,
                        ],
                        context: self.lynxContext
                    )
                }
            }
        } else if motionManager.isDeviceMotionActive {
            motionManager.stopDeviceMotionUpdates()
        }

        let needHeading = activeSensors.contains("heading") && CLLocationManager.headingAvailable()
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            if needHeading {
                if self.headingManager == nil {
                    let mgr = CLLocationManager()
                    mgr.delegate = self
                    self.headingManager = mgr
                }
                self.headingManager?.startUpdatingHeading()
            } else {
                self.headingManager?.stopUpdatingHeading()
                self.headingManager?.delegate = nil
                self.headingManager = nil
            }
        }
    }

    private func stopAllSensors() {
        motionManager.stopAccelerometerUpdates()
        motionManager.stopGyroUpdates()
        motionManager.stopMagnetometerUpdates()
        motionManager.stopDeviceMotionUpdates()
        DispatchQueue.main.async { [weak self] in
            self?.headingManager?.stopUpdatingHeading()
            self?.headingManager?.delegate = nil
            self?.headingManager = nil
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        AngularLynxUIKitSupport.sendEvent(
            Self.eventName,
            payload: [
                "sensor": "heading",
                "magneticHeading": newHeading.magneticHeading,
                "trueHeading": newHeading.trueHeading,
                "accuracy": newHeading.headingAccuracy,
                "timestamp": newHeading.timestamp.timeIntervalSince1970 * 1000,
            ],
            context: lynxContext
        )
    }
}

// MARK: - Pedometer

@objc(LynxAngularPedometerModule)
public final class LynxAngularPedometerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxPedometer" }
    private static let eventName = "angularLynxSteps"

    public static var methodLookup: [String: String] {
        [
            "availability": NSStringFromSelector(#selector(availability(_:))),
            "permission": NSStringFromSelector(#selector(permission(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "steps": NSStringFromSelector(#selector(steps(_:))),
            "start": NSStringFromSelector(#selector(start(_:callback:))),
            "startSteps": NSStringFromSelector(#selector(startSteps(_:callback:))),
            "stop": NSStringFromSelector(#selector(stop(_:))),
            "stopSteps": NSStringFromSelector(#selector(stopSteps(_:))),
            "stepsBetween": NSStringFromSelector(#selector(stepsBetween(_:end:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.pedometer")
    private var activePedometers: [Int: CMPedometer] = [:]
    private var lastSteps: Int = 0
    private var destroyed = false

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
        queue.async {
            self.destroyed = true
            self.activePedometers.values.forEach { $0.stopUpdates() }
            self.activePedometers.removeAll()
            self.lynxContext = nil
        }
    }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSMotionUsageDescription")
    }

    private static func currentPermissionName() -> String {
        guard hasUsageKey else { return "unavailable" }
        switch CMPedometer.authorizationStatus() {
        case .authorized: return "granted"
        case .denied, .restricted: return "denied"
        case .notDetermined: return "undetermined"
        @unknown default: return "denied"
        }
    }

    @objc public func availability(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(["available": false, "steps": false, "state": "unavailable"])
            return
        }
        let available = CMPedometer.isStepCountingAvailable()
        callback(["available": available, "steps": available, "state": available ? "ready" : "unsupported"])
    }

    @objc public func permission(_ callback: @escaping LynxCallbackBlock) {
        callback(["permission": Self.currentPermissionName()])
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(["permission": "unavailable", "error": "unavailable", "message": "Missing NSMotionUsageDescription in Info.plist."])
            return
        }
        guard CMPedometer.isStepCountingAvailable() else {
            callback(["permission": "unavailable"])
            return
        }
        let now = Date()
        let probe = CMPedometer()
        probe.queryPedometerData(from: now.addingTimeInterval(-60), to: now) { _, _ in
            callback(["permission": Self.currentPermissionName()])
        }
    }

    @objc public func steps(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSMotionUsageDescription", feature: "Pedometer"))
            return
        }
        guard CMPedometer.isStepCountingAvailable() else {
            callback(["error": "unavailable", "message": "Step counting is unavailable on this device."])
            return
        }
        let now = Date()
        let startOfDay = Calendar.current.startOfDay(for: now)
        let pedometer = CMPedometer()
        pedometer.queryPedometerData(from: startOfDay, to: now) { data, error in
            if let data {
                callback(["steps": data.numberOfSteps.intValue])
            } else {
                callback(["error": "failed", "message": error?.localizedDescription ?? "Failed to read pedometer data."])
            }
        }
    }

    @objc public func start(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let id = (options["id"] as? NSNumber)?.doubleValue ?? 0
        startSteps(id, callback: callback)
    }

    @objc public func startSteps(_ id: Double, callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSMotionUsageDescription", feature: "Pedometer"))
            return
        }
        guard let subID = Int(exactly: id) else {
            callback(["error": "failed", "message": "Invalid subscription id."])
            return
        }
        guard CMPedometer.isStepCountingAvailable() else {
            callback(["error": "unavailable", "message": "Step counting is unavailable on this device."])
            return
        }
        queue.async {
            guard !self.destroyed else { return }
            self.activePedometers.removeValue(forKey: subID)?.stopUpdates()
            let pedometer = CMPedometer()
            let since = Date()
            self.activePedometers[subID] = pedometer
            pedometer.startUpdates(from: since) { [weak self] data, error in
                guard let self else { return }
                if let data {
                    let count = data.numberOfSteps.intValue
                    self.lastSteps = count
                    AngularLynxUIKitSupport.sendEvent(
                        Self.eventName,
                        payload: ["id": subID, "steps": count, "timestamp": Date().timeIntervalSince1970 * 1000],
                        context: self.lynxContext
                    )
                } else if let error {
                    AngularLynxUIKitSupport.sendEvent(
                        Self.eventName,
                        payload: ["id": subID, "error": "failed", "message": error.localizedDescription],
                        context: self.lynxContext
                    )
                }
            }
            callback(["since": since.timeIntervalSince1970 * 1000])
        }
    }

    @objc public func stop(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            self.activePedometers.values.forEach { $0.stopUpdates() }
            self.activePedometers.removeAll()
            callback(["steps": self.lastSteps])
        }
    }

    @objc public func stopSteps(_ id: Double) {
        guard let subID = Int(exactly: id) else { return }
        queue.async {
            self.activePedometers.removeValue(forKey: subID)?.stopUpdates()
        }
    }

    @objc public func stepsBetween(_ start: Double, end: Double, callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSMotionUsageDescription", feature: "Pedometer"))
            return
        }
        guard CMPedometer.isStepCountingAvailable() else {
            callback(["error": "unavailable", "message": "Step counting is unavailable on this device."])
            return
        }
        let from = Date(timeIntervalSince1970: start / 1000.0)
        let to = Date(timeIntervalSince1970: end / 1000.0)
        let pedometer = CMPedometer()
        pedometer.queryPedometerData(from: from, to: to) { data, error in
            if let data {
                callback(["steps": data.numberOfSteps.intValue])
            } else {
                callback(["error": "failed", "message": error?.localizedDescription ?? "Failed to query pedometer history."])
            }
        }
    }
}
