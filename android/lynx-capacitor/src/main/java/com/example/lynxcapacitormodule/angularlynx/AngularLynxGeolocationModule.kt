package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Looper
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Android 地理定位与围栏监听模块 (`NativeModules.AngularLynxGeolocation`)。
 * 基于系统 LocationManager，支持单次定位、持续位置监听与圆形区域围栏进入/离开事件。
 */
class AngularLynxGeolocationModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private data class RegionWatch(
        val id: Int,
        val identifier: String,
        val latitude: Double,
        val longitude: Double,
        val radiusMeters: Double,
        var inside: Boolean? = null,
        val listener: LocationListener,
    )

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }
    private val nextWatchId = AtomicInteger(1)
    private val positionWatches = ConcurrentHashMap<Int, LocationListener>()
    private val regionWatches = ConcurrentHashMap<Int, RegionWatch>()

    private val locationManager: LocationManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun permission(callback: Callback) {
        val appContext = mLynxContext.applicationContext
        val fine = AngularLynxBridge.hasPermission(appContext, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = AngularLynxBridge.hasPermission(appContext, Manifest.permission.ACCESS_COARSE_LOCATION)
        val state = if (fine || coarse) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to state,
                "status" to state,
                "granted" to (fine || coarse),
                "precise" to fine,
                "coarse" to coarse,
            ),
        )
    }

    @LynxMethod
    fun getState(callback: Callback) = permission(callback)

    @LynxMethod
    fun requestPermission(callback: Callback) {
        val perms = arrayOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        if (hasLocationPermission()) {
            permission(callback)
            return
        }
        AngularLynxActivityBridge.requestPermissions(mLynxContext, perms) {
            permission(callback)
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun getCurrentPosition(options: ReadableMap?, callback: Callback) {
        if (!hasLocationPermission()) {
            AngularLynxBridge.respondError(callback, "denied", "Location permission is not granted")
            return
        }
        val lm = locationManager
        if (lm == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "LocationManager is unavailable")
            return
        }
        val highAccuracy = options.optBoolean("enableHighAccuracy", true)
        val provider = selectProvider(lm, highAccuracy)
        if (provider == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "No enabled location provider available")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val signal = CancellationSignal()
            runCatching {
                lm.getCurrentLocation(provider, signal, mLynxContext.applicationContext.mainExecutor) { location ->
                    if (location != null) {
                        AngularLynxBridge.respond(callback, locationMap(location))
                    } else {
                        val fallback = bestLastKnownLocation(lm)
                        if (fallback != null) {
                            AngularLynxBridge.respond(callback, locationMap(fallback))
                        } else {
                            AngularLynxBridge.respondError(callback, "unavailable", "Unable to determine current location")
                        }
                    }
                }
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "location_error", throwable.message)
            }
        } else {
            val completed = AtomicBoolean(false)
            val listener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    if (completed.compareAndSet(false, true)) {
                        AngularLynxBridge.respond(callback, locationMap(location))
                    }
                }
                @Deprecated("Deprecated in API 29")
                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
                override fun onProviderEnabled(provider: String) = Unit
                override fun onProviderDisabled(provider: String) = Unit
            }
            AngularLynxBridge.onMain {
                runCatching {
                    @Suppress("DEPRECATION")
                    lm.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                }.onFailure { throwable ->
                    if (completed.compareAndSet(false, true)) {
                        val fallback = bestLastKnownLocation(lm)
                        if (fallback != null) {
                            AngularLynxBridge.respond(callback, locationMap(fallback))
                        } else {
                            AngularLynxBridge.respondError(callback, "location_error", throwable.message)
                        }
                    }
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun watchPosition(options: ReadableMap?, callback: Callback) {
        if (!hasLocationPermission()) {
            AngularLynxBridge.respondError(callback, "denied", "Location permission is not granted")
            return
        }
        val lm = locationManager
            ?: return AngularLynxBridge.respondError(callback, "unavailable", "LocationManager is unavailable")
        val highAccuracy = options.optBoolean("enableHighAccuracy", true)
        val minTimeMs = options.optLong("intervalMs", 2_000L).coerceAtLeast(500L)
        val minDistanceM = options.optDouble("distanceFilter", 0.0).toFloat().coerceAtLeast(0f)
        val provider = selectProvider(lm, highAccuracy)
            ?: return AngularLynxBridge.respondError(callback, "unavailable", "No enabled location provider available")

        val watchId = nextWatchId.getAndIncrement()
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (destroyed.get()) return
                val payload = LinkedHashMap(locationMap(location))
                payload["type"] = "position"
                payload["watchId"] = watchId
                AngularLynxBridge.emitEvent(mLynxContext, EVENT, payload)
            }
            @Deprecated("Deprecated in API 29")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit
        }

        AngularLynxBridge.onMain {
            runCatching {
                lm.requestLocationUpdates(provider, minTimeMs, minDistanceM, listener, Looper.getMainLooper())
                positionWatches[watchId] = listener
                AngularLynxBridge.respond(callback, mapOf("watchId" to watchId))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "location_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun clearWatch(watchId: Int, callback: Callback) {
        val listener = positionWatches.remove(watchId)
        if (listener != null) {
            AngularLynxBridge.onMain { runCatching { locationManager?.removeUpdates(listener) } }
        }
        AngularLynxBridge.respond(callback, mapOf("watchId" to watchId, "cleared" to (listener != null)))
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun watchRegion(options: ReadableMap?, callback: Callback) {
        if (!hasLocationPermission()) {
            AngularLynxBridge.respondError(callback, "denied", "Location permission is not granted")
            return
        }
        val lm = locationManager
            ?: return AngularLynxBridge.respondError(callback, "unavailable", "LocationManager is unavailable")
        val lat = options.optDouble("latitude", Double.NaN)
        val lng = options.optDouble("longitude", Double.NaN)
        val radius = options.optDouble("radius", 100.0).coerceAtLeast(10.0)
        if (!lat.isFinite() || !lng.isFinite()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "latitude and longitude are required")
            return
        }
        val identifier = options.optString("identifier", options.optString("id")).ifBlank { "region-${nextWatchId.get()}" }
        val provider = selectProvider(lm, highAccuracy = true)
            ?: return AngularLynxBridge.respondError(callback, "unavailable", "No enabled location provider available")

        val watchId = nextWatchId.getAndIncrement()
        lateinit var watch: RegionWatch
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (destroyed.get()) return
                val results = FloatArray(1)
                Location.distanceBetween(location.latitude, location.longitude, lat, lng, results)
                val nowInside = results[0] <= radius
                val prevInside = watch.inside
                watch.inside = nowInside
                if (prevInside == null || prevInside != nowInside) {
                    AngularLynxBridge.emitEvent(
                        mLynxContext,
                        EVENT,
                        mapOf(
                            "type" to "region",
                            "watchId" to watchId,
                            "identifier" to identifier,
                            "state" to if (nowInside) "enter" else "exit",
                            "distance" to results[0].toDouble(),
                        ),
                    )
                }
            }
            @Deprecated("Deprecated in API 29")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit
        }
        watch = RegionWatch(watchId, identifier, lat, lng, radius, null, listener)

        AngularLynxBridge.onMain {
            runCatching {
                lm.requestLocationUpdates(provider, 3_000L, 5f, listener, Looper.getMainLooper())
                regionWatches[watchId] = watch
                AngularLynxBridge.respond(callback, mapOf("watchId" to watchId, "identifier" to identifier))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "location_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun clearRegionWatch(watchId: Int, callback: Callback) {
        val watch = regionWatches.remove(watchId)
        if (watch != null) {
            AngularLynxBridge.onMain { runCatching { locationManager?.removeUpdates(watch.listener) } }
        }
        AngularLynxBridge.respond(callback, mapOf("watchId" to watchId, "cleared" to (watch != null)))
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        val lm = locationManager
        val posListeners = positionWatches.values.toList()
        val regListeners = regionWatches.values.map { it.listener }
        positionWatches.clear()
        regionWatches.clear()
        if (lm != null && (posListeners.isNotEmpty() || regListeners.isNotEmpty())) {
            AngularLynxBridge.onMain {
                posListeners.forEach { runCatching { lm.removeUpdates(it) } }
                regListeners.forEach { runCatching { lm.removeUpdates(it) } }
            }
        }
    }

    private fun hasLocationPermission(): Boolean {
        val appContext = mLynxContext.applicationContext
        return AngularLynxBridge.hasPermission(appContext, Manifest.permission.ACCESS_FINE_LOCATION) ||
            AngularLynxBridge.hasPermission(appContext, Manifest.permission.ACCESS_COARSE_LOCATION)
    }

    private fun selectProvider(lm: LocationManager, highAccuracy: Boolean): String? {
        val candidates = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
            if (highAccuracy) {
                add(LocationManager.GPS_PROVIDER)
                add(LocationManager.NETWORK_PROVIDER)
            } else {
                add(LocationManager.NETWORK_PROVIDER)
                add(LocationManager.GPS_PROVIDER)
            }
            add(LocationManager.PASSIVE_PROVIDER)
        }
        return candidates.firstOrNull { provider -> runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false) }
    }

    @SuppressLint("MissingPermission")
    private fun bestLastKnownLocation(lm: LocationManager): Location? {
        val providers = runCatching { lm.getProviders(true) }.getOrDefault(emptyList())
        return providers.mapNotNull { p -> runCatching { lm.getLastKnownLocation(p) }.getOrNull() }
            .maxByOrNull { it.time }
    }

    private fun locationMap(location: Location): Map<String, Any?> = mapOf(
        "latitude" to location.latitude,
        "longitude" to location.longitude,
        "accuracy" to location.accuracy.toDouble(),
        "altitude" to location.altitude,
        "speed" to location.speed.toDouble(),
        "heading" to location.bearing.toDouble(),
        "timestamp" to location.time.toDouble(),
    )

    companion object {
        const val NAME = "AngularLynxGeolocation"
        const val EVENT = "angularLynxGeolocation"
    }
}
