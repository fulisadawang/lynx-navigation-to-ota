package com.aloka.lynx

import android.app.Activity
import android.app.Application
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import com.example.lynxshell.BuildConfig
import com.example.lynxshell.LynxRouter
import com.example.lynxshell.LynxShell
import com.example.lynxshell.model.LynxPageRequest
import com.example.lynxshell.ota.EmbeddedBundleRuntime
import com.example.lynxshell.ota.LynxOtaConfig
import com.example.lynxshell.ota.LynxOtaRuntime
import com.example.lynxshell.routing.AppHomeHandler
import com.example.lynxshell.routing.LynxNavigationOptions
import com.example.lynxshell.routing.LynxNavigationResult
import com.example.lynxshell.routing.SessionExitHandler
import com.example.lynxshell.runtime.LynxLocaleStore
import com.example.lynxshell.runtime.LynxNativeModuleLifecycleHost
import com.example.lynxshell.runtime.LynxRuntimeInitializer
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import org.json.JSONArray
import org.json.JSONObject
import java.util.ServiceLoader

/**
 * Aloka Lynx Android 统一零胶水公开门面（`com.aloka.lynx.LynxHost`）。
 *
 * 两阶段隐私合规生命周期：
 * 1. [prepare]（隐私弹窗同意前）：纯内存记录配置与显式插件，**0 I/O、0 网络、0 `ANDROID_ID`、0 高德初始化、0 全局 `CookieHandler`**；
 * 2. [activate]（隐私弹窗同意后）：幂等线程安全激活，自动通过 `ServiceLoader` 发现并挂载已引入的 [LynxPlugin]，
 *    自动注册前后台 OTA 同步、`ComponentCallbacks2` 内存回收与插件生命周期桥接；
 * 3. [install]：已确认隐私同意场景的一步快捷入口（`prepare` + `activate`）。
 */
object LynxHost {
    const val SDK_VERSION: String = "1.2.0"
    const val NAMESPACE: String = "com.aloka.lynx"
    const val ERROR_CODE_PRIVACY_CONSENT_REQUIRED: Int = 1403
    const val REASON_PRIVACY_CONSENT_REQUIRED: String = "PRIVACY_CONSENT_REQUIRED"
    private const val CORE_REGISTERED_MODULES_COUNT: Int = 6

    enum class PrivacyStage {
        UNPREPARED,
        PREPARED,
        ACTIVATED,
    }

    internal interface RuntimeAdapter {
        fun installNavigationHandlers(appHome: AppHomeHandler?, sessionExit: SessionExitHandler?)
        fun registerHostLifecycle(
            application: Application,
            onForeground: () -> Unit,
            onTrimMemory: (Int) -> Unit,
        )
        fun installModuleHost(host: LynxNativeModuleLifecycleHost)
        fun installBundleRuntime(
            application: Application,
            config: LynxHostConfig,
            consent: LynxPrivacyConsent,
        ): Boolean
        fun armLazyEngineInit(application: Application, initializer: () -> Unit)
        fun initializeEngine(application: Application)
        fun isEngineInitialized(): Boolean
        fun isOtaRuntimeReady(): Boolean
        fun onApplicationForeground()
        fun onTrimMemory(level: Int)
        fun openUrl(
            context: Context,
            url: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult
        fun openJson(context: Context, url: String, optionsJson: String): LynxNavigationResult
        fun openOta(
            context: Context,
            lynxAppId: String,
            bundleName: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult
        fun openRequest(
            context: Context,
            request: LynxPageRequest,
            options: LynxNavigationOptions,
        ): LynxNavigationResult
    }

    private object ProductionRuntimeAdapter : RuntimeAdapter {
        private var installedOtaConfig: LynxOtaConfig? = null

        override fun installNavigationHandlers(appHome: AppHomeHandler?, sessionExit: SessionExitHandler?) {
            appHome?.let(LynxShell::installAppHomeHandler)
            LynxShell.installSessionExitHandler(sessionExit)
        }

        override fun registerHostLifecycle(
            application: Application,
            onForeground: () -> Unit,
            onTrimMemory: (Int) -> Unit,
        ) {
            var startedCount = 0
            var completedInitialForeground = false
            application.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
                override fun onActivityStarted(activity: Activity) {
                    if (startedCount == 0 && completedInitialForeground) {
                        onForeground()
                    }
                    startedCount += 1
                    completedInitialForeground = true
                }

                override fun onActivityStopped(activity: Activity) {
                    startedCount = (startedCount - 1).coerceAtLeast(0)
                }

                override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
                override fun onActivityResumed(activity: Activity) = Unit
                override fun onActivityPaused(activity: Activity) = Unit
                override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
                override fun onActivityDestroyed(activity: Activity) = Unit
            })
            application.registerComponentCallbacks(object : ComponentCallbacks2 {
                override fun onConfigurationChanged(newConfig: Configuration) = Unit
                override fun onLowMemory() = onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE)
                override fun onTrimMemory(level: Int) = onTrimMemory(level)
            })
        }

