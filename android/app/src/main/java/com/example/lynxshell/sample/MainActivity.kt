package com.example.lynxshell.sample

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.example.lynxshell.LynxRouter
import com.example.lynxshell.ota.EmbeddedBundleRegistry
import com.google.android.material.button.MaterialButton

/**
 * 原生调试入口。
 *
 * 业务 App 集成时通常由自己的 Router 直接构造 LynxPageRequest，
 * 这个 Activity 可以保留为 InHouse 工具，也可以从 Release Manifest 中移除。
 */
class MainActivity : AppCompatActivity() {
    private var userSelectionStateView: TextView? = null
    private val userSelectionHandler = Handler(Looper.getMainLooper())
    private val userSelectionTick = object : Runnable {
        override fun run() {
            val value = OtaUserSelectionDebug.STATE_PREFIX + OtaUserSelectionDebug.state(this@MainActivity)
            userSelectionStateView?.let { view ->
                if (view.contentDescription?.toString() != value) view.contentDescription = value
            }
            userSelectionHandler.postDelayed(this, 250L)
        }
    }
    private companion object {
        const val OTA_TEST_BUNDLE_NAME = "home.lynx.bundle"
        const val PLAYGROUND_OTA_BUNDLE_NAME = "main.lynx.bundle"
        const val OTA_STORE_V3_FIXTURE_BUNDLE_NAME = "pages/10000001/bundle-050.lynx.bundle"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (!intent.getBooleanExtra("lynx_shell.show_native_launcher", false) && BundleLoadingManualDemo.enabled(this)) {
            BundleLoadingManualDemo.show(this)
            return
        }

        if (OtaUserSelectionDebug.enabled) {
            showUserSelectionLauncher()
            return
        }

        setContentView(R.layout.activity_launcher)

        if (BuildConfig.DEBUG && (BuildConfig.LYNX_OTA_DEVICE_E2E || BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E)) {
            findViewById<TextView>(R.id.launcher_description).text =
                if (BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) {
                    "APK 内置资源 · 10020000；主 Bundle 与 Async Bundle 来自 APK assets，中英文随各自 Bundle。"
                } else {
                    "本机 TEST · template / 10020000；主 Bundle 与 Async Bundle 经 OTA 下载，中英文随各自 Bundle。"
                }
            findViewById<View>(R.id.canvas_demo_card).visibility = View.GONE
            findViewById<MaterialButton>(R.id.open_playground_button).visibility = View.GONE
            findViewById<MaterialButton>(R.id.open_native_tab_demo_button).visibility = View.GONE
            findViewById<MaterialButton>(R.id.open_monitoring_acceptance_button).visibility = View.GONE
            if (BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) {
                findViewById<MaterialButton>(R.id.open_ota_storage_inspector_button).visibility = View.GONE
                findViewById<MaterialButton>(R.id.manual_sync_all_ota_button).visibility = View.GONE
                findViewById<MaterialButton>(R.id.clear_ota_button).visibility = View.GONE
            }
        }

        findViewById<MaterialButton>(R.id.open_canvas_solar_system_button).setOnClickListener {
            openDirectCanvasDemo("canvas-solar-system.lynx.bundle", "Solar System", immersive = true)
        }

        findViewById<MaterialButton>(R.id.open_canvas_element_button).setOnClickListener {
            openDirectCanvasDemo("canvas-element.lynx.bundle", "Canvas Element")
        }

        findViewById<MaterialButton>(R.id.open_canvas_2d_button).setOnClickListener {
            openDirectCanvasDemo("canvas-2d.lynx.bundle", "Canvas 2D")
        }

        findViewById<MaterialButton>(R.id.open_canvas_e2e_button).setOnClickListener {
            openDirectCanvasDemo("canvas-e2e.lynx.bundle", "Canvas E2E")
        }

        findViewById<MaterialButton>(R.id.open_web_native_capabilities_button).setOnClickListener {
            openDirectCanvasDemo("web-native-capabilities.lynx.bundle", "Web 标准 & 30+ 原生能力验收")
        }

        findViewById<MaterialButton>(R.id.open_svg_charts_button).setOnClickListener {
            openDirectCanvasDemo("svg-charts.lynx.bundle", "SVG 图表 & Glass / XElement 增强")
        }

        findViewById<MaterialButton>(R.id.open_map_custom_marker_button).setOnClickListener {
            openDirectCanvasDemo("map-custom-marker.lynx.bundle", "高德地图 <LynxMapMarker>（JSX 自定义气泡大头针）")
        }

        findViewById<MaterialButton>(R.id.open_ai_markdown_stream_button).setOnClickListener {
            openDirectCanvasDemo("ai-markdown-stream.lynx.bundle", "AI 流式助手（原生 <markdown> + SSE 打字机）")
        }

        findViewById<MaterialButton>(R.id.open_local_playground_button).setOnClickListener {
            openLocalPlaygroundHome()
        }

        findViewById<MaterialButton>(R.id.open_playground_button).setOnClickListener {
            openPlaygroundHome()
        }

        findViewById<MaterialButton>(R.id.open_ota_acceptance_button).apply {
            if (BuildConfig.DEBUG && BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) {
                text = "打开 APK 内置双语电商页"
            } else if (BuildConfig.DEBUG && BuildConfig.LYNX_OTA_DEVICE_E2E) {
                text = "打开 OTA 电商验收页（含 Async 双语）"
            }
            setOnClickListener {
                if (BuildConfig.DEBUG && (BuildConfig.LYNX_OTA_DEVICE_E2E || BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E)) {
                    openSidecarDevicePage()
                } else {
                    openOtaAcceptanceHome()
                }
            }
        }

        findViewById<MaterialButton>(R.id.open_native_tab_demo_button).setOnClickListener {
            startActivity(Intent(this, NativeTabDemoActivity::class.java))
        }

        findViewById<MaterialButton>(R.id.open_monitoring_acceptance_button).setOnClickListener {
            startActivity(Intent(this, MonitoringAcceptanceActivity::class.java))
        }

        findViewById<MaterialButton>(R.id.open_ota_storage_inspector_button).setOnClickListener {
            startActivity(Intent(this, OtaStorageInspectorActivity::class.java))
        }

        // Demo 脚本入口：复用 Application 启动/回前台的同一条原生全量 OTA 链路，
        // App ID 由接口返回，Demo 不自行拼接、过滤或生成 App ID。
        findViewById<MaterialButton>(R.id.manual_sync_all_ota_button).setOnClickListener {
            LynxRouter.onApplicationForeground()
            Toast.makeText(this, "已触发原生全量 OTA 同步，正在后台执行", Toast.LENGTH_LONG).show()
        }

        findViewById<MaterialButton>(R.id.clear_ota_button).setOnClickListener {
            it.isEnabled = false
            Toast.makeText(this, "正在清理本地 OTA Bundle…", Toast.LENGTH_SHORT).show()
            LynxRouter.deleteAllOtaBundles { success, message ->
                it.isEnabled = true
                val text = if (success) {
                    "已清理全部 OTA Bundle；下次打开会重新下载"
                } else {
                    message ?: "OTA Bundle 清理失败"
                }
                Toast.makeText(this, text, Toast.LENGTH_LONG).show()
            }
        }

        // 默认直接进入 OTA 验收首页；普通 Playground 入口仍保留在原生 Launcher 按钮中。
        // 真机验收可通过显式 debug intent 直接进入原生 Tab，避免依赖 Lynx 页面点击坐标。
        if (BuildConfig.DEBUG && intent.getBooleanExtra("lynx_shell.open_native_tab", false) && savedInstanceState == null) {
            startActivity(Intent(this, NativeTabDemoActivity::class.java))
            return
        }
        if (BuildConfig.DEBUG && intent.getBooleanExtra("lynx_shell.open_playground", false) && savedInstanceState == null) {
            if (intent.getBooleanExtra("lynx_shell.fail_first_screen", false)) {
                LynxRouter.debugFailNextFirstScreen()
            }
            openPlaygroundHome()
            return
        }
        if (BuildConfig.DEBUG &&
            (BuildConfig.LYNX_OTA_DEVICE_E2E || BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) &&
            !intent.getBooleanExtra("lynx_shell.show_native_launcher", false) &&
            savedInstanceState == null
        ) {
            openSidecarDevicePage()
            return
        }
    }

