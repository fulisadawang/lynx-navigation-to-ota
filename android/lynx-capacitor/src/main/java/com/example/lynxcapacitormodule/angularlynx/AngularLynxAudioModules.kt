package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.log10

/**
 * Android 音频播放模块 (`NativeModules.AngularLynxAudioPlayer`)。
 * 集成 MediaPlayer、AudioFocusRequest（API 26+）与系统 MediaSession 锁屏元数据/媒体控制，
 * 页面销毁时完整释放播放器、音频焦点和会话。
 */
class AngularLynxAudioPlayerModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }
    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager: AudioManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

    private var mediaPlayer: MediaPlayer? = null
    private var mediaSession: MediaSession? = null
    private var focusRequest: AudioFocusRequest? = null

    @Volatile private var currentState: String = "idle"
    @Volatile private var currentUrl: String = ""
    @Volatile private var currentRate: Float = 1.0f
    @Volatile private var currentVolume: Float = 1.0f
    @Volatile private var durationMs: Int = 0
    @Volatile private var prepared: Boolean = false

    private val progressTicker = object : Runnable {
        override fun run() {
            if (destroyed.get() || currentState != "playing") return
            emitState("progress")
            mainHandler.postDelayed(this, 250L)
        }
    }

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun load(options: ReadableMap?, callback: Callback) {
        val url = options.optString("url", options.optString("uri", options.optString("path"))).trim()
        if (url.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "url is required")
            return
        }
        val autoplay = options.optBoolean("autoplay", false)
        val title = options.optString("title")
        val artist = options.optString("artist")
        val album = options.optString("album")

        AngularLynxBridge.onMain {
            releasePlayerOnly()
            currentUrl = url
            currentState = "loading"
            prepared = false
            ensureMediaSession()
            if (title.isNotEmpty() || artist.isNotEmpty() || album.isNotEmpty()) {
                applyMetadata(title, artist, album, 0L)
            }

            val completed = AtomicBoolean(false)
            val player = MediaPlayer()
            mediaPlayer = player
            runCatching {
                player.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build(),
                )
                if (url.startsWith("content://") || url.startsWith("file://")) {
                    player.setDataSource(mLynxContext.applicationContext, Uri.parse(url))
                } else {
                    player.setDataSource(url)
                }
                player.setVolume(currentVolume, currentVolume)
                player.setOnPreparedListener { mp ->
                    if (destroyed.get()) return@setOnPreparedListener
                    prepared = true
                    durationMs = mp.duration.coerceAtLeast(0)
                    currentState = "ready"
                    if (title.isNotEmpty() || artist.isNotEmpty() || album.isNotEmpty()) {
                        applyMetadata(title, artist, album, durationMs.toLong())
                    }
                    updatePlaybackState(PlaybackState.STATE_PAUSED)
                    if (autoplay) {
                        startPlaybackInternal()
                    } else {
                        emitState("state")
                    }
                    if (completed.compareAndSet(false, true)) {
                        AngularLynxBridge.respond(callback, snapshotMap())
                    }
                }
                player.setOnCompletionListener {
                    if (destroyed.get()) return@setOnCompletionListener
                    currentState = "ended"
                    mainHandler.removeCallbacks(progressTicker)
                    updatePlaybackState(PlaybackState.STATE_STOPPED)
                    emitState("ended")
                }
                player.setOnErrorListener { _, what, extra ->
                    currentState = "error"
                    prepared = false
                    mainHandler.removeCallbacks(progressTicker)
                    updatePlaybackState(PlaybackState.STATE_ERROR)
                    emitState("error")
                    if (completed.compareAndSet(false, true)) {
                        AngularLynxBridge.respondError(callback, "playback_error", "MediaPlayer error ($what/$extra)")
                    }
                    true
                }
                player.prepareAsync()
            }.onFailure { throwable ->
                releasePlayerOnly()
                currentState = "error"
                if (completed.compareAndSet(false, true)) {
                    AngularLynxBridge.respondError(callback, "load_failed", throwable.message ?: "Failed to load audio")
                }
            }
        }
    }

    @LynxMethod
    fun play(callback: Callback) {
        AngularLynxBridge.onMain {
            if (mediaPlayer == null || !prepared) {
                AngularLynxBridge.respondError(callback, "not_loaded", "No audio loaded")
                return@onMain
            }
            startPlaybackInternal()
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun pause(callback: Callback) {
        AngularLynxBridge.onMain {
            pausePlaybackInternal()
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun stop(callback: Callback) {
        AngularLynxBridge.onMain {
            stopPlaybackInternal()
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun seek(positionSeconds: Double, callback: Callback) {
        AngularLynxBridge.onMain {
            val player = mediaPlayer
            if (player == null || !prepared) {
                AngularLynxBridge.respondError(callback, "not_loaded", "No audio loaded")
                return@onMain
            }
            val targetMs = (positionSeconds * 1000.0).toInt().coerceAtLeast(0)
            runCatching { player.seekTo(targetMs) }
            emitState("progress")
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun setRate(rate: Double, callback: Callback) {
        AngularLynxBridge.onMain {
            val clamped = rate.toFloat().coerceIn(0.25f, 4.0f)
            currentRate = clamped
            val player = mediaPlayer
            if (player != null && prepared) {
                runCatching {
                    val params = player.playbackParams
                    params.speed = clamped
                    player.playbackParams = params
                }
            }
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun setVolume(volume: Double, callback: Callback) {
        AngularLynxBridge.onMain {
            val clamped = volume.toFloat().coerceIn(0f, 1f)
            currentVolume = clamped
            mediaPlayer?.setVolume(clamped, clamped)
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    @LynxMethod
    fun setMetadata(metadata: ReadableMap?, callback: Callback) {
        AngularLynxBridge.onMain {
            ensureMediaSession()
            applyMetadata(
                title = metadata.optString("title"),
                artist = metadata.optString("artist"),
                album = metadata.optString("album"),
                duration = durationMs.toLong(),
            )
            AngularLynxBridge.respond(callback, mapOf("updated" to true))
        }
    }

    @LynxMethod
    fun state(callback: Callback) {
        AngularLynxBridge.onMain {
            AngularLynxBridge.respond(callback, snapshotMap())
        }
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        AngularLynxBridge.onMain {
            mainHandler.removeCallbacks(progressTicker)
            releasePlayerOnly()
            abandonAudioFocus()
            runCatching { mediaSession?.isActive = false }
            runCatching { mediaSession?.release() }
            mediaSession = null
        }
    }

    private fun startPlaybackInternal() {
        val player = mediaPlayer ?: return
        if (!prepared) return
        requestAudioFocus()
        runCatching {
            if (currentRate != 1.0f) {
                val params = player.playbackParams
                params.speed = currentRate
                player.playbackParams = params
            }
            player.start()
            currentState = "playing"
            updatePlaybackState(PlaybackState.STATE_PLAYING)
            mainHandler.removeCallbacks(progressTicker)
            mainHandler.postDelayed(progressTicker, 250L)
            emitState("state")
        }
    }

    private fun pausePlaybackInternal() {
        val player = mediaPlayer ?: return
        if (prepared && player.isPlaying) {
            runCatching { player.pause() }
        }
        currentState = "paused"
        mainHandler.removeCallbacks(progressTicker)
        updatePlaybackState(PlaybackState.STATE_PAUSED)
        emitState("state")
    }

    private fun stopPlaybackInternal() {
        val player = mediaPlayer
        if (player != null && prepared) {
            runCatching {
                if (player.isPlaying) player.pause()
                player.seekTo(0)
            }
        }
        currentState = "stopped"
        mainHandler.removeCallbacks(progressTicker)
        abandonAudioFocus()
        updatePlaybackState(PlaybackState.STATE_STOPPED)
        emitState("state")
    }

    private fun releasePlayerOnly() {
        mainHandler.removeCallbacks(progressTicker)
        mediaPlayer?.let { mp ->
            runCatching { if (mp.isPlaying) mp.stop() }
            runCatching { mp.release() }
        }
        mediaPlayer = null
        prepared = false
        durationMs = 0
    }

    private fun ensureMediaSession() {
        if (mediaSession != null) return
        val session = MediaSession(mLynxContext.applicationContext, NAME)
        session.setCallback(object : MediaSession.Callback() {
            override fun onPlay() = startPlaybackInternal()
            override fun onPause() = pausePlaybackInternal()
            override fun onStop() = stopPlaybackInternal()
            override fun onSeekTo(pos: Long) {
                if (prepared) {
                    runCatching { mediaPlayer?.seekTo(pos.toInt().coerceAtLeast(0)) }
                    emitState("progress")
                }
            }
        })
        session.isActive = true
        mediaSession = session
    }

    private fun applyMetadata(title: String, artist: String, album: String, duration: Long) {
        val builder = MediaMetadata.Builder()
        if (title.isNotEmpty()) builder.putString(MediaMetadata.METADATA_KEY_TITLE, title)
        if (artist.isNotEmpty()) builder.putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
        if (album.isNotEmpty()) builder.putString(MediaMetadata.METADATA_KEY_ALBUM, album)
        if (duration > 0L) builder.putLong(MediaMetadata.METADATA_KEY_DURATION, duration)
        runCatching { mediaSession?.setMetadata(builder.build()) }
    }

    private fun updatePlaybackState(state: Int) {
        val position = if (prepared) runCatching { mediaPlayer?.currentPosition?.toLong() ?: 0L }.getOrDefault(0L) else 0L
        val playbackState = PlaybackState.Builder()
            .setActions(
                PlaybackState.ACTION_PLAY or
                    PlaybackState.ACTION_PAUSE or
                    PlaybackState.ACTION_STOP or
                    PlaybackState.ACTION_SEEK_TO,
            )
            .setState(state, position, currentRate)
            .build()
        runCatching { mediaSession?.setPlaybackState(playbackState) }
    }

    private fun requestAudioFocus() {
        val am = audioManager ?: return
        if (focusRequest == null) {
            focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build(),
                )
                .setOnAudioFocusChangeListener { change ->
                    if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                        AngularLynxBridge.onMain { pausePlaybackInternal() }
                    }
                }
                .build()
        }
        focusRequest?.let { runCatching { am.requestAudioFocus(it) } }
    }

    private fun abandonAudioFocus() {
        val am = audioManager ?: return
        focusRequest?.let { runCatching { am.abandonAudioFocusRequest(it) } }
    }

    private fun snapshotMap(): Map<String, Any?> {
        val posMs = if (prepared) runCatching { mediaPlayer?.currentPosition ?: 0 }.getOrDefault(0) else 0
        return mapOf(
            "state" to currentState,
            "url" to currentUrl,
            "position" to (posMs / 1000.0),
            "currentTime" to (posMs / 1000.0),
            "duration" to (durationMs / 1000.0),
            "rate" to currentRate.toDouble(),
            "volume" to currentVolume.toDouble(),
        )
    }

    private fun emitState(type: String) {
        if (destroyed.get()) return
        val payload = LinkedHashMap(snapshotMap())
        payload["type"] = type
        AngularLynxBridge.emitEvent(mLynxContext, EVENT, payload)
    }

    companion object {
        const val NAME = "AngularLynxAudioPlayer"
        const val EVENT = "angularLynxAudioPlayer"
    }
}

/**
 * Android 音频录制模块 (`NativeModules.AngularLynxAudioRecorder`)。
 * 输出 AAC `.m4a` 文件，支持暂停/恢复与实时分贝计量（meteringDb）。
 */
class AngularLynxAudioRecorderModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }
    private val mainHandler = Handler(Looper.getMainLooper())

    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var startElapsedMs: Long = 0L
    private var accumulatedMs: Long = 0L
    @Volatile private var currentState: String = "idle"

    private val meteringTicker = object : Runnable {
        override fun run() {
            if (destroyed.get() || currentState != "recording") return
            val amp = runCatching { recorder?.maxAmplitude ?: 0 }.getOrDefault(0)
            val db = if (amp > 0) 20.0 * log10(amp / 32767.0) else -160.0
            val durationSec = currentDurationMs() / 1000.0
            AngularLynxBridge.emitEvent(
                mLynxContext,
                EVENT,
                mapOf(
                    "type" to "metering",
                    "state" to currentState,
                    "duration" to durationSec,
                    "meteringDb" to db,
                ),
            )
            mainHandler.postDelayed(this, 120L)
        }
    }

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun permission(callback: Callback) {
        val granted = AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.RECORD_AUDIO)
        val state = if (granted) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to state,
                "status" to state,
                "granted" to granted,
            ),
        )
    }

    @LynxMethod
    fun requestPermission(callback: Callback) {
        if (AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.RECORD_AUDIO)) {
            permission(callback)
            return
        }
        AngularLynxActivityBridge.requestPermissions(
            mLynxContext,
            arrayOf(Manifest.permission.RECORD_AUDIO),
        ) {
            permission(callback)
        }
    }

    @LynxMethod
    fun start(options: ReadableMap?, callback: Callback) {
        val appContext = mLynxContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.RECORD_AUDIO)) {
            AngularLynxBridge.respondError(callback, "denied", "RECORD_AUDIO permission is required")
            return
        }
        val sampleRate = options.optInt("sampleRate", 44_100).coerceIn(8_000, 48_000)
        val bitRate = options.optInt("bitRate", 128_000).coerceIn(16_000, 320_000)
        val channels = options.optInt("channels", 1).coerceIn(1, 2)

        AngularLynxBridge.onMain {
            releaseRecorder()
            val dir = File(appContext.cacheDir, "angularlynx-recordings").apply { mkdirs() }
            val file = File(dir, "rec_${UUID.randomUUID()}.m4a")
            val mediaRecorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(appContext)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            runCatching {
                mediaRecorder.setAudioSource(MediaRecorder.AudioSource.MIC)
                mediaRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                mediaRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                mediaRecorder.setAudioSamplingRate(sampleRate)
                mediaRecorder.setAudioEncodingBitRate(bitRate)
                mediaRecorder.setAudioChannels(channels)
                mediaRecorder.setOutputFile(file.absolutePath)
                mediaRecorder.prepare()
                mediaRecorder.start()

                recorder = mediaRecorder
                outputFile = file
                accumulatedMs = 0L
                startElapsedMs = SystemClock.elapsedRealtime()
                currentState = "recording"
                mainHandler.postDelayed(meteringTicker, 120L)

                AngularLynxBridge.respond(
                    callback,
                    mapOf(
                        "state" to "recording",
                        "path" to file.absolutePath,
                        "uri" to Uri.fromFile(file).toString(),
                    ),
                )
            }.onFailure { throwable ->
                runCatching { mediaRecorder.release() }
                runCatching { file.delete() }
                currentState = "idle"
                AngularLynxBridge.respondError(callback, "record_failed", throwable.message ?: "Failed to start audio recording")
            }
        }
    }

    @LynxMethod
    fun pause(callback: Callback) {
        AngularLynxBridge.onMain {
            val r = recorder
            if (r == null || currentState != "recording") {
                AngularLynxBridge.respondError(callback, "invalid_state", "Recorder is not currently recording")
                return@onMain
            }
            runCatching {
                r.pause()
                accumulatedMs += SystemClock.elapsedRealtime() - startElapsedMs
                currentState = "paused"
                mainHandler.removeCallbacks(meteringTicker)
                AngularLynxBridge.respond(callback, mapOf("state" to "paused", "duration" to (accumulatedMs / 1000.0)))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "pause_failed", throwable.message)
            }
        }
    }

    @LynxMethod
    fun resume(callback: Callback) {
        AngularLynxBridge.onMain {
            val r = recorder
            if (r == null || currentState != "paused") {
                AngularLynxBridge.respondError(callback, "invalid_state", "Recorder is not paused")
                return@onMain
            }
            runCatching {
                r.resume()
                startElapsedMs = SystemClock.elapsedRealtime()
                currentState = "recording"
                mainHandler.postDelayed(meteringTicker, 120L)
                AngularLynxBridge.respond(callback, mapOf("state" to "recording"))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "resume_failed", throwable.message)
            }
        }
    }

    @LynxMethod
    fun stop(callback: Callback) {
        AngularLynxBridge.onMain {
            val r = recorder
            val file = outputFile
            if (r == null || file == null) {
                AngularLynxBridge.respondError(callback, "invalid_state", "No active recording to stop")
                return@onMain
            }
            val durationSec = currentDurationMs() / 1000.0
            mainHandler.removeCallbacks(meteringTicker)
            val stopResult = runCatching { r.stop() }
            runCatching { r.release() }
            recorder = null
            outputFile = null
            currentState = "idle"
            if (stopResult.isFailure) {
                runCatching { file.delete() }
                AngularLynxBridge.respondError(callback, "stop_failed", stopResult.exceptionOrNull()?.message)
                return@onMain
            }
            AngularLynxBridge.respond(
                callback,
                mapOf(
                    "path" to file.absolutePath,
                    "uri" to Uri.fromFile(file).toString(),
                    "duration" to durationSec,
                    "durationMs" to (durationSec * 1000.0),
                    "size" to file.length().toDouble(),
                    "mimeType" to "audio/mp4",
                ),
            )
        }
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        AngularLynxBridge.onMain { releaseRecorder() }
    }

    private fun releaseRecorder() {
        mainHandler.removeCallbacks(meteringTicker)
        recorder?.let { r ->
            runCatching { r.stop() }
            runCatching { r.release() }
        }
        recorder = null
        outputFile = null
        currentState = "idle"
    }

    private fun currentDurationMs(): Long = when (currentState) {
        "recording" -> accumulatedMs + (SystemClock.elapsedRealtime() - startElapsedMs).coerceAtLeast(0L)
        "paused" -> accumulatedMs
        else -> 0L
    }

    companion object {
        const val NAME = "AngularLynxAudioRecorder"
        const val EVENT = "angularLynxAudioRecorder"
    }
}
