import Foundation
import Lynx
import UIKit
import os

/// Host governance native module (`AngularLynxShell`) for memory pressure trim,
/// startup signpost reporting, splash-screen handoff, and per-context back
/// handler state.
@objc(LynxAngularShellModule)
public final class LynxAngularShellModule: NSObject, LynxContextModule {
    public static var name: String { "AngularLynxShell" }

    public static var methodLookup: [String: String] {
        [
            "collectGarbage": NSStringFromSelector(#selector(collectGarbage)),
            "hideSplashScreen": NSStringFromSelector(#selector(hideSplashScreen)),
            "reportFullyDrawn": NSStringFromSelector(#selector(reportFullyDrawn)),
            "setBackHandlerEnabled": NSStringFromSelector(#selector(setBackHandlerEnabled(_:))),
        ]
    }

    /// Optional host callback triggered when JS requests dismissing the splash screen.
    public static var onHideSplashScreen: (() -> Void)?

    private static let pointsOfInterest = OSLog(
        subsystem: Bundle.main.bundleIdentifier ?? "LynxShellKit",
        category: .pointsOfInterest
    )
    private static let fullyDrawnLock = NSLock()
    private static var fullyDrawnReported = false

    private static let backStateLock = NSLock()
    private static var backHandlerEnabledByContext: [ObjectIdentifier: Bool] = [:]

    /// Reads the per-context back-handler state recorded by `setBackHandlerEnabled(_:)`.
    public static func isBackHandlerEnabled(for context: LynxContext?) -> Bool {
        guard let context = context else { return false }
        let key = ObjectIdentifier(context)
        backStateLock.lock()
        defer { backStateLock.unlock() }
        return backHandlerEnabledByContext[key] == true
    }

    private weak var context: LynxContext?
    private var contextKey: ObjectIdentifier?

    public override init() {
        super.init()
    }

    public init(param: Any) {
        super.init()
    }

    public required init(lynxContext context: LynxContext) {
        self.context = context
        self.contextKey = ObjectIdentifier(context)
        super.init()
    }

    public required init(lynxContext context: LynxContext, withParam param: Any) {
        self.context = context
        self.contextKey = ObjectIdentifier(context)
        super.init()
    }

    @objc public func destroy() {
        if let key = contextKey {
            Self.backStateLock.lock()
            Self.backHandlerEnabledByContext.removeValue(forKey: key)
            Self.backStateLock.unlock()
            contextKey = nil
        }
        context = nil
    }

    /// Dispatches a moderate Lynx memory trim on the main queue.
    @objc public func collectGarbage() {
        DispatchQueue.main.async {
            LynxEnv.sharedInstance().trimMemory(.moderate)
        }
    }

    /// Safe splash-screen handoff hook compatible with the AngularLynx contract.
    @objc public func hideSplashScreen() {
        guard let hook = Self.onHideSplashScreen else { return }
        DispatchQueue.main.async {
            hook()
        }
    }

    /// Marks first full display once per process via an Instruments Points of Interest signpost.
    @objc public func reportFullyDrawn() {
        Self.fullyDrawnLock.lock()
        defer { Self.fullyDrawnLock.unlock() }
        guard !Self.fullyDrawnReported else { return }
        Self.fullyDrawnReported = true
        os_signpost(.event, log: Self.pointsOfInterest, name: "Fully Drawn")
    }

    /// Stores per-context back-handler enabled state safely.
    @objc public func setBackHandlerEnabled(_ enabled: Bool) {
        guard let key = contextKey else { return }
        Self.backStateLock.lock()
        Self.backHandlerEnabledByContext[key] = enabled
        Self.backStateLock.unlock()
    }
}
