package com.example.lynxshell.canvas

import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker
import com.lynx.xelement.video.`LynxUIVideo$$MethodInvoker`

/**
 * Hand-written Lynx 4.3 MethodInvoker for [VideoUI].
 *
 * Delegates all `<video>` UI methods (`play`, `pause`, `stop`, `seek`, etc.)
 * directly to `LynxUIVideo$$MethodInvoker`.
 */
class `VideoUI$$MethodInvoker` : LynxUIMethodInvoker<VideoUI> {
    private val delegate = `LynxUIVideo$$MethodInvoker`()

    override fun invoke(ui: VideoUI, methodName: String, params: ReadableMap?, callback: Callback) {
        delegate.invoke(ui, methodName, params, callback)
    }
}
