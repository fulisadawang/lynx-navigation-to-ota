package com.example.lynxmap

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.`UIGroup$$PropsSetter`

/**
 * 手写 `LynxMapUI$$PropsSetter`，继承 `UIGroup$$PropsSetter`，供 Lynx `PropsUpdater` 直接加载。
 */
class `LynxMapUI$$PropsSetter` : `UIGroup$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI?, name: String?, props: StylesDiffMap?) {
        val mapUi = ui as? LynxMapUI ?: return
        if (name == null || props == null) return
        when (name) {
            "center" -> mapUi.setCenter(props.getMap(name))
            "zoom" -> mapUi.setZoom(props.getFloat(name, 12f))
            "bearing" -> mapUi.setBearing(props.getFloat(name, 0f))
            "pitch" -> mapUi.setPitch(props.getFloat(name, 0f))
            "anchor" -> mapUi.setAnchor(props.getMap(name))
            "markers" -> mapUi.setMarkers(props.getArray(name))
            "polylines" -> mapUi.setPolylines(props.getArray(name))
            "mass-points" -> mapUi.setMassPoints(props.getArray(name))
            "layer-visible" -> mapUi.setLayerVisible(props.getBoolean(name, true))
            "layer-opacity" -> mapUi.setLayerOpacity(props.getFloat(name, 1f))
            "layer-z-index" -> mapUi.setLayerZIndex(props.getFloat(name, 0f))
            "map-type" -> mapUi.setMapType(props.getString(name))
            "traffic-enabled" -> mapUi.setTrafficEnabled(props.getBoolean(name, false))
            "zoom-enabled" -> mapUi.setZoomEnabled(props.getBoolean(name, true))
            "scroll-enabled" -> mapUi.setScrollEnabled(props.getBoolean(name, true))
            "rotate-enabled" -> mapUi.setRotateEnabled(props.getBoolean(name, true))
            "rotate-camera-enabled" -> mapUi.setRotateCameraEnabled(props.getBoolean(name, true))
            "shows-compass" -> mapUi.setShowsCompass(props.getBoolean(name, false))
            "shows-scale" -> mapUi.setShowsScale(props.getBoolean(name, false))
            "shows-labels" -> mapUi.setShowsLabels(props.getBoolean(name, true))
            "shows-buildings" -> mapUi.setShowsBuildings(props.getBoolean(name, true))
            "touch-poi-enabled" -> mapUi.setTouchPoiEnabled(props.getBoolean(name, true))
            "touch-block-top-ratio" -> mapUi.setTouchBlockTopRatio(props.getFloat(name, 1f))
            else -> super.setProperty(ui, name, props)
        }
    }
}