        override fun installModuleHost(host: LynxNativeModuleLifecycleHost) {
            LynxShell.installNativeModuleHost(host)
        }

        override fun installBundleRuntime(
            application: Application,
            config: LynxHostConfig,
            consent: LynxPrivacyConsent,
        ): Boolean {
            LynxLocaleStore.install(application)
            val customRuntime = config.customBundleRuntime
            if (customRuntime != null) {
                installedOtaConfig = null
                if (LynxShell.activityBundleRuntime() !== customRuntime) {
                    LynxRouter.installActivityBundleRuntime(customRuntime)
                    customRuntime.onApplicationStarted()
                }
                return true
            }
            val rawOtaConfig = config.otaConfig
            if (consent.ota && rawOtaConfig != null) {
                val effectiveOta = if (rawOtaConfig.deviceId.isNullOrBlank() && !consent.deviceId.isNullOrBlank()) {
                    rawOtaConfig.copy(deviceId = consent.deviceId)
                } else {
                    rawOtaConfig
                }
                if (installedOtaConfig != effectiveOta || LynxShell.activityBundleRuntime() !is LynxOtaRuntime) {
                    val otaRuntime = LynxOtaRuntime(application, effectiveOta)
                    LynxRouter.installActivityBundleRuntime(otaRuntime)
                    installedOtaConfig = effectiveOta
                    otaRuntime.onApplicationStarted()
                }
                return true
            }
            installedOtaConfig = null
            if (LynxShell.activityBundleRuntime() == null || LynxShell.activityBundleRuntime() is LynxOtaRuntime) {
                val embedded = EmbeddedBundleRuntime(application)
                LynxRouter.installActivityBundleRuntime(embedded)
                embedded.onApplicationStarted()
            }
            return consent.ota
        }

        override fun armLazyEngineInit(application: Application, initializer: () -> Unit) {
            runCatching {
                LynxEnv.setLazyInitializer { initializer() }
            }
        }

        override fun initializeEngine(application: Application) {
            LynxShell.initialize(application)
        }

        override fun isEngineInitialized(): Boolean = LynxRuntimeInitializer.isInitialized()

        override fun isOtaRuntimeReady(): Boolean = LynxShell.activityBundleRuntime() != null

        override fun onApplicationForeground() {
            LynxRouter.onApplicationForeground()
        }

        override fun onTrimMemory(level: Int) {
            LynxShell.onTrimMemory(level)
        }

