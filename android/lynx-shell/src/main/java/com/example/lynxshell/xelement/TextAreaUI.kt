package com.example.lynxshell.xelement

import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.shadow.ShadowNode
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.xelement.LynxUITextAreaShadowNodeAutoRegistry
import com.lynx.xelement.input.LynxUITextArea

/**
 * Enhanced `<textarea>` element extending XElement's [LynxUITextArea] with
 * HTML `autocapitalize` support (`sentences`/`on`, `words`, `characters`,
 * `none`/`off`) while preserving multi-line text behavior.
 */
class TextAreaUI(context: LynxContext) : LynxUITextArea(context) {
    private var capitalization = 0

    @LynxProp(name = "autocapitalize")
    fun setAutocapitalize(value: String?) {
        capitalization = capitalization(value)
    }

    override fun onPropsUpdated() {
        super.onPropsUpdated()
        val view = mView ?: return
        view.applyKeyboard(
            KeyboardSettings(textAreaInputType(view.inputType, props, capitalization), view.imeOptions),
        )
    }

    companion object {
        /** Replaces XElement's default `textarea` behavior while preserving its shadow node. */
        fun behavior(): Behavior = object : Behavior("textarea") {
            override fun createUI(context: LynxContext): LynxUI<*> = TextAreaUI(context)
            override fun createShadowNode(): ShadowNode = LynxUITextAreaShadowNodeAutoRegistry()
        }
    }
}

private val UNCAPITALIZED_TYPES = setOf("email", "password", "number", "digit", "tel")

/** Applies capitalization [flag] unless the `<textarea>`'s `type` forbids autocapitalization. */
internal fun textAreaInputType(inputType: Int, props: JavaOnlyMap, flag: Int): Int =
    capitalized(inputType, if (props.getString("type") in UNCAPITALIZED_TYPES) 0 else flag)
