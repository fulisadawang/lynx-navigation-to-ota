package com.example.lynxshell.xelement

import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker
import com.lynx.xelement.input.`LynxUITextArea$$MethodInvoker`

/**
 * Hand-written Lynx 4.3 MethodInvoker for [TextAreaUI].
 *
 * Delegates all `<textarea>` UI methods directly to
 * `LynxUITextArea$$MethodInvoker`.
 */
class `TextAreaUI$$MethodInvoker` : LynxUIMethodInvoker<TextAreaUI> {
    private val delegate = `LynxUITextArea$$MethodInvoker`()

    override fun invoke(ui: TextAreaUI, methodName: String, params: ReadableMap?, callback: Callback) {
        delegate.invoke(ui, methodName, params, callback)
    }
}
