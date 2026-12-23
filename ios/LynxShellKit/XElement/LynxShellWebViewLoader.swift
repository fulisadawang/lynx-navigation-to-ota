import Foundation
import Lynx
import UIKit
import WebKit
import XElement

/// Leak-free wrapper around XElement's `LynxWebViewDefaultLoader`.
///
/// `LynxWebViewDefaultLoader` registers itself as a `WKScriptMessageHandler` on
/// its `WKUserContentController` and never removes itself, creating a retain
/// cycle (`loader -> WKWebView -> WKUserContentController -> loader`) that
/// keeps every visited WebContent process alive forever. Removing the script
/// message handler in `deinit` breaks the cycle cleanly when the `<webview>`
/// element tears down.
final class LynxShellWebViewLoader: NSObject, LynxWebViewLoader {
    private let loader: LynxWebViewLoader
    private let handlerName: String
    private var webView: WKWebView?

    init(delegate: LynxWebViewLoaderDelegate) {
        self.loader = LynxWebViewDefaultLoader(delegate: delegate)
        self.handlerName = delegate.nameOfScriptMessageHandler()
        super.init()
    }

    deinit {
        webView?.configuration.userContentController
            .removeScriptMessageHandler(forName: handlerName)
    }

    func getContainerView() -> UIView {
        return getWebView()
    }

    func getWebView() -> WKWebView {
        let view = loader.getWebView()
        self.webView = view
        return view
    }

    func setParams(_ params: [AnyHashable: Any]) {
        loader.setParams(params)
    }

    func load(_ urlStr: String) {
        loader.load(urlStr)
    }

    func loadHtmlString(_ htmlString: String) {
        loader.loadHtmlString(htmlString)
    }

    func reload() {
        loader.reload()
    }

    func evaluateJavaScript(
        _ javaScriptString: String,
        completionHandler: ((Any?, Error?) -> Void)?
    ) {
        loader.evaluateJavaScript(javaScriptString, completionHandler: completionHandler)
    }
}

/// Registers `LynxShellWebViewLoader` as the `"default"` provider for
/// `<webview>` after XElement's lazy initialization runs.
@objc(LynxShellWebViewLoaderProvider)
public final class LynxShellWebViewLoaderProvider: NSObject, LynxWebViewLoaderProvider {
    @objc public static func registerLoader() {
        // Trigger XElement's one-time LYNX_LOAD_LAZY registrations first so our
        // leak-free provider wins for the `"default"` key.
        LynxLazyRegister.loadLynxInitTask()
        LynxWebViewService.sharedInstance().providers?["default"] =
            LynxShellWebViewLoaderProvider()
    }

    /// Registers Swift-implemented XElement UI subclasses into a `LynxConfig`.
    /// Swift subclasses of generic Objective-C `LynxUI<V>` are omitted from
    /// CocoaPods' generated `*-Swift.h`, so Objective-C `LynxNativeRuntime.m`
    /// registers them through this `NSObject` bridge.
    @objc(registerEnhancedUIIntoConfig:)
    public static func registerEnhancedUI(into config: LynxConfig) {
        config.registerUI(LynxBlurView.self, withName: "blur-view")
        config.registerUI(LynxInputUI.self, withName: "input")
        config.registerUI(LynxTextAreaUI.self, withName: "textarea")
        config.registerUI(LynxAppleSignInButtonUI.self, withName: "apple-sign-in-button")
    }

    public func createLynxWebViewLoader(with delegate: LynxWebViewLoaderDelegate)
        -> LynxWebViewLoader?
    {
        return LynxShellWebViewLoader(delegate: delegate)
    }
}
