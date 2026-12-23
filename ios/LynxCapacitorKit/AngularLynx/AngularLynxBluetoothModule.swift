import CoreBluetooth
import Foundation
import Lynx
import UIKit

/** AngularLynx 蓝牙 BLE 模块（`LynxCapacitorKit/Bluetooth` Subspec）。 */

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
