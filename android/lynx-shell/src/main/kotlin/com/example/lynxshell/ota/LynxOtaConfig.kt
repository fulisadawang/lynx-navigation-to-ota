package com.example.lynxshell.ota

import android.content.Context
import android.os.Build
import android.provider.Settings
import com.ota.android.sdk.OtaModels
import com.ota.android.sdk.OtaURLPolicy
import com.ota.android.sdk.OtaUserContext
import com.example.lynxshell.BuildConfig
import java.io.File
import java.net.URI

/**
 * Router 内置 OTA 的宿主配置。
 *
 * 业务只需要配置服务端地址、宿主 App、环境和客户端令牌；Manifest、Bundle 下载、SHA
 * 校验、staging、current/previous 和回滚都由 Router 内部的 OTA 实现负责。这里保留
 * String 形式的 hostApp/environment/platform，避免业务方必须直接依赖 OTA SDK 的枚举。
 */
data class LynxOtaConfig(
    val apiBaseUri: URI,
    val hostApp: String = "capp",
    /** 可选的兼容旧版单 App API 的身份；全量同步不依赖它，也不会自行生成 App ID。 */
    val defaultLynxAppId: String? = null,
    val environment: String = "PROD",
    val platform: String = "android",
    val appVersion: String? = null,
    val buildNumber: String? = null,
    val userId: String? = null,
    val deviceId: String? = null,
    val deviceModel: String? = null,
    val osVersion: String? = null,
    val channel: String? = null,
    val region: String? = null,
    val nativeProtocolVersion: String? = null,
    /** Canvas 2D/WebGL2/OffscreenCanvas capability version. */
    val canvasCapabilityVersion: String? = CANVAS_CAPABILITY_VERSION,
    val lynxSdkVersion: String? = null,
    val clientToken: String? = null,
    val storageDirectory: File? = null,
    /** 本地 Bundle 有效时，页面打开触发当前 appId 后台检查的最小间隔。默认 30 分钟。 */
    val pageRefreshIntervalMillis: Long = DEFAULT_PAGE_REFRESH_INTERVAL_MILLIS,
    /** 可选的候选版本模式；开启后页面首屏健康确认后才 promote 到 current。 */
    val candidateActivationEnabled: Boolean = false,
    /** 宿主新接入默认使用 Store v3；低层 OtaModels.Configuration 仍兼容 v2。 */
    val storeVersion: OtaModels.StoreVersion = OtaModels.StoreVersion.V3,
    /** 仅本地 TEST OTA server 使用；生产配置必须保持 false。 */
    val allowLocalHTTPForTest: Boolean = false,
    /** 独立原生构建号；未指定时读取 PackageInfo，不借用上报用 buildNumber。 */
    val versionCode: String? = null,
    /** 是否允许在未显式提供 [deviceId] 时回退读取系统 `Settings.Secure.ANDROID_ID`（默认 `false` 严守隐私合规）。 */
    val allowSystemDeviceId: Boolean = false,
    /** 是否允许在未显式提供 [deviceModel] 时回退读取 `Build.MODEL`（默认 `false` 严守隐私合规）。 */
    val allowSystemDeviceModel: Boolean = false,
) {
    companion object {
        /** 页面后台刷新默认 30 分钟；传 0 可用于测试时每次页面打开都检查。 */
        const val DEFAULT_PAGE_REFRESH_INTERVAL_MILLIS: Long = 30L * 60L * 1000L
        const val CANVAS_CAPABILITY_VERSION: String = "4.3.0"
    }

    init {
        require(
            apiBaseUri.scheme.equals("https", ignoreCase = true) ||
                (allowLocalHTTPForTest && environment.equals("TEST", ignoreCase = true) &&
                    OtaURLPolicy.isLoopbackOrEmulatorHost(apiBaseUri.host)),
        ) {
            "OTA apiBaseUri 必须使用 HTTPS；仅 TEST + loopback 调试地址允许 HTTP"
        }
        require(apiBaseUri.host?.isNotBlank() == true) {
            "OTA apiBaseUri 必须包含 Host"
        }
        require(apiBaseUri.userInfo == null && apiBaseUri.query == null && apiBaseUri.fragment == null) {
            "OTA apiBaseUri 不能包含 userInfo、query 或 fragment"
        }
        require(pageRefreshIntervalMillis >= 0L) {
            "pageRefreshIntervalMillis 不能为负数"
        }
    }

    /** 把宿主友好的配置转换成 OTA 内部配置；不把绝对 Bundle 路径暴露给路由。 */
    internal fun toSdkConfiguration(context: Context): OtaModels.Configuration {
        val appContext = context.applicationContext
        val packageInfo = appContext.packageManager.getPackageInfo(appContext.packageName, 0)
        val resolvedVersion = appVersion ?: packageInfo.versionName
        val resolvedBuild = buildNumber ?: if (Build.VERSION.SDK_INT >= 28) {
            packageInfo.longVersionCode.toString()
        } else {
            @Suppress("DEPRECATION")
            packageInfo.versionCode.toString()
        }
        val nativeCode = if (Build.VERSION.SDK_INT >= 28) packageInfo.longVersionCode.toString() else {
            @Suppress("DEPRECATION")
            packageInfo.versionCode.toString()
        }
        val resolvedCode = OtaUserContext.normalizeVersionCode(versionCode ?: nativeCode)
        val actualSDK = OtaUserContext.normalizeLynxSdkVersion(BuildConfig.LYNX_RUNTIME_VERSION)
        val resolvedSDK = OtaUserContext.normalizeLynxSdkVersion(lynxSdkVersion ?: actualSDK)
        require(resolvedSDK == actualSDK) { "lynxSdkVersion 必须等于实际 Lynx Runtime 版本" }
        require(platform.equals("android", ignoreCase = true)) { "Android Runtime 必须使用 platform=android" }
        val resolvedDeviceId = deviceId?.takeIf { it.isNotBlank() }
            ?: if (allowSystemDeviceId) {
                runCatching {
                    Settings.Secure.getString(
                        appContext.contentResolver,
                        Settings.Secure.ANDROID_ID,
                    )
                }.getOrNull()
            } else {
                null
            }
        val resolvedDeviceModel = deviceModel?.takeIf { it.isNotBlank() }
            ?: if (allowSystemDeviceModel) Build.MODEL else null

        return OtaModels.Configuration(
            apiBaseUri,
            OtaModels.HostApp.fromWire(hostApp),
            defaultLynxAppId,
            OtaModels.Environment.fromWire(environment),
            OtaModels.Platform.fromWire(platform),
            resolvedVersion,
            resolvedBuild,
            userId,
            resolvedDeviceId,
            resolvedDeviceModel,
            osVersion ?: Build.VERSION.RELEASE,
            channel,
            region,
            nativeProtocolVersion,
            resolvedSDK,
            clientToken,
            storageDirectory ?: File(appContext.filesDir, "lynx-ota-store"),
            candidateActivationEnabled,
            storeVersion,
            allowLocalHTTPForTest,
            versionCode = resolvedCode,
            canvasCapabilityVersion = canvasCapabilityVersion,
        )
    }
}