        override fun openUrl(
            context: Context,
            url: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult = LynxRouter.open(context, url, params, options)

        override fun openJson(context: Context, url: String, optionsJson: String): LynxNavigationResult =
            LynxShell.open(context, url, optionsJson)

        override fun openOta(
            context: Context,
            lynxAppId: String,
            bundleName: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult = LynxRouter.open(context, lynxAppId, bundleName, params, options)

        override fun openRequest(
            context: Context,
            request: LynxPageRequest,
            options: LynxNavigationOptions,
        ): LynxNavigationResult = LynxShell.open(context, request, options)
    }

    private val lock = Any()

    @Volatile
    private var runtimeAdapter: RuntimeAdapter = ProductionRuntimeAdapter

    @Volatile
    private var servicePluginSupplier: () -> List<LynxPlugin> = {
        val loader = LynxPlugin::class.java.classLoader ?: Thread.currentThread().contextClassLoader
        ServiceLoader.load(LynxPlugin::class.java, loader).iterator().asSequence().toList()
    }

    @Volatile
    private var stage: PrivacyStage = PrivacyStage.UNPREPARED

    @Volatile
    private var preparedApplication: Application? = null

    @Volatile
    private var preparedConfig: LynxHostConfig? = null

    @Volatile
    private var activatedConfig: LynxHostConfig? = null

    @Volatile
    private var activeConsent: LynxPrivacyConsent? = null

    @Volatile
    private var lifecycleRegisteredApp: Application? = null

    @Volatile
    private var engineInitializedFlag: Boolean = false

    @Volatile
    private var otaConfiguredFlag: Boolean = false

    private val activePlugins = LinkedHashMap<String, LynxPlugin>()
    private var legacyFallbackPlugins: List<LynxPlugin>? = null

    private val compositeModuleHost = object : LynxNativeModuleLifecycleHost {
        override fun onViewActive(activity: Activity, view: LynxView) {
            snapshotPlugins().forEach { it.onViewActive(activity, view) }
        }

        override fun onViewDestroy(context: Context) {
            snapshotPlugins().forEach { plugin ->
                runCatching { plugin.onViewDestroy(context) }
            }
        }

        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            snapshotPlugins().forEach { it.onActivityResult(activity, requestCode, resultCode, data) }
        }

        override fun onRequestPermissionsResult(
            activity: Activity,
            requestCode: Int,
            permissions: Array<out String>,
            grantResults: IntArray,
        ) {
            snapshotPlugins().forEach {
                it.onRequestPermissionsResult(activity, requestCode, permissions, grantResults)
            }
        }

        override fun onNewIntent(activity: Activity, intent: Intent) {
            snapshotPlugins().forEach { it.onNewIntent(activity, intent) }
        }
    }

    @JvmStatic
    val privacyStage: PrivacyStage
        get() = stage

    @JvmStatic
    fun isActivated(): Boolean = stage == PrivacyStage.ACTIVATED

    @JvmStatic
    fun currentConsent(): LynxPrivacyConsent? = activeConsent

    @JvmStatic
    fun currentConfig(): LynxHostConfig? = preparedConfig

    @JvmStatic
    fun okHttpClientFactory(): LynxOkHttpClientFactory? = preparedConfig?.okHttpClientFactory

    @JvmStatic
    fun installGlobalCookieHandler(): Boolean = preparedConfig?.installGlobalCookieHandler == true

    /**
     * Stage 0（隐私同意前）：纯内存记录配置与显式插件。
     *
     * 严格保证：0 磁盘 I/O、0 网络请求、0 `ANDROID_ID` 读取、0 AMap 初始化、0 `CookieHandler.setDefault`。
     */
    @JvmStatic
    @JvmOverloads
    fun prepare(
        application: Application,
        block: LynxHostConfig.Builder.() -> Unit = {},
    ) {
        val config = LynxHostConfig.Builder().apply(block).build()
        synchronized(lock) {
            preparedApplication = application
            preparedConfig = config
            activePlugins.clear()
            config.plugins.forEach { plugin ->
                activePlugins[plugin.id] = plugin
            }
            runtimeAdapter.installNavigationHandlers(config.appHomeHandler, config.sessionExitHandler)
            config.plugins.forEach { plugin ->
                plugin.onPrepare(application, config)
            }
            if (stage == PrivacyStage.UNPREPARED) {
                stage = PrivacyStage.PREPARED
            }
        }
    }

