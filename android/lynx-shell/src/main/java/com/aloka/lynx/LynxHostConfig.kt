package com.aloka.lynx

import com.example.lynxshell.ota.ActivityBundleRuntime
import com.example.lynxshell.ota.LynxOtaConfig
import com.example.lynxshell.routing.AppHomeHandler
import com.example.lynxshell.routing.SessionExitHandler
import okhttp3.OkHttpClient
import java.net.URI

/** 宿主自定义 OkHttpClient 工厂（与宿主共用连接池、DNS、拦截器或证书链）。 */
fun interface LynxOkHttpClientFactory {
    fun create(): OkHttpClient
}

/** 高德地图插件内存态配置；`toString` 自动脱敏，绝不打印或输出原始 Key。 */
class LynxAmapConfig(
    val apiKey: String,
    val enabled: Boolean = true,
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is LynxAmapConfig) return false
        return apiKey == other.apiKey && enabled == other.enabled
    }

    override fun hashCode(): Int = 31 * apiKey.hashCode() + enabled.hashCode()

    override fun toString(): String =
        "LynxAmapConfig(apiKeyConfigured=${apiKey.isNotBlank()}, enabled=$enabled)"
}

/**
 * [LynxHost] 不可变宿主配置快照。
 *
 * 通过 `LynxHost.prepare(application) { ... }` 或 `LynxHost.install(application, consent) { ... }` 构建。
 */
class LynxHostConfig internal constructor(
    val otaConfig: LynxOtaConfig?,
    val customBundleRuntime: ActivityBundleRuntime?,
    val amapConfig: LynxAmapConfig?,
    val appHomeHandler: AppHomeHandler?,
    val sessionExitHandler: SessionExitHandler?,
    val okHttpClientFactory: LynxOkHttpClientFactory?,
    val plugins: List<LynxPlugin>,
    val autoDiscoverPlugins: Boolean,
    val lazyRuntimeInit: Boolean,
    val installGlobalCookieHandler: Boolean,
) {
    class Builder {
        private var otaConfig: LynxOtaConfig? = null
        private var customBundleRuntime: ActivityBundleRuntime? = null
        private var amapConfig: LynxAmapConfig? = null
        private var appHomeHandler: AppHomeHandler? = null
        private var sessionExitHandler: SessionExitHandler? = null
        private var okHttpClientFactory: LynxOkHttpClientFactory? = null
        private val plugins = mutableListOf<LynxPlugin>()

        /** 是否通过 `ServiceLoader.load(LynxPlugin::class.java)` 自动发现已引入的插件模块。 */
        var autoDiscoverPlugins: Boolean = true

        /** 是否推迟 Fresco 与 Lynx C++ 引擎初始化至激活后的首次开页/建视图时机。 */
        var lazyRuntimeInit: Boolean = true

        /** 是否将内置 CookieStore 注册为 JVM 全局默认 `CookieHandler`（默认 `false` 不劫持宿主网络）。 */
        var installGlobalCookieHandler: Boolean = false

        fun ota(config: LynxOtaConfig): Builder = apply {
            this.otaConfig = config
        }

        @JvmOverloads
        fun ota(
            apiBaseUri: URI,
            hostApp: String = "capp",
            environment: String = "PROD",
            clientToken: String? = null,
            candidateActivationEnabled: Boolean = false,
        ): Builder = apply {
            this.otaConfig = LynxOtaConfig(
                apiBaseUri = apiBaseUri,
                hostApp = hostApp,
                environment = environment,
                platform = "android",
                clientToken = clientToken,
                candidateActivationEnabled = candidateActivationEnabled,
            )
        }

        @JvmOverloads
        fun ota(
            apiBaseUrl: String,
            hostApp: String = "capp",
            environment: String = "PROD",
            clientToken: String? = null,
            candidateActivationEnabled: Boolean = false,
        ): Builder = ota(
            apiBaseUri = URI.create(apiBaseUrl),
            hostApp = hostApp,
            environment = environment,
            clientToken = clientToken,
            candidateActivationEnabled = candidateActivationEnabled,
        )

        fun activityBundleRuntime(runtime: ActivityBundleRuntime?): Builder = apply {
            this.customBundleRuntime = runtime
        }

        @JvmOverloads
        fun amap(apiKey: String, enabled: Boolean = true): Builder = apply {
            this.amapConfig = LynxAmapConfig(apiKey = apiKey, enabled = enabled)
        }

        fun appHome(handler: AppHomeHandler): Builder = apply {
            this.appHomeHandler = handler
        }

        fun sessionExit(handler: SessionExitHandler?): Builder = apply {
            this.sessionExitHandler = handler
        }

        fun okHttpClientFactory(factory: LynxOkHttpClientFactory): Builder = apply {
            this.okHttpClientFactory = factory
        }

        fun plugin(plugin: LynxPlugin): Builder = apply {
            this.plugins.removeAll { it.id == plugin.id }
            this.plugins.add(plugin)
        }

        fun build(): LynxHostConfig = LynxHostConfig(
            otaConfig = otaConfig,
            customBundleRuntime = customBundleRuntime,
            amapConfig = amapConfig,
            appHomeHandler = appHomeHandler,
            sessionExitHandler = sessionExitHandler,
            okHttpClientFactory = okHttpClientFactory,
            plugins = plugins.toList(),
            autoDiscoverPlugins = autoDiscoverPlugins,
            lazyRuntimeInit = lazyRuntimeInit,
            installGlobalCookieHandler = installGlobalCookieHandler,
        )
    }
}
