package com.example.lynxshell.canvas

import android.graphics.Bitmap
import android.media.MediaCodecList
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceHolder
import android.view.SurfaceView
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.ui.PlayerView
import com.lynx.tasm.behavior.Behavior
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.xelement.video.LynxUIVideo
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.roundToInt

/**
 * Enhanced `<video>` element extending XElement's [LynxUIVideo] with:
 *
 * - Video-to-Canvas frame capture (`video-id` registered in [CanvasRegistry]),
 *   supporting both visible `SurfaceView` PixelCopy and offscreen
 *   [VideoFrameTarget] capture while hidden (`display: none`).
 * - Offline APK-bundled `assets://...` URL resolution, rewriting `assets://`
 *   to Media3's `asset:///` URI scheme before delegating to [LynxUIVideo.setSrc].
 */
class VideoUI(context: LynxContext) : LynxUIVideo(context), CanvasContext {
    private var videoId: String? = null

    /** A frame's size and any unapplied decoder rotation, published atomically. */
    private data class FrameSize(
        val width: Int,
        val height: Int,
        val unappliedRotationDegrees: Int = 0,
    )

    @Volatile
    private var frame = FrameSize(0, 0)

    /** Whether the view's SurfaceView has a rendered frame from the player. */
    @Volatile
    private var hasFrame = false

    /** Offscreen read target used while the view has no surface or awaits its first frame. */
    @Volatile
    private var readTarget: VideoFrameTarget? = null

    // UI-thread state for offscreen target management and lifecycle.
    private var target: VideoFrameTarget? = null
    private var makingTarget = false
    private var drawingOffscreen = false
    private var destroyed = false

    private var heldFirstFrame: Long? = null
    private var heldSource: Uri? = null
    private var redraws = 0
    private val frameCheck = Runnable { checkTargetFrame() }

    private class KeptFrame(val image: DecodedImage, val source: Int, val order: Int)

    @Volatile
    private var source = 0

    private val reads = AtomicInteger()
    private val keptFrame = AtomicReference<KeptFrame?>(null)

    private var keeping = false
    private var keepTry = 0