    /**
     * Stage 1（隐私同意后）：幂等、线程安全地发现并激活全部插件与运行时。
     */
    @JvmStatic
    @JvmOverloads
    fun activate(consent: LynxPrivacyConsent = LynxPrivacyConsent()): Boolean {
        synchronized(lock) {
            val app = preparedApplication
                ?: throw IllegalStateException("LynxHost.prepare(application) must be called before activate()")
            val config = preparedConfig ?: LynxHostConfig.Builder().build().also { preparedConfig = it }
            if (!consent.core) {
                activeConsent = consent
                return false
            }
            if (stage == PrivacyStage.ACTIVATED && activatedConfig === config && activeConsent == consent) {
                return true
            }

            if (config.autoDiscoverPlugins) {
                val discovered = runCatching { servicePluginSupplier() }.getOrDefault(emptyList())
                for (plugin in discovered) {
                    if (!activePlugins.containsKey(plugin.id)) {
                        activePlugins[plugin.id] = plugin
                        plugin.onPrepare(app, config)
                    }
                }
            }

            if (lifecycleRegisteredApp !== app) {
                runtimeAdapter.registerHostLifecycle(
                    application = app,
                    onForeground = { if (stage == PrivacyStage.ACTIVATED) runtimeAdapter.onApplicationForeground() },
                    onTrimMemory = { level -> if (stage == PrivacyStage.ACTIVATED) runtimeAdapter.onTrimMemory(level) },
                )
                lifecycleRegisteredApp = app
            }

            runtimeAdapter.installModuleHost(compositeModuleHost)
            otaConfiguredFlag = runtimeAdapter.installBundleRuntime(app, config, consent)

            activePlugins.values.forEach { plugin ->
                plugin.onActivate(app, consent)
            }

            activeConsent = consent
            activatedConfig = config
            stage = PrivacyStage.ACTIVATED

            if (config.lazyRuntimeInit) {
                runtimeAdapter.armLazyEngineInit(app) {
                    ensureEngineInitialized(app)
                }
            } else {
                ensureEngineInitialized(app)
            }
            return true
        }
    }

    /** 已获取隐私同意场景的一步快捷接入（`prepare` + `activate`）。 */
    @JvmStatic
    @JvmOverloads
    fun install(
        application: Application,
        consent: LynxPrivacyConsent = LynxPrivacyConsent(),
        block: LynxHostConfig.Builder.() -> Unit = {},
    ): Boolean {
        prepare(application, block)
        return activate(consent)
    }

    /** 确保底层 Fresco 与 LynxEnv 已完成一次性初始化（仅在 `ACTIVATED` 或旧式直调模式下生效）。 */
    @JvmStatic
    @JvmOverloads
    fun ensureEngineInitialized(application: Application? = null) {
        val currentStage = stage
        if (currentStage == PrivacyStage.PREPARED) return
        val app = application ?: preparedApplication ?: return
        if (engineInitializedFlag || runtimeAdapter.isEngineInitialized()) {
            engineInitializedFlag = true
            return
        }
        synchronized(lock) {
            if (stage == PrivacyStage.PREPARED) return
            if (!engineInitializedFlag && !runtimeAdapter.isEngineInitialized()) {
                runtimeAdapter.initializeEngine(app)
            }
            engineInitializedFlag = true
        }
    }

    /** 由 `LynxContainerFactory` 调用，向所有已发现插件分发 `LynxViewBuilder` 扩展点。 */
    @JvmStatic
    fun configureViewBuilder(builder: LynxViewBuilder) {
        val plugins = when (stage) {
            PrivacyStage.ACTIVATED -> snapshotPlugins()
            PrivacyStage.PREPARED -> emptyList()
            PrivacyStage.UNPREPARED -> resolveLegacyFallbackPlugins()
        }
        plugins.forEach { plugin ->
            plugin.onConfigureViewBuilder(builder)
        }
    }

