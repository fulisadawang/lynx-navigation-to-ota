package com.example.lynxshell.canvas

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.`LynxUI$$PropsSetter`

/**
 * Lynx 4.3 的 PropsUpdater 按约定类名反射查找 PropsSetter。
 * 这个模块由 Kotlin 源码接入，不依赖生成式 processor，因此显式继承 LynxUI$$PropsSetter，
 * 仅处理 canvas-id 并透传所有标准 LynxUI / LynxBaseUI 属性。
 */
class `CanvasUI$$PropsSetter` : `LynxUI$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI, name: String, styles: StylesDiffMap) {
        if (ui is CanvasUI && name == "canvas-id") {
            ui.setCanvasId(if (styles.isNull(name)) null else styles.getString(name))
            return
        }
        super.setProperty(ui, name, styles)
    }
}
