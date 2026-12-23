package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.SystemClock
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

/**
 * Android 运动传感器模块 (`NativeModules.AngularLynxMotion`)。
 * 支持加速度计、陀螺仪、磁力计指南针航向角（compass）与摇一摇检测（shake）。
 */
class AngularLynxMotionModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }
    private val lock = Any()

    private val sensorManager: SensorManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

    private val lastGravity = FloatArray(3)
    private val lastMagnetic = FloatArray(3)
    @Volatile private var hasGravity = false
    @Volatile private var hasMagnetic = false
    @Volatile private var lastShakeElapsedMs = 0L
    @Volatile private var activeSensors = emptySet<String>()
    @Volatile private var minIntervalMs = 50L
    private val lastEmitTime = HashMap<String, Long>()

    private val sensorListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            if (destroyed.get()) return
            val nowMs = SystemClock.elapsedRealtime()
            when (event.sensor.type) {
                Sensor.TYPE_ACCELEROMETER -> {
                    System.arraycopy(event.values, 0, lastGravity, 0, 3)
                    hasGravity = true
                    if ("accelerometer" in activeSensors && shouldEmit("accelerometer", nowMs)) {
                        AngularLynxBridge.emitEvent(
                            mLynxContext,
                            EVENT,
                            mapOf(
                                "type" to "accelerometer",
                                "x" to event.values[0].toDouble(),
                                "y" to event.values[1].toDouble(),
                                "z" to event.values[2].toDouble(),
                                "timestamp" to System.currentTimeMillis().toDouble(),
                            ),
                        )
                    }
                    if ("shake" in activeSensors) {
                        val gX = event.values[0] / SensorManager.GRAVITY_EARTH
                        val gY = event.values[1] / SensorManager.GRAVITY_EARTH
                        val gZ = event.values[2] / SensorManager.GRAVITY_EARTH
                        val gForce = sqrt((gX * gX + gY * gY + gZ * gZ).toDouble())
                        if (gForce > SHAKE_G_THRESHOLD && nowMs - lastShakeElapsedMs > SHAKE_COOLDOWN_MS) {
                            lastShakeElapsedMs = nowMs
                            AngularLynxBridge.emitEvent(
                                mLynxContext,
                                EVENT,
                                mapOf(
                                    "type" to "shake",
                                    "gForce" to gForce,
                                    "timestamp" to System.currentTimeMillis().toDouble(),
                                ),
                            )
                        }
                    }
                    emitCompassIfReady(nowMs)
                }
                Sensor.TYPE_GYROSCOPE -> {
                    if ("gyroscope" in activeSensors && shouldEmit("gyroscope", nowMs)) {
                        AngularLynxBridge.emitEvent(
                            mLynxContext,
                            EVENT,
                            mapOf(
                                "type" to "gyroscope",
                                "x" to event.values[0].toDouble(),
                                "y" to event.values[1].toDouble(),
                                "z" to event.values[2].toDouble(),
                                "timestamp" to System.currentTimeMillis().toDouble(),
                            ),
                        )
                    }
                }
                Sensor.TYPE_MAGNETIC_FIELD -> {
                    System.arraycopy(event.values, 0, lastMagnetic, 0, 3)
                    hasMagnetic = true
                    if ("magnetometer" in activeSensors && shouldEmit("magnetometer", nowMs)) {
                        AngularLynxBridge.emitEvent(
                            mLynxContext,
                            EVENT,
                            mapOf(
                                "type" to "magnetometer",
                                "x" to event.values[0].toDouble(),
                                "y" to event.values[1].toDouble(),
                                "z" to event.values[2].toDouble(),
                                "timestamp" to System.currentTimeMillis().toDouble(),
                            ),
                        )
                    }
                    emitCompassIfReady(nowMs)
                }
            }
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun availability(callback: Callback) {
        val sm = sensorManager
        val hasAccel = sm?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null
        val hasGyro = sm?.getDefaultSensor(Sensor.TYPE_GYROSCOPE) != null
        val hasMag = sm?.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) != null
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "accelerometer" to hasAccel,
                "gyroscope" to hasGyro,
                "magnetometer" to hasMag,
                "compass" to (hasAccel && hasMag),
                "shake" to hasAccel,
            ),
        )
    }

    @LynxMethod
    fun start(options: ReadableMap?, callback: Callback) {
        val sm = sensorManager
        if (sm == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "SensorManager is unavailable")
            return
        }
        val requested = buildSet {
            val single = options.optString("sensor").trim().lowercase()
            if (single.isNotEmpty()) add(single)
            options.optStringList("sensors").forEach { add(it.trim().lowercase()) }
            if (isEmpty()) {
                add("accelerometer")
                add("gyroscope")
                add("magnetometer")
                add("compass")
                add("shake")
            }
        }
        val intervalMs = options.optLong("intervalMs", 50L).coerceIn(16L, 2_000L)
        val samplingPeriodUs = (intervalMs * 1_000L).toInt()

        synchronized(lock) {
            sm.unregisterListener(sensorListener)
            activeSensors = requested
            minIntervalMs = intervalMs
            lastEmitTime.clear()
            if ("accelerometer" in requested || "compass" in requested || "shake" in requested) {
                sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let {
                    sm.registerListener(sensorListener, it, samplingPeriodUs)
                }
            }
            if ("gyroscope" in requested) {
                sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE)?.let {
                    sm.registerListener(sensorListener, it, samplingPeriodUs)
                }
            }
            if ("magnetometer" in requested || "compass" in requested) {
                sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)?.let {
                    sm.registerListener(sensorListener, it, samplingPeriodUs)
                }
            }
        }
        AngularLynxBridge.respond(callback, mapOf("started" to true, "sensors" to requested.toList()))
    }

    @LynxMethod
    fun stop(options: ReadableMap?, callback: Callback) {
        synchronized(lock) {
            sensorManager?.unregisterListener(sensorListener)
            activeSensors = emptySet()
            lastEmitTime.clear()
        }
        AngularLynxBridge.respond(callback, mapOf("stopped" to true))
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        synchronized(lock) {
            sensorManager?.unregisterListener(sensorListener)
            activeSensors = emptySet()
        }
    }

    private fun shouldEmit(key: String, nowMs: Long): Boolean {
        val last = lastEmitTime[key] ?: 0L
        if (nowMs - last < minIntervalMs) return false
        lastEmitTime[key] = nowMs
        return true
    }

    private fun emitCompassIfReady(nowMs: Long) {
        if ("compass" !in activeSensors || !hasGravity || !hasMagnetic) return
        if (!shouldEmit("compass", nowMs)) return
        val r = FloatArray(9)
        val i = FloatArray(9)
        if (SensorManager.getRotationMatrix(r, i, lastGravity, lastMagnetic)) {
            val orientation = FloatArray(3)
            SensorManager.getOrientation(r, orientation)
            val degrees = ((Math.toDegrees(orientation[0].toDouble()) + 360.0) % 360.0)
            AngularLynxBridge.emitEvent(
                mLynxContext,
                EVENT,
                mapOf(
                    "type" to "compass",
                    "heading" to degrees,
                    "timestamp" to System.currentTimeMillis().toDouble(),
                ),
            )
        }
    }

    companion object {
        const val NAME = "AngularLynxMotion"
        const val EVENT = "angularLynxMotion"
        private const val SHAKE_G_THRESHOLD = 2.35
        private const val SHAKE_COOLDOWN_MS = 650L
    }
}

