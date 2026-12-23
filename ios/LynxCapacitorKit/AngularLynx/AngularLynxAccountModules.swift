#if canImport(AdSupport)
import AdSupport
#endif
import AppTrackingTransparency
import AuthenticationServices
import Foundation
import Lynx
import StoreKit
import UIKit

/**
 * AngularLynx 账号、支付、隐私追踪与评价类原生能力模块：
 * - AngularLynxWebAuth（ASWebAuthenticationSession OAuth 登录会话）
 * - AngularLynxAppleSignIn（ASAuthorizationAppleIDProvider，缺 Entitlement 时降级为结构化错误）
 * - AngularLynxPurchases（StoreKit 2，严格以 if #available(iOS 15.0, *) 守卫）
 * - AngularLynxStoreReview（SKStoreReviewController / AppStore.requestReview）
 * - AngularLynxTracking（ATTrackingManager，严格守卫 NSUserTrackingUsageDescription）
 * - AngularLynxGoogleSignIn（可插拔宿主 SPI，默认安全返回 unavailable）
 */

// MARK: - WebAuth

@objc(LynxAngularWebAuthModule)
public final class LynxAngularWebAuthModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    ASWebAuthenticationPresentationContextProviding
{
    public static var name: String { "AngularLynxWebAuth" }

    public static var methodLookup: [String: String] {
        ["start": NSStringFromSelector(#selector(start(_:callback:)))]
    }

    private weak var lynxContext: LynxContext?
    private var session: ASWebAuthenticationSession?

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
            self.session?.cancel()
            self.session = nil
            self.lynxContext = nil
        }
    }

    @objc public func start(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard self.session == nil else {
                callback(["error": "busy", "message": "A web authentication session is already open."])
                return
            }
            guard let address = request["url"] as? String,
                  let url = URL(string: address),
                  let scheme = (request["callbackScheme"] as? String) ?? (request["callbackURLScheme"] as? String),
                  !scheme.isEmpty else {
                callback(["error": "failed", "message": "WebAuth requires url and callbackScheme."])
                return
            }
            let completion: ASWebAuthenticationSession.CompletionHandler = { [weak self] redirectURL, error in
                self?.session = nil
                if let redirectURL {
                    callback(["url": redirectURL.absoluteString])
                } else if let authError = error as? ASWebAuthenticationSessionError,
                          authError.code == .canceledLogin {
                    callback(["error": "canceled", "message": "Web authentication was canceled."])
                } else {
                    callback(["error": "failed", "message": error?.localizedDescription ?? "Web authentication failed."])
                }
            }
            let authSession: ASWebAuthenticationSession
            if #available(iOS 17.4, *) {
                authSession = ASWebAuthenticationSession(
                    url: url,
                    callback: .customScheme(scheme),
                    completionHandler: completion
                )
            } else {
                authSession = ASWebAuthenticationSession(
                    url: url,
                    callbackURLScheme: scheme,
                    completionHandler: completion
                )
            }
            authSession.presentationContextProvider = self
            authSession.prefersEphemeralWebBrowserSession = (request["ephemeral"] as? Bool)
                ?? (request["ephemeralSession"] as? Bool)
                ?? false
            self.session = authSession
            if !authSession.start() {
                self.session = nil
                callback(["error": "failed", "message": "Unable to start ASWebAuthenticationSession."])
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        AngularLynxUIKitSupport.keyWindow() ?? ASPresentationAnchor()
    }
}

// MARK: - Apple Sign In

@objc(LynxAngularAppleSignInModule)
public final class LynxAngularAppleSignInModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding
{
    public static var name: String { "AngularLynxAppleSignIn" }

