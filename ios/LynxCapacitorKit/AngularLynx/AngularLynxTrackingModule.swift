#if canImport(AdSupport)
import AdSupport
#endif
import AppTrackingTransparency
import Foundation
import Lynx

/**
 * AngularLynx 隐私追踪授权模块（`LynxCapacitorKit/Tracking` Subspec）：
 * - AngularLynxTracking（ATTrackingManager + IDFA，严格守卫 NSUserTrackingUsageDescription）
 */

// MARK: - App Tracking Transparency

@objc(LynxAngularTrackingModule)
public final class LynxAngularTrackingModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxTracking" }

    public static var methodLookup: [String: String] {
        [
            "status": NSStringFromSelector(#selector(status(_:))),
            "requestPermission": NSStringFromSelector(#selector(requestPermission(_:))),
            "request": NSStringFromSelector(#selector(request(_:))),
            "advertisingId": NSStringFromSelector(#selector(advertisingId(_:))),
        ]
    }

    private static let zeroUUID = UUID(uuid: (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    private static var hasUsageKey: Bool {
        AngularLynxUsageGuard.hasUsageDescription("NSUserTrackingUsageDescription")
    }

    @objc public func status(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(["status": "unavailable", "state": "unavailable"])
            return
        }
        let name = Self.statusName(ATTrackingManager.trackingAuthorizationStatus)
        callback(["status": name, "state": name])
    }

    @objc public func requestPermission(_ callback: @escaping LynxCallbackBlock) {
        request(callback)
    }

    @objc public func request(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey else {
            callback(AngularLynxUsageGuard.missingKeyError("NSUserTrackingUsageDescription", feature: "App Tracking Transparency"))
            return
        }
        DispatchQueue.main.async {
            ATTrackingManager.requestTrackingAuthorization { authStatus in
                let name = Self.statusName(authStatus)
                callback(["status": name, "state": name])
            }
        }
    }

    @objc public func advertisingId(_ callback: @escaping LynxCallbackBlock) {
        guard Self.hasUsageKey, ATTrackingManager.trackingAuthorizationStatus == .authorized else {
            callback([:])
            return
        }
#if canImport(AdSupport)
        let id = ASIdentifierManager.shared().advertisingIdentifier
        if id != Self.zeroUUID {
            callback(["id": id.uuidString])
            return
        }
#endif
        callback([:])
    }

    private static func statusName(_ status: ATTrackingManager.AuthorizationStatus) -> String {
        switch status {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "notDetermined"
        @unknown default: return "denied"
        }
    }
}
