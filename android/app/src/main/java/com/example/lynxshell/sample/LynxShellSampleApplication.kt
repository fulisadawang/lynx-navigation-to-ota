package com.example.lynxshell.sample

import android.app.Application
import android.content.Intent
import com.aloka.lynx.DiagnosticProvider
import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxMonitor
import com.aloka.lynx.LynxOtaConfig
import com.aloka.lynx.LynxPrivacyConsent
import com.aloka.lynx.MonitorConfig
import java.net.URI

/**
 * Sample App 级启动入口（狗粮化消费 `com.aloka.lynx.LynxHost` 零胶水门面）。
 *
 * `LynxHost.prepare` + `LynxHost.activate` 自动通过 `ServiceLoader` 发现并装配
 * `:lynx-map`（`LynxMapPlugin`）与 `:lynx-capacitor`（`LynxCapacitorPlugin`），
 * 自动管理前后台 OTA 同步、`ComponentCallbacks2` 低内存回收与默认 `SystemUIAdapter`。
 */
open class LynxShellSampleApplication : Application() {
    companion object {
        /** Debug Sample 的本地监控实例，供验收页读取快照；不会连接网络或厂商 SDK。 */
        @Volatile
        var diagnosticProvider: DiagnosticProvider? = null
            private set
    }

    override fun onCreate() {
        super.onCreate()
        installLocalMonitoringForDebug()
        val userSelectionDebug = OtaUserSelectionDebug.prepareBeforeInstall(this)
        val embeddedAssetsOnly = BuildConfig.DEBUG && BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E
        val debugDeviceId = if (userSelectionDebug != null) "ota-user-gray-android-device" else null

        LynxHost.prepare(this) {
            lazyRuntimeInit = false
            amap(BuildConfig.AMAP_API_KEY)
            if (!embeddedAssetsOnly) {
                ota(
                    LynxOtaConfig(
                        apiBaseUri = URI.create(
                            if (BuildConfig.DEBUG && BuildConfig.LYNX_OTA_LOCAL_SERVER) {
                                BuildConfig.LYNX_OTA_LOCAL_BASE_URL
                            } else {
                                "https://lynx-ota-server.test.huangbaoche.com"
                            },
                        ),
                        hostApp = if (BuildConfig.DEBUG && BuildConfig.LYNX_OTA_DEVICE_E2E) "template" else "capp",
                        environment = "TEST",
                        platform = "android",
                        clientToken = BuildConfig.LYNX_OTA_CLIENT_TOKEN,
                        candidateActivationEnabled = userSelectionDebug?.candidateMode ?: BuildConfig.LYNX_OTA_CANDIDATE_MODE,
                        storageDirectory = userSelectionDebug?.let {
                            OtaUserSelectionDebug.storageDirectory(this@LynxShellSampleApplication)
                        },
                        deviceId = debugDeviceId,
                        storeVersion = com.ota.android.sdk.OtaModels.StoreVersion.V3,
                        allowLocalHTTPForTest = BuildConfig.DEBUG && BuildConfig.LYNX_OTA_LOCAL_SERVER,
                    ),
                )
            }
            appHome { activity, _ ->
                activity.startActivity(
                    Intent(activity, MainActivity::class.java).addFlags(
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_NO_ANIMATION,
                    ),
                )
                @Suppress("DEPRECATION")
                activity.overridePendingTransition(0, 0)
                true
            }
        }

        LynxHost.activate(
            LynxPrivacyConsent(
                core = true,
                ota = true,
                map = true,
                capabilities = true,
                deviceId = debugDeviceId,
            ),
        )

        if (userSelectionDebug != null) OtaUserSelectionDebug.verifyRuntimeStore(this)
    }

    /**
     * Debug Sample 必须在首个 LynxView 创建前安装本地 Provider，才能验收首屏事件。
     * 这里故意只使用有界内存 Provider，不接厂商、HTTP、Token 或业务服务器。
     */
    private fun installLocalMonitoringForDebug() {
        if (!BuildConfig.DEBUG) return
        val provider = DiagnosticProvider()
        val result = LynxMonitor.install(
            this,
            MonitorConfig(
                provider = provider,
                performanceSampleRate = 1.0,
            ),
        )
        diagnosticProvider = provider
        android.util.Log.i("LynxMonitorAcceptance", "install state=${result.state} reason=${result.reason ?: "none"}")
    }
}
