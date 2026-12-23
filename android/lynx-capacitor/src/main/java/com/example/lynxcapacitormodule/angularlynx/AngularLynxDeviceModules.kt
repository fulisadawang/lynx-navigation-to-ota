package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.util.ArrayDeque
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject

/**
 * Android 实时网络状态模块 (`NativeModules.AngularLynxNetwork`)。
 * 基于 ConnectivityManager.NetworkCallback 推送 `angularLynxNetwork` 全局事件。
 */
class AngularLynxNetworkModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        initNetworkWatch()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        initNetworkWatch()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }

    private val connectivityManager: ConnectivityManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

    @Volatile private var lastSnapshot: Map<String, Any?> = emptyMap()
    @Volatile private var callbackRegistered = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            emitIfChanged()
        }

        override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
            emitIfChanged(networkCapabilities)
        }

        override fun onLost(network: Network) {
            emitIfChanged()
        }
    }

    private fun initNetworkWatch() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
        lastSnapshot = readStatus(null)
        val cm = connectivityManager ?: return
        runCatching {
            cm.registerDefaultNetworkCallback(networkCallback)
            callbackRegistered = true
        }
    }

    @LynxMethod
    fun status(callback: Callback) {
        val current = readStatus(null)
        lastSnapshot = current
        AngularLynxBridge.respond(callback, current)
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        if (callbackRegistered) {
            callbackRegistered = false
            runCatching { connectivityManager?.unregisterNetworkCallback(networkCallback) }
        }
    }

    private fun emitIfChanged(explicitCaps: NetworkCapabilities? = null) {
        if (destroyed.get()) return
        val next = readStatus(explicitCaps)
        if (next != lastSnapshot) {
            lastSnapshot = next
            AngularLynxBridge.emitEvent(mLynxContext, EVENT, next)
        }
    }

    private fun readStatus(explicitCaps: NetworkCapabilities?): Map<String, Any?> {
        val cm = connectivityManager
        val caps = explicitCaps ?: cm?.activeNetwork?.let { runCatching { cm.getNetworkCapabilities(it) }.getOrNull() }
        val hasInternet = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val validated = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        val connected = caps != null && hasInternet
        val type = when {
            caps == null -> "none"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else -> "other"
        }
        val metered = cm?.isActiveNetworkMetered ?: false
        return mapOf(
            "connected" to connected,
            "online" to (connected && validated),
            "type" to type,
            "metered" to metered,
        )
    }

    companion object {
        const val NAME = "AngularLynxNetwork"
        const val EVENT = "angularLynxNetwork"
    }
}

/**
 * Android 触觉反馈模块 (`NativeModules.AngularLynxHaptics`)。
 */
class AngularLynxHapticsModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun impact(style: String, callback: Callback) {
        val normalized = style.trim().lowercase(Locale.US)
        val (durationMs, amplitude, feedbackConstant) = when (normalized) {
            "light", "soft" -> Triple(18L, 80, HapticFeedbackConstants.CLOCK_TICK)
            "heavy", "rigid" -> Triple(45L, 255, HapticFeedbackConstants.LONG_PRESS)
            else -> Triple(28L, 160, HapticFeedbackConstants.CONTEXT_CLICK)
        }
        triggerHaptic(durationMs, amplitude, feedbackConstant)
        AngularLynxBridge.respond(callback, mapOf("performed" to true, "style" to normalized))
    }

    @LynxMethod
    fun notification(type: String, callback: Callback) {
        val normalized = type.trim().lowercase(Locale.US)
        val timings = when (normalized) {
            "warning" -> longArrayOf(0L, 30L, 60L, 30L)
            "error" -> longArrayOf(0L, 35L, 45L, 35L, 45L, 50L)
            else -> longArrayOf(0L, 20L, 45L, 35L)
        }
        val amplitudes = when (normalized) {
            "warning" -> intArrayOf(0, 180, 0, 140)
            "error" -> intArrayOf(0, 220, 0, 220, 0, 255)
            else -> intArrayOf(0, 140, 0, 220)
        }
        val vibrated = vibrateWaveform(timings, amplitudes)
        if (!vibrated) {
            val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                if (normalized == "error") HapticFeedbackConstants.REJECT else HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.LONG_PRESS
            }
            performViewFeedback(constant)
        }
        AngularLynxBridge.respond(callback, mapOf("performed" to true, "type" to normalized))
    }

    @LynxMethod
    fun selection(callback: Callback) {
        triggerHaptic(12L, 64, HapticFeedbackConstants.KEYBOARD_TAP)
        AngularLynxBridge.respond(callback, mapOf("performed" to true))
    }

    private fun triggerHaptic(durationMs: Long, amplitude: Int, fallbackConstant: Int) {
        val vibrator = resolveVibrator()
        if (vibrator != null && vibrator.hasVibrator()) {
            val effect = if (vibrator.hasAmplitudeControl()) {
                VibrationEffect.createOneShot(durationMs, amplitude.coerceIn(1, 255))
            } else {
                VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE)
            }
            runCatching { vibrator.vibrate(effect) }.onSuccess { return }
        }
        performViewFeedback(fallbackConstant)
    }

    private fun vibrateWaveform(timings: LongArray, amplitudes: IntArray): Boolean {
        val vibrator = resolveVibrator() ?: return false
        if (!vibrator.hasVibrator()) return false
        val effect = if (vibrator.hasAmplitudeControl()) {
            VibrationEffect.createWaveform(timings, amplitudes, -1)
        } else {
            VibrationEffect.createWaveform(timings, -1)
        }
        return runCatching { vibrator.vibrate(effect) }.isSuccess
    }

    private fun performViewFeedback(constant: Int) {
        AngularLynxBridge.onMain {
            val view = AngularLynxBridge.activeActivity(mContext)?.window?.decorView
            runCatching { view?.performHapticFeedback(constant) }
        }
    }

    private fun resolveVibrator(): Vibrator? {
        val appContext = mContext.applicationContext
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    companion object {
        const val NAME = "AngularLynxHaptics"
    }
}

