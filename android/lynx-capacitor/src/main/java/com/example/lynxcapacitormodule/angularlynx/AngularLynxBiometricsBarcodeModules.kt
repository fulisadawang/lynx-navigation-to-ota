package com.example.lynxcapacitormodule.angularlynx

import android.content.Context
import com.example.lynxcapacitormodule.NativeBarcodeCapabilities
import com.example.lynxcapacitormodule.NativeBiometricsCapabilities
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import org.json.JSONObject

/**
 * AngularLynx 生物识别模块 (`NativeModules.AngularLynxBiometrics`)。
 * 直接复用 NativeBiometricsCapabilities，与 LynxCapacitorModule.Biometrics 保持同一套硬件判断与认证实现。
 */
class AngularLynxBiometricsModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun availability(callback: Callback) {
        val snapshot = NativeBiometricsCapabilities.checkAvailability(mContext.applicationContext)
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "available" to snapshot.isAvailable,
                "enrolled" to snapshot.enrolled,
                "strongAvailable" to snapshot.strongAvailable,
                "type" to snapshot.biometryType,
                "biometryType" to snapshot.biometryType,
                "types" to snapshot.types,
                "deviceCredential" to snapshot.deviceCredentialAvailable,
                "reason" to snapshot.reason,
            ),
        )
    }

    @LynxMethod
    fun authenticate(options: ReadableMap?, callback: Callback) {
        val activity = AngularLynxBridge.activeActivity(mContext)
        if (activity == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "No active Activity available for biometric authentication")
            return
        }
        val jsonOptions = JSONObject().apply {
            val map = AngularLynxBridge.toKotlinMap(options)
            map.forEach { (k, v) -> if (v != null) put(k, v) }
        }
        NativeBiometricsCapabilities.authenticate(activity, jsonOptions) { result ->
            val err = result.optJSONObject("error")
            if (err != null) {
                val mappedCode = when (err.optString("code")) {
                    "CANCELLED" -> "canceled"
                    "NOT_ENROLLED" -> "not_enrolled"
                    "LOCKOUT" -> "lockout"
                    "BUSY" -> "busy"
                    "UNAVAILABLE" -> "unavailable"
                    else -> "failed"
                }
                AngularLynxBridge.respondError(callback, mappedCode, err.optString("message"))
            } else {
                AngularLynxBridge.respond(
                    callback,
                    mapOf(
                        "authenticated" to result.optBoolean("authenticated", true),
                        "authenticationType" to result.optString("authenticationType", "biometric"),
                    ),
                )
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxBiometrics"
    }
}

/**
 * AngularLynx 条码扫描模块 (`NativeModules.AngularLynxBarcodeScanner`)。
 * 直接复用本工程已有 CameraX + MLKit 的 BarcodeScanActivity 与 NativeBarcodeCapabilities。
 */
class AngularLynxBarcodeScannerModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun scan(options: ReadableMap?, callback: Callback) {
        val activity = AngularLynxBridge.activeActivity(mContext)
        if (activity == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "No active Activity available for barcode scanning")
            return
        }
        val jsonOptions = JSONObject().apply {
            val instructions = options.optString("prompt", options.optString("scanInstructions"))
            if (instructions.isNotBlank()) put("scanInstructions", instructions)
            val direction = options.optString("cameraDirection")
            if (direction.isNotBlank()) put("cameraDirection", direction)
            val hint = options.optInt("hint", -1)
            if (hint in 0..17) put("hint", hint)
        }
        NativeBarcodeCapabilities.dispatch(activity, "scanBarcode", jsonOptions) { result ->
            val err = result.optJSONObject("error")
            if (err != null) {
                val mappedCode = when (err.optString("code")) {
                    "CANCELLED" -> "canceled"
                    "PERMISSION_DENIED" -> "denied"
                    "CAMERA_UNAVAILABLE", "UNAVAILABLE" -> "unavailable"
                    "BUSY" -> "busy"
                    else -> "failed"
                }
                AngularLynxBridge.respondError(callback, mappedCode, err.optString("message"))
            } else {
                val rawValue = result.optString("rawValue", result.optString("ScanResult"))
                AngularLynxBridge.respond(
                    callback,
                    mapOf(
                        "value" to rawValue,
                        "rawValue" to rawValue,
                        "format" to result.optString("formatName", "UNKNOWN"),
                        "formatCode" to result.optInt("format", -1),
                    ),
                )
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxBarcodeScanner"
    }
}
