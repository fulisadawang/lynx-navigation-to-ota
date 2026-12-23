package com.example.lynxshell.canvas

import android.content.Context
import android.graphics.SurfaceTexture
import android.os.Looper
import android.view.TextureView
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxUI

/**
 * The `canvas` element: a TextureView its context copies each finished frame
 * into: a WebGL context's drawing buffer (WebGLContext), or a 2D context's
 * bitmap (Canvas2DContext). Its `canvas-id` attribute, which the runtime
 * sets, pairs it with the context the runtime made for it.
 *
 * A TextureView composites with the views around it, so a canvas can sit
 * under or over other elements and take their rounded corners and opacity.
 */
class CanvasUI(context: LynxContext) : LynxUI<TextureView>(context) {
    private var canvasId: String? = null

    /**
     * The view's surface, while it has one. Set on the UI thread, and read by
     * the context on Lynx's engine thread too.
     */
    @Volatile
    var surface: SurfaceTexture? = null
        private set

    override fun createView(context: Context): TextureView =
        TextureView(context).apply {
            isOpaque = false
            surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                    surface = texture
                    contextOrNull()?.surfaceChanged()
                }

                override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {
                    contextOrNull()?.surfaceChanged()
                }

                override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                    // The context lets go of its EGL surface first.
                    surface = null
                    contextOrNull()?.surfaceChanged()
                    return true
                }

                override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {}
            }
        }

    private fun contextOrNull(): CanvasContext? = canvasId?.let { CanvasRegistry.context(it) }

    /**
     * Whether the frames can be shown see-through, as the context's `alpha`
     * asks. The context attaches from Lynx's engine thread when it's made
     * after the view, and a view is the UI thread's to change.
     */
    fun setOpaque(opaque: Boolean) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            view.isOpaque = opaque
        } else {
            view.post { view.isOpaque = opaque }
        }
    }

    @LynxProp(name = "canvas-id")
    fun setCanvasId(value: String?) {
        if (value == canvasId) return
        canvasId?.let { old -> if (CanvasRegistry.view(old) === this) CanvasRegistry.setView(old, null) }
        canvasId = value
        value?.let { CanvasRegistry.setView(it, this) }
    }

    override fun destroy() {
        canvasId?.let { id -> if (CanvasRegistry.view(id) === this) CanvasRegistry.setView(id, null) }
        super.destroy()
    }

    companion object {
        /** Registers the element under `canvas`, which Lynx's core doesn't have. */
        fun behavior(): Behavior = object : Behavior("canvas") {
            override fun createUI(context: LynxContext): LynxUI<*> = CanvasUI(context)
        }
    }
}
