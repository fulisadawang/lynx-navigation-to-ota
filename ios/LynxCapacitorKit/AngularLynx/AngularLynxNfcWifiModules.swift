import CoreLocation
#if canImport(CoreNFC)
import CoreNFC
#endif
import Foundation
import Lynx
#if canImport(NetworkExtension)
import NetworkExtension
#endif

/** AngularLynx NFC 与 Wi-Fi 模块（`LynxCapacitorKit/NFC` Subspec）。 */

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
