package com.example.lynxshell.canvas

import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.ui.`LynxUI$$MethodInvoker`
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker

/**
 * Lynx 4.3 反射约定的 Canvas UI method invoker。
 * CanvasUI 不暴露非上游自定义方法，委托给 LynxUI$$MethodInvoker 以保留标准 UI 方法。
 */
class `CanvasUI$$MethodInvoker` : LynxUIMethodInvoker<CanvasUI> {
    private val delegate = `LynxUI$$MethodInvoker`()

    override fun invoke(ui: CanvasUI, methodName: String, params: ReadableMap?, callback: Callback) {
        delegate.invoke(ui, methodName, params, callback)
    }
}