    /** 冷启动只展示原生入口；等待 Application 的一次同步，不额外发起 latest。 */
    private fun showUserSelectionLauncher() {
        title = "OTA 用户灰度验收"
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 24, 24, 24)
        }
        val state = TextView(this).apply {
            textSize = 14f
            val snapshot = OtaUserSelectionDebug.state(this@MainActivity)
            text = "Debug 独立 Store\n用户=${snapshot.getString("audience")} · APK versionCode=${snapshot.getString("versioncode")}\n" +
                "Store=${snapshot.getString("nativeStoreId")}\n等待启动同步完成后打开原生 Tab"
            contentDescription = OtaUserSelectionDebug.STATE_PREFIX + snapshot.toString()
        }
        userSelectionStateView = state
        root.addView(state)
        root.addView(CheckBox(this).apply {
            text = "候选模式（下次冷启动生效）"
            contentDescription = "ota-candidate-next"
            isChecked = OtaUserSelectionDebug.candidateForNextLaunch(this@MainActivity)
            setOnCheckedChangeListener { _, checked ->
                OtaUserSelectionDebug.setCandidateForNextLaunch(this@MainActivity, checked)
                val value = OtaUserSelectionDebug.STATE_PREFIX + OtaUserSelectionDebug.state(this@MainActivity)
                if (state.contentDescription?.toString() != value) state.contentDescription = value
            }
        })
        root.addView(MaterialButton(this).apply {
            text = "打开原生 Tab 承载 Demo"
            contentDescription = "ota-open-native-tabs"
            setOnClickListener { startActivity(Intent(this@MainActivity, NativeTabDemoActivity::class.java)) }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(root)
    }

    private fun openDirectCanvasDemo(bundleName: String, title: String, immersive: Boolean = false) {
        val result = LynxRouter.open(
            context = this,
            bundle = "assets://bundles/$bundleName",
            params = mapOf("source" to "android-canvas-launcher"),
            options = mapOf(
                "title" to title,
                "fullscreen" to immersive,
                "showToolbar" to !immersive,
                "backGestureEnabled" to true,
            ),
        )
        if (!result.isSuccess) {
            Toast.makeText(this, result.message ?: "无法打开 $title", Toast.LENGTH_LONG).show()
        }
    }

    private fun openLocalPlaygroundHome() {
        val result = LynxRouter.open(
            context = this,
            bundle = "assets://bundles/main.lynx.bundle",
            params = mapOf("source" to "android-local-playground-home"),
            options = mapOf(
                "title" to "Playground 本地首页",
                "fullscreen" to true,
                "showToolbar" to false,
                "backGestureEnabled" to true,
            ),
        )
        if (!result.isSuccess) {
            Toast.makeText(this, result.message ?: "无法打开本地 Playground 首页", Toast.LENGTH_LONG).show()
        }
    }

    private fun openOtaAcceptanceHome() {
        runCatching {
            val appId = demoOtaAppId()
            LynxRouter.open(
                context = this,
                lynxAppId = appId,
                bundleName = demoBundleName(OTA_TEST_BUNDLE_NAME),
                params = mapOf(
                    "source" to "android-ota-acceptance-home",
                    "acceptance" to true,
                ),
                options = mapOf(
                    "title" to "OTA 验收首页",
                    "fullscreen" to true,
                    "showToolbar" to false,
                    "backGestureEnabled" to true,
                ),
            )
        }.onFailure { error ->
            Toast.makeText(this, error.message ?: "OTA 验收首页打开失败", Toast.LENGTH_LONG).show()
        }
    }

    private fun openSidecarDevicePage() {
        runCatching {
            LynxRouter.open(
                context = this,
                lynxAppId = "10020000",
                bundleName = "OtaEcommercePage.lynx.bundle",
                params = mapOf(
                    "source" to if (BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) {
                        "android-embedded-assets-device-test"
                    } else {
                        "android-sidecar-device-test"
                    },
                ),
                options = mapOf(
                    "title" to if (BuildConfig.LYNX_EMBEDDED_ASSETS_DEVICE_E2E) {
                        "APK 内置双语电商"
                    } else {
                        "OTA 双语/Async 真机验收"
                    },
                    "fullscreen" to false,
                    "showToolbar" to false,
                ),
            )
        }.onFailure { error ->
            Toast.makeText(this, error.message ?: "电商验收页打开失败", Toast.LENGTH_LONG).show()
        }
    }

    private fun openPlaygroundHome() {
        runCatching {
            val appId = demoOtaAppId()
            LynxRouter.open(
                context = this,
                lynxAppId = appId,
                bundleName = demoBundleName(PLAYGROUND_OTA_BUNDLE_NAME),
                params = mapOf("source" to "android-playground-ota-home"),
                options = mapOf(
                    "title" to "Playground OTA 首页",
                    "fullscreen" to true,
                    "showToolbar" to false,
                    "backGestureEnabled" to true,
                ),
            )
        }.onFailure { error ->
            Toast.makeText(this, error.message ?: "Playground OTA 首页打开失败", Toast.LENGTH_LONG).show()
        }
    }

    /** Demo 的 appId 只从 APK 内置 Manifest 推导，不按 bundle 文件名猜测或自行生成。 */
    private fun demoOtaAppId(): String =
        EmbeddedBundleRegistry(this).uniqueAppIdForBundles(
            setOf(OTA_TEST_BUNDLE_NAME, PLAYGROUND_OTA_BUNDLE_NAME),
        ) ?: error("内置 Manifest 中没有唯一的 OTA Demo appId")

    private fun demoBundleName(embeddedBundleName: String): String =
        if (BuildConfig.DEBUG && BuildConfig.LYNX_OTA_LOCAL_SERVER) {
            OTA_STORE_V3_FIXTURE_BUNDLE_NAME
        } else {
            embeddedBundleName
        }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        LynxCapacitorDemoHost.onNewIntent(this, intent)
        // reLaunch 的 CLEAR_TOP 会复用当前实例；更新 Intent 方便宿主读取最新主页参数。
        setIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        if (OtaUserSelectionDebug.enabled) { userSelectionHandler.removeCallbacks(userSelectionTick); userSelectionHandler.post(userSelectionTick) }
    }

    override fun onPause() {
        userSelectionHandler.removeCallbacks(userSelectionTick)
        super.onPause()
    }

    override fun onDestroy() {
        userSelectionHandler.removeCallbacks(userSelectionTick)
        super.onDestroy()
    }

}
