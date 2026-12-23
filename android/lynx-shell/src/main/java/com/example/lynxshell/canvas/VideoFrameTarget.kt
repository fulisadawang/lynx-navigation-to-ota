package com.example.lynxshell.canvas

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLContext
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Offscreen SurfaceTexture target for `<video>` elements that currently have
 * no laid-out `SurfaceView` surface (e.g. `display: none`).
 *
 * ExoPlayer drops decoded frames when it has no surface, preventing canvas
 * `drawImage()` / `texImage2D()` from reading a hidden video. This target
 * owns a dedicated GL thread and EGL context so frames are latched and read
 * back without disturbing Lynx's engine thread or WebGL EGL context.
 */
class VideoFrameTarget private constructor(
    private val texture: Int,
    private val surfaceTexture: SurfaceTexture,
) {
    /** The surface the player draws into. */
    val surface = Surface(surfaceTexture)

    // Guarded by readiness so a reset on the UI thread cannot be overwritten
    // by a stale latch already queued on the target thread.
    private val readiness = Any()

    @Volatile
    private var hasImage = false
    private var resetsPending = 0
    private var staleTimestamp = 0L
    private var released = false

    /** Invoked on the target thread when the first frame after creation or reset arrives. */
    @Volatile
    var onFrame: (() -> Unit)? = null

    private var framebuffer = 0
    private var colorTexture = 0
    private var framebufferWidth = 0
    private var framebufferHeight = 0

    init {
        surfaceTexture.setOnFrameAvailableListener({ latch() }, handler)
    }

    /** Marks any previously latched frame stale until a newer frame arrives. */
    fun reset() {
        synchronized(readiness) {
            resetsPending++
            hasImage = false
        }
        handler.post {
            synchronized(readiness) {
                staleTimestamp = surfaceTexture.timestamp
                resetsPending--
            }
        }
    }

    /** Non-blocking readiness check for the UI thread. */
    fun frameIsCurrent(): Boolean = hasImage

    /** Checks whether a current frame is available, latching any queued frame on the target thread. */
    fun hasFrame(): Boolean {
        if (hasImage) return true
        return onThread { latch(); hasImage } ?: false
    }

    /** Reads the latest frame asynchronously at [width] x [height] as RGBA rows top-to-bottom. */
    fun read(width: Int, height: Int, done: (DecodedImage?) -> Unit) {
        handler.post {
            done(
                try {
                    readNow(width, height)
                } catch (_: RuntimeException) {
                    null
                },
            )
        }
    }

    /** Releases the Surface, SurfaceTexture, and associated GL objects on the target thread. */
    fun release() {
        handler.post {
            if (released) return@post
            released = true
            onFrame = null
            surfaceTexture.setOnFrameAvailableListener(null)
            surface.release()
            surfaceTexture.release()
            GLES20.glDeleteTextures(1, intArrayOf(texture), 0)
            if (framebuffer != 0) {
                GLES20.glDeleteFramebuffers(1, intArrayOf(framebuffer), 0)
                GLES20.glDeleteTextures(1, intArrayOf(colorTexture), 0)
            }
        }
    }

    private fun latch() {
        if (released) return
        try {
            surfaceTexture.updateTexImage()
        } catch (_: RuntimeException) {
            return
        }
        val timestamp = surfaceTexture.timestamp
        val arrived = synchronized(readiness) {
            val current = resetsPending == 0 && timestamp != 0L && timestamp != staleTimestamp
            (current && !hasImage).also { if (current) hasImage = true }
        }
        if (arrived) onFrame?.invoke()
    }

    private fun readNow(width: Int, height: Int): DecodedImage? {
        if (released || width <= 0 || height <= 0) return null
        latch()
        if (!hasImage) return null
        for (i in 0 until 8) if (GLES20.glGetError() == GLES20.GL_NO_ERROR) break
        if (!sizeFramebuffer(width, height)) return null
        val matrix = FloatArray(16)
        surfaceTexture.getTransformMatrix(matrix)
        val program = program()
        if (program == 0) return null
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer)
        GLES20.glViewport(0, 0, width, height)
        GLES20.glUseProgram(program)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
        GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "frame"), 0)
        GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(program, "transform"), 1, false, matrix, 0)
        val position = GLES20.glGetAttribLocation(program, "position")
        val coord = GLES20.glGetAttribLocation(program, "coord")
        quad.position(0)
        GLES20.glVertexAttribPointer(position, 2, GLES20.GL_FLOAT, false, 16, quad)
        quad.position(2)
        GLES20.glVertexAttribPointer(coord, 2, GLES20.GL_FLOAT, false, 16, quad)
        GLES20.glEnableVertexAttribArray(position)
        GLES20.glEnableVertexAttribArray(coord)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(position)
        GLES20.glDisableVertexAttribArray(coord)
        val pixels = try {
            ByteBuffer.allocateDirect(width * height * 4).order(ByteOrder.nativeOrder())
        } catch (_: OutOfMemoryError) {
            return null
        }
        GLES20.glReadPixels(0, 0, width, height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        if (GLES20.glGetError() != GLES20.GL_NO_ERROR) return null
        pixels.rewind()
        return DecodedImage(pixels, width, height, true)
    }

    private fun sizeFramebuffer(width: Int, height: Int): Boolean {
        if (framebuffer != 0 && width == framebufferWidth && height == framebufferHeight) return true
        if (framebuffer == 0) {
            val names = IntArray(1)
            GLES20.glGenFramebuffers(1, names, 0)
            framebuffer = names[0]
            GLES20.glGenTextures(1, names, 0)
            colorTexture = names[0]
        }
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, colorTexture)
        GLES20.glTexImage2D(
            GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, width, height, 0,
            GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null,
        )
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer)
        GLES20.glFramebufferTexture2D(
            GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, colorTexture, 0,
        )
        val complete = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        framebufferWidth = if (complete) width else 0
        framebufferHeight = if (complete) height else 0
        return complete
    }

    companion object {
        private const val WAIT_MS = 250L

        private val handler: Handler by lazy {
            Handler(HandlerThread("AngularLynxVideoFrames").apply { start() }.looper)
        }

        private var context: EGLContext = EGL14.EGL_NO_CONTEXT
        private var programName = 0

        private val quad: FloatBuffer = ByteBuffer.allocateDirect(16 * 4).order(ByteOrder.nativeOrder())
            .asFloatBuffer().apply {
                put(floatArrayOf(-1f, -1f, 0f, 1f, 1f, -1f, 1f, 1f, -1f, 1f, 0f, 0f, 1f, 1f, 1f, 0f))
            }

        private const val VERTEX_SHADER = """
            attribute vec2 position;
            attribute vec2 coord;
            uniform mat4 transform;
            varying vec2 texCoord;
            void main() {
                gl_Position = vec4(position, 0.0, 1.0);
                texCoord = (transform * vec4(coord, 0.0, 1.0)).xy;
            }
        """

        private const val FRAGMENT_SHADER = """
            #extension GL_OES_EGL_image_external : require
            precision highp float;
            uniform samplerExternalOES frame;
            varying vec2 texCoord;
            void main() {
                gl_FragColor = texture2D(frame, texCoord);
            }
        """

        /** Creates a new offscreen target on the dedicated GL thread. */
        fun create(made: (VideoFrameTarget?) -> Unit) {
            handler.post {
                made(
                    try {
                        makeTarget()
                    } catch (_: RuntimeException) {
                        null
                    },
                )
            }
        }

        private fun makeTarget(): VideoFrameTarget? {
            if (!makeContext()) return null
            program()
            val names = IntArray(1)
            GLES20.glGenTextures(1, names, 0)
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, names[0])
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
            return VideoFrameTarget(names[0], SurfaceTexture(names[0]))
        }

        private fun <T> onThread(block: () -> T?): T? {
            if (handler.looper.isCurrentThread) return block()
            val done = CountDownLatch(1)
            var result: T? = null
            handler.post {
                result = try {
                    block()
                } catch (_: RuntimeException) {
                    null
                }
                done.countDown()
            }
            return if (done.await(WAIT_MS, TimeUnit.MILLISECONDS)) result else null
        }

        private fun makeContext(): Boolean {
            if (context != EGL14.EGL_NO_CONTEXT) return true
            val eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            val version = IntArray(2)
            if (!EGL14.eglInitialize(eglDisplay, version, 0, version, 1)) return false
            val configs = arrayOfNulls<android.opengl.EGLConfig>(1)
            val count = IntArray(1)
            val attributes = intArrayOf(
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_NONE,
            )
            if (!EGL14.eglChooseConfig(eglDisplay, attributes, 0, configs, 0, 1, count, 0) || count[0] == 0) return false
            val config = configs[0] ?: return false
            val eglContext = EGL14.eglCreateContext(
                eglDisplay, config, EGL14.EGL_NO_CONTEXT,
                intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0,
            )
            if (eglContext == EGL14.EGL_NO_CONTEXT) return false
            val surface = EGL14.eglCreatePbufferSurface(
                eglDisplay, config, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0,
            )
            if (surface == EGL14.EGL_NO_SURFACE || !EGL14.eglMakeCurrent(eglDisplay, surface, surface, eglContext)) {
                if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, surface)
                EGL14.eglDestroyContext(eglDisplay, eglContext)
                return false
            }
            context = eglContext
            return true
        }

        private fun program(): Int {
            if (programName != 0) return programName
            val vertex = shader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
            val fragment = shader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
            if (vertex == 0 || fragment == 0) return 0
            val program = GLES20.glCreateProgram()
            GLES20.glAttachShader(program, vertex)
            GLES20.glAttachShader(program, fragment)
            GLES20.glLinkProgram(program)
            GLES20.glDeleteShader(vertex)
            GLES20.glDeleteShader(fragment)
            val linked = IntArray(1)
            GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linked, 0)
            if (linked[0] == 0) {
                GLES20.glDeleteProgram(program)
                return 0
            }
            programName = program
            return program
        }

        private fun shader(type: Int, source: String): Int {
            val shader = GLES20.glCreateShader(type)
            GLES20.glShaderSource(shader, source.trimIndent())
            GLES20.glCompileShader(shader)
            val compiled = IntArray(1)
            GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0)
            if (compiled[0] == 0) {
                GLES20.glDeleteShader(shader)
                return 0
            }
            return shader
        }
    }
}
