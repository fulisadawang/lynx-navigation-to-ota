package com.example.lynxshell.runtime

import com.example.lynxshell.canvas.CanvasUI
import com.example.lynxshell.canvas.WebGLModule
import com.lynx.tasm.LynxViewBuilder

/** 在每个 LynxView 中统一安装 Canvas/WebGL 原生元素和同步绘制 Module。 */
object CanvasRuntime {
    /** Canvas/WebGL 需要 Builder 级 Module 注册，确保回调绑定到当前 LynxContext。 */
    fun install(builder: LynxViewBuilder) {
        builder.setEnableMTSModule(true)
        builder.registerModule(WebGLModule.NAME, WebGLModule::class.java, null)
        builder.addBehaviors(listOf(CanvasUI.behavior()))
    }
}
