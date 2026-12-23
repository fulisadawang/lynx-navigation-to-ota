package com.example.lynxmap

import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.`UIGroup$$PropsSetter`

/**
 * 手写 `LynxMapMarkerUI$$PropsSetter`，供 Lynx `PropsUpdater` 直接加载，不依赖 kapt/lynxProcessor。
 */
class `LynxMapMarkerUI$$PropsSetter` : `UIGroup$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI?, name: String?, props: StylesDiffMap?) {
        val markerUi = ui as? LynxMapMarkerUI ?: return
        if (name == null || props == null) return
        when (name) {
            "marker-id" -> markerUi.setMarkerId(props.getString(name))
            "id" -> markerUi.setIdProp(props.getString(name))
            "idSelector" -> {
                markerUi.setIdProp(props.getString(name))
                super.setProperty(ui, name, props)
            }
            "position" -> {
                val dynamic = props.getDynamic(name)
                when (dynamic?.type) {
                    ReadableType.Map, ReadableType.Array, ReadableType.Null -> markerUi.setPosition(dynamic)
                    else -> super.setProperty(ui, name, props)
                }
            }
            "coordinate" -> markerUi.setCoordinate(props.getDynamic(name))
            "anchor" -> markerUi.setAnchor(props.getDynamic(name))
            "z-index" -> markerUi.setZIndex(props.getFloat(name, 0f))
            "alpha" -> markerUi.setMarkerAlpha(props.getFloat(name, 1f))
            "opacity" -> markerUi.setMarkerOpacity(props.getFloat(name, 1f))
            "enable-click" -> markerUi.setEnableClick(props.getBoolean(name, true))
            "draggable" -> markerUi.setDraggable(props.getBoolean(name, false))
            "selected" -> markerUi.setSelected(props.getBoolean(name, false))
            else -> super.setProperty(ui, name, props)
        }
    }
}