/**
 * Android 计步器模块 (`NativeModules.AngularLynxPedometer`)。
 * 使用硬件 Sensor.TYPE_STEP_COUNTER；历史区间查询在未接入 Health Connect 时返回结构化 unavailable。
 */
class AngularLynxPedometerModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }

    private val sensorManager: SensorManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

    private val stepCounter: Sensor?
        get() = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)

    @Volatile private var baselineSteps: Float? = null
    @Volatile private var latestTotalSteps: Float = 0f
    @Volatile private var running = false

    private val listener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            if (destroyed.get() || event.values.isEmpty()) return
            val total = event.values[0]
            if (baselineSteps == null) baselineSteps = total
            latestTotalSteps = total
            val delta = (total - (baselineSteps ?: total)).toInt().coerceAtLeast(0)
            AngularLynxBridge.emitEvent(
                mLynxContext,
                EVENT,
                mapOf(
                    "steps" to delta,
                    "totalSinceBoot" to total.toInt(),
                    "timestamp" to System.currentTimeMillis().toDouble(),
                ),
            )
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    @LynxMethod
    fun availability(callback: Callback) {
        val available = stepCounter != null
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "available" to available,
                "stepCounter" to available,
                "historyAvailable" to false,
            ),
        )
    }

    @LynxMethod
    fun permission(callback: Callback) {
        val granted = hasActivityRecognitionPermission()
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
        if (hasActivityRecognitionPermission() || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            AngularLynxBridge.respond(callback, mapOf("state" to "granted", "granted" to true))
            return
        }
        AngularLynxActivityBridge.requestPermissions(
            mLynxContext,
            arrayOf(Manifest.permission.ACTIVITY_RECOGNITION),
        ) {
            permission(callback)
        }
    }

    @LynxMethod
    fun steps(callback: Callback) {
        val delta = baselineSteps?.let { (latestTotalSteps - it).toInt().coerceAtLeast(0) } ?: 0
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "steps" to delta,
                "sinceStart" to delta,
                "totalSinceBoot" to latestTotalSteps.toInt(),
                "running" to running,
            ),
        )
    }

    @LynxMethod
    fun start(options: ReadableMap?, callback: Callback) {
        val sensor = stepCounter
        if (sensor == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "Step counter sensor is not available on this device")
            return
        }
        if (!hasActivityRecognitionPermission()) {
            AngularLynxBridge.respondError(callback, "denied", "ACTIVITY_RECOGNITION permission is required")
            return
        }
        baselineSteps = null
        running = sensorManager?.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_UI) == true
        if (running) {
            AngularLynxBridge.respond(callback, mapOf("started" to true))
        } else {
            AngularLynxBridge.respondError(callback, "unavailable", "Failed to register step counter listener")
        }
    }

    @LynxMethod
    fun stop(callback: Callback) {
        stopInternal()
        AngularLynxBridge.respond(callback, mapOf("stopped" to true))
    }

    @LynxMethod
    fun stepsBetween(start: Double, end: Double, callback: Callback) {
        AngularLynxBridge.respondError(
            callback,
            "unavailable",
            "Historical step queries require Health Connect, which is not bundled in this build",
        )
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        stopInternal()
    }

    private fun stopInternal() {
        if (running) {
            sensorManager?.unregisterListener(listener)
            running = false
        }
    }

    private fun hasActivityRecognitionPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.ACTIVITY_RECOGNITION)

    companion object {
        const val NAME = "AngularLynxPedometer"
        const val EVENT = "angularLynxSteps"
    }
}
