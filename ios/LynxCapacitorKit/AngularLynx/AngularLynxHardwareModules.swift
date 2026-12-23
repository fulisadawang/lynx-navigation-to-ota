import AVFoundation
import CoreBluetooth
import CoreLocation
import CoreMotion
#if canImport(CoreNFC)
import CoreNFC
#endif
import Foundation
import LocalAuthentication
import Lynx
#if canImport(NetworkExtension)
import NetworkExtension
#endif
import Security
import UIKit

/**
 * AngularLynx 硬件类原生能力模块：
 * - AngularLynxBluetooth（CoreBluetooth BLE Central，严格守卫 NSBluetoothAlwaysUsageDescription）
 * - AngularLynxNfc（CoreNFC NDEF，弱链接 + canImport + NFCReaderUsageDescription 守卫）
 * - AngularLynxWifi（NetworkExtension Hotspot，弱链接 + canImport + 权限/Entitlement 降级）
 * - AngularLynxGeolocation（CoreLocation 定位、持续监听与地理围栏）
 * - AngularLynxMotion（CoreMotion 加速度/陀螺仪/磁力计/设备姿态指南针/摇一摇）
 * - AngularLynxPedometer（CMPedometer 计步，严格守卫 NSMotionUsageDescription）
 * - AngularLynxBiometrics（LocalAuthentication Face ID/Touch ID，守卫 NSFaceIDUsageDescription）
 * - AngularLynxBarcodeScanner（AVCaptureSession + AVCaptureMetadataOutput 模态扫码）
 */

// MARK: - Bluetooth

@objc(LynxAngularBluetoothModule)
public final class LynxAngularBluetoothModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    CBCentralManagerDelegate, CBPeripheralDelegate
{
    public static var name: String { "AngularLynxBluetooth" }
    private static let eventName = "angularLynxBluetooth"

