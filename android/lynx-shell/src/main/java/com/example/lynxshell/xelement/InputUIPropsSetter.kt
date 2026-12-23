package com.example.lynxshell.xelement

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.xelement.input.`LynxUIInput$$PropsSetter`

/**
 * Hand-written Lynx 4.3 PropsSetter for [InputUI].
 *
 * Handles `android-incognito`, `autocapitalize`, and `autocomplete` and
 * delegates all standard `<input>` properties to `LynxUIInput$$PropsSetter`.
 */
class `InputUI$$PropsSetter` : `LynxUIInput$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI, name: String, styles: StylesDiffMap) {
        if (ui is InputUI) {
            when (name) {
                "android-incognito" -> {
                    ui.setIncognito(styles.getBoolean(name, false))
                    return
                }
                "autocapitalize" -> {
                    ui.setAutocapitalize(if (styles.isNull(name)) null else styles.getString(name))
                    return
                }
                "autocomplete" -> {
                    ui.setAutocomplete(if (styles.isNull(name)) null else styles.getString(name))
                    return
                }
            }
        }
        super.setProperty(ui, name, styles)
    }
}
