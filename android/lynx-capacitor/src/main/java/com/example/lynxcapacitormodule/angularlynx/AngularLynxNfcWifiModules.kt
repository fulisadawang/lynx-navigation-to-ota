package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.app.Activity
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.os.Build
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.lang.ref.WeakReference
import java.nio.charset.StandardCharsets
import java.util.ArrayDeque
import java.util.Base64
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Android NFC 读卡模式模块 (`NativeModules.AngularLynxNfc`)。
 * 通过 NfcAdapter.enableReaderMode 读取 NDEF 标签，并在页面销毁时释放读卡会话。
 */
class AngularLynxNfcModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val lock = Any()
    private val destroyed = AtomicBoolean(false)
    private val queuedTags = ArrayDeque<Map<String, Any?>>()
    private var waitingCallback: Callback? = null
    private var readerActivity: WeakReference<Activity>? = null
    private val cleanupAction: () -> Unit = { teardown() }

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun state(callback: Callback) {
        val adapter = NfcAdapter.getDefaultAdapter(mLynxContext.applicationContext)
        val stateStr = when {
            adapter == null -> "unsupported"
            adapter.isEnabled -> "enabled"
            else -> "disabled"
        }
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to stateStr,
                "available" to (adapter != null),
                "enabled" to (adapter?.isEnabled == true),
            ),
        )
    }

    @LynxMethod
    fun start(options: ReadableMap?, callback: Callback) {
        val adapter = NfcAdapter.getDefaultAdapter(mLynxContext.applicationContext)
        if (adapter == null) {
            AngularLynxBridge.respondError(callback, "unsupported", "NFC hardware is not available on this device")
            return
        }
        if (!adapter.isEnabled) {
            AngularLynxBridge.respondError(callback, "disabled", "NFC is disabled in system settings")
            return
        }
        val activity = AngularLynxBridge.activeActivity(mLynxContext)
        if (activity == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "No active Activity available for NFC reader mode")
            return
        }
        val flags = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or
            NfcAdapter.FLAG_READER_NFC_V or
            NfcAdapter.FLAG_READER_NFC_BARCODE
        AngularLynxBridge.onMain {
            runCatching {
                adapter.enableReaderMode(activity, { tag -> onTagDiscovered(tag) }, flags, null)
                synchronized(lock) { readerActivity = WeakReference(activity) }
                AngularLynxBridge.respond(callback, mapOf("started" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "nfc_error", throwable.message ?: "Failed to start NFC reader mode")
            }
        }
    }

    @LynxMethod
    fun next(callback: Callback) {
        val immediate: Map<String, Any?>?
        synchronized(lock) {
            if (queuedTags.isNotEmpty()) {
                immediate = queuedTags.removeFirst()
            } else {
                immediate = null
                waitingCallback?.let { old ->
                    AngularLynxBridge.respondError(old, "canceled", "Superseded by another NFC next() call")
                }
                waitingCallback = callback
            }
        }
        if (immediate != null) {
            AngularLynxBridge.respond(callback, immediate)
        }
    }

    @LynxMethod
    fun stop(options: ReadableMap?, callback: Callback) {
        stopReader()
        AngularLynxBridge.respond(callback, mapOf("stopped" to true))
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        stopReader()
    }

    private fun stopReader() {
        val activity: Activity?
        val pending: Callback?
        synchronized(lock) {
            activity = readerActivity?.get()
            readerActivity = null
            pending = waitingCallback
            waitingCallback = null
            queuedTags.clear()
        }
        if (activity != null && !activity.isDestroyed) {
            AngularLynxBridge.onMain {
                runCatching { NfcAdapter.getDefaultAdapter(activity)?.disableReaderMode(activity) }
            }
        }
        pending?.let { AngularLynxBridge.respondError(it, "canceled", "NFC session stopped") }
    }

    private fun onTagDiscovered(tag: Tag) {
        if (destroyed.get()) return
        val payload = parseTag(tag)
        val callback = synchronized(lock) {
            val waiting = waitingCallback
            waitingCallback = null
            if (waiting == null) queuedTags.addLast(payload)
            waiting
        }
        if (callback != null) {
            AngularLynxBridge.respond(callback, payload)
        }
    }

    private fun parseTag(tag: Tag): Map<String, Any?> {
        val idHex = tag.id?.joinToString("") { "%02X".format(it) }.orEmpty()
        val records = mutableListOf<Map<String, Any?>>()
        val ndef = Ndef.get(tag)
        if (ndef != null) {
            runCatching {
                ndef.connect()
                val msg = ndef.ndefMessage ?: ndef.cachedNdefMessage
                msg?.records?.forEach { record ->
                    records.add(
                        mapOf(
                            "tnf" to record.tnf.toInt(),
                            "type" to Base64.getEncoder().encodeToString(record.type ?: ByteArray(0)),
                            "id" to Base64.getEncoder().encodeToString(record.id ?: ByteArray(0)),
                            "payload" to Base64.getEncoder().encodeToString(record.payload ?: ByteArray(0)),
                            "text" to decodeRecordText(record),
                        ),
                    )
                }
            }
            runCatching { ndef.close() }
        }
        return mapOf(
            "id" to idHex,
            "techList" to tag.techList.orEmpty().toList(),
            "records" to records,
        )
    }

    private fun decodeRecordText(record: NdefRecord): String {
        val payload = record.payload ?: return ""
        if (record.tnf == NdefRecord.TNF_WELL_KNOWN && record.type.contentEquals(NdefRecord.RTD_TEXT) && payload.isNotEmpty()) {
            val status = payload[0].toInt()
            val langLen = status and 0x3F
            if (payload.size > 1 + langLen) {
                val charset = if ((status and 0x80) == 0) StandardCharsets.UTF_8 else StandardCharsets.UTF_16
                return String(payload, 1 + langLen, payload.size - 1 - langLen, charset)
            }
        }
        return runCatching { record.toUri()?.toString() }.getOrNull() ?: ""
    }

    companion object {
        const val NAME = "AngularLynxNfc"
    }
}

