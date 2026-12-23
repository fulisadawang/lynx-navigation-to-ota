import Foundation
import Lynx
import UIKit
import XElement

/// Enhanced `<input>` element extending XElement's `LynxUIInput` with:
///
/// - HTML `autocomplete` tokens mapped to `UITextContentType` (`username`,
///   `email`, `current-password`, `new-password`, `one-time-code`).
/// - HTML `autocapitalize` values (`none`/`off`, `sentences`/`on`, `words`,
///   `characters`).
/// - Lowercase + no-autocorrect defaults for email and password fields while
///   honoring explicit `ios-auto-correct`.
@objc(LynxInputUI)
public final class LynxInputUI: LynxUIInput {
    private static let contentTypes: [String: UITextContentType] = [
        "username": .username,
        "email": .emailAddress,
        "current-password": .password,
        "new-password": .newPassword,
        "one-time-code": .oneTimeCode,
    ]

    private static let asciiWhitespace: Set<Unicode.Scalar> = ["\t", "\n", "\u{0C}", "\r", " "]

    private var autoCorrect: Bool?
    private var requestedCapitalization: UITextAutocapitalizationType?

    static func capitalization(for value: String?) -> UITextAutocapitalizationType? {
        switch value?.lowercased() {
        case "none", "off":
            return UITextAutocapitalizationType.none
        case "sentences", "on":
            return .sentences
        case "words":
            return .words
        case "characters":
            return .allCharacters
        default:
            return nil
        }
    }

    static func contentType(for tokens: String?) -> UITextContentType? {
        guard let tokens = tokens else { return nil }
        var list = tokens.lowercased().unicodeScalars
            .split(whereSeparator: asciiWhitespace.contains)
            .map { String(Substring($0)) }
        if list.last == "webauthn" { list.removeLast() }
        guard let name = list.last else { return nil }
        return contentTypes[name]
    }

    @objc public static func propSetterLookUp() -> [[String]] {
        return [
            ["autocomplete", NSStringFromSelector(#selector(setAutocomplete(_:requestReset:)))],
            ["autocapitalize", NSStringFromSelector(#selector(setAutocapitalize(_:requestReset:)))],
            ["ios-auto-correct", NSStringFromSelector(#selector(setAutoCorrect(_:requestReset:)))],
        ]
    }

    @objc public func setAutocomplete(_ value: Any?, requestReset: Bool) {
        let contentType = requestReset ? nil : Self.contentType(for: value as? String)
        let field = view()
        guard field.textContentType != contentType else { return }
        field.textContentType = contentType
        if field.isFirstResponder { field.reloadInputViews() }
    }

    @objc public func setAutocapitalize(_ value: Any?, requestReset: Bool) {
        requestedCapitalization = requestReset ? nil : Self.capitalization(for: value as? String)
    }

    @objc public func setAutoCorrect(_ value: Any?, requestReset: Bool) {
        autoCorrect = requestReset ? nil : value as? Bool
    }

    public override func propsDidUpdate() {
        super.propsDidUpdate()
        let field = view()
        let asTyped = field.keyboardType == .emailAddress || field.isSecureTextEntry
        let capitalization: UITextAutocapitalizationType =
            asTyped ? .none : (requestedCapitalization ?? .sentences)
        let correction: UITextAutocorrectionType =
            autoCorrect.map { $0 ? .yes : .no } ?? (asTyped ? .no : .default)
        guard
            capitalization != field.autocapitalizationType
                || correction != field.autocorrectionType
        else { return }
        field.autocapitalizationType = capitalization
        field.autocorrectionType = correction
        if field.isFirstResponder { field.reloadInputViews() }
    }
}
