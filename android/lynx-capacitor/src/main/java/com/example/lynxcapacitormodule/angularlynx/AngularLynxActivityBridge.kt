package com.example.lynxcapacitormodule.angularlynx

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricPrompt
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.example.lynxcapacitormodule.NativeBiometricsCapabilities
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

/**
 * 轻量透明桥接 Activity（继承 FragmentActivity），用于在不修改宿主 MainActivity.kt 的前提下
 * 统一承载 ActivityResultLauncher（文档选择、文档保存、联系人选择、系统相机、运行时权限）、
 * Custom Tabs OAuth 取消检测以及非 FragmentActivity 宿主的 BiometricPrompt 展示。
 */
class AngularLynxActivityBridge : FragmentActivity() {
    private var requestId: String = ""
    private var launchedCustomTab = false
    private val finished = AtomicBoolean(false)

    private val activityLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val req = pendingRequests.remove(requestId) as? PendingRequest.ForActivityResult
        finished.set(true)
        req?.onResult?.invoke(result.resultCode, result.data)
        finishWithoutAnimation()
    }

    private val permissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val req = pendingRequests.remove(requestId) as? PendingRequest.ForPermissions
        finished.set(true)
        req?.onResult?.invoke(grants)
        finishWithoutAnimation()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestId = intent.getStringExtra(EXTRA_REQUEST_ID).orEmpty()
        val request = pendingRequests[requestId]
        if (request == null) {
            finished.set(true)
            finishWithoutAnimation()
            return
        }

        when (request) {
            is PendingRequest.ForActivityResult -> {
                runCatching { activityLauncher.launch(request.targetIntent) }
                    .onFailure {
                        pendingRequests.remove(requestId)
                        finished.set(true)
                        request.onFailure(it)
                        finishWithoutAnimation()
                    }
            }
            is PendingRequest.ForPermissions -> {
                runCatching { permissionsLauncher.launch(request.permissions) }
                    .onFailure {
                        pendingRequests.remove(requestId)
                        finished.set(true)
                        request.onResult(emptyMap())
                        finishWithoutAnimation()
                    }
            }
            is PendingRequest.ForCustomTab -> {
                launchedCustomTab = true
                runCatching {
                    val builder = CustomTabsIntent.Builder()
                    request.toolbarColor?.let { colorInt ->
                        builder.setDefaultColorSchemeParams(
                            CustomTabColorSchemeParams.Builder()
                                .setToolbarColor(colorInt)
                                .build(),
                        )
                    }
                    builder.build().launchUrl(this, Uri.parse(request.url))
                }.onFailure { throwable ->
                    pendingRequests.remove(requestId)
                    finished.set(true)
                    request.onError(throwable)
                    finishWithoutAnimation()
                }
            }
            is PendingRequest.ForBiometric -> {
                runCatching {
                    val promptBuilder = BiometricPrompt.PromptInfo.Builder()
                        .setTitle(request.title)
                        .setSubtitle(request.subtitle)
                        .setAllowedAuthenticators(request.authenticators)
                    if (request.description.isNotEmpty()) {
                        promptBuilder.setDescription(request.description)
                    }
                    if (!request.allowDeviceCredential) {
                        promptBuilder.setNegativeButtonText(request.cancelLabel)
                    }
                    val prompt = BiometricPrompt(
                        this,
                        ContextCompat.getMainExecutor(this),
                        object : BiometricPrompt.AuthenticationCallback() {
                            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                                val req = pendingRequests.remove(requestId) as? PendingRequest.ForBiometric
                                finished.set(true)
                                val authType = when (result.authenticationType) {
                                    BiometricPrompt.AUTHENTICATION_RESULT_TYPE_BIOMETRIC -> "biometric"
                                    BiometricPrompt.AUTHENTICATION_RESULT_TYPE_DEVICE_CREDENTIAL -> "deviceCredential"
                                    else -> "unknown"
                                }
                                req?.onResult?.invoke(
                                    JSONObject()
                                        .put("authenticated", true)
                                        .put("verified", true)
                                        .put("authenticationType", authType),
                                )
                                finishWithoutAnimation()
                            }

                            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                                val req = pendingRequests.remove(requestId) as? PendingRequest.ForBiometric
                                finished.set(true)
                                req?.onResult?.invoke(
                                    NativeBiometricsCapabilities.mapPromptError(errorCode, errString.toString()),
                                )
                                finishWithoutAnimation()
                            }
                        },
                    )
                    prompt.authenticate(promptBuilder.build())
                }.onFailure { throwable ->
                    val req = pendingRequests.remove(requestId) as? PendingRequest.ForBiometric
                    finished.set(true)
                    req?.onResult?.invoke(
                        JSONObject().put(
                            "error",
                            JSONObject()
                                .put("code", "NATIVE_ERROR")
                                .put("message", throwable.message ?: "无法弹出生物识别窗口"),
                        ),
                    )
                    finishWithoutAnimation()
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (launchedCustomTab && !finished.get()) {
            // Custom Tab 关闭回到透明桥接页时，如果 OAuth 尚未回调 redirect，则视为用户取消。
            window.decorView.postDelayed({
                if (finished.compareAndSet(false, true)) {
                    val req = pendingRequests.remove(requestId) as? PendingRequest.ForCustomTab
                    req?.onClosed?.invoke()
                    finishWithoutAnimation()
                }
            }, 200L)
        }
    }

    override fun onDestroy() {
        if (!isChangingConfigurations && finished.compareAndSet(false, true)) {
            when (val req = pendingRequests.remove(requestId)) {
                is PendingRequest.ForActivityResult -> req.onResult(Activity.RESULT_CANCELED, null)
                is PendingRequest.ForPermissions -> req.onResult(emptyMap())
                is PendingRequest.ForCustomTab -> req.onClosed()
                is PendingRequest.ForBiometric -> req.onResult(
                    JSONObject().put(
                        "error",
                        JSONObject().put("code", "CANCELLED").put("message", "生物识别窗口已关闭"),
                    ),
                )
                null -> Unit
            }
        }
        super.onDestroy()
    }

    private fun finishWithoutAnimation() {
        runCatching {
            finish()
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }

    private sealed interface PendingRequest {
        data class ForActivityResult(
            val targetIntent: Intent,
            val onResult: (Int, Intent?) -> Unit,
            val onFailure: (Throwable) -> Unit,
        ) : PendingRequest

        data class ForPermissions(
            val permissions: Array<String>,
            val onResult: (Map<String, Boolean>) -> Unit,
        ) : PendingRequest

        data class ForCustomTab(
            val url: String,
            val toolbarColor: Int?,
            val onClosed: () -> Unit,
            val onError: (Throwable) -> Unit,
        ) : PendingRequest

        data class ForBiometric(
            val title: String,
            val subtitle: String,
            val description: String,
            val cancelLabel: String,
            val allowDeviceCredential: Boolean,
            val authenticators: Int,
            val onResult: (JSONObject) -> Unit,
        ) : PendingRequest
    }

    companion object {
        private const val EXTRA_REQUEST_ID = "com.example.lynxcapacitormodule.angularlynx.REQUEST_ID"
        private val pendingRequests = ConcurrentHashMap<String, PendingRequest>()

        /** 拉起任意需要 ActivityResult 的系统 Intent（文档、联系人、相机等）。 */
        fun startActivityForResult(
            context: Context,
            targetIntent: Intent,
            onFailure: (Throwable) -> Unit = {},
            onResult: (resultCode: Int, data: Intent?) -> Unit,
        ) {
            val id = UUID.randomUUID().toString()
            pendingRequests[id] = PendingRequest.ForActivityResult(targetIntent, onResult, onFailure)
            launchBridge(context, id) { throwable ->
                if (pendingRequests.remove(id) != null) onFailure(throwable)
            }
        }

        /** 通过透明桥接 FragmentActivity 申请运行时权限。 */
        fun requestPermissions(
            context: Context,
            permissions: Array<String>,
            onResult: (Map<String, Boolean>) -> Unit,
        ) {
            if (permissions.isEmpty()) {
                onResult(emptyMap())
                return
            }
            val id = UUID.randomUUID().toString()
            pendingRequests[id] = PendingRequest.ForPermissions(permissions, onResult)
            launchBridge(context, id) {
                if (pendingRequests.remove(id) != null) onResult(emptyMap())
            }
        }

        /** 打开 Custom Tabs 并监听用户关闭行为（供 WebAuth OAuth 会话使用）。 */
        fun launchCustomTab(
            context: Context,
            url: String,
            toolbarColorHex: String? = null,
            onError: (Throwable) -> Unit,
            onClosed: () -> Unit,
        ): String {
            val id = UUID.randomUUID().toString()
            val colorInt = toolbarColorHex?.takeIf { it.isNotBlank() }?.let {
                runCatching { Color.parseColor(it) }.getOrNull()
            }
            pendingRequests[id] = PendingRequest.ForCustomTab(url, colorInt, onClosed, onError)
            launchBridge(context, id) { throwable ->
                if (pendingRequests.remove(id) != null) onError(throwable)
            }
            return id
        }

        /** 取消待定的 Custom Tab 取消监听（例如 OAuth 回调已到达）。 */
        fun consumeCustomTab(requestId: String) {
            pendingRequests.remove(requestId)
        }

        /** 当宿主前台 Activity 非 FragmentActivity 时，使用透明桥接承载 BiometricPrompt。 */
        fun authenticateBiometric(
            context: Context,
            title: String,
            subtitle: String,
            description: String,
            cancelLabel: String,
            allowDeviceCredential: Boolean,
            authenticators: Int,
            onResult: (JSONObject) -> Unit,
        ) {
            val id = UUID.randomUUID().toString()
            pendingRequests[id] = PendingRequest.ForBiometric(
                title = title,
                subtitle = subtitle,
                description = description,
                cancelLabel = cancelLabel,
                allowDeviceCredential = allowDeviceCredential,
                authenticators = authenticators,
                onResult = onResult,
            )
            launchBridge(context, id) { throwable ->
                if (pendingRequests.remove(id) != null) {
                    onResult(
                        JSONObject().put(
                            "error",
                            JSONObject()
                                .put("code", "UNAVAILABLE")
                                .put("message", throwable.message ?: "无法启动生物识别桥接页面"),
                        ),
                    )
                }
            }
        }

        private fun launchBridge(context: Context, requestId: String, onLaunchError: (Throwable) -> Unit) {
            AngularLynxBridge.onMain {
                runCatching {
                    val host = AngularLynxBridge.activeActivity(context) ?: context
                    val bridgeIntent = Intent(host, AngularLynxActivityBridge::class.java).apply {
                        putExtra(EXTRA_REQUEST_ID, requestId)
                        if (host !is Activity) {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                    }
                    host.startActivity(bridgeIntent)
                }.onFailure { throwable ->
                    onLaunchError(throwable)
                }
            }
        }
    }
}