/**
 * Android 剪贴板模块 (`NativeModules.AngularLynxClipboard`)。
 */
class AngularLynxClipboardModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    private val clipboard: ClipboardManager?
        get() = mContext.applicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager

    @LynxMethod
    fun getText(callback: Callback) {
        AngularLynxBridge.onMain {
            val clip = runCatching { clipboard?.primaryClip }.getOrNull()
            val text = if (clip != null && clip.itemCount > 0) {
                runCatching { clip.getItemAt(0).coerceToText(mContext.applicationContext)?.toString() }.getOrNull().orEmpty()
            } else {
                ""
            }
            AngularLynxBridge.respond(callback, mapOf("text" to text, "value" to text))
        }
    }

    @LynxMethod
    fun setText(text: String, callback: Callback) {
        AngularLynxBridge.onMain {
            runCatching {
                clipboard?.setPrimaryClip(ClipData.newPlainText("angularlynx", text))
            }.onSuccess {
                AngularLynxBridge.respond(callback, mapOf("written" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "clipboard_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun hasText(callback: Callback) {
        AngularLynxBridge.onMain {
            val cm = clipboard
            val has = runCatching {
                cm != null && cm.hasPrimaryClip() && (cm.primaryClip?.itemCount ?: 0) > 0
            }.getOrDefault(false)
            AngularLynxBridge.respond(callback, mapOf("hasText" to has, "value" to has))
        }
    }

    /** 上游 AngularLynx 兼容别名。 */
    @LynxMethod
    fun getString(callback: Callback) = getText(callback)

    @LynxMethod
    fun setString(text: String, callback: Callback) = setText(text, callback)

    companion object {
        const val NAME = "AngularLynxClipboard"
    }
}

/**
 * Android 本地通知模块 (`NativeModules.AngularLynxNotifications`)。
 */
class AngularLynxNotificationsModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    private val prefs by lazy {
        mContext.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)
    }

    @LynxMethod
    fun permission(callback: Callback) {
        val granted = hasNotificationPermission()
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
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || hasNotificationPermission()) {
            permission(callback)
            return
        }
        AngularLynxActivityBridge.requestPermissions(
            mContext,
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
        ) {
            permission(callback)
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun schedule(options: ReadableMap?, callback: Callback) {
        if (!hasNotificationPermission()) {
            AngularLynxBridge.respondError(callback, "denied", "POST_NOTIFICATIONS permission is required")
            return
        }
        val appContext = mContext.applicationContext
        val id = options.optString("id").ifBlank { UUID.randomUUID().toString() }
        val title = options.optString("title").ifBlank { "Notification" }
        val body = options.optString("body", options.optString("message"))
        val channelId = options.optString("channelId").ifBlank { DEFAULT_CHANNEL_ID }
        ensureChannel(appContext, channelId)

        val numericId = id.hashCode()
        val notification = NotificationCompat.Builder(appContext, channelId)
            .setSmallIcon(appContext.applicationInfo.icon)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()

        runCatching {
            NotificationManagerCompat.from(appContext).notify(numericId, notification)
            savePending(id, title, body)
            AngularLynxBridge.respond(callback, mapOf("id" to id, "scheduled" to true))
        }.onFailure { throwable ->
            AngularLynxBridge.respondError(callback, "notification_error", throwable.message)
        }
    }

    @LynxMethod
    fun cancel(options: ReadableMap?, callback: Callback) {
        val id = options.optString("id")
        if (id.isBlank()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "id is required")
            return
        }
        NotificationManagerCompat.from(mContext.applicationContext).cancel(id.hashCode())
        removePending(id)
        AngularLynxBridge.respond(callback, mapOf("id" to id, "canceled" to true))
    }

    @LynxMethod
    fun cancelAll(callback: Callback) {
        NotificationManagerCompat.from(mContext.applicationContext).cancelAll()
        prefs.edit().remove(KEY_PENDING).apply()
        AngularLynxBridge.respond(callback, mapOf("canceled" to true))
    }

    @LynxMethod
    fun pending(callback: Callback) {
        val items = readPendingList()
        AngularLynxBridge.respond(callback, mapOf("notifications" to items))
    }

    @LynxMethod
    fun take(callback: Callback) {
        val tapped = synchronized(tapQueue) {
            val out = tapQueue.toList()
            tapQueue.clear()
            out
        }
        AngularLynxBridge.respond(callback, mapOf("notifications" to tapped))
    }

    private fun hasNotificationPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            AngularLynxBridge.hasPermission(mContext.applicationContext, Manifest.permission.POST_NOTIFICATIONS)

    private fun ensureChannel(context: Context, channelId: String) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (manager.getNotificationChannel(channelId) == null) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "AngularLynx Notifications", NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
    }

    private fun savePending(id: String, title: String, body: String) {
        val arr = JSONArray(prefs.getString(KEY_PENDING, "[]") ?: "[]")
        arr.put(JSONObject().put("id", id).put("title", title).put("body", body))
        prefs.edit().putString(KEY_PENDING, arr.toString()).apply()
    }

    private fun removePending(id: String) {
        val arr = JSONArray(prefs.getString(KEY_PENDING, "[]") ?: "[]")
        val kept = JSONArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") != id) kept.put(obj)
        }
        prefs.edit().putString(KEY_PENDING, kept.toString()).apply()
    }

    private fun readPendingList(): List<Map<String, Any?>> {
        val arr = JSONArray(prefs.getString(KEY_PENDING, "[]") ?: "[]")
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                add(
                    mapOf(
                        "id" to obj.optString("id"),
                        "title" to obj.optString("title"),
                        "body" to obj.optString("body"),
                    ),
                )
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxNotifications"
        private const val PREFS_FILE = "angular_lynx_notifications"
        private const val KEY_PENDING = "pending"
        private const val DEFAULT_CHANNEL_ID = "angular_lynx_default"
        private val tapQueue = ArrayDeque<Map<String, Any?>>()

        fun enqueueTap(payload: Map<String, Any?>) {
            synchronized(tapQueue) { tapQueue.addLast(payload) }
        }
    }
}

