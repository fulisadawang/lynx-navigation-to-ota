package com.aloka.lynx

import android.app.Application
import android.content.Context
import com.example.lynxshell.model.LynxPageRequest
import com.example.lynxshell.routing.LynxNavigationOptions
import com.example.lynxshell.routing.LynxNavigationResult
import com.example.lynxshell.runtime.LynxNativeModuleLifecycleHost
import com.example.lynxshell.web.Cookies
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.CookieHandler
import java.net.URI

class LynxHostTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    private lateinit var app: FakeApplication
    private lateinit var fakeRuntime: FakeRuntimeAdapter
    private var serviceLoaderCallCount = 0
    private val discoveredPlugins = mutableListOf<LynxPlugin>()

    @Before
    fun setUp() {
        app = FakeApplication(tempFolder.newFolder("app-files"))
        fakeRuntime = FakeRuntimeAdapter()
        serviceLoaderCallCount = 0
        discoveredPlugins.clear()
        LynxHost.resetForTest(
            adapter = fakeRuntime,
            discoveredPluginsSupplier = {
                serviceLoaderCallCount += 1
                discoveredPlugins.toList()
            },
        )
    }

    @After
    fun tearDown() {
        LynxHost.resetForTest()
    }

    @Test
    fun `unprepared stage rejects open with PRIVACY_CONSENT_REQUIRED and reports UNPREPARED snapshot`() {
        assertEquals(LynxHost.PrivacyStage.UNPREPARED, LynxHost.privacyStage)
        assertFalse(LynxHost.isActivated())

        val blocked = LynxHost.open(app, "assets://bundles/main.lynx.bundle")
        assertFalse(blocked.isSuccess)
        assertEquals(LynxHost.ERROR_CODE_PRIVACY_CONSENT_REQUIRED, blocked.code)
        assertEquals(LynxHost.REASON_PRIVACY_CONSENT_REQUIRED, blocked.data["errorCode"])
        assertEquals("UNPREPARED", blocked.data["privacyStage"])
        assertEquals(0, fakeRuntime.openCalls)
        assertEquals(0, fakeRuntime.engineInitCount)

        val snapshot = LynxHost.diagnose()
        assertEquals("1.2.0", snapshot.getString("sdkVersion"))
        assertEquals("com.aloka.lynx", snapshot.getString("namespace"))
        assertEquals("UNPREPARED", snapshot.getString("privacyStage"))
        assertFalse(snapshot.getBoolean("engineReady"))
        assertFalse(snapshot.getBoolean("xelementReady"))
        assertFalse(snapshot.getBoolean("webglReady"))
        assertFalse(snapshot.getBoolean("mapReady"))
        assertFalse(snapshot.getBoolean("otaReady"))
        assertEquals(16, snapshot.getInt("frescoMaxBitmapMb"))
        assertEquals(0, snapshot.getInt("registeredModulesCount"))
    }

    @Test
    fun `prepare records pure in-memory config with zero runtime or ServiceLoader IO and guards open`() {
        val explicitPlugin = RecordingPlugin(id = "custom-analytics", modulesCount = 3)
        discoveredPlugins += RecordingPlugin(id = "map", modulesCount = 2)
        val customOkHttp = OkHttpClient()

        LynxHost.prepare(app) {
            ota("https://ota.aloka.invalid", hostApp = "capp", environment = "PROD", clientToken = "tok")
            amap("test-placeholder-not-real", enabled = true)
            okHttpClientFactory { customOkHttp }
            plugin(explicitPlugin)
        }

        assertEquals(LynxHost.PrivacyStage.PREPARED, LynxHost.privacyStage)
        assertFalse(LynxHost.isActivated())
        // Stage 0 guarantees: zero ServiceLoader scan, zero engine init, zero bundle runtime init, zero plugin activation.
        assertEquals(0, serviceLoaderCallCount)
        assertEquals(0, fakeRuntime.engineInitCount)
        assertEquals(0, fakeRuntime.bundleRuntimeInstallCount)
        assertEquals(0, fakeRuntime.lifecycleRegisterCount)
        assertEquals(1, explicitPlugin.prepareCount)
        assertEquals(0, explicitPlugin.activateCount)
        assertFalse(LynxHost.installGlobalCookieHandler())
        assertEquals(customOkHttp, LynxHost.okHttpClientFactory()?.create())

        // Redacted toString check on AMap config.
        val configString = LynxHost.currentConfig()?.amapConfig.toString()
        assertFalse(configString.contains("test-placeholder-not-real"))
        assertTrue(configString.contains("apiKeyConfigured=true"))

        // All open overloads must remain blocked with PRIVACY_CONSENT_REQUIRED in PREPARED stage.
        val blockedUrl = LynxHost.open(app, "assets://bundles/main.lynx.bundle")
        val blockedJson = LynxHost.openWithOptionsJson(app, "assets://bundles/main.lynx.bundle", "{}")
        val blockedOta = LynxHost.open(app, "10000001", "home.lynx.bundle")
        val blockedReq = LynxHost.open(
            app,
            LynxPageRequest(bundleUrl = "assets://bundles/main.lynx.bundle"),
            LynxNavigationOptions(),
        )
        for (res in listOf(blockedUrl, blockedJson, blockedOta, blockedReq)) {
            assertFalse(res.isSuccess)
            assertEquals(LynxHost.ERROR_CODE_PRIVACY_CONSENT_REQUIRED, res.code)
            assertEquals(LynxHost.REASON_PRIVACY_CONSENT_REQUIRED, res.data["reason"])
            assertEquals("PREPARED", res.data["privacyStage"])
        }
        assertEquals(0, fakeRuntime.openCalls)

        val snapshot = LynxHost.diagnose()
        assertEquals("PREPARED", snapshot.getString("privacyStage"))
        assertFalse(snapshot.getBoolean("engineReady"))
        assertFalse(snapshot.getBoolean("otaReady"))
        assertFalse(snapshot.getBoolean("mapReady"))
    }

    @Test
    fun `activate discovers SPI plugins idempotently supports lazy engine init and upgrades map consent`() {
        val mapPlugin = RecordingPlugin(id = "map", modulesCount = 2, readyOnlyWhenMapAgreed = true)
        val capPlugin = RecordingPlugin(id = "capacitor", modulesCount = 35)
        discoveredPlugins += listOf(mapPlugin, capPlugin)

        LynxHost.prepare(app) {
            lazyRuntimeInit = true
            ota(
                LynxOtaConfig(
                    apiBaseUri = URI.create("https://ota.aloka.invalid"),
                    hostApp = "capp",
                    environment = "PROD",
                    clientToken = "client-token",
                ),
            )
            amap("placeholder", enabled = true)
        }

        // Core consent = false refuses activation and stays PREPARED.
        assertFalse(LynxHost.activate(LynxPrivacyConsent(core = false)))
        assertEquals(LynxHost.PrivacyStage.PREPARED, LynxHost.privacyStage)
        assertEquals(0, mapPlugin.activateCount)

        // Activate with core + ota + capabilities, map = false, custom anonymous deviceId.
        val initialConsent = LynxPrivacyConsent(
            core = true,
            ota = true,
            map = false,
            capabilities = true,
            deviceId = "oaid-anonymous-99",
        )
        assertTrue(LynxHost.activate(initialConsent))
        assertEquals(LynxHost.PrivacyStage.ACTIVATED, LynxHost.privacyStage)
        assertTrue(LynxHost.isActivated())
        assertEquals(1, serviceLoaderCallCount)
        assertEquals(1, fakeRuntime.lifecycleRegisterCount)
        assertEquals(1, fakeRuntime.bundleRuntimeInstallCount)
        assertEquals("oaid-anonymous-99", fakeRuntime.lastEffectiveDeviceId)
        assertEquals(1, mapPlugin.prepareCount)
        assertEquals(1, mapPlugin.activateCount)
        assertEquals(1, capPlugin.activateCount)
        // lazyRuntimeInit = true defers native engine init until first open().
        assertEquals(0, fakeRuntime.engineInitCount)
        assertEquals(1, fakeRuntime.lazyArmCount)

        // Idempotent second call with identical consent must not re-run lifecycle or plugin activation.
        assertTrue(LynxHost.activate(initialConsent))
        assertEquals(1, fakeRuntime.lifecycleRegisterCount)
        assertEquals(1, fakeRuntime.bundleRuntimeInstallCount)
        assertEquals(1, mapPlugin.activateCount)

        val diagBeforeMap = LynxHost.diagnose()
        assertEquals("1.2.0", diagBeforeMap.getString("sdkVersion"))
        assertEquals("com.aloka.lynx", diagBeforeMap.getString("namespace"))
        assertEquals("ACTIVATED", diagBeforeMap.getString("privacyStage"))
        assertTrue(diagBeforeMap.getBoolean("engineReady"))
        assertFalse(diagBeforeMap.getBoolean("engineInitialized"))
        assertTrue(diagBeforeMap.getBoolean("xelementReady"))
        assertTrue(diagBeforeMap.getBoolean("webglReady"))
        assertFalse(diagBeforeMap.getBoolean("mapReady"))
        assertTrue(diagBeforeMap.getBoolean("otaReady"))
        assertEquals(16, diagBeforeMap.getInt("frescoMaxBitmapMb"))
        assertEquals(2, diagBeforeMap.getJSONArray("plugins").length())
        // 6 core modules + 2 map + 35 capacitor = 43
        assertEquals(43, diagBeforeMap.getInt("registeredModulesCount"))
        val checks = diagBeforeMap.getJSONArray("checks")
        assertTrue(checks.length() >= 6)
        for (i in 0 until checks.length()) {
            val item = checks.getJSONObject(i)
            assertTrue(item.getString("id").isNotBlank())
            assertTrue(item.getString("title").isNotBlank())
            assertTrue(item.getString("status") in setOf("PASS", "WARN", "FAIL"))
            assertTrue(item.getString("detail").isNotBlank())
        }

        // First open() initializes engine on demand and succeeds.
        val opened = LynxHost.open(app, "assets://bundles/main.lynx.bundle")
        assertTrue(opened.isSuccess)
        assertEquals(1, fakeRuntime.engineInitCount)
        assertEquals(1, fakeRuntime.openCalls)
        assertTrue(LynxHost.diagnose().getBoolean("engineInitialized"))

        // Consent upgrade: user later grants map privacy -> mapReady flips to true!
        assertTrue(LynxHost.activate(initialConsent.copy(map = true)))
        assertEquals(2, mapPlugin.activateCount)
        assertTrue(LynxHost.diagnose().getBoolean("mapReady"))
    }

    @Test
    fun `install shortcut activates in one step and Cookies default does not hijack global CookieHandler`() {
        discoveredPlugins += RecordingPlugin(id = "capacitor", modulesCount = 35)
        val previousCookieHandler = CookieHandler.getDefault()
        try {
            CookieHandler.setDefault(null)
            Cookies.init(app, installGlobalCookieHandler = false)
            assertNull("Cookies.init must not install global CookieHandler by default", CookieHandler.getDefault())

            val activated = LynxHost.install(
                application = app,
                consent = LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true),
            ) {
                lazyRuntimeInit = false
            }
            assertTrue(activated)
            assertEquals(LynxHost.PrivacyStage.ACTIVATED, LynxHost.privacyStage)
            assertEquals(1, fakeRuntime.engineInitCount)
        } finally {
            CookieHandler.setDefault(previousCookieHandler)
        }
    }

    private class FakeApplication(private val dir: File) : Application() {
        override fun getApplicationContext(): Context = this
        override fun getFilesDir(): File = dir
        override fun getPackageName(): String = "com.aloka.lynx.test"
    }

    private class RecordingPlugin(
        override val id: String,
        private val modulesCount: Int,
        private val readyOnlyWhenMapAgreed: Boolean = false,
    ) : LynxPlugin {
        var prepareCount = 0
        var activateCount = 0
        var lastConsent: LynxPrivacyConsent? = null

        override fun onPrepare(application: Application, config: LynxHostConfig) {
            prepareCount += 1
        }

        override fun onActivate(application: Application, consent: LynxPrivacyConsent) {
            activateCount += 1
            lastConsent = consent
        }

        override fun diagnose(): Map<String, Any?> {
            val ready = if (readyOnlyWhenMapAgreed) lastConsent?.map == true else activateCount > 0
            return mapOf(
                "id" to id,
                "ready" to ready,
                "modulesCount" to modulesCount,
                "apiKeyConfigured" to true,
            )
        }
    }

    private class FakeRuntimeAdapter : LynxHost.RuntimeAdapter {
        var lifecycleRegisterCount = 0
        var bundleRuntimeInstallCount = 0
        var lazyArmCount = 0
        var engineInitCount = 0
        var openCalls = 0
        var otaReady = false
        var lastEffectiveDeviceId: String? = null
        var installedModuleHost: LynxNativeModuleLifecycleHost? = null

        override fun installNavigationHandlers(appHome: AppHomeHandler?, sessionExit: SessionExitHandler?) = Unit

        override fun registerHostLifecycle(
            application: Application,
            onForeground: () -> Unit,
            onTrimMemory: (Int) -> Unit,
        ) {
            lifecycleRegisterCount += 1
        }

        override fun installModuleHost(host: LynxNativeModuleLifecycleHost) {
            installedModuleHost = host
        }

        override fun installBundleRuntime(
            application: Application,
            config: LynxHostConfig,
            consent: LynxPrivacyConsent,
        ): Boolean {
            bundleRuntimeInstallCount += 1
            lastEffectiveDeviceId = config.otaConfig?.deviceId ?: consent.deviceId
            otaReady = consent.ota && (config.otaConfig != null || config.customBundleRuntime != null)
            return otaReady
        }

        override fun armLazyEngineInit(application: Application, initializer: () -> Unit) {
            lazyArmCount += 1
        }

        override fun initializeEngine(application: Application) {
            engineInitCount += 1
        }

        override fun isEngineInitialized(): Boolean = engineInitCount > 0

        override fun isOtaRuntimeReady(): Boolean = otaReady

        override fun onApplicationForeground() = Unit

        override fun onTrimMemory(level: Int) = Unit

        override fun openUrl(
            context: Context,
            url: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult {
            openCalls += 1
            return LynxNavigationResult(code = 0, message = "ok", affectedCount = 1)
        }

        override fun openJson(context: Context, url: String, optionsJson: String): LynxNavigationResult {
            openCalls += 1
            return LynxNavigationResult(code = 0, message = "ok", affectedCount = 1)
        }

        override fun openOta(
            context: Context,
            lynxAppId: String,
            bundleName: String,
            params: Map<String, Any?>,
            options: Map<String, Any?>,
        ): LynxNavigationResult {
            openCalls += 1
            return LynxNavigationResult(code = 0, message = "ok", affectedCount = 1)
        }

        override fun openRequest(
            context: Context,
            request: LynxPageRequest,
            options: LynxNavigationOptions,
        ): LynxNavigationResult {
            openCalls += 1
            return LynxNavigationResult(code = 0, message = "ok", affectedCount = 1)
        }
    }
}