    public static var methodLookup: [String: String] {
        [
            "available": NSStringFromSelector(#selector(available(_:))),
            "signIn": NSStringFromSelector(#selector(signIn(_:callback:))),
            "credentialState": NSStringFromSelector(#selector(credentialState(_:callback:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private var controller: ASAuthorizationController?
    private var pendingCallback: LynxCallbackBlock?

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
            self.controller = nil
            self.pendingCallback = nil
            self.lynxContext = nil
        }
    }

    @objc public func available(_ callback: @escaping LynxCallbackBlock) {
        callback(["available": true])
    }

    @objc public func signIn(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard self.controller == nil else {
                callback(["error": "busy", "message": "An Apple Sign-In flow is already open."])
                return
            }
            let appleRequest = ASAuthorizationAppleIDProvider().createRequest()
            let scopes = (request["scopes"] as? [String]) ?? []
            appleRequest.requestedScopes = scopes.compactMap { scope in
                switch scope {
                case "email": return .email
                case "fullName": return .fullName
                default: return nil
                }
            }
            if let nonce = request["nonce"] as? String, !nonce.isEmpty {
                appleRequest.nonce = nonce
            }
            if let state = request["state"] as? String, !state.isEmpty {
                appleRequest.state = state
            }
            let authController = ASAuthorizationController(authorizationRequests: [appleRequest])
            authController.delegate = self
            authController.presentationContextProvider = self
            self.controller = authController
            self.pendingCallback = callback
            authController.performRequests()
        }
    }

    @objc public func credentialState(_ userId: String, callback: @escaping LynxCallbackBlock) {
        guard !userId.isEmpty else {
            callback(["state": "notFound"])
            return
        }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: userId) { state, error in
            if let error {
                callback(["error": "unavailable", "message": error.localizedDescription])
                return
            }
            let value: String
            switch state {
            case .authorized: value = "authorized"
            case .revoked: value = "revoked"
            case .notFound: value = "notFound"
            case .transferred: value = "transferred"
            @unknown default: value = "notFound"
            }
            callback(["state": value])
        }
    }

    public func authorizationController(
        controller: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            finish(["error": "failed", "message": "Unexpected Apple authorization credential type."])
            return
        }
        var result: [String: Any] = ["user": credential.user]
        if let tokenData = credential.identityToken, let token = String(data: tokenData, encoding: .utf8) {
            result["identityToken"] = token
        }
        if let codeData = credential.authorizationCode, let code = String(data: codeData, encoding: .utf8) {
            result["authorizationCode"] = code
        }
        if let email = credential.email {
            result["email"] = email
        }
        if let fullName = credential.fullName {
            let formatted = PersonNameComponentsFormatter().string(from: fullName).trimmingCharacters(in: .whitespacesAndNewlines)
            if !formatted.isEmpty { result["fullName"] = formatted }
            if let given = fullName.givenName { result["givenName"] = given }
            if let family = fullName.familyName { result["familyName"] = family }
        }
        if let state = credential.state {
            result["state"] = state
        }
        finish(result)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let nsError = error as NSError
        if let authError = error as? ASAuthorizationError {
            switch authError.code {
            case .canceled:
                finish(["error": "canceled", "message": "Apple Sign-In was canceled."])
            case .unknown, .notHandled, .invalidResponse, .notInteractive:
                finish(["error": "unavailable", "message": "Apple Sign-In is unavailable or missing entitlement: \(nsError.localizedDescription)"])
            default:
                finish(["error": "failed", "message": nsError.localizedDescription])
            }
        } else {
            finish(["error": "failed", "message": nsError.localizedDescription])
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        AngularLynxUIKitSupport.keyWindow() ?? ASPresentationAnchor()
    }

    private func finish(_ payload: [String: Any]) {
        let cb = pendingCallback
        controller = nil
        pendingCallback = nil
        cb?(payload)
    }
}

// MARK: - Purchases (StoreKit 2, iOS 15+)

@available(iOS 15.0, *)
private final class AngularLynxStoreKit2Center {
    static let shared = AngularLynxStoreKit2Center()
    static let eventName = "angularLynxPurchases"

    private var updatesTask: Task<Void, Never>?

    private init() {
        updatesTask = Task.detached {
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                if transaction.productType != .consumable {
                    await transaction.finish()
                }
                AngularLynxContextRegistry.shared.broadcastGlobalEvent(Self.eventName, params: [])
            }
        }
    }

    func ensureStarted() {}

    func fetchProducts(ids: [String]) async throws -> [[String: Any]] {
        let products = try await Product.products(for: ids)
        return products.map { Self.encodeProduct($0) }
    }

    func purchase(productId: String, quantity: Int) async -> [String: Any] {
        do {
            let products = try await Product.products(for: [productId])
            guard let product = products.first else {
                return ["error": "notFound", "message": "Product \(productId) was not found."]
            }
            var options: Set<Product.PurchaseOption> = []
            if quantity > 1 {
                options.insert(.quantity(quantity))
            }
            let result = try await product.purchase(options: options)
            switch result {
            case .success(let verification):
                switch verification {
                case .verified(let transaction):
                    if transaction.productType != .consumable {
                        await transaction.finish()
                    }
                    return ["purchase": Self.encodeTransaction(transaction, token: verification.jwsRepresentation)]
                case .unverified(_, let verifyError):
                    return ["error": "failed", "message": "Unverified transaction: \(verifyError.localizedDescription)"]
                }
            case .userCancelled:
                return ["error": "canceled", "message": "Purchase was canceled."]
            case .pending:
                return ["pending": true]
            @unknown default:
                return ["error": "failed", "message": "Unknown purchase result."]
            }
        } catch {
            return ["error": "failed", "message": error.localizedDescription]
        }
    }

