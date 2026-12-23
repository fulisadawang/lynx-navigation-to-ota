import Foundation
import Lynx
import SafariServices
import UIKit

/**
 * AngularLynx 分享、链接与快捷方式类原生能力模块：
 * - AngularLynxShare（UIActivityViewController 多文件临时目录分享）
 * - AngularLynxShareTarget（接收外部共享内容的队列读取）
 * - AngularLynxLinking（外部链接、SFSafariViewController、系统设置、邮件与入站深链队列）
 * - AngularLynxShortcuts（应用快捷方式入站队列与动态快捷项注册）
 */

// MARK: - Share

@objc(LynxAngularShareModule)
public final class LynxAngularShareModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxShare" }

    public static var methodLookup: [String: String] {
        ["share": NSStringFromSelector(#selector(share(_:callback:)))]
    }

    private weak var lynxContext: LynxContext?
    private var open = false
    private weak var presentedActivity: UIActivityViewController?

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
            self.presentedActivity?.dismiss(animated: false)
            self.presentedActivity = nil
            self.open = false
            self.lynxContext = nil
        }
    }

    @objc public func share(_ request: [String: Any], callback: @escaping LynxCallbackBlock) {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("AngularLynxShare", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        var items: [Any] = []
        do {
            let files = (request["files"] as? [[String: Any]]) ?? []
            if !files.isEmpty {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            }
            var usedNames = Set<String>()
            for (idx, file) in files.enumerated() {
                guard let base64 = file["base64"] as? String, let data = Data(base64Encoded: base64) else {
                    try? FileManager.default.removeItem(at: directory)
                    callback(["error": "failed", "message": "Invalid base64 payload for share file."])
                    return
                }
                var candidate = AngularLynxUIKitSupport.safeFileName(file["name"] as? String, fallback: "file-\(idx)")
                while usedNames.contains(candidate) {
                    candidate = "\(idx)-\(candidate)"
                }
                usedNames.insert(candidate)
                let fileURL = directory.appendingPathComponent(candidate)
                try data.write(to: fileURL)
                items.append(fileURL)
            }
        } catch {
            try? FileManager.default.removeItem(at: directory)
            callback(["error": "failed", "message": error.localizedDescription])
            return
        }

        let title = request["title"] as? String
        let text = request["text"] as? String
        let link = (request["url"] as? String).flatMap { URL(string: $0) }
        if let text, !text.isEmpty {
            items.append(AngularLynxShareItemSource(item: text, subject: title))
        } else if link == nil, let title, !title.isEmpty, items.isEmpty {
            items.append(AngularLynxShareItemSource(item: title, subject: nil))
        }
        if let link {
            items.append(text == nil ? AngularLynxShareItemSource(item: link, subject: title) : link)
        }
        guard !items.isEmpty else {
            try? FileManager.default.removeItem(at: directory)
            callback(["error": "failed", "message": "Nothing provided to share."])
            return
        }

        DispatchQueue.main.async {
            let cleanup = { try? FileManager.default.removeItem(at: directory) }
            guard !self.open else {
                cleanup()
                callback(["error": "busy", "message": "A share sheet is already open."])
                return
            }
            guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                cleanup()
                callback(["error": "failed", "message": "No view controller available to present share sheet."])
                return
            }
            let controller = UIActivityViewController(activityItems: items, applicationActivities: nil)
            if !AngularLynxUsageGuard.hasUsageDescription("NSPhotoLibraryAddUsageDescription") {
                controller.excludedActivityTypes = [.saveToCameraRoll]
            }
            if let popover = controller.popoverPresentationController, let sourceView = presenter.view {
                popover.sourceView = sourceView
                popover.sourceRect = CGRect(x: sourceView.bounds.midX, y: sourceView.bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            var answered = false
            controller.completionWithItemsHandler = { [weak self] _, completed, _, error in
                guard !answered else { return }
                answered = true
                cleanup()
                self?.open = false
                self?.presentedActivity = nil
                if let error {
                    callback(["error": "failed", "message": error.localizedDescription])
                } else {
                    callback(["shared": completed])
                }
            }
            self.open = true
            self.presentedActivity = controller
            presenter.present(controller, animated: true)
        }
    }
}

private final class AngularLynxShareItemSource: NSObject, UIActivityItemSource {
    private let item: Any
    private let subject: String?

    init(item: Any, subject: String?) {
        self.item = item
        self.subject = subject
        super.init()
    }

    func activityViewControllerPlaceholderItem(_ activityViewController: UIActivityViewController) -> Any {
        item
    }

    func activityViewController(
        _ activityViewController: UIActivityViewController,
        itemForActivityType activityType: UIActivity.ActivityType?
    ) -> Any? {
        item
    }

    func activityViewController(
        _ activityViewController: UIActivityViewController,
        subjectForActivityType activityType: UIActivity.ActivityType?
    ) -> String {
        subject ?? ""
    }
}

// MARK: - Share Target

@objc(LynxAngularShareTargetModule)
public final class LynxAngularShareTargetModule: NSObject, LynxModule {
    public static var name: String { "AngularLynxShareTarget" }

    public static var methodLookup: [String: String] {
        ["take": NSStringFromSelector(#selector(take(_:)))]
    }

    private static let queue = DispatchQueue(label: "com.lynxshell.angularlynx.share-target")

    public override init() { super.init() }
    public init(param: Any) { super.init(); _ = param }

    @objc public func take(_ callback: @escaping LynxCallbackBlock) {
        Self.queue.async {
            let (shares, more) = AngularLynxShareTargetCenter.shared.take()
            callback(["shares": shares, "items": shares, "more": more])
        }
    }
}

// MARK: - Linking

@objc(LynxAngularLinkingModule)
public final class LynxAngularLinkingModule: NSObject, LynxContextModule, AngularLynxContextDestroyable,
    SFSafariViewControllerDelegate
{
    public static var name: String { "AngularLynxLinking" }

    public static var methodLookup: [String: String] {
        [
            "openURL": NSStringFromSelector(#selector(openURL(_:callback:))),
            "openInApp": NSStringFromSelector(#selector(openInApp(_:options:callback:))),
            "canOpenURL": NSStringFromSelector(#selector(canOpenURL(_:callback:))),
            "openAppSettings": NSStringFromSelector(#selector(openAppSettings(_:))),
            "openMailApp": NSStringFromSelector(#selector(openMailApp(_:))),
            "takeURLs": NSStringFromSelector(#selector(takeURLs(_:))),
        ]
    }

    private weak var lynxContext: LynxContext?
    private var safariCallback: LynxCallbackBlock?
    private weak var presentedSafari: SFSafariViewController?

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
            self.presentedSafari?.dismiss(animated: false)
            self.presentedSafari = nil
            self.safariCallback = nil
            self.lynxContext = nil
        }
    }

    @objc public func openURL(_ address: String, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let url = URL(string: address) else {
                callback(["error": "failed", "message": "Invalid URL: \(address)"])
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    callback([:])
                } else {
                    callback(["error": "failed", "message": "Unable to open URL: \(address)"])
                }
            }
        }
    }

    @objc public func openInApp(_ address: String, options: [String: Any], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let url = URL(string: address),
                  let scheme = url.scheme?.lowercased(),
                  scheme == "http" || scheme == "https" else {
                callback(["error": "failed", "message": "openInApp requires an http or https URL."])
                return
            }
            guard self.safariCallback == nil else {
                callback(["error": "busy", "message": "An in-app browser sheet is already open."])
                return
            }
            guard let presenter = AngularLynxUIKitSupport.topViewController() else {
                callback(["error": "failed", "message": "No view controller available to present Safari."])
                return
            }
            let config = SFSafariViewController.Configuration()
            config.entersReaderIfAvailable = (options["readerMode"] as? Bool) ?? false
            config.barCollapsingEnabled = (options["barCollapsing"] as? Bool) ?? true
            let safari = SFSafariViewController(url: url, configuration: config)
            if let barTint = AngularLynxUIKitSupport.parseHexColor(options["barTintColor"] as? String ?? options["toolbarColor"] as? String) {
                safari.preferredBarTintColor = barTint
            }
            if let controlTint = AngularLynxUIKitSupport.parseHexColor(options["controlTintColor"] as? String) {
                safari.preferredControlTintColor = controlTint
            }
            safari.delegate = self
            self.safariCallback = callback
            self.presentedSafari = safari
            presenter.present(safari, animated: true)
        }
    }

    @objc public func canOpenURL(_ address: String, callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let url = URL(string: address) else {
                callback(["value": false, "canOpen": false])
                return
            }
            let canOpen = UIApplication.shared.canOpenURL(url)
            callback(["value": canOpen, "canOpen": canOpen])
        }
    }

    @objc public func openAppSettings(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                callback(["error": "failed", "message": "Unable to construct App Settings URL."])
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                callback(opened ? [:] : ["error": "failed", "message": "Failed to open App Settings."])
            }
        }
    }

    @objc public func openMailApp(_ callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            guard let url = URL(string: "message://") else {
                callback(["error": "failed", "message": "Invalid mail URL."])
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                callback(opened ? [:] : ["error": "unavailable", "message": "No Mail app is available to open."])
            }
        }
    }

    @objc public func takeURLs(_ callback: @escaping LynxCallbackBlock) {
        callback(["urls": AngularLynxLinkCenter.shared.takeURLs()])
    }

    public func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        presentedSafari = nil
        let cb = safariCallback
        safariCallback = nil
        cb?([:])
    }
}

