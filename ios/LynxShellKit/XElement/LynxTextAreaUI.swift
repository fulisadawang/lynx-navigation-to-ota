import Foundation
import Lynx
import UIKit
import XElement

/// Enhanced `<textarea>` element extending XElement's `LynxUITextArea` with
/// HTML `autocapitalize` support (`none`/`off`, `sentences`/`on`, `words`,
/// `characters`) and lowercase email keyboard defaults.
@objc(LynxTextAreaUI)
public final class LynxTextAreaUI: LynxUITextArea {
    private var requestedCapitalization: UITextAutocapitalizationType?

    @objc public static func propSetterLookUp() -> [[String]] {
        return [
            ["autocapitalize", NSStringFromSelector(#selector(setAutocapitalize(_:requestReset:)))],
        ]
    }

    @objc public func setAutocapitalize(_ value: Any?, requestReset: Bool) {
        requestedCapitalization =
            requestReset ? nil : LynxInputUI.capitalization(for: value as? String)
    }

    public override func propsDidUpdate() {
        super.propsDidUpdate()
        let field = view()
        let capitalization: UITextAutocapitalizationType =
            field.keyboardType == .emailAddress ? .none : (requestedCapitalization ?? .sentences)
        guard capitalization != field.autocapitalizationType else { return }
        field.autocapitalizationType = capitalization
        if field.isFirstResponder { field.reloadInputViews() }
    }
}
