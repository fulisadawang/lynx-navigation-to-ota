package com.example.lynxshell.xelement

import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker
import com.lynx.xelement.input.`LynxUIInput$$MethodInvoker`

/**
 * Hand-written Lynx 4.3 MethodInvoker for [InputUI].
 *
 * Delegates all `<input>` UI methods (`focus`, `blur`, `setValue`, `getValue`,
 * `setSelectionRange`, etc.) directly to `LynxUIInput$$MethodInvoker`.
 */
class `InputUI$$MethodInvoker` : LynxUIMethodInvoker<InputUI> {
    private val delegate = `LynxUIInput$$MethodInvoker`()

    override fun invoke(ui: InputUI, methodName: String, params: ReadableMap?, callback: Callback) {
        delegate.invoke(ui, methodName, params, callback)
    }
}