// MARK: - Shortcuts

@objc(LynxAngularShortcutsModule)
public final class LynxAngularShortcutsModule: NSObject, LynxContextModule, AngularLynxContextDestroyable {
    public static var name: String { "AngularLynxShortcuts" }

    public static var methodLookup: [String: String] {
        [
            "take": NSStringFromSelector(#selector(take(_:))),
            "setDynamic": NSStringFromSelector(#selector(setDynamic(_:callback:))),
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

    @objc public func take(_ callback: @escaping LynxCallbackBlock) {
        callback(["shortcuts": AngularLynxShortcutCenter.shared.takeShortcuts()])
    }

    @objc public func setDynamic(_ items: [[String: Any]], callback: @escaping LynxCallbackBlock) {
        DispatchQueue.main.async {
            let shortcuts: [UIApplicationShortcutItem] = items.compactMap { entry in
                guard let id = entry["id"] as? String, !id.isEmpty,
                      let title = entry["title"] as? String, !title.isEmpty else {
                    return nil
                }
                let subtitle = entry["subtitle"] as? String
                var userInfo: [String: NSSecureCoding] = [:]
                if let route = entry["route"] as? String {
                    userInfo["route"] = route as NSString
                }
                return UIApplicationShortcutItem(
                    type: id,
                    localizedTitle: title,
                    localizedSubtitle: subtitle,
                    icon: nil,
                    userInfo: userInfo.isEmpty ? nil : userInfo
                )
            }
            UIApplication.shared.shortcutItems = shortcuts
            callback(["count": shortcuts.count])
        }
    }
}