/**
 * 宿主可插拔推送 Provider SPI（支持 FCM/HMS/MiPush/JPush 等，不强绑定 Firebase Messaging）。
 */
interface AngularLynxPushProvider {
    fun register(context: Context, onResult: (token: String?, error: String?) -> Unit)
    fun unregister(context: Context, onResult: (error: String?) -> Unit)
}

/**
 * Android 远程推送模块 (`NativeModules.AngularLynxPush`)。
 */
class AngularLynxPushModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun permission(callback: Callback) {
        val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            AngularLynxBridge.hasPermission(mContext.applicationContext, Manifest.permission.POST_NOTIFICATIONS)
        val state = if (granted) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf("state" to state, "status" to state, "granted" to granted),
        )
    }

    @LynxMethod
    fun register(callback: Callback) {
        val activeProvider = provider
        if (activeProvider == null) {
            AngularLynxBridge.respondError(
                callback,
                "unavailable",
                "Push provider is not configured on this host (register via AngularLynxPushModule.setProvider)",
            )
            return
        }
        activeProvider.register(mContext.applicationContext) { token, error ->
            if (!error.isNullOrBlank() || token.isNullOrBlank()) {
                AngularLynxBridge.respondError(callback, "push_error", error ?: "Failed to obtain push token")
            } else {
                lastToken = token
                AngularLynxBridge.respond(callback, mapOf("token" to token))
            }
        }
    }

    @LynxMethod
    fun unregister(callback: Callback) {
        val activeProvider = provider
        if (activeProvider == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "Push provider is not configured on this host")
            return
        }
        activeProvider.unregister(mContext.applicationContext) { error ->
            if (!error.isNullOrBlank()) {
                AngularLynxBridge.respondError(callback, "push_error", error)
            } else {
                lastToken = null
                AngularLynxBridge.respond(callback, mapOf("unregistered" to true))
            }
        }
    }

    @LynxMethod
    fun take(callback: Callback) {
        val items = synchronized(notificationQueue) {
            val out = notificationQueue.toList()
            notificationQueue.clear()
            out
        }
        AngularLynxBridge.respond(callback, mapOf("notifications" to items))
    }

    @LynxMethod
    fun takeNotifications(callback: Callback) = take(callback)

    companion object {
        const val NAME = "AngularLynxPush"
        @Volatile private var provider: AngularLynxPushProvider? = null
        @Volatile var lastToken: String? = null
            private set
        private val notificationQueue = ArrayDeque<Map<String, Any?>>()

        fun setProvider(pushProvider: AngularLynxPushProvider?) {
            provider = pushProvider
        }

        fun enqueueNotification(payload: Map<String, Any?>) {
            synchronized(notificationQueue) { notificationQueue.addLast(payload) }
        }
    }
}
