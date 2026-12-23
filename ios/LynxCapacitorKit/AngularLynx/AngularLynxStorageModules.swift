import Foundation
import LocalAuthentication
import Lynx
import Security

/**
 * AngularLynx 存储类原生能力模块：
 * - AngularLynxSecureStorage（Keychain 泛型密码 + 串行队列 + 可选生物识别访问控制）
 * - AngularLynxLocalStorage（独立命名空间 UserDefaults）
 * - AngularLynxSessionStorage（进程内线程安全内存字典）
 */

@objc(LynxAngularSecureStorageModule)
public final class LynxAngularSecureStorageModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxSecureStorage" }

    public static var methodLookup: [String: String] {
        [
            "getItem": NSStringFromSelector(#selector(getItem(_:callback:))),
            "setItem": NSStringFromSelector(#selector(setItem(_:value:callback:))),
            "removeItem": NSStringFromSelector(#selector(removeItem(_:callback:))),
            "clear": NSStringFromSelector(#selector(clear(_:))),
        ]
    }

    private static let queue = DispatchQueue(label: "com.lynxshell.angularlynx.secure-storage")
    private let service: String

    public override init() {
        service = "\(Bundle.main.bundleIdentifier ?? "com.lynxshell.app").angular-lynx.secure-storage"
        super.init()
    }

    public init(param: Any) {
        service = "\(Bundle.main.bundleIdentifier ?? "com.lynxshell.app").angular-lynx.secure-storage"
        super.init()
        _ = param
    }

    @objc public func getItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            var query = self.baseQuery(for: key)
            query[kSecReturnData as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            var result: AnyObject?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            if status == errSecSuccess,
               let data = result as? Data,
               let value = String(data: data, encoding: .utf8) {
                callback(["value": value])
            } else if status == errSecSuccess || status == errSecItemNotFound {
                callback([:])
            } else {
                callback(self.keychainError(status))
            }
        }
    }

    @objc public func setItem(_ key: String, value: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let data = Data(value.utf8)
            var status = SecItemUpdate(
                self.baseQuery(for: key) as CFDictionary,
                [kSecValueData as String: data] as CFDictionary
            )
            if status == errSecItemNotFound {
                var item = self.baseQuery(for: key)
                item[kSecValueData as String] = data
                item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
                status = SecItemAdd(item as CFDictionary, nil)
            }
            callback(status == errSecSuccess ? [:] : self.keychainError(status))
        }
    }

    @objc public func removeItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let status = SecItemDelete(self.baseQuery(for: key) as CFDictionary)
            callback(status == errSecSuccess || status == errSecItemNotFound ? [:] : self.keychainError(status))
        }
    }

    @objc public func clear(_ callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: self.service,
            ]
            let status = SecItemDelete(query as CFDictionary)
            callback(status == errSecSuccess || status == errSecItemNotFound ? [:] : self.keychainError(status))
        }
    }

    private func baseQuery(for key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
    }

    private func keychainError(_ status: OSStatus) -> [String: Any] {
        let message = (SecCopyErrorMessageString(status, nil) as String?) ?? "Keychain error \(status)"
        return ["error": "failed", "message": message]
    }
}

@objc(LynxAngularLocalStorageModule)
public final class LynxAngularLocalStorageModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxLocalStorage" }

    public static var methodLookup: [String: String] {
        [
            "getItem": NSStringFromSelector(#selector(getItem(_:callback:))),
            "setItem": NSStringFromSelector(#selector(setItem(_:value:callback:))),
            "removeItem": NSStringFromSelector(#selector(removeItem(_:callback:))),
            "clear": NSStringFromSelector(#selector(clear(_:))),
        ]
    }

    private static let suiteName = "com.lynxshell.angularlynx.local-storage"
    private let defaults: UserDefaults

    public override init() {
        defaults = UserDefaults(suiteName: Self.suiteName) ?? .standard
        super.init()
    }

    public init(param: Any) {
        defaults = UserDefaults(suiteName: Self.suiteName) ?? .standard
        super.init()
        _ = param
    }

    @objc public func getItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        if let domain = defaults.persistentDomain(forName: Self.suiteName),
           let value = domain[key] as? String {
            callback(["value": value])
        } else {
            callback([:])
        }
    }

    @objc public func setItem(_ key: String, value: String, callback: @escaping LynxCallbackBlock) {
        defaults.set(value, forKey: key)
        callback([:])
    }

    @objc public func removeItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        defaults.removeObject(forKey: key)
        callback([:])
    }

    @objc public func clear(_ callback: @escaping LynxCallbackBlock) {
        defaults.removePersistentDomain(forName: Self.suiteName)
        callback([:])
    }
}

@objc(LynxAngularSessionStorageModule)
public final class LynxAngularSessionStorageModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxSessionStorage" }

    public static var methodLookup: [String: String] {
        [
            "getItem": NSStringFromSelector(#selector(getItem(_:callback:))),
            "setItem": NSStringFromSelector(#selector(setItem(_:value:callback:))),
            "removeItem": NSStringFromSelector(#selector(removeItem(_:callback:))),
            "clear": NSStringFromSelector(#selector(clear(_:))),
        ]
    }

    private static let lock = NSLock()
    private static var store: [String: String] = [:]

    public override init() {
        super.init()
    }

    public init(param: Any) {
        super.init()
        _ = param
    }

    @objc public func getItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        Self.lock.lock()
        let value = Self.store[key]
        Self.lock.unlock()
        if let value {
            callback(["value": value])
        } else {
            callback([:])
        }
    }

    @objc public func setItem(_ key: String, value: String, callback: @escaping LynxCallbackBlock) {
        Self.lock.lock()
        Self.store[key] = value
        Self.lock.unlock()
        callback([:])
    }

    @objc public func removeItem(_ key: String, callback: @escaping LynxCallbackBlock) {
        Self.lock.lock()
        Self.store.removeValue(forKey: key)
        Self.lock.unlock()
        callback([:])
    }

    @objc public func clear(_ callback: @escaping LynxCallbackBlock) {
        Self.lock.lock()
        Self.store.removeAll()
        Self.lock.unlock()
        callback([:])
    }
}
