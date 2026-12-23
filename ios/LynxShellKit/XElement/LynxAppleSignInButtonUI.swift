import AuthenticationServices
import Foundation
import Lynx
import UIKit

/// Native `<apple-sign-in-button>` element backed by `ASAuthorizationAppleIDButton`.
///
/// Supports `type` (`signIn`, `continue`, `signUp`), `button-style` (`black`,
/// `white`, `whiteOutline`), and `corner-radius` in points.
@objc(LynxAppleSignInButtonUI)
public final class LynxAppleSignInButtonUI: LynxUI<UIView> {
    private var buttonType: ASAuthorizationAppleIDButton.ButtonType = .signIn
    private var buttonStyle: ASAuthorizationAppleIDButton.Style = .black
    private var cornerRadius: CGFloat?
    private var stale = true
    private var button: ASAuthorizationAppleIDButton?

    @objc public static func propSetterLookUp() -> [[String]] {
        return [
            ["type", NSStringFromSelector(#selector(setType(_:requestReset:)))],
            ["button-style", NSStringFromSelector(#selector(setButtonStyle(_:requestReset:)))],
            ["corner-radius", NSStringFromSelector(#selector(setCornerRadius(_:requestReset:)))],
        ]
    }

    public override func createView() -> UIView? {
        let view = UIView()
        view.clipsToBounds = false
        return view
    }

    @objc public func setType(_ value: Any?, requestReset: Bool) {
        let nextType: ASAuthorizationAppleIDButton.ButtonType
        switch requestReset ? nil : value as? String {
        case "continue":
            nextType = .continue
        case "signUp":
            nextType = .signUp
        default:
            nextType = .signIn
        }
        if nextType != buttonType {
            buttonType = nextType
            stale = true
        }
    }

    @objc public func setButtonStyle(_ value: Any?, requestReset: Bool) {
        let nextStyle: ASAuthorizationAppleIDButton.Style
        switch requestReset ? nil : value as? String {
        case "white":
            nextStyle = .white
        case "whiteOutline":
            nextStyle = .whiteOutline
        default:
            nextStyle = .black
        }
        if nextStyle != buttonStyle {
            buttonStyle = nextStyle
            stale = true
        }
    }

    @objc public func setCornerRadius(_ value: Any?, requestReset: Bool) {
        let radius = requestReset
            ? nil
            : (value as? NSNumber).map { CGFloat($0.doubleValue) }
                ?? (value as? String).flatMap(Double.init).map { CGFloat($0) }
        cornerRadius = radius
        if let radius = radius {
            button?.cornerRadius = radius
        } else if button != nil {
            stale = true
        }
    }

    public override func propsDidUpdate() {
        super.propsDidUpdate()
        guard stale else { return }
        let container = view()
        stale = false
        button?.removeFromSuperview()
        let button = ASAuthorizationAppleIDButton(
            authorizationButtonType: buttonType,
            authorizationButtonStyle: buttonStyle
        )
        if let cornerRadius = cornerRadius {
            button.cornerRadius = cornerRadius
        }
        button.frame = container.bounds
        button.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        container.addSubview(button)
        self.button = button
    }
}