    func finish(transactionId: String) async -> [String: Any] {
        guard let numericID = UInt64(transactionId) else {
            return ["error": "failed", "message": "Invalid transaction id."]
        }
        for await result in Transaction.unfinished {
            guard case .verified(let transaction) = result, transaction.id == numericID else { continue }
            await transaction.finish()
            return ["finished": true]
        }
        return ["finished": false]
    }

    func entitlements() async -> [[String: Any]] {
        var owned: [(Date, [String: Any])] = []
        var seen = Set<UInt64>()
        for await result in Transaction.currentEntitlements {
            guard case .verified(let tx) = result, tx.revocationDate == nil else { continue }
            seen.insert(tx.id)
            owned.append((tx.purchaseDate, Self.encodeTransaction(tx, token: result.jwsRepresentation)))
        }
        for await result in Transaction.unfinished {
            guard case .verified(let tx) = result,
                  tx.productType == .consumable,
                  tx.revocationDate == nil,
                  !seen.contains(tx.id) else { continue }
            seen.insert(tx.id)
            owned.append((tx.purchaseDate, Self.encodeTransaction(tx, token: result.jwsRepresentation)))
        }
        return owned.sorted { $0.0 > $1.0 }.map { $0.1 }
    }

    func restore() async -> [String: Any] {
        do {
            try await AppStore.sync()
            let owned = await entitlements()
            return ["entitlements": owned]
        } catch {
            return ["error": "failed", "message": error.localizedDescription]
        }
    }

    private static func encodeProduct(_ product: Product) -> [String: Any] {
        [
            "id": product.id,
            "type": product.type == .autoRenewable ? "subscription" : "oneTime",
            "title": product.displayName,
            "description": product.description,
            "displayPrice": product.displayPrice,
            "price": NSDecimalNumber(decimal: product.price).doubleValue,
            "currency": product.priceFormatStyle.currencyCode,
        ]
    }

    private static func encodeTransaction(_ transaction: Transaction, token: String) -> [String: Any] {
        var encoded: [String: Any] = [
            "id": String(transaction.id),
            "productId": transaction.productID,
            "purchasedAt": transaction.purchaseDate.timeIntervalSince1970 * 1000.0,
            "token": token,
            "quantity": transaction.purchasedQuantity,
        ]
        if let expires = transaction.expirationDate {
            encoded["expiresAt"] = expires.timeIntervalSince1970 * 1000.0
        }
        return encoded
    }
}

