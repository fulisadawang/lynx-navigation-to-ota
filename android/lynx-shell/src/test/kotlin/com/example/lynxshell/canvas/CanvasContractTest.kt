package com.example.lynxshell.canvas

import android.graphics.SurfaceTexture
import com.lynx.tasm.behavior.ui.`LynxUI$$PropsSetter`
import com.lynx.tasm.behavior.utils.LynxUIMethodInvoker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CanvasContractTest {
    @Test
    fun `WebGLModule preserves upstream AngularLynxWebGL contract`() {
        assertEquals("AngularLynxWebGL", WebGLModule.NAME)

        val methodNames = WebGLModule::class.java.declaredMethods.map { it.name }.toSet()
        val expectedMethods = setOf(
            "create",
            "run",
            "destroy",
            "videoSize",
            "decodeImage",
            "releaseImage",
            "imageFromCanvas",
            "create2D",
            "run2D",
            "destroy2D",
            "createBitmapRenderer",
            "transferToBitmapRenderer",
            "destroyBitmapRenderer",
            "encodeImage",
            "encode2D",
            "encodeBitmapRenderer",
        )
        assertTrue(
            "WebGLModule must expose upstream @LynxMethod surface: missing ${expectedMethods - methodNames}",
            methodNames.containsAll(expectedMethods),
        )
    }

    @Test
    fun `CanvasUI restores upstream TextureView implementation without custom UI methods`() {
        assertEquals("canvas", CanvasUI.behavior().name)

        val surfaceGetter = CanvasUI::class.java.getDeclaredMethod("getSurface")
        assertEquals(SurfaceTexture::class.java, surfaceGetter.returnType)

        val methodNames = CanvasUI::class.java.declaredMethods.map { it.name }.toSet()
        assertTrue("CanvasUI must expose setOpaque", "setOpaque" in methodNames)
        assertTrue("CanvasUI must expose setCanvasId", "setCanvasId" in methodNames)
        assertFalse("CanvasUI must not expose non-upstream run2D", "run2D" in methodNames)
        assertFalse("CanvasUI must not expose non-upstream runWebGL", "runWebGL" in methodNames)
    }

    @Test
    fun `BitmapPresenter and CanvasRegistry have no non-upstream extensions`() {
        val presenterMethods = BitmapPresenter::class.java.declaredMethods.map { it.name }.toSet()
        assertFalse("BitmapPresenter must not contain presentSoftware", "presentSoftware" in presenterMethods)

        val registryMethods = CanvasRegistry::class.java.declaredMethods.map { it.name }.toSet()
        for (forbidden in listOf("run2D", "runWebGL", "ensure2D", "ensureWebGL")) {
            assertFalse("CanvasRegistry must not contain $forbidden", forbidden in registryMethods)
        }
    }

    @Test
    fun `Lynx 4 3 PropsSetter and MethodInvoker retain standard LynxUI delegation`() {
        assertTrue(
            "CanvasUI\$\$PropsSetter must extend LynxUI\$\$PropsSetter",
            `LynxUI$$PropsSetter`::class.java.isAssignableFrom(`CanvasUI$$PropsSetter`::class.java),
        )
        assertTrue(
            "CanvasUI\$\$MethodInvoker must implement LynxUIMethodInvoker",
            LynxUIMethodInvoker::class.java.isAssignableFrom(`CanvasUI$$MethodInvoker`::class.java),
        )
    }
}
