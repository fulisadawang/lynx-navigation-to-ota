package com.example.lynxshell.xelement

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.xelement.input.`LynxUITextArea$$PropsSetter`

/**
 * Hand-written Lynx 4.3 PropsSetter for [TextAreaUI].
 *
 * Handles `autocapitalize` and delegates all standard `<textarea>` properties
 * to `LynxUITextArea$$PropsSetter`.
 */
class `TextAreaUI$$PropsSetter` : `LynxUITextArea$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI, name: String, styles: StylesDiffMap) {
        if (ui is TextAreaUI && name == "autocapitalize") {
            ui.setAutocapitalize(if (styles.isNull(name)) null else styles.getString(name))
            return
        }
        super.setProperty(ui, name, styles)
    }
}
