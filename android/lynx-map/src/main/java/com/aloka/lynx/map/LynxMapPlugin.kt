package com.aloka.lynx.map

import android.app.Application
import com.aloka.lynx.LynxAmapConfig
import com.aloka.lynx.LynxHostConfig
import com.aloka.lynx.LynxPlugin
import com.aloka.lynx.LynxPrivacyConsent
import com.example.lynxmap.LynxMapRuntime
import com.lynx.tasm.LynxViewBuilder

/**
 * `:lynx-map` 的 `ServiceLoader` SPI 插件实现。
 *
 * - [onPrepare] 仅在内存记录高德配置，不触发任何高德 SDK 调用；
 * - [onActivate] 仅在 `consent.map == true` 且配置了非空 API Key 时调用高德隐私合规接口与 `MapsInitializer`；
 * - [onConfigureViewBuilder] 自动向所有 `LynxViewBuilder` 注册 `<lynx-map>`、`<lynx-map-marker>` 及地图/定位 Module。
 */
class LynxMapPlugin : LynxPlugin {
    override val id: String = PLUGIN_ID

    @Volatile
    private var amapConfig: LynxAmapConfig? = null

    @Volatile
    private var privacyAgreed: Boolean = false

    override fun onPrepare(application: Application, config: LynxHostConfig) {
        amapConfig = config.amapConfig
    }

    override fun onActivate(application: Application, consent: LynxPrivacyConsent) {
        privacyAgreed = consent.map
        val cfg = amapConfig
        if (consent.map && cfg != null && cfg.enabled && cfg.apiKey.isNotBlank()) {
            LynxMapRuntime.configure(application, cfg.apiKey, privacyAgreed = true)
        }
    }

    override fun onConfigureViewBuilder(builder: LynxViewBuilder) {
        val cfg = amapConfig
        if (cfg == null || cfg.enabled) {
            LynxMapRuntime.install(builder)
        }
    }

    override fun diagnose(): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "ready" to LynxMapRuntime.isConfigured(),
        "privacyAgreed" to privacyAgreed,
        "apiKeyConfigured" to (amapConfig?.apiKey?.isNotBlank() == true || LynxMapRuntime.isConfigured()),
        "enabled" to (amapConfig?.enabled ?: true),
        "modulesCount" to 2,
        "elements" to listOf("lynx-map", "lynx-map-marker"),
    )

    companion object {
        const val PLUGIN_ID: String = "map"
    }
}