    private val keepGiveUp = Runnable {
        keepTry++
        keeping = false
        releaseFirstFrame()
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    private val playerView: PlayerView?
        get() = view as? PlayerView

    private val surfaceView: SurfaceView?
        get() = playerView?.videoSurfaceView as? SurfaceView

    private val surfaceCallback = object : SurfaceHolder.Callback {
        override fun surfaceCreated(holder: SurfaceHolder) = drawInView()

        override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {}

        override fun surfaceDestroyed(holder: SurfaceHolder) {
            mainHandler.post {
                if (surfaceView?.holder?.surface?.isValid != true) drawOffscreen()
            }
        }
    }

    private var lastReportedVideoSize: VideoSize = VideoSize.UNKNOWN

    private fun updateFrameSize(videoSize: VideoSize) {
        if (videoSize.width <= 0 || videoSize.height <= 0) return
        val ratio = if (videoSize.pixelWidthHeightRatio > 0f) videoSize.pixelWidthHeightRatio else 1f
        var width = (videoSize.width * ratio).roundToInt()
        var height = videoSize.height
        val reportedUnapplied = ((videoSize.unappliedRotationDegrees % 360) + 360) % 360
        if (reportedUnapplied % 180 != 0) {
            width = height.also { height = width }
        }
        val effectiveUnapplied = if (reportedUnapplied != 0) {
            reportedUnapplied
        } else {
            omxSoftwareUnappliedRotation(playerView?.player)
        }
        frame = FrameSize(width, height, effectiveUnapplied)
    }

    /**
     * On Android API < 29, legacy `OMX.google.*` software video decoders ignore
     * `MediaFormat.KEY_ROTATION` (`enableAndroidNativeBuffers` unsupported) and
     * output unrotated buffers even though Media3 reports `unappliedRotationDegrees = 0`
     * with already-swapped display dimensions.
     */
    private fun omxSoftwareUnappliedRotation(player: Player?): Int {
        if (Build.VERSION.SDK_INT >= 29 || player == null) return 0
        val groups = player.currentTracks.groups
        for (i in 0 until groups.size) {
            val group = groups[i]
            if (group.type != C.TRACK_TYPE_VIDEO || !group.isSelected) continue
            for (j in 0 until group.length) {
                if (!group.isTrackSelected(j)) continue
                val format = group.getTrackFormat(j)
                val rot = ((format.rotationDegrees % 360) + 360) % 360
                if (rot == 0) return 0
                val mime = format.sampleMimeType ?: return 0
                if (prefersLegacyOmxSoftwareDecoder(mime)) {
                    return rot
                }
            }
        }
        return 0
    }

    private fun prefersLegacyOmxSoftwareDecoder(mimeType: String): Boolean {
        return try {
            val infos = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos
            val firstDecoder = infos.firstOrNull { info ->
                !info.isEncoder && info.supportedTypes.any { it.equals(mimeType, ignoreCase = true) }
            }
            firstDecoder?.name?.startsWith("OMX.google.", ignoreCase = true) == true
        } catch (_: Throwable) {
            false
        }
    }

    private val listener = object : Player.Listener {
        override fun onVideoSizeChanged(videoSize: VideoSize) {
            lastReportedVideoSize = videoSize
            updateFrameSize(videoSize)
        }

        override fun onTracksChanged(tracks: Tracks) {
            updateFrameSize(lastReportedVideoSize)
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            hasFrame = false
            target?.reset()
            forgetKeptFrame()
            if (mediaItem == null) {
                mainHandler.removeCallbacks(frameCheck)
            } else if (mediaItem.localConfiguration?.uri != heldSource) {
                heldFirstFrame = null
                redraws = 0
            }
        }

        override fun onRenderedFirstFrame() {
            if (drawingOffscreen) expectTargetFrame() else frameRendered()
        }
    }

    init {
        mainHandler.post { attachPlayer() }
    }

    private fun attachPlayer() {
        val player = playerView?.player ?: return
        player.addListener(listener)
        val holder = surfaceView?.holder ?: return
        holder.addCallback(surfaceCallback)
        if (!holder.surface.isValid) drawOffscreen()
    }

    private fun drawOffscreen() {
        val player = playerView?.player ?: return
        if (drawingOffscreen || destroyed) return
        val offscreen = target
        if (offscreen == null) {
            makeTarget()
            return
        }
        offscreen.reset()
        hasFrame = false
        readTarget = offscreen
        drawingOffscreen = true
        redraws = 0
        player.setVideoSurface(offscreen.surface)
    }

    private fun makeTarget() {
        if (makingTarget) return
        makingTarget = true
        VideoFrameTarget.create { made ->
            mainHandler.post {
                makingTarget = false
                if (destroyed) {
                    made?.release()
                    return@post
                }
                target = made ?: return@post
                made.onFrame = { mainHandler.post { targetFrameCame(made) } }
                if (surfaceView?.holder?.surface?.isValid != true) drawOffscreen()
            }
        }
    }

    private fun drawInView() {
        if (!drawingOffscreen) return
        val player = playerView?.player ?: return
        drawingOffscreen = false
        mainHandler.removeCallbacks(frameCheck)
        player.setVideoSurfaceView(surfaceView)
    }

    private fun frameRendered() {
        if (drawingOffscreen) return
        hasFrame = true
        readTarget = null
        frameReady()
    }

    private fun expectTargetFrame() {
        if (target?.frameIsCurrent() == true) {
            targetFrameCame(target)
            return
        }
        mainHandler.removeCallbacks(frameCheck)
        mainHandler.postDelayed(frameCheck, FRAME_WAIT_MS)
    }

    private fun targetFrameCame(from: VideoFrameTarget?) {
        if (from == null || from !== target || !from.frameIsCurrent()) return
        mainHandler.removeCallbacks(frameCheck)
        redraws = 0
        frameReady()
    }

    private fun frameReady() {
        if (destroyed) return
        if (keptFrame.get()?.source == source) {
            releaseFirstFrame()
            return
        }
        if (keeping) return
        keeping = true
        mainHandler.postDelayed(keepGiveUp, KEEP_WAIT_MS)
        readToKeep(++keepTry, KEEP_TRIES)
    }

    private fun readToKeep(attempt: Int, tries: Int) {
        if (attempt != keepTry) return
        val current = frame
        val started = current.width > 0 && current.height > 0 &&
            readFrame(current) { image -> mainHandler.post { frameKept(attempt, tries, image != null) } }
        if (!started) finishKeeping(attempt)
    }

    private fun frameKept(attempt: Int, tries: Int, kept: Boolean) {
        if (attempt != keepTry) return
        if (!kept && tries > 1) {
            mainHandler.postDelayed({ readToKeep(attempt, tries - 1) }, KEEP_RETRY_MS)
            return
        }
        finishKeeping(attempt)
    }

    private fun finishKeeping(attempt: Int) {
        if (attempt != keepTry) return
        keeping = false
        mainHandler.removeCallbacks(keepGiveUp)
        releaseFirstFrame()
    }

    private fun forgetKeptFrame() {
        source++
        keptFrame.set(null)
        keepTry++
        keeping = false
        mainHandler.removeCallbacks(keepGiveUp)
    }

    private fun checkTargetFrame() {
        val offscreen = target
        val player = playerView?.player
        if (destroyed || !drawingOffscreen || offscreen == null || offscreen.frameIsCurrent() ||
            player == null || player.playbackState == Player.STATE_IDLE || redraws >= MAX_REDRAWS
        ) {
            if (offscreen?.frameIsCurrent() == true) frameReady() else releaseFirstFrame()
            return
        }
        redraws++
        val position = player.currentPosition
        val duration = player.duration
        val away = if (duration != C.TIME_UNSET && position + 1 > duration) position - 1 else position + 1
        player.seekTo(away.coerceAtLeast(0))
        player.seekTo(position)
        mainHandler.postDelayed(frameCheck, FRAME_WAIT_MS)
    }

    private fun releaseFirstFrame() {
        val durationMs = heldFirstFrame ?: return
        heldFirstFrame = null
        if (!destroyed) super.onFirstFrame(durationMs)
    }

    override fun onFirstFrame(durationMs: Long) {
        heldFirstFrame = durationMs
        heldSource = playerView?.player?.currentMediaItem?.localConfiguration?.uri
        when {
            !drawingOffscreen -> frameRendered()
            target?.frameIsCurrent() == true -> frameReady()
            else -> expectTargetFrame()
        }
    }

    override val canvasId: String
        get() = videoId ?: ""

    override fun attachView(canvas: CanvasUI?) {}

    override fun surfaceChanged() {}

    override fun clearForTransfer() {}

    /** Returns the current display frame size in pixels, or `(0, 0)` before the first frame. */
    fun frameSize(): Pair<Int, Int> {
        val (width, height) = frame
        if (width <= 0 || height <= 0) return 0 to 0
        val offscreen = readTarget
        val readable = if (offscreen != null) {
            offscreen.hasFrame()
        } else {
            hasFrame && surfaceView?.holder?.surface?.isValid == true
        }
        return if (readable) width to height else 0 to 0
    }

    override fun snapshot(): DecodedImage? {
        val current = frame
        val (width, height) = frameSize()
        if (width == 0 || current.width != width || current.height != height) return null
        val done = CountDownLatch(1)
        val read = AtomicReference<DecodedImage?>(null)
        val started = readFrame(current) { image ->
            read.set(image)
            done.countDown()
        }
        if (started && done.await(READ_TIMEOUT_MS, TimeUnit.MILLISECONDS)) {
            read.get()?.let { return it.copy() }
        }
        val kept = keptFrame.get() ?: return null
        if (kept.source != source || kept.image.width != width || kept.image.height != height) return null
        return kept.image.copy()
    }

    private fun readFrame(targetFrame: FrameSize, done: (DecodedImage?) -> Unit): Boolean {
        val from = source
        val order = reads.incrementAndGet()
        val rotation = targetFrame.unappliedRotationDegrees
        val rawWidth = if (rotation % 180 != 0) targetFrame.height else targetFrame.width
        val rawHeight = if (rotation % 180 != 0) targetFrame.width else targetFrame.height
        val landed: (DecodedImage?) -> Unit = { rawImage ->
            val image = if (rawImage != null && rotation != 0) {
                rotateClockwise(rawImage, rotation)
            } else {
                rawImage
            }
            if (image != null && source == from) {
                val kept = KeptFrame(image, from, order)
                while (true) {
                    val old = keptFrame.get()
                    if (old != null && old.source == from && old.order > order) break
                    if (keptFrame.compareAndSet(old, kept)) break
                }
            }
            done(image)
        }
        val offscreen = readTarget
        if (offscreen != null) {
            offscreen.read(rawWidth, rawHeight, landed)
            return true
        }
        return copyView(rawWidth, rawHeight, landed)
    }

    private fun rotateClockwise(src: DecodedImage, degrees: Int): DecodedImage? {
        val rot = ((degrees % 360) + 360) % 360
        if (rot == 0) return src
        val srcW = src.width
        val srcH = src.height
        val dstW = if (rot % 180 != 0) srcH else srcW
        val dstH = if (rot % 180 != 0) srcW else srcH
        val out = try {
            ByteBuffer.allocateDirect(dstW * dstH * 4).order(ByteOrder.nativeOrder())
        } catch (_: OutOfMemoryError) {
            return null
        }
        val srcBuf = src.pixels.duplicate().order(ByteOrder.nativeOrder())
        srcBuf.rewind()
        val outInt = out.asIntBuffer()
        val srcInt = srcBuf.asIntBuffer()
        for (sy in 0 until srcH) {
            val rowOffset = sy * srcW
            for (sx in 0 until srcW) {
                val px = srcInt.get(rowOffset + sx)
                val (dx, dy) = when (rot) {
                    90 -> (srcH - 1 - sy) to sx
                    180 -> (srcW - 1 - sx) to (srcH - 1 - sy)
                    270 -> sy to (srcW - 1 - sx)
                    else -> sx to sy
                }
                outInt.put(dy * dstW + dx, px)
            }
        }
        out.rewind()
        return DecodedImage(out, dstW, dstH, src.premultiplied)
    }

    private fun copyView(width: Int, height: Int, done: (DecodedImage?) -> Unit): Boolean {
        val surfaceView = surfaceView ?: return false
        if (!surfaceView.holder.surface.isValid) return false
        val bitmap = try {
            Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        } catch (_: OutOfMemoryError) {
            return false
        }
        try {
            PixelCopy.request(surfaceView, bitmap, { copied ->
                val image = if (copied == PixelCopy.SUCCESS) pixelsOf(bitmap) else null
                bitmap.recycle()
                done(image)
            }, copyHandler)
        } catch (_: IllegalArgumentException) {
            bitmap.recycle()
            return false
        }
        return true
    }

    private fun pixelsOf(bitmap: Bitmap): DecodedImage? {
        val pixels = try {
            ByteBuffer.allocateDirect(bitmap.width * bitmap.height * 4).order(ByteOrder.nativeOrder())
        } catch (_: OutOfMemoryError) {
            return null
        }
        bitmap.copyPixelsToBuffer(pixels)
        pixels.rewind()
        return DecodedImage(pixels, bitmap.width, bitmap.height, true)
    }

    /**
     * Rewrites APK-bundled `assets://...` URLs to Media3's `asset:///...` URI
     * scheme before forwarding to [LynxUIVideo.setSrc].
     */
    fun setVideoSrc(value: String?) {
        val resolved = if (value != null && value.startsWith(ASSETS_SCHEME, ignoreCase = true)) {
            "asset:///" + value.substring(ASSETS_SCHEME.length).trimStart('/')
        } else {
            value
        }
        setSrc(resolved)
    }

    @LynxProp(name = "video-id")
    fun setVideoId(value: String?) {
        if (value == videoId) return
        videoId?.let { old -> if (CanvasRegistry.context(old) === this) CanvasRegistry.setContext(old, null) }
        videoId = value
        value?.let { CanvasRegistry.setContext(it, this) }
    }

    override fun destroy() {
        videoId?.let { id -> if (CanvasRegistry.context(id) === this) CanvasRegistry.setContext(id, null) }
        val detach = Runnable {
            val player = playerView?.player
            player?.removeListener(listener)
            surfaceView?.holder?.removeCallback(surfaceCallback)
            mainHandler.removeCallbacks(frameCheck)
            forgetKeptFrame()
            heldFirstFrame = null
            readTarget = null
            target?.let { offscreen ->
                if (drawingOffscreen) player?.clearVideoSurface(offscreen.surface)
                offscreen.release()
            }
            target = null
            drawingOffscreen = false
            destroyed = true
        }
        if (Looper.myLooper() == Looper.getMainLooper()) detach.run() else mainHandler.post(detach)
        super.destroy()
    }

    companion object {
        private const val ASSETS_SCHEME = "assets://"
        private const val READ_TIMEOUT_MS = 250L
        private const val KEEP_WAIT_MS = 5000L
        private const val KEEP_TRIES = 5
        private const val KEEP_RETRY_MS = 100L
        private const val FRAME_WAIT_MS = 500L
        private const val MAX_REDRAWS = 3

        private val copyHandler: Handler by lazy {
            Handler(HandlerThread("AngularLynxVideoCopy").apply { start() }.looper)
        }

        /** Replaces XElement's default `video` behavior with [VideoUI]. */
        fun behavior(): Behavior = object : Behavior("video") {
            override fun createUI(context: LynxContext): LynxUI<*> = VideoUI(context)
        }
    }
}