    /** 供自定义宿主 Activity（非 `LynxShellActivity`）可选转发 `onActivityResult`。 */
    @JvmStatic
    fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (stage != PrivacyStage.ACTIVATED) return
        snapshotPlugins().forEach { plugin ->
            plugin.onActivityResult(activity, requestCode, resultCode, data)
        }
    }

    /** 供自定义宿主 Activity（非 `LynxShellActivity`）可选转发 `onRequestPermissionsResult`。 */
    @JvmStatic
    fun onRequestPermissionsResult(
        activity: Activity,
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        if (stage != PrivacyStage.ACTIVATED) return
        snapshotPlugins().forEach { plugin ->
            plugin.onRequestPermissionsResult(activity, requestCode, permissions, grantResults)
        }
    }

    /** 供宿主入口 Activity（可选）转发 `onNewIntent`。 */
    @JvmStatic
    fun onNewIntent(activity: Activity, intent: Intent) {
        if (stage != PrivacyStage.ACTIVATED) return
        snapshotPlugins().forEach { plugin ->
            plugin.onNewIntent(activity, intent)
        }
    }

    @JvmStatic
    @JvmOverloads
    fun open(
        context: Context,
        url: String,
        params: Map<String, Any?> = emptyMap(),
        options: Map<String, Any?> = emptyMap(),
    ): LynxNavigationResult {
        guardActivated()?.let { return it }
        ensureEngineInitialized()
        return runtimeAdapter.openUrl(context, url, params, options)
    }

    @JvmStatic
    fun openWithOptionsJson(
        context: Context,
        url: String,
        optionsJson: String,
    ): LynxNavigationResult {
        guardActivated()?.let { return it }
        ensureEngineInitialized()
        return runtimeAdapter.openJson(context, url, optionsJson)
    }

    @JvmStatic
    @JvmOverloads
    fun open(
        context: Context,
        lynxAppId: String,
        bundleName: String,
        params: Map<String, Any?> = emptyMap(),
        options: Map<String, Any?> = emptyMap(),
    ): LynxNavigationResult {
        guardActivated()?.let { return it }
        ensureEngineInitialized()
        return runtimeAdapter.openOta(context, lynxAppId, bundleName, params, options)
    }

    @JvmStatic
    @JvmOverloads
    fun openOta(
        context: Context,
        lynxAppId: String,
        bundleName: String,
        params: Map<String, Any?> = emptyMap(),
        options: Map<String, Any?> = emptyMap(),
    ): LynxNavigationResult = open(context, lynxAppId, bundleName, params, options)

    @JvmStatic
    @JvmOverloads
    fun open(
        context: Context,
        request: LynxPageRequest,
        options: LynxNavigationOptions = LynxNavigationOptions(),
    ): LynxNavigationResult {
        guardActivated()?.let { return it }
        ensureEngineInitialized()
        return runtimeAdapter.openRequest(context, request, options)
    }

    /**
     * 生成完整实时健康体检快照，供业务自检与 Debug `Doctor` Tab 渲染。
     */
    @JvmStatic
    fun diagnose(): JSONObject {
        val currentStage: PrivacyStage
        val config: LynxHostConfig?
        val consent: LynxPrivacyConsent?
        val pluginsList: List<LynxPlugin>
        val engineInited: Boolean
        val otaReadyNow: Boolean
        synchronized(lock) {
            currentStage = stage
            config = preparedConfig
            consent = activeConsent
            pluginsList = activePlugins.values.toList()
            engineInited = engineInitializedFlag || runtimeAdapter.isEngineInitialized()
            otaReadyNow = currentStage == PrivacyStage.ACTIVATED &&
                consent?.ota == true &&
                (otaConfiguredFlag || runtimeAdapter.isOtaRuntimeReady())
        }

        val isActivated = currentStage == PrivacyStage.ACTIVATED
        val lazyArmed = isActivated && (config?.lazyRuntimeInit == true)
        val engineReady = isActivated && (engineInited || lazyArmed)
        val xelementReady = isActivated && classPresent("com.lynx.xelement.XElementBehaviors")
        val webglReady = isActivated &&
            classPresent("com.example.lynxshell.canvas.WebGLModule") &&
            classPresent("com.example.lynxshell.canvas.CanvasUI")

        val pluginDiagnostics = pluginsList.map { plugin ->
            val raw = runCatching { plugin.diagnose() }.getOrElse { error ->
                mapOf("id" to plugin.id, "ready" to false, "error" to (error.message ?: error.javaClass.simpleName))
            }
            val merged = LinkedHashMap<String, Any?>()
            merged["id"] = plugin.id
            raw.forEach { (k, v) -> merged[k] = v }
            merged
        }

        val mapPluginDiag = pluginDiagnostics.firstOrNull { it["id"] == "map" }
        val mapReady = isActivated &&
            consent?.map == true &&
            (mapPluginDiag?.get("ready") == true)

        val pluginModulesCount = if (isActivated) {
            pluginDiagnostics.sumOf { (it["modulesCount"] as? Number)?.toInt() ?: 0 }
        } else {
            0
        }
        val registeredModulesCount = if (isActivated) {
            CORE_REGISTERED_MODULES_COUNT + pluginModulesCount
        } else {
            0
        }

        val pluginsJson = JSONArray()
        pluginDiagnostics.forEach { diag ->
            pluginsJson.put(toJsonObject(diag))
        }

        val frescoMaxBitmapMb = LynxRuntimeInitializer.MAX_BITMAP_CACHE_MB
        val checksJson = JSONArray().apply {
            put(
                checkItem(
                    id = "sdk",
                    title = "Aloka Lynx SDK",
                    status = "PASS",
                    detail = "v$SDK_VERSION ($NAMESPACE) · Lynx Runtime ${BuildConfig.LYNX_RUNTIME_VERSION}",
                ),
            )
            put(
                checkItem(
                    id = "privacy",
                    title = "Privacy Consent Stage",
                    status = when (currentStage) {
                        PrivacyStage.ACTIVATED -> "PASS"
                        PrivacyStage.PREPARED -> "WARN"
                        PrivacyStage.UNPREPARED -> "FAIL"
                    },
                    detail = if (consent != null) {
                        "stage=${currentStage.name} (core=${consent.core}, ota=${consent.ota}, map=${consent.map}, capabilities=${consent.capabilities})"
                    } else {
                        "stage=${currentStage.name} (awaiting LynxHost.activate)"
                    },
                ),
            )
            put(
                checkItem(
                    id = "engine",
                    title = "Engine · XElement · WebGL",
                    status = if (engineReady && xelementReady && webglReady) "PASS" else if (currentStage == PrivacyStage.PREPARED) "WARN" else "FAIL",
                    detail = "engineInitialized=$engineInited, lazyInit=${config?.lazyRuntimeInit ?: true}, xelement=$xelementReady, webgl=$webglReady",
                ),
            )
            put(
                checkItem(
                    id = "fresco",
                    title = "Fresco Memory Cap",
                    status = "PASS",
                    detail = "Bitmap <= ${frescoMaxBitmapMb}MB · Encoded <= ${LynxRuntimeInitializer.MAX_ENCODED_CACHE_MB}MB · downsample=true",
                ),
            )
            put(
                checkItem(
                    id = "ota",
                    title = "OTA & Bundle Runtime",
                    status = if (otaReadyNow) "PASS" else "WARN",
                    detail = if (otaReadyNow) {
                        if (config?.otaConfig != null) "LynxOtaRuntime active (${config.otaConfig.environment})" else "Bundle runtime active"
                    } else {
                        "Inactive (stage=${currentStage.name}, consent.ota=${consent?.ota ?: false})"
                    },
                ),
            )
            put(
                checkItem(
                    id = "map",
                    title = "AMap SPI Plugin",
                    status = if (mapReady) "PASS" else "WARN",
                    detail = when {
                        mapReady -> "LynxMapPlugin active & privacy agreed"
                        mapPluginDiag != null -> "Plugin discovered (consent.map=${consent?.map ?: false}, apiKeyConfigured=${mapPluginDiag["apiKeyConfigured"] == true})"
                        else -> "Optional :lynx-map module not installed"
                    },
                ),
            )
            put(
                checkItem(
                    id = "plugins",
                    title = "SPI Plugins & Native Modules",
                    status = if (isActivated) "PASS" else "WARN",
                    detail = "${pluginDiagnostics.size} plugin(s) discovered · $registeredModulesCount native module(s) registered",
                ),
            )
        }

        return JSONObject()
            .put("sdkVersion", SDK_VERSION)
            .put("namespace", NAMESPACE)
            .put("lynxRuntimeVersion", BuildConfig.LYNX_RUNTIME_VERSION)
            .put("privacyStage", currentStage.name)
            .put("engineReady", engineReady)
            .put("engineInitialized", engineInited)
            .put("xelementReady", xelementReady)
            .put("webglReady", webglReady)
            .put("mapReady", mapReady)
            .put("otaReady", otaReadyNow)
            .put("frescoMaxBitmapMb", frescoMaxBitmapMb)
            .put("frescoMaxEncodedMb", LynxRuntimeInitializer.MAX_ENCODED_CACHE_MB)
            .put("plugins", pluginsJson)
            .put("registeredModulesCount", registeredModulesCount)
            .put("checks", checksJson)
    }

    private fun guardActivated(): LynxNavigationResult? {
        val current = stage
        if (current == PrivacyStage.ACTIVATED) return null
        return LynxNavigationResult(
            code = ERROR_CODE_PRIVACY_CONSENT_REQUIRED,
            message = "$REASON_PRIVACY_CONSENT_REQUIRED: Call LynxHost.activate(consent) after user privacy agreement before opening Lynx pages (current stage=${current.name})",
            affectedCount = 0,
            data = mapOf(
                "errorCode" to REASON_PRIVACY_CONSENT_REQUIRED,
                "reason" to REASON_PRIVACY_CONSENT_REQUIRED,
                "privacyStage" to current.name,
            ),
        )
    }

    private fun snapshotPlugins(): List<LynxPlugin> = synchronized(lock) {
        activePlugins.values.toList()
    }

    private fun resolveLegacyFallbackPlugins(): List<LynxPlugin> = synchronized(lock) {
        legacyFallbackPlugins ?: runCatching { servicePluginSupplier() }
            .getOrDefault(emptyList())
            .also { legacyFallbackPlugins = it }
    }

    private fun classPresent(className: String): Boolean =
        runCatching { Class.forName(className, false, LynxHost::class.java.classLoader) != null }
            .getOrDefault(false)

    private fun checkItem(id: String, title: String, status: String, detail: String): JSONObject =
        JSONObject()
            .put("id", id)
            .put("title", title)
            .put("status", status)
            .put("detail", detail)

    private fun toJsonObject(map: Map<String, Any?>): JSONObject {
        val obj = JSONObject()
        map.forEach { (key, value) ->
            when (value) {
                null -> obj.put(key, JSONObject.NULL)
                is Map<*, *> -> obj.put(
                    key,
                    toJsonObject(value.entries.associate { it.key.toString() to it.value }),
                )
                is Iterable<*> -> obj.put(key, JSONArray(value.toList()))
                else -> obj.put(key, value)
            }
        }
        return obj
    }

    internal fun resetForTest(
        adapter: RuntimeAdapter = ProductionRuntimeAdapter,
        discoveredPluginsSupplier: (() -> List<LynxPlugin>)? = null,
    ) {
        synchronized(lock) {
            runtimeAdapter = adapter
            servicePluginSupplier = discoveredPluginsSupplier ?: {
                val loader = LynxPlugin::class.java.classLoader ?: Thread.currentThread().contextClassLoader
                ServiceLoader.load(LynxPlugin::class.java, loader).iterator().asSequence().toList()
            }
            stage = PrivacyStage.UNPREPARED
            preparedApplication = null
            preparedConfig = null
            activatedConfig = null
            activeConsent = null
            lifecycleRegisteredApp = null
            engineInitializedFlag = false
            otaConfiguredFlag = false
            activePlugins.clear()
            legacyFallbackPlugins = null
        }
    }
}