/**
 * Android Wi-Fi 网络信息与 Android 10+ 临时加入能力模块 (`NativeModules.AngularLynxWifi`)。
 */
class AngularLynxWifiModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }
    @Volatile private var activeCallback: ConnectivityManager.NetworkCallback? = null

    private val connectivityManager: ConnectivityManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun currentNetwork(callback: Callback) {
        val appContext = mLynxContext.applicationContext
        val cm = connectivityManager
        val activeNetwork = cm?.activeNetwork
        val capabilities = activeNetwork?.let { cm.getNetworkCapabilities(it) }
        val isWifi = capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true

        var wifiInfo: WifiInfo? = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            wifiInfo = capabilities?.transportInfo as? WifiInfo
        }
        if (wifiInfo == null && AngularLynxBridge.hasPermission(appContext, Manifest.permission.ACCESS_WIFI_STATE)) {
            val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            @Suppress("DEPRECATION")
            wifiInfo = runCatching { wm?.connectionInfo }.getOrNull()
        }

        val rawSsid = wifiInfo?.ssid?.removeSurrounding("\"")
        val ssid = if (rawSsid.isNullOrBlank() || rawSsid == "<unknown ssid>") null else rawSsid
        val bssid = wifiInfo?.bssid?.takeUnless { it == "02:00:00:00:00:00" }
        val payload = LinkedHashMap<String, Any?>()
        payload["connected"] = isWifi
        if (ssid != null) payload["ssid"] = ssid
        if (bssid != null) payload["bssid"] = bssid
        if (wifiInfo != null) {
            payload["frequency"] = wifiInfo.frequency
            payload["rssi"] = wifiInfo.rssi
        }
        AngularLynxBridge.respond(callback, payload)
    }

    @LynxMethod
    fun join(options: ReadableMap?, callback: Callback) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            AngularLynxBridge.respondError(callback, "unsupported", "WifiNetworkSpecifier requires Android 10 (API 29) or higher")
            return
        }
        val ssid = options.optString("ssid").trim()
        if (ssid.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "ssid is required")
            return
        }
        val passphrase = options.optString("password", options.optString("passphrase"))
        val hidden = options.optBoolean("hidden", false)
        val cm = connectivityManager
        if (cm == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "ConnectivityManager is unavailable")
            return
        }

        releaseActiveNetwork()
        val specifierBuilder = WifiNetworkSpecifier.Builder()
            .setSsid(ssid)
            .setIsHiddenSsid(hidden)
        if (passphrase.isNotEmpty()) {
            specifierBuilder.setWpa2Passphrase(passphrase)
        }
        val request = NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .setNetworkSpecifier(specifierBuilder.build())
            .build()

        val completed = AtomicBoolean(false)
        val networkCallback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runCatching { cm.bindProcessToNetwork(network) }
                if (completed.compareAndSet(false, true)) {
                    AngularLynxBridge.respond(callback, mapOf("connected" to true, "ssid" to ssid))
                }
            }

            override fun onUnavailable() {
                releaseActiveNetwork()
                if (completed.compareAndSet(false, true)) {
                    AngularLynxBridge.respondError(callback, "unavailable", "Unable to join Wi-Fi network $ssid")
                }
            }

            override fun onLost(network: Network) {
                runCatching { cm.bindProcessToNetwork(null) }
            }
        }
        activeCallback = networkCallback
        runCatching {
            cm.requestNetwork(request, networkCallback)
        }.onFailure { throwable ->
            releaseActiveNetwork()
            if (completed.compareAndSet(false, true)) {
                AngularLynxBridge.respondError(callback, "wifi_error", throwable.message ?: "Failed to request Wi-Fi network")
            }
        }
    }

    @LynxMethod
    fun leave(ssid: String?, callback: Callback) {
        releaseActiveNetwork()
        AngularLynxBridge.respond(callback, mapOf("left" to true))
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        releaseActiveNetwork()
    }

    private fun releaseActiveNetwork() {
        val cm = connectivityManager
        val cb = activeCallback
        activeCallback = null
        if (cm != null) {
            runCatching { cm.bindProcessToNetwork(null) }
            if (cb != null) {
                runCatching { cm.unregisterNetworkCallback(cb) }
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxWifi"
    }
}
