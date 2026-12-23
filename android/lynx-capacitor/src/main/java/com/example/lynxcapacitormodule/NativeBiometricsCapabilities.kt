package com.example.lynxcapacitormodule

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject

/**
 * Android 原生生物识别能力（BiometricManager + BiometricPrompt + KeyguardManager）。
 * 同时服务于 LynxCapacitorModule 的 Biometrics 域和 AngularLynxBiometrics 模块。
 */
object NativeBiometricsCapabilities {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val promptInFlight = AtomicBoolean(false)

    data class AvailabilitySnapshot(
        val isAvailable: Boolean,
        val strongAvailable: Boolean,
        val enrolled: Boolean,
        val biometryType: String,
        val types: List<String>,
        val deviceCredentialAvailable: Boolean,
        val statusCode: Int,
        val reason: String,
    )

    /** 在任意 Context 上同步探测生物识别硬件、录入状态与设备锁屏凭据可用性。 */
    fun checkAvailability(context: Context): AvailabilitySnapshot {
        val manager = BiometricManager.from(context)
        val strongStatus = manager.canAuthenticate(BIOMETRIC_STRONG)
        val anyStatus = manager.canAuthenticate(BIOMETRIC_STRONG or BIOMETRIC_WEAK)
        val effectiveStatus = if (strongStatus == BiometricManager.BIOMETRIC_SUCCESS) strongStatus else anyStatus
        val pm = context.packageManager

        val detectedTypes = buildList {
            if (pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)) add("fingerprint")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm.hasSystemFeature(PackageManager.FEATURE_FACE)) {
                add("face")
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm.hasSystemFeature(PackageManager.FEATURE_IRIS)) {
                add("iris")
            }
        }
        val biometryType = when {
            effectiveStatus == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "none"
            detectedTypes.isNotEmpty() -> detectedTypes.first()
            effectiveStatus == BiometricManager.BIOMETRIC_SUCCESS ||
                effectiveStatus == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "fingerprint"
            else -> "none"
        }
        val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val deviceCredential = keyguard?.isDeviceSecure == true
        val reason = statusReason(effectiveStatus)
        return AvailabilitySnapshot(
            isAvailable = effectiveStatus == BiometricManager.BIOMETRIC_SUCCESS,
            strongAvailable = strongStatus == BiometricManager.BIOMETRIC_SUCCESS,
            enrolled = effectiveStatus == BiometricManager.BIOMETRIC_SUCCESS,
            biometryType = biometryType,
            types = if (biometryType == "none") emptyList() else detectedTypes.ifEmpty { listOf(biometryType) },
            deviceCredentialAvailable = deviceCredential,
            statusCode = effectiveStatus,
            reason = reason,
        )
    }

    fun isAvailableJson(context: Context): JSONObject {
        val info = checkAvailability(context)
        return JSONObject()
            .put("isAvailable", info.isAvailable)
            .put("enrolled", info.enrolled)
            .put("strongAvailable", info.strongAvailable)
            .put("biometryType", info.biometryType)
            .put("deviceCredentialAvailable", info.deviceCredentialAvailable)
            .put("reason", info.reason)
    }

    fun getBiometryTypeJson(context: Context): JSONObject {
        val info = checkAvailability(context)
        return JSONObject()
            .put("biometryType", info.biometryType)
            .put("types", JSONArray(info.types))
            .put("isAvailable", info.isAvailable)
            .put("strongAvailable", info.strongAvailable)
            .put("deviceCredentialAvailable", info.deviceCredentialAvailable)
    }

    /** 同步/异步统一分发入口，供 LynxCapacitorRuntime.handleCall 调用。 */
    fun dispatch(
        activity: Activity,
        methodName: String,
        options: JSONObject,
        complete: (JSONObject) -> Unit,
    ): Boolean = when (methodName) {
        "isAvailable" -> {
            complete(isAvailableJson(activity))
            true
        }
        "getBiometryType" -> {
            complete(getBiometryTypeJson(activity))
            true
        }
        "authenticate" -> {
            authenticate(activity, options, complete)
            true
        }
        else -> false
    }

    /** 供 NativeCapabilityDispatcher 同步调用（仅限非交互查询方法）。 */
    fun dispatchSync(activity: Activity, methodName: String): JSONObject? = when (methodName) {
        "isAvailable" -> isAvailableJson(activity)
        "getBiometryType" -> getBiometryTypeJson(activity)
        else -> null
    }

    /**
     * 拉起 AndroidX BiometricPrompt 完成生物识别或设备凭据认证。
     * 当当前 Activity 不是 FragmentActivity 时，回退提示清晰错误码并结合 KeyguardManager 状态说明。
     */
    fun authenticate(
        activity: Activity,
        options: JSONObject,
        complete: (JSONObject) -> Unit,
    ) {
        val task = Runnable {
            authenticateOnMain(activity, options, complete)
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            task.run()
        } else {
            mainHandler.post(task)
        }
    }

    private fun authenticateOnMain(
        activity: Activity,
        options: JSONObject,
        complete: (JSONObject) -> Unit,
    ) {
        if (activity.isFinishing || activity.isDestroyed) {
            complete(error("ACTIVITY_DESTROYED", "Activity 已销毁，无法发起生物识别认证"))
            return
        }

        val allowDeviceCredential = options.optBoolean(
            "allowDeviceCredential",
            options.optBoolean("allowFallback", false),
        )
        val authenticators = when {
            !allowDeviceCredential -> BIOMETRIC_STRONG or BIOMETRIC_WEAK
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> BIOMETRIC_STRONG or DEVICE_CREDENTIAL
            else -> BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        }
        val manager = BiometricManager.from(activity)
        val status = manager.canAuthenticate(authenticators)
        if (status != BiometricManager.BIOMETRIC_SUCCESS) {
            val keyguard = activity.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            val detail = when (status) {
                BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ->
                    if (keyguard?.isDeviceSecure == true) {
                        "未录入生物识别信息（设备已设置锁屏密码，可开启 allowDeviceCredential）"
                    } else {
                        "设备未录入生物识别信息且未设置锁屏凭据"
                    }
                BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "设备不支持生物识别硬件"
                BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "生物识别硬件当前不可用"
                BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "需要系统安全更新后才能使用生物识别"
                else -> "生物识别当前不可用 (${statusReason(status)})"
            }
            val code = if (status == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) "NOT_ENROLLED" else "UNAVAILABLE"
            complete(error(code, detail))
            return
        }

        val title = options.optString("title").trim().ifEmpty {
            runCatching { activity.applicationInfo.loadLabel(activity.packageManager).toString() }
                .getOrDefault("身份验证")
        }
        val reason = options.optString("reason").trim()
            .ifEmpty { options.optString("subtitle").trim() }
            .ifEmpty { "请验证身份以继续" }
        val description = options.optString("description").trim()
        val cancelLabel = options.optString("cancelLabel").trim()
            .ifEmpty { options.optString("cancelTitle").trim() }
            .ifEmpty { options.optString("negativeButtonText").trim() }
            .ifEmpty { "取消" }

        val promptBuilder = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(reason)
            .setAllowedAuthenticators(authenticators)
        if (description.isNotEmpty()) {
            promptBuilder.setDescription(description)
        }
        if (!allowDeviceCredential) {
            promptBuilder.setNegativeButtonText(cancelLabel)
        }
        val promptInfo = runCatching { promptBuilder.build() }.getOrElse { throwable ->
            complete(error("INVALID_ARGUMENT", throwable.message ?: "生物识别提示配置无效"))
            return
        }

        if (activity !is FragmentActivity) {
            // 非 FragmentActivity 宿主页回退到透明 FragmentActivity 桥接承载 BiometricPrompt。
            com.example.lynxcapacitormodule.angularlynx.AngularLynxActivityBridge.authenticateBiometric(
                context = activity,
                title = title,
                subtitle = reason,
                description = description,
                cancelLabel = cancelLabel,
                allowDeviceCredential = allowDeviceCredential,
                authenticators = authenticators,
            ) { result ->
                complete(result)
            }
            return
        }

        if (!promptInFlight.compareAndSet(false, true)) {
            complete(error("BUSY", "已有生物识别认证正在进行中"))
            return
        }

        val finished = AtomicBoolean(false)
        val finishOnce: (JSONObject) -> Unit = { payload ->
            if (finished.compareAndSet(false, true)) {
                promptInFlight.set(false)
                complete(payload)
            }
        }

        runCatching {
            val prompt = BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        val authType = when (result.authenticationType) {
                            BiometricPrompt.AUTHENTICATION_RESULT_TYPE_BIOMETRIC -> "biometric"
                            BiometricPrompt.AUTHENTICATION_RESULT_TYPE_DEVICE_CREDENTIAL -> "deviceCredential"
                            else -> "unknown"
                        }
                        finishOnce(
                            JSONObject()
                                .put("authenticated", true)
                                .put("verified", true)
                                .put("authenticationType", authType),
                        )
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        finishOnce(mapPromptError(errorCode, errString.toString()))
                    }

                    override fun onAuthenticationFailed() {
                        // 单次识别未匹配时系统会继续保持弹窗等待重试，此处不提前结束。
                    }
                },
            )
            prompt.authenticate(promptInfo)
        }.onFailure { throwable ->
            finishOnce(error("NATIVE_ERROR", throwable.message ?: "无法弹出生物识别窗口"))
        }
    }

    internal fun mapPromptError(errorCode: Int, message: String): JSONObject {
        val code = when (errorCode) {
            BiometricPrompt.ERROR_USER_CANCELED,
            BiometricPrompt.ERROR_NEGATIVE_BUTTON,
            BiometricPrompt.ERROR_CANCELED -> "CANCELLED"
            BiometricPrompt.ERROR_LOCKOUT,
            BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "LOCKOUT"
            BiometricPrompt.ERROR_NO_BIOMETRICS,
            BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> "NOT_ENROLLED"
            BiometricPrompt.ERROR_HW_NOT_PRESENT,
            BiometricPrompt.ERROR_HW_UNAVAILABLE -> "UNAVAILABLE"
            else -> "AUTHENTICATION_FAILED"
        }
        return error(code, message.ifBlank { "生物识别认证失败 ($errorCode)" })
    }

    internal fun statusReason(status: Int): String = when (status) {
        BiometricManager.BIOMETRIC_SUCCESS -> "available"
        BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no_hardware"
        BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "hw_unavailable"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
        BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "security_update_required"
        BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> "unsupported"
        else -> "unknown"
    }

    private fun error(code: String, message: String): JSONObject = JSONObject()
        .put("error", JSONObject().put("code", code).put("message", message))
}