@objc(LynxAngularPurchasesModule)
public final class LynxAngularPurchasesModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxPurchases" }

    public static var methodLookup: [String: String] {
        [
            "products": NSStringFromSelector(#selector(products(_:callback:))),
            "purchase": NSStringFromSelector(#selector(purchase(_:callback:))),
            "finish": NSStringFromSelector(#selector(finish(_:callback:))),
            "entitlements": NSStringFromSelector(#selector(entitlements(_:))),
            "restore": NSStringFromSelector(#selector(restore(_:))),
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

    @objc public func products(_ idsOrOptions: Any, callback: @escaping LynxCallbackBlock) {
        guard #available(iOS 15.0, *) else {
            callback(["error": "unsupported", "message": "StoreKit 2 requires iOS 15.0 or later."])
            return
        }
        let ids: [String]
        if let list = idsOrOptions as? [String] {
            ids = list
        } else if let dict = idsOrOptions as? [String: Any], let list = dict["ids"] as? [String] {
            ids = list
        } else {
            ids = []
        }
        AngularLynxStoreKit2Center.shared.ensureStarted()
        Task {
            do {
                let list = try await AngularLynxStoreKit2Center.shared.fetchProducts(ids: ids)
                callback(["products": list])
            } catch {
                callback(["error": "failed", "message": error.localizedDescription])
            }
        }
    }

    @objc public func purchase(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard #available(iOS 15.0, *) else {
            callback(["error": "unsupported", "message": "StoreKit 2 requires iOS 15.0 or later."])
            return
        }
        guard let productId = (options["productId"] as? String) ?? (options["id"] as? String), !productId.isEmpty else {
            callback(["error": "failed", "message": "productId is required."])
            return
        }
        let quantity = max(1, (options["quantity"] as? NSNumber)?.intValue ?? 1)
        AngularLynxStoreKit2Center.shared.ensureStarted()
        Task {
            let result = await AngularLynxStoreKit2Center.shared.purchase(productId: productId, quantity: quantity)
            callback(result)
        }
    }

    @objc public func finish(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard #available(iOS 15.0, *) else {
            callback(["error": "unsupported", "message": "StoreKit 2 requires iOS 15.0 or later."])
            return
        }
        guard let id = (options["id"] as? String) ?? (options["transactionId"] as? String), !id.isEmpty else {
            callback(["error": "failed", "message": "Transaction id is required."])
            return
        }
        Task {
            let result = await AngularLynxStoreKit2Center.shared.finish(transactionId: id)
            callback(result)
        }
    }

    @objc public func entitlements(_ callback: @escaping LynxCallbackBlock) {
        guard #available(iOS 15.0, *) else {
            callback(["error": "unsupported", "message": "StoreKit 2 requires iOS 15.0 or later."])
            return
        }
        AngularLynxStoreKit2Center.shared.ensureStarted()
        Task {
            let owned = await AngularLynxStoreKit2Center.shared.entitlements()
            callback(["entitlements": owned])
        }
    }

    @objc public func restore(_ callback: @escaping LynxCallbackBlock) {
        guard #available(iOS 15.0, *) else {
            callback(["error": "unsupported", "message": "StoreKit 2 requires iOS 15.0 or later."])
            return
        }
        AngularLynxStoreKit2Center.shared.ensureStarted()
        Task {
            let result = await AngularLynxStoreKit2Center.shared.restore()
            callback(result)
        }
    }
}

// MARK: - Store Review

@objc(LynxAngularStoreReviewModule)
public final class LynxAngularStoreReviewModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxStoreReview" }

    public static var methodLookup: [String: String] {
        ["request": NSStringFromSelector(#selector(request(_:)))]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func request(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            if let scene = AngularLynxUIKitSupport.activeWindowScene() {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            callback([:])
        }
    }
}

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

// MARK: - Google Sign-In (Pluggable Host SPI)

/** 可选宿主 Google Sign-In 提供者协议；未注入第三方 SDK 时模块安全返回 unavailable。 */
public protocol AngularLynxGoogleSignInProvider: AnyObject {
    func signIn(options: [String: Any], completion: @escaping ([String: Any]) -> Void)
    func signOut(completion: @escaping ([String: Any]) -> Void)
}

final class AngularLynxGoogleSignInRegistry {
    static let shared = AngularLynxGoogleSignInRegistry()
    private let lock = NSLock()
    private var provider: AngularLynxGoogleSignInProvider?

    private init() {}

    func install(_ provider: AngularLynxGoogleSignInProvider?) {
        lock.lock()
        self.provider = provider
        lock.unlock()
    }

    func current() -> AngularLynxGoogleSignInProvider? {
        lock.lock()
        defer { lock.unlock() }
        return provider
    }
}

@objc(LynxAngularGoogleSignInModule)
public final class LynxAngularGoogleSignInModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxGoogleSignIn" }

    public static var methodLookup: [String: String] {
        [
            "available": NSStringFromSelector(#selector(available(_:))),
            "signIn": NSStringFromSelector(#selector(signIn(_:callback:))),
            "signOut": NSStringFromSelector(#selector(signOut(_:))),
        ]
    }

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func available(_ callback: @escaping LynxCallbackBlock) {
        callback(["available": AngularLynxGoogleSignInRegistry.shared.current() != nil])
    }

    @objc public func signIn(_ options: [String: Any], callback: @escaping LynxCallbackBlock) {
        guard let provider = AngularLynxGoogleSignInRegistry.shared.current() else {
            callback(["error": "unavailable", "message": "Google Sign-In host provider is not configured."])
            return
        }
        provider.signIn(options: options) { result in
            callback(result)
        }
    }

    @objc public func signOut(_ callback: @escaping LynxCallbackBlock) {
        guard let provider = AngularLynxGoogleSignInRegistry.shared.current() else {
            callback(["error": "unavailable", "message": "Google Sign-In host provider is not configured."])
            return
        }
        provider.signOut { result in
            callback(result)
        }
    }
}