    public static var methodLookup: [String: String] {
        [
            "state": NSStringFromSelector(#selector(state(_:))),
            "getState": NSStringFromSelector(#selector(getState(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "startScan": NSStringFromSelector(#selector(startScan(_:callback:))),
            "stopScan": NSStringFromSelector(#selector(stopScan(_:))),
            "connect": NSStringFromSelector(#selector(connect(_:options:callback:))),
            "disconnect": NSStringFromSelector(#selector(disconnect(_:callback:))),
            "discoverServices": NSStringFromSelector(#selector(discoverServices(_:callback:))),
            "read": NSStringFromSelector(#selector(read(_:service:characteristic:callback:))),
            "write": NSStringFromSelector(#selector(write(_:service:characteristic:value:withResponse:callback:))),
            "subscribe": NSStringFromSelector(#selector(subscribe(_:service:characteristic:callback:))),
            "unsubscribe": NSStringFromSelector(#selector(unsubscribe(_:service:characteristic:callback:))),
            "setNotifications": NSStringFromSelector(#selector(setNotifications(_:service:characteristic:enabled:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.bluetooth")
    private var central: CBCentralManager?
    private var destroyed = false
    private var stateWaiters: [() -> Void] = []
    private var scanning = false
    private var scanID = 0
    private var peripherals: [String: CBPeripheral] = [:]
    private var connectWaiters: [String: [LynxCallbackBlock]] = [:]
    private var serviceWaiters: [String: [LynxCallbackBlock]] = [:]
    private var charDiscoveryPending: [String: Int] = [:]
    private var readWaiters: [String: [LynxCallbackBlock]] = [:]
    private var writeWaiters: [String: [LynxCallbackBlock]] = [:]
    private var notifyWaiters: [String: [LynxCallbackBlock]] = [:]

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
            self.stateWaiters.removeAll()
            if let manager = self.central {
                if self.scanning { manager.stopScan() }
                for peripheral in self.peripherals.values where peripheral.state != .disconnected {
                    manager.cancelPeripheralConnection(peripheral)
                }
                manager.delegate = nil
                self.central = nil
            }
            self.scanning = false
            self.peripherals.removeAll()
            self.connectWaiters.removeAll()
            self.serviceWaiters.removeAll()
            self.charDiscoveryPending.removeAll()
            self.readWaiters.removeAll()
            self.writeWaiters.removeAll()
            self.notifyWaiters.removeAll()
            self.lynxContext = nil
        }
    }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSBluetoothAlwaysUsageDescription")
    }

    @objc public func state(_ callback: @escaping LynxCallbackBlock) {
        getState(callback)
    }

    @objc public func getState(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.hasUsageKey else {
                callback(["state": "unavailable", "message": "Missing NSBluetoothAlwaysUsageDescription in Info.plist."])
                return
            }
            callback(["state": self.currentStateString()])
        }
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.hasUsageKey else {
                callback(["state": "unavailable", "error": "unavailable", "message": "Missing NSBluetoothAlwaysUsageDescription in Info.plist."])
                return
            }
            self.withReadyCentral { [weak self] _ in
                guard let self else { return }
                callback(["state": self.currentStateString()])
            }
        }
    }

    @objc public func startScan(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.hasUsageKey else {
                callback(AngularLynxUsageGuard.missingKeyError("NSBluetoothAlwaysUsageDescription", feature: "Bluetooth"))
                return
            }
            let serviceStrings = (options["services"] as? [String]) ?? (options["serviceUUIDs"] as? [String]) ?? []
            let serviceUUIDs = serviceStrings.isEmpty ? nil : serviceStrings.map { CBUUID(string: $0) }
            let allowDuplicates = (options["allowDuplicates"] as? Bool) ?? false
            let incomingID = (options["scan"] as? NSNumber)?.intValue ?? (self.scanID + 1)
            self.withReadyCentral { [weak self] manager in
                guard let self, !self.destroyed else { return }
                guard manager.state == .poweredOn else {
                    callback(["error": self.errorCode(for: manager.state), "message": "Bluetooth is \(self.currentStateString())."])
                    return
                }
                self.scanID = incomingID
                self.scanning = true
                manager.scanForPeripherals(
                    withServices: serviceUUIDs,
                    options: [CBCentralManagerScanOptionAllowDuplicatesKey: allowDuplicates]
                )
                callback(["scan": incomingID, "scanning": true])
            }
        }
    }

    @objc public func stopScan(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            if self.scanning {
                self.central?.stopScan()
                self.scanning = false
                self.emit(["type": "scanStopped", "scan": self.scanID])
            }
            callback([:])
        }
    }

    @objc public func connect(_ deviceId: String, options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.hasUsageKey else {
                callback(AngularLynxUsageGuard.missingKeyError("NSBluetoothAlwaysUsageDescription", feature: "Bluetooth"))
                return
            }
            self.withReadyCentral { [weak self] manager in
                guard let self, !self.destroyed else { return }
                guard manager.state == .poweredOn else {
                    callback(["error": self.errorCode(for: manager.state), "message": "Bluetooth is \(self.currentStateString())."])
                    return
                }
                guard let peripheral = self.resolvePeripheral(deviceId, manager: manager) else {
                    callback(["error": "notFound", "message": "Bluetooth peripheral \(deviceId) was not found."])
                    return
                }
                peripheral.delegate = self
                if peripheral.state == .connected {
                    callback(["id": deviceId, "connected": true])
                    return
                }
                self.connectWaiters[deviceId, default: []].append(callback)
                manager.connect(peripheral, options: nil)
                let timeoutMs = (options["timeoutMs"] as? NSNumber)?.doubleValue ?? 15000
                self.queue.asyncAfter(deadline: .now() + max(timeoutMs, 1000) / 1000.0) { [weak self] in
                    guard let self, let pending = self.connectWaiters.removeValue(forKey: deviceId), !pending.isEmpty else { return }
                    manager.cancelPeripheralConnection(peripheral)
                    pending.forEach { $0(["error": "timeout", "message": "Bluetooth connection timed out."]) }
                }
            }
        }
    }

    @objc public func disconnect(_ deviceId: String, callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard let manager = self.central, let peripheral = self.peripherals[deviceId] else {
                callback([:])
                return
            }
            manager.cancelPeripheralConnection(peripheral)
            callback([:])
        }
    }

    @objc public func discoverServices(_ deviceId: String, callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.hasUsageKey else {
                callback(AngularLynxUsageGuard.missingKeyError("NSBluetoothAlwaysUsageDescription", feature: "Bluetooth"))
                return
            }
            guard let peripheral = self.peripherals[deviceId], peripheral.state == .connected else {
                callback(["error": "disconnected", "message": "Device \(deviceId) is not connected."])
                return
            }
            peripheral.delegate = self
            self.serviceWaiters[deviceId, default: []].append(callback)
            peripheral.discoverServices(nil)
        }
    }

    @objc public func read(_ deviceId: String, service: String, characteristic: String, callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard let (_, char) = self.findCharacteristic(deviceId: deviceId, service: service, characteristic: characteristic) else {
                callback(["error": "notFound", "message": "Characteristic \(characteristic) not found."])
                return
            }
            let key = self.charKey(deviceId, service: char.service?.uuid.uuidString ?? service, characteristic: char.uuid.uuidString)
            self.readWaiters[key, default: []].append(callback)
            self.peripherals[deviceId]?.readValue(for: char)
        }
    }

    @objc public func write(
        _ deviceId: String,
        service: String,
        characteristic: String,
        value: String,
        withResponse: Bool,
        callback: @escaping LynxCallbackBlock
    ) {
        queue.async {
            guard let (peripheral, char) = self.findCharacteristic(deviceId: deviceId, service: service, characteristic: characteristic) else {
                callback(["error": "notFound", "message": "Characteristic \(characteristic) not found."])
                return
            }
            guard let data = Data(base64Encoded: value) else {
                callback(["error": "failed", "message": "Write value must be valid base64."])
                return
            }
            let writeType: CBCharacteristicWriteType = withResponse ? .withResponse : .withoutResponse
            if withResponse {
                let key = self.charKey(deviceId, service: char.service?.uuid.uuidString ?? service, characteristic: char.uuid.uuidString)
                self.writeWaiters[key, default: []].append(callback)
                peripheral.writeValue(data, for: char, type: writeType)
            } else {
                peripheral.writeValue(data, for: char, type: writeType)
                callback([:])
            }
        }
    }

    @objc public func subscribe(_ deviceId: String, service: String, characteristic: String, callback: @escaping LynxCallbackBlock) {
        setNotifications(deviceId, service: service, characteristic: characteristic, enabled: true, callback: callback)
    }

    @objc public func unsubscribe(_ deviceId: String, service: String, characteristic: String, callback: @escaping LynxCallbackBlock) {
        setNotifications(deviceId, service: service, characteristic: characteristic, enabled: false, callback: callback)
    }

    @objc public func setNotifications(
        _ deviceId: String,
        service: String,
        characteristic: String,
        enabled: Bool,
        callback: @escaping LynxCallbackBlock
    ) {
        queue.async {
            guard let (peripheral, char) = self.findCharacteristic(deviceId: deviceId, service: service, characteristic: characteristic) else {
                callback(["error": "notFound", "message": "Characteristic \(characteristic) not found."])
                return
            }
            let key = self.charKey(deviceId, service: char.service?.uuid.uuidString ?? service, characteristic: char.uuid.uuidString)
            self.notifyWaiters[key, default: []].append(callback)
            peripheral.setNotifyValue(enabled, for: char)
        }
    }

    private func withReadyCentral(_ body: @escaping (CBCentralManager) -> Void) {
        guard !destroyed else { return }
        if central == nil {
            central = CBCentralManager(delegate: self, queue: queue, options: [CBCentralManagerOptionShowPowerAlertKey: false])
        }
        guard let manager = central else { return }
        if manager.state == .unknown || manager.state == .resetting {
            stateWaiters.append { [weak self] in
                guard let self, let manager = self.central, !self.destroyed else { return }
                body(manager)
            }
        } else {
            body(manager)
        }
    }

    private func currentStateString() -> String {
        if let manager = central {
            switch manager.state {
            case .poweredOn: return "poweredOn"
            case .poweredOff: return "poweredOff"
            case .unauthorized: return "unauthorized"
            case .unsupported: return "unsupported"
            case .resetting: return "resetting"
            case .unknown: return "unknown"
            @unknown default: return "unknown"
            }
        }
        switch CBManager.authorization {
        case .denied, .restricted: return "unauthorized"
        default: return "unknown"
        }
    }

    private func errorCode(for state: CBManagerState) -> String {
        switch state {
        case .poweredOff: return "poweredOff"
        case .unauthorized: return "denied"
        case .unsupported: return "unsupported"
        default: return "unavailable"
        }
    }

    private func resolvePeripheral(_ id: String, manager: CBCentralManager) -> CBPeripheral? {
        if let cached = peripherals[id] { return cached }
        if let uuid = UUID(uuidString: id), let found = manager.retrievePeripherals(withIdentifiers: [uuid]).first {
            peripherals[id] = found
            return found
        }
        return nil
    }

    private func findCharacteristic(deviceId: String, service: String, characteristic: String) -> (CBPeripheral, CBCharacteristic)? {
        guard let peripheral = peripherals[deviceId], peripheral.state == .connected else { return nil }
        let serviceUUID = CBUUID(string: service)
        let charUUID = CBUUID(string: characteristic)
        guard let svc = peripheral.services?.first(where: { $0.uuid == serviceUUID }),
              let char = svc.characteristics?.first(where: { $0.uuid == charUUID }) else {
            return nil
        }
        return (peripheral, char)
    }

    private func charKey(_ deviceId: String, service: String, characteristic: String) -> String {
        "\(deviceId)|\(service.lowercased())|\(characteristic.lowercased())"
    }

    private func emit(_ payload: [String: Any]) {
        AngularLynxUIKitSupport.sendEvent(Self.eventName, payload: payload, context: lynxContext)
    }

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let waiters = stateWaiters
        stateWaiters.removeAll()
        waiters.forEach { $0() }
        emit(["type": "state", "state": currentStateString()])
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let id = peripheral.identifier.uuidString
        peripherals[id] = peripheral
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name ?? ""
        let serviceUUIDs = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID])?.map { $0.uuidString } ?? []
        emit([
            "type": "device",
            "scan": scanID,
            "device": [
                "id": id,
                "name": name,
                "rssi": RSSI.intValue,
                "services": serviceUUIDs,
            ],
        ])
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        let id = peripheral.identifier.uuidString
        let waiters = connectWaiters.removeValue(forKey: id) ?? []
        waiters.forEach { $0(["id": id, "connected": true]) }
        emit(["type": "connected", "id": id])
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let id = peripheral.identifier.uuidString
        let waiters = connectWaiters.removeValue(forKey: id) ?? []
        let message = error?.localizedDescription ?? "Failed to connect."
        waiters.forEach { $0(["error": "failed", "message": message]) }
    }

    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let id = peripheral.identifier.uuidString
        emit([
            "type": "disconnected",
            "id": id,
            "error": error?.localizedDescription ?? "",
        ])
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        let id = peripheral.identifier.uuidString
        if let error {
            let waiters = serviceWaiters.removeValue(forKey: id) ?? []
            waiters.forEach { $0(["error": "failed", "message": error.localizedDescription]) }
            return
        }
        let services = peripheral.services ?? []
        if services.isEmpty {
            let waiters = serviceWaiters.removeValue(forKey: id) ?? []
            waiters.forEach { $0(["services": []]) }
            return
        }
        charDiscoveryPending[id] = services.count
        for svc in services {
            peripheral.discoverCharacteristics(nil, for: svc)
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        let id = peripheral.identifier.uuidString
        let remaining = (charDiscoveryPending[id] ?? 1) - 1
        charDiscoveryPending[id] = remaining
        guard remaining <= 0 else { return }
        charDiscoveryPending.removeValue(forKey: id)
        let encodedServices: [[String: Any]] = (peripheral.services ?? []).map { svc in
            let chars: [[String: Any]] = (svc.characteristics ?? []).map { char in
                var props: [String] = []
                if char.properties.contains(.read) { props.append("read") }
                if char.properties.contains(.write) { props.append("write") }
                if char.properties.contains(.writeWithoutResponse) { props.append("writeWithoutResponse") }
                if char.properties.contains(.notify) { props.append("notify") }
                if char.properties.contains(.indicate) { props.append("indicate") }
                return ["uuid": char.uuid.uuidString, "properties": props]
            }
            return ["uuid": svc.uuid.uuidString, "characteristics": chars]
        }
        let waiters = serviceWaiters.removeValue(forKey: id) ?? []
        waiters.forEach { $0(["services": encodedServices]) }
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        let id = peripheral.identifier.uuidString
        let serviceUUID = characteristic.service?.uuid.uuidString ?? ""
        let charUUID = characteristic.uuid.uuidString
        let key = charKey(id, service: serviceUUID, characteristic: charUUID)
        let base64 = characteristic.value?.base64EncodedString() ?? ""
        if let waiters = readWaiters.removeValue(forKey: key), !waiters.isEmpty {
            if let error {
                waiters.forEach { $0(["error": "failed", "message": error.localizedDescription]) }
            } else {
                waiters.forEach { $0(["value": base64]) }
            }
            return
        }
        if error == nil {
            emit([
                "type": "notification",
                "id": id,
                "service": serviceUUID,
                "characteristic": charUUID,
                "value": base64,
            ])
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        let id = peripheral.identifier.uuidString
        let key = charKey(id, service: characteristic.service?.uuid.uuidString ?? "", characteristic: characteristic.uuid.uuidString)
        let waiters = writeWaiters.removeValue(forKey: key) ?? []
        if let error {
            waiters.forEach { $0(["error": "failed", "message": error.localizedDescription]) }
        } else {
            waiters.forEach { $0([:]) }
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        let id = peripheral.identifier.uuidString
        let key = charKey(id, service: characteristic.service?.uuid.uuidString ?? "", characteristic: characteristic.uuid.uuidString)
        let waiters = notifyWaiters.removeValue(forKey: key) ?? []
        if let error {
            waiters.forEach { $0(["error": "failed", "message": error.localizedDescription]) }
        } else {
            waiters.forEach { $0(["notifying": characteristic.isNotifying]) }
        }
    }
}

// MARK: - NFC

#if canImport(CoreNFC)
@objc(LynxAngularNfcModule)
public final class LynxAngularNfcModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    NFCNDEFReaderSessionDelegate
{
    public static var name: String { "AngularLynxNfc" }

    public static var methodLookup: [String: String] {
        [
            "state": NSStringFromSelector(#selector(state(_:))),
            "start": NSStringFromSelector(#selector(start(_:callback:))),
            "next": NSStringFromSelector(#selector(next(_:))),
            "stop": NSStringFromSelector(#selector(stop(_:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private let queue = DispatchQueue(label: "com.lynxshell.angularlynx.nfc")
    private var session: NFCNDEFReaderSession?
    private var startCallback: LynxCallbackBlock?
    private var nextCallback: LynxCallbackBlock?
    private var answers: [[String: Any]] = []
    private var ended: [String: Any] = ["error": "stopped"]
    private var multiple = false
    private var writeMessage: NFCNDEFMessage?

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
            self.session?.invalidate()
            self.session = nil
            self.endSession(["error": "stopped"])
            self.lynxContext = nil
        }
    }

    private static var isAvailable: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NFCReaderUsageDescription")
            && NFCNDEFReaderSession.readingAvailable
    }

    @objc public func state(_ callback: @escaping LynxCallbackBlock) {
        callback(["state": Self.isAvailable ? "ready" : "unsupported"])
    }

    @objc public func start(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            guard Self.isAvailable else {
                callback(["error": "unsupported", "message": "NFC NDEF scanning is unsupported or missing NFCReaderUsageDescription."])
                return
            }
            guard self.session == nil else {
                callback(["error": "busy", "message": "An NFC session is already active."])
                return
            }
            self.writeMessage = nil
            if let records = options["write"] as? [[String: Any]] {
                guard let payloads = Self.buildPayloads(records) else {
                    callback(["error": "failed", "message": "Invalid NDEF records."])
                    return
                }
                self.writeMessage = NFCNDEFMessage(records: payloads)
            }
            self.multiple = (options["multiple"] as? Bool) ?? false
            self.answers.removeAll()
            let reader = NFCNDEFReaderSession(delegate: self, queue: self.queue, invalidateAfterFirstRead: false)
            reader.alertMessage = (options["alertMessage"] as? String) ?? "Hold your iPhone near the NFC tag."
            self.session = reader
            self.startCallback = callback
            reader.begin()
        }
    }

    @objc public func next(_ callback: @escaping LynxCallbackBlock) {
        queue.async {
            if !self.answers.isEmpty {
                callback(self.answers.removeFirst())
            } else if self.session == nil {
                callback(self.ended)
            } else if self.nextCallback != nil {
                callback(["error": "busy", "message": "Already waiting for next NFC tag."])
            } else {
                self.nextCallback = callback
            }
        }
    }

    @objc public func stop(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        queue.async {
            if let active = self.session {
                self.session = nil
                if let errorMsg = options["errorMessage"] as? String {
                    active.invalidate(errorMessage: errorMsg)
                } else {
                    if let msg = options["message"] as? String {
                        active.alertMessage = msg
                    }
                    active.invalidate()
                }
                self.endSession(["error": "stopped"])
            }
            callback([:])
        }
    }

    public func readerSessionDidBecomeActive(_ session: NFCNDEFReaderSession) {
        guard self.session === session else { return }
        let cb = startCallback
        startCallback = nil
        cb?([:])
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        guard self.session === session else { return }
        self.session = nil
        let nsError = error as NSError
        let code: String
        if nsError.domain == NFCErrorDomain,
           let nfcCode = NFCReaderError.Code(rawValue: nsError.code) {
            switch nfcCode {
            case .readerSessionInvalidationErrorUserCanceled: code = "canceled"
            case .readerSessionInvalidationErrorSessionTimeout: code = "timeout"
            default: code = "failed"
            }
        } else {
            code = "failed"
        }
        endSession(["error": code, "message": error.localizedDescription])
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
        guard self.session === session else { return }
        let records = messages.flatMap(\.records).map(Self.encodeRecord)
        deliver(["tag": ["records": records]])
    }

    public func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
        guard self.session === session, let tag = tags.first else { return }
        session.connect(to: tag) { [weak self] error in
            guard let self else { return }
            if let error {
                self.handleTagFailure(session, message: error.localizedDescription)
                return
            }
            if let messageToWrite = self.writeMessage {
                tag.writeNDEF(messageToWrite) { writeError in
                    if let writeError {
                        self.handleTagFailure(session, message: writeError.localizedDescription)
                    } else {
                        self.deliver(["tag": ["written": true]])
                        self.finishOrRestart(session)
                    }
                }
            } else {
                tag.readNDEF { message, readError in
                    if let readError {
                        self.handleTagFailure(session, message: readError.localizedDescription)
                    } else {
                        let records = (message?.records ?? []).map(Self.encodeRecord)
                        self.deliver(["tag": ["records": records]])
                        self.finishOrRestart(session)
                    }
                }
            }
        }
    }

    private func finishOrRestart(_ session: NFCNDEFReaderSession) {
        if multiple {
            session.restartPolling()
        } else {
            self.session = nil
            session.invalidate()
            endSession(["error": "stopped"])
        }
    }

    private func handleTagFailure(_ session: NFCNDEFReaderSession, message: String) {
        if multiple {
            session.restartPolling()
        } else {
            self.session = nil
            session.invalidate(errorMessage: message)
            endSession(["error": "failed", "message": message])
        }
    }

    private func deliver(_ payload: [String: Any]) {
        if let cb = nextCallback {
            nextCallback = nil
            cb(payload)
        } else {
            answers.append(payload)
        }
    }

    private func endSession(_ result: [String: Any]) {
        ended = result
        if let cb = startCallback {
            startCallback = nil
            cb(result)
        }
        if let cb = nextCallback {
            nextCallback = nil
            cb(result)
        }
    }

    private static func buildPayloads(_ rawRecords: [[String: Any]]) -> [NFCNDEFPayload]? {
        var result: [NFCNDEFPayload] = []
        for item in rawRecords {
            let tnfRaw = (item["tnf"] as? NSNumber)?.uint8Value ?? NFCTypeNameFormat.nfcWellKnown.rawValue
            guard let format = NFCTypeNameFormat(rawValue: tnfRaw) else { return nil }
            let typeData = (item["type"] as? String).flatMap { Data(base64Encoded: $0) } ?? Data()
            let idData = (item["id"] as? String).flatMap { Data(base64Encoded: $0) } ?? Data()
            let payloadData = (item["payload"] as? String).flatMap { Data(base64Encoded: $0) } ?? Data()
            result.append(NFCNDEFPayload(format: format, type: typeData, identifier: idData, payload: payloadData))
        }
        return result
    }

    private static func encodeRecord(_ record: NFCNDEFPayload) -> [String: Any] {
        [
            "tnf": Int(record.typeNameFormat.rawValue),
            "type": record.type.base64EncodedString(),
            "id": record.identifier.base64EncodedString(),
            "payload": record.payload.base64EncodedString(),
        ]
    }
}
#else
@objc(LynxAngularNfcModule)
public final class LynxAngularNfcModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxNfc" }

    public static var methodLookup: [String: String] {
        [
            "state": NSStringFromSelector(#selector(state(_:))),
            "start": NSStringFromSelector(#selector(start(_:callback:))),
            "next": NSStringFromSelector(#selector(next(_:))),
            "stop": NSStringFromSelector(#selector(stop(_:callback:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func state(_ callback: @escaping LynxCallbackBlock) {
        callback(["state": "unsupported"])
    }

    @objc public func start(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        _ = options
        callback(["error": "unsupported", "message": "CoreNFC is unavailable on this platform."])
    }

    @objc public func next(_ callback: @escaping LynxCallbackBlock) {
        callback(["error": "unsupported", "message": "CoreNFC is unavailable on this platform."])
    }

    @objc public func stop(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        _ = options
        callback([:])
    }
}
#endif

// MARK: - Wi-Fi

@objc(LynxAngularWifiModule)
public final class LynxAngularWifiModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxWifi" }

    public static var methodLookup: [String: String] {
        [
            "currentNetwork": NSStringFromSelector(#selector(currentNetwork(_:))),
            "join": NSStringFromSelector(#selector(join(_:callback:))),
            "leave": NSStringFromSelector(#selector(leave(_:callback:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func currentNetwork(_ callback: @escaping LynxCallbackBlock) {
#if canImport(NetworkExtension)
        guard AngularLynxUsageGuard.hasUsageDescription("NSLocationWhenInUseUsageDescription") else {
            callback(AngularLynxUsageGuard.missingKeyError("NSLocationWhenInUseUsageDescription", feature: "Wi-Fi"))
            return
        }
        DispatchQueue.main.async {
            let status = CLLocationManager().authorizationStatus
            guard status == .authorizedWhenInUse || status == .authorizedAlways else {
                callback(["error": "denied", "message": "Location permission is required to read current Wi-Fi SSID."])
                return
            }
            NEHotspotNetwork.fetchCurrent { network in
                guard let network, !network.ssid.isEmpty else {
                    callback(["none": true])
                    return
                }
                callback(["ssid": network.ssid, "bssid": network.bssid])
            }
        }
#else
        callback(["error": "unavailable", "message": "NetworkExtension is unavailable on this platform."])
#endif
    }

    @objc public func join(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
#if canImport(NetworkExtension)
        guard let ssid = options["ssid"] as? String, !ssid.isEmpty else {
            callback(["error": "failed", "message": "Wi-Fi SSID is required."])
            return
        }
        let configuration: NEHotspotConfiguration
        if let password = options["password"] as? String, !password.isEmpty {
            configuration = NEHotspotConfiguration(ssid: ssid, passphrase: password, isWEP: false)
        } else {
            configuration = NEHotspotConfiguration(ssid: ssid)
        }
        configuration.joinOnce = (options["joinOnce"] as? Bool) ?? false
        NEHotspotConfigurationManager.shared.apply(configuration) { error in
            if let nsError = error as NSError? {
                if nsError.domain == NEHotspotConfigurationErrorDomain {
                    switch NEHotspotConfigurationError(rawValue: nsError.code) {
                    case .alreadyAssociated:
                        callback(["done": true])
                    case .userDenied:
                        callback(["error": "canceled", "message": nsError.localizedDescription])
                    case .systemConfiguration, .applicationIsNotInForeground, .internal, .unknown:
                        callback(["error": "unavailable", "message": nsError.localizedDescription])
                    default:
                        callback(["error": "failed", "message": nsError.localizedDescription])
                    }
                    return
                }
                callback(["error": "unavailable", "message": nsError.localizedDescription])
                return
            }
            callback(["done": true])
        }
#else
        _ = options
        callback(["error": "unavailable", "message": "NetworkExtension is unavailable on this platform."])
#endif
    }

    @objc public func leave(_ ssid: String, callback: @escaping LynxCallbackBlock) {
#if canImport(NetworkExtension)
        guard !ssid.isEmpty else {
            callback(["error": "failed", "message": "Wi-Fi SSID is required."])
            return
        }
        NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: ssid)
        callback(["done": true])
#else
        _ = ssid
        callback(["error": "unavailable", "message": "NetworkExtension is unavailable on this platform."])
#endif
    }
}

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

// MARK: - Biometrics

@objc(LynxAngularBiometricsModule)
public final class LynxAngularBiometricsModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxBiometrics" }

    public static var methodLookup: [String: String] {
        [
            "availability": NSStringFromSelector(#selector(availability(_:))),
            "authenticate": NSStringFromSelector(#selector(authenticate(_:callback:))),
            "getItem": NSStringFromSelector(#selector(getItem(_:reason:callback:))),
            "setItem": NSStringFromSelector(#selector(setItem(_:value:callback:))),
            "removeItem": NSStringFromSelector(#selector(removeItem(_:callback:))),
            "clear": NSStringFromSelector(#selector(clear(_:))),
        ]
    }

    private static let queue = DispatchQueue(label: "com.lynxshell.angularlynx.biometrics")
    private let service: String

    public override init() {
        service = "\(Bundle.main.bundleIdentifier ?? "com.lynxshell.app").angular-lynx.biometric-storage"
        super.init()
    }

    public init(param: Any) {
        service = "\(Bundle.main.bundleIdentifier ?? "com.lynxshell.app").angular-lynx.biometric-storage"
        super.init()
        _ = param
    }

    @objc public func availability(_ callback: @escaping LynxCallbackBlock) {
        let context = LAContext()
        var error: NSError?
        let ready = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        let code = error.flatMap { LAError.Code(rawValue: $0.code) }
        let enrolled = ready || code == .biometryLockout
        let typeName = Self.biometryTypeName(context.biometryType)
        let faceIDBlocked = (context.biometryType == .faceID) && !AngularLynxUsageGuard.hasUsageDescription("NSFaceIDUsageDescription")
        let deviceCredential = LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
        callback([
            "available": enrolled && !faceIDBlocked,
            "enrolled": enrolled && !faceIDBlocked,
            "type": typeName,
            "biometryType": typeName,
            "deviceCredential": deviceCredential,
        ])
    }

    @objc public func authenticate(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        let context = LAContext()
        let allowDeviceCredential = (options["allowDeviceCredential"] as? Bool) ?? false
        let policy: LAPolicy = allowDeviceCredential ? .deviceOwnerAuthentication : .deviceOwnerAuthenticationWithBiometrics
        var error: NSError?
        guard context.canEvaluatePolicy(policy, error: &error) else {
            callback(Self.laFailure(error))
            return
        }
        if context.biometryType == .faceID && !AngularLynxUsageGuard.hasUsageDescription("NSFaceIDUsageDescription") {
            callback(AngularLynxUsageGuard.missingKeyError("NSFaceIDUsageDescription", feature: "Face ID"))
            return
        }
        let reason = (options["reason"] as? String)
            ?? AngularLynxUsageGuard.usageDescription("NSFaceIDUsageDescription", fallback: "Confirm your identity")
        if let cancel = options["cancelLabel"] as? String {
            context.localizedCancelTitle = cancel
        }
        if !allowDeviceCredential {
            context.localizedFallbackTitle = ""
        }
        context.evaluatePolicy(policy, localizedReason: reason) { success, evalError in
            if success {
                callback(["authenticated": true])
            } else {
                callback(Self.laFailure(evalError as NSError?))
            }
        }
    }

    @objc public func getItem(_ key: String, reason: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let probeContext = LAContext()
            var bioError: NSError?
            _ = probeContext.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &bioError)
            if probeContext.biometryType == .faceID && !AngularLynxUsageGuard.hasUsageDescription("NSFaceIDUsageDescription") {
                callback(AngularLynxUsageGuard.missingKeyError("NSFaceIDUsageDescription", feature: "Biometric Storage"))
                return
            }
            let prompt = LAContext()
            prompt.localizedReason = reason.isEmpty
                ? AngularLynxUsageGuard.usageDescription("NSFaceIDUsageDescription", fallback: "Confirm your identity")
                : reason
            prompt.localizedFallbackTitle = ""
            var query = self.baseQuery(for: key)
            query[kSecReturnData as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            query[kSecUseAuthenticationContext as String] = prompt
            var item: AnyObject?
            let status = SecItemCopyMatching(query as CFDictionary, &item)
            if status == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) {
                callback(["value": value])
            } else if status == errSecItemNotFound {
                callback([:])
            } else {
                callback(Self.keychainFailure(status))
            }
        }
    }

    @objc public func setItem(_ key: String, value: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            var accessError: Unmanaged<CFError>?
            guard let access = SecAccessControlCreateWithFlags(
                nil,
                kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
                .biometryCurrentSet,
                &accessError
            ) else {
                callback(["error": "failed", "message": accessError?.takeRetainedValue().localizedDescription ?? "Cannot create biometric access control."])
                return
            }
            SecItemDelete(self.baseQuery(for: key) as CFDictionary)
            var item = self.baseQuery(for: key)
            item[kSecValueData as String] = Data(value.utf8)
            item[kSecAttrAccessControl as String] = access
            let status = SecItemAdd(item as CFDictionary, nil)
            callback(status == errSecSuccess ? [:] : Self.keychainFailure(status))
        }
    }

    @objc public func removeItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let status = SecItemDelete(self.baseQuery(for: key) as CFDictionary)
            callback(status == errSecSuccess || status == errSecItemNotFound ? [:] : Self.keychainFailure(status))
        }
    }

    @objc public func clear(_ callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: self.service,
            ]
            let status = SecItemDelete(query as CFDictionary)
            callback(status == errSecSuccess || status == errSecItemNotFound ? [:] : Self.keychainFailure(status))
        }
    }

    private func baseQuery(for key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
    }

    private static func biometryTypeName(_ type: LABiometryType) -> String {
        switch type {
        case .faceID: return "faceID"
        case .touchID: return "touchID"
        case .none: return "none"
        default:
            if #available(iOS 17.0, *), type == .opticID { return "opticID" }
            return "none"
        }
    }

    private static func laFailure(_ error: NSError?) -> [String: Any] {
        let message = error?.localizedDescription ?? "Biometric authentication failed."
        let code: String
        switch error.flatMap({ LAError.Code(rawValue: $0.code) }) {
        case .userCancel?, .systemCancel?, .appCancel?, .userFallback?: code = "canceled"
        case .biometryLockout?: code = "lockout"
        case .biometryNotEnrolled?: code = "notEnrolled"
        case .biometryNotAvailable?, .passcodeNotSet?: code = "unavailable"
        default: code = "failed"
        }
        return ["error": code, "message": message]
    }

    private static func keychainFailure(_ status: OSStatus) -> [String: Any] {
        let message = (SecCopyErrorMessageString(status, nil) as String?) ?? "Keychain error \(status)"
        switch status {
        case errSecUserCanceled: return ["error": "canceled", "message": message]
        case errSecNotAvailable, errSecInteractionNotAllowed: return ["error": "unavailable", "message": message]
        default: return ["error": "failed", "message": message]
        }
    }
}

// MARK: - Barcode Scanner

@objc(LynxAngularBarcodeScannerModule)
public final class LynxAngularBarcodeScannerModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxBarcodeScanner" }

    public static var methodLookup: [String: String] {
        ["scan": NSStringFromSelector(#selector(scan(_:callback:)))]
    }

    private weak var lynxContext: LynxContext?
    private weak var activeController: AngularLynxBarcodeScannerViewController?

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
            self.activeController?.dismiss(animated: false)
            self.activeController = nil
            self.lynxContext = nil
        }
    }

    @objc public func scan(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        let formats = (request["formats"] as? [String]) ?? []
        DispatchQueue.main.async {
            guard AngularLynxUsageGuard.hasUsageDescription("NSCameraUsageDescription") else {
                callback(AngularLynxUsageGuard.missingKeyError("NSCameraUsageDescription", feature: "Barcode Scanner"))
                return
            }
            guard AVCaptureDevice.default(for: .video) != nil else {
                callback(["error": "unavailable", "message": "No camera device is available."])
                return
            }
            guard self.activeController == nil else {
                callback(["error": "busy", "message": "A barcode scan is already open."])
                return
            }
            let status = AVCaptureDevice.authorizationStatus(for: .video)
            switch status {
            case .authorized:
                self.presentScanner(formats: formats, callback: callback)
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async {
                        if granted {
                            self.presentScanner(formats: formats, callback: callback)
                        } else {
                            callback(["error": "denied", "message": "Camera access was denied."])
                        }
                    }
                }
            default:
                callback(["error": "denied", "message": "Camera access is denied."])
            }
        }
    }

    private func presentScanner(formats: [String], callback: @escaping LynxCallbackBlock) {
        guard let presenter = AngularLynxUIKitSupport.topViewController() else {
            callback(["error": "failed", "message": "No active view controller to present scanner."])
            return
        }
        let vc = AngularLynxBarcodeScannerViewController(formats: formats) { [weak self] result in
            self?.activeController = nil
            callback(result)
        }
        let nav = UINavigationController(rootViewController: vc)
        nav.modalPresentationStyle = .fullScreen
        activeController = vc
        presenter.present(nav, animated: true)
    }
}

private final class AngularLynxBarcodeScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let requestedFormats: [String]
    private var completion: (([String: Any]) -> Void)?
    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "com.lynxshell.angularlynx.barcode")
    private var previewLayer: AVCaptureVideoPreviewLayer?

    init(formats: [String], completion: @escaping ([String: Any]) -> Void) {
        self.requestedFormats = formats
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        title = "Scan Barcode"
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelTapped))
        setupSession()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        sessionQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
        }
    }

    private func setupSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            finish(["error": "unavailable", "message": "Unable to initialize camera input."])
            return
        }
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            finish(["error": "unavailable", "message": "Unable to attach metadata output."])
            return
        }
        session.addInput(input)
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        let desired = Self.metadataTypes(for: requestedFormats)
        let supported = desired.filter { output.availableMetadataObjectTypes.contains($0) }
        output.metadataObjectTypes = supported.isEmpty ? output.availableMetadataObjectTypes : supported

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        previewLayer = layer

        sessionQueue.async { self.session.startRunning() }
    }

    @objc private func cancelTapped() {
        finish(["error": "canceled", "message": "Barcode scan was canceled."])
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard let readable = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let value = readable.stringValue else { return }
        sessionQueue.async {
            if self.session.isRunning { self.session.stopRunning() }
        }
        finish([
            "format": Self.formatName(readable.type),
            "value": value,
        ])
    }

    private func finish(_ result: [String: Any]) {
        guard let done = completion else { return }
        completion = nil
        dismiss(animated: true) { done(result) }
    }

    private static func metadataTypes(for formats: [String]) -> [AVMetadataObject.ObjectType] {
        let map: [String: [AVMetadataObject.ObjectType]] = [
            "qr": [.qr],
            "aztec": [.aztec],
            "dataMatrix": [.dataMatrix],
            "pdf417": [.pdf417],
            "ean13": [.ean13],
            "ean8": [.ean8],
            "upcA": [.ean13],
            "upcE": [.upce],
            "code39": [.code39, .code39Mod43],
            "code93": [.code93],
            "code128": [.code128],
            "itf": [.itf14, .interleaved2of5],
        ]
        if formats.isEmpty {
            return Array(Set(map.values.flatMap { $0 }))
        }
        return Array(Set(formats.flatMap { map[$0] ?? [] }))
    }

    private static func formatName(_ type: AVMetadataObject.ObjectType) -> String {
        switch type {
        case .qr: return "qr"
        case .aztec: return "aztec"
        case .dataMatrix: return "dataMatrix"
        case .pdf417: return "pdf417"
        case .ean13: return "ean13"
        case .ean8: return "ean8"
        case .upce: return "upcE"
        case .code39, .code39Mod43: return "code39"
        case .code93: return "code93"
        case .code128: return "code128"
        case .itf14, .interleaved2of5: return "itf"
        default: return type.rawValue
        }
    }
}
