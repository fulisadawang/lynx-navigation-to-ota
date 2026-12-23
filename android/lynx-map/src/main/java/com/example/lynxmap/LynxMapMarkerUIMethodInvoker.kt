package com.example.lynxmap

import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.ui.`UIGroup$$MethodInvoker`
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker

/**
 * 手写 `LynxMapMarkerUI$$MethodInvoker`，供 Lynx `LynxUIMethodsExecutor` 直接发现，
 * 无需引入 kapt/lynxProcessor。
 */
class `LynxMapMarkerUI$$MethodInvoker` : LynxUIMethodInvoker<LynxMapMarkerUI> {
    private val superInvoker = `UIGroup$$MethodInvoker`()

    override fun invoke(ui: LynxMapMarkerUI, methodName: String, params: ReadableMap?, callback: Callback) {
        when (methodName) {
            "refreshMarker" -> ui.refreshMarker(params, callback)
            else -> superInvoker.invoke(ui, methodName, params, callback)
        }
    }
}
