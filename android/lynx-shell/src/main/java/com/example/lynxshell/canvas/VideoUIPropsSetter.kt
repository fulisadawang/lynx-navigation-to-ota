package com.example.lynxshell.canvas

import com.lynx.tasm.behavior.StylesDiffMap
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.xelement.video.`LynxUIVideo$$PropsSetter`

/**
 * Hand-written Lynx 4.3 PropsSetter for [VideoUI].
 *
 * Intercepts `video-id` (for canvas registry pairing) and `src` (for offline
 * `assets://` -> `asset:///` URI resolution) and delegates all remaining
 * `<video>` properties to `LynxUIVideo$$PropsSetter`.
 */
class `VideoUI$$PropsSetter` : `LynxUIVideo$$PropsSetter`() {
    override fun setProperty(ui: LynxBaseUI, name: String, styles: StylesDiffMap) {
        if (ui is VideoUI) {
            when (name) {
                "video-id" -> {
                    ui.setVideoId(if (styles.isNull(name)) null else styles.getString(name))
                    return
                }
                "src" -> {
                    ui.setVideoSrc(if (styles.isNull(name)) null else styles.getString(name))
                    return
                }
            }
        }
        super.setProperty(ui, name, styles)
    }
}
