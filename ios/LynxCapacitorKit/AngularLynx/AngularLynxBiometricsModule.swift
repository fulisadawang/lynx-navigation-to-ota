import Foundation
import LocalAuthentication
import Lynx
import Security

/** AngularLynx 生物识别与生物识别密钥链模块（`LynxCapacitorKit/Biometrics` Subspec）。 */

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
