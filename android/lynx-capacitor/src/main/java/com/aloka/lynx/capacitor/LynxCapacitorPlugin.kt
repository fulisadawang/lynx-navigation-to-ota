package com.aloka.lynx.capacitor

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import com.aloka.lynx.LynxHostConfig
import com.aloka.lynx.LynxPlugin
import com.aloka.lynx.LynxPrivacyConsent
import com.example.lynxcapacitormodule.LynxCapacitorHost
import com.example.lynxcapacitormodule.LynxCapacitorHostProvider
import com.example.lynxcapacitormodule.LynxCapacitorModule
import com.example.lynxcapacitormodule.LynxCapacitorRuntime
import com.example.lynxcapacitormodule.NativeCapabilityCatalog
import com.example.lynxcapacitormodule.angularlynx.AngularLynxCapabilityRegistrar
import com.example.lynxshell.LynxRouter
import com.example.lynxshell.LynxShell
import com.example.lynxshell.runtime.LynxNativeMediaHost
import com.example.lynxshell.runtime.LynxNativeModuleLifecycleHost
import com.example.lynxshell.runtime.LynxSystemUIHandle
import com.example.lynxshell.runtime.LynxSystemUIResult
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.LynxView
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.util.WeakHashMap

/**
 * `:lynx-capacitor` 的 `ServiceLoader` SPI 插件实现。
 *
 * 自动接管 `LynxCapacitorRuntime.install`、`LynxCapacitorModule` 注册、
 * `AngularLynxCapabilityRegistrar.registerAll()`、内置默认 `SystemUIAdapter`、
 * `LynxNativeMediaHost` 与 `destroyForContext`，彻底消除宿主 131 行胶水样板代码。
 */
class LynxCapacitorPlugin : LynxPlugin {
    override val id: String = PLUGIN_ID

    @Volatile
    private var capabilitiesConsent: Boolean = false

    @Volatile
    private var activated: Boolean = false

    override fun onPrepare(application: Application, config: LynxHostConfig) {
        // Stage 0 严格零副作用。
    }

    override fun onActivate(application: Application, consent: LynxPrivacyConsent) {
        capabilitiesConsent = consent.capabilities
        if (!consent.capabilities) return
        SharedHostBridge.install(application, registerShellModuleHost = false)
        activated = true
    }

    override fun onViewActive(activity: Activity, view: LynxView) {
        if (!activated && !SharedHostBridge.isInstalled) return
        SharedHostBridge.onViewActive(activity, view)
    }

    override fun onViewDestroy(context: Context) {
        SharedHostBridge.onViewDestroy(context)
    }

    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        SharedHostBridge.onActivityResult(activity, requestCode, resultCode, data)
    }

    override fun onRequestPermissionsResult(
        activity: Activity,
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        SharedHostBridge.onRequestPermissionsResult(activity, requestCode, permissions, grantResults)
    }

    override fun onNewIntent(activity: Activity, intent: Intent) {
        SharedHostBridge.onNewIntent(activity, intent)
    }

    override fun diagnose(): Map<String, Any?> {
        val ready = activated || SharedHostBridge.isInstalled
        val angularCount = AngularLynxCapabilityRegistrar.REGISTERED_MODULE_NAMES.size
        return linkedMapOf(
            "id" to id,
            "ready" to ready,
            "capabilitiesConsent" to capabilitiesConsent,
            "modulesCount" to if (ready) 1 + angularCount else 0,
            "capacitorSpecsCount" to NativeCapabilityCatalog.specs.size,
            "angularModulesCount" to angularCount,
            "systemUiHostConfigured" to ready,
        )
    }

    /**
     * 共享进程级系统 UI 与生命周期桥接单例，确保 `ServiceLoader` 实例与测试兼容恢复入口
     * [installHostBridge] 共用同一份 `activeViews` / `adapters` 状态。
     */
    private object SharedHostBridge :
        LynxNativeModuleLifecycleHost,
        LynxNativeMediaHost,
        LynxCapacitorHostProvider {

        private val activeViews = WeakHashMap<Activity, WeakReference<LynxView>>()
        private val adapters = WeakHashMap<Context, SystemUIAdapter>()

        @Volatile
        var isInstalled: Boolean = false
            private set

        override val supportedMethods: Set<String> = setOf(
            "StatusBar.setStyle",
            "StatusBar.hide",
            "StatusBar.show",
            "SystemBars.setStyle",
            "SafeArea.setSystemBarsStyle",
            "SafeArea.hideSystemBars",
            "SafeArea.showSystemBars",
            "ScreenOrientation.lock",
            "ScreenOrientation.unlock",
            "TextZoom.get",
            "TextZoom.set",
        )

        fun install(application: Application, registerShellModuleHost: Boolean) {
            LynxCapacitorRuntime.install(application)
            LynxCapacitorRuntime.setHostProvider(this)
            LynxEnv.inst().registerModule(LynxCapacitorModule.MODULE_NAME, LynxCapacitorModule::class.java)
            AngularLynxCapabilityRegistrar.registerAll()
            if (registerShellModuleHost) {
                LynxShell.installNativeModuleHost(this)
            }
            LynxShell.installNativeMediaHost(this)
            isInstalled = true
        }

        override fun call(
            callerContext: Context,
            methodName: String,
            optionsJSON: String,
            complete: (JSONObject) -> Unit,
        ) {
            LynxCapacitorRuntime.handleLegacyMedia(callerContext, methodName, optionsJSON, complete)
        }

        override fun onViewDestroy(context: Context) {
            AngularLynxCapabilityRegistrar.destroyForContext(context)
            LynxCapacitorRuntime.destroyForContext(context)
            release(context)
        }

        override fun onViewActive(activity: Activity, view: LynxView) {
            val previous = activeViews[activity]?.get()
            if (previous !== view) {
                if (previous != null) {
                    adapters.values.firstOrNull {
                        it.handle.sourceView === previous && it.handle.owningActivity === activity
                    }?.handle?.deactivate()
                }
                activeViews[activity] = WeakReference(view)
                adapters.values.firstOrNull { it.handle.sourceView === view }?.handle?.activate()
            }
            LynxCapacitorRuntime.activate(view.lynxContext)
        }

        override fun resolve(callerContext: Context): LynxCapacitorHost? {
            val cached = adapters[callerContext]
            if (cached != null) return cached.takeIf { it.handle.isAvailable }
            val handle = LynxRouter.systemUIHandle(callerContext) ?: return null
            if (!isActive(handle)) return null
            return SystemUIAdapter(handle).also { adapters[callerContext] = it }
        }

        override fun release(callerContext: Context) {
            val adapter = adapters.remove(callerContext) ?: return
            val activity = adapter.handle.owningActivity
            val sourceView = adapter.handle.sourceView
            val ownsWindow = activity != null && sourceView != null && activeViews[activity]?.get() === sourceView
            adapter.handle.release(restoreWindowState = ownsWindow)
            if (ownsWindow) activeViews.remove(activity)
        }

        private fun isActive(handle: LynxSystemUIHandle): Boolean =
            handle.isAvailable && handle.owningActivity?.let { activeViews[it]?.get() === handle.sourceView } == true

        private class SystemUIAdapter(val handle: LynxSystemUIHandle) : LynxCapacitorHost {
            override fun call(
                pluginId: String,
                methodName: String,
                options: JSONObject,
                complete: (JSONObject) -> Unit,
            ) {
                if (!isActive(handle)) {
                    complete(error("HOST_INACTIVE", "调用页面当前不是该 Activity 的系统 UI owner"))
                    return
                }
                val reply: (LynxSystemUIResult) -> Unit = { result -> complete(envelope(result)) }
                when ("$pluginId.$methodName") {
                    "StatusBar.setStyle" -> reply(handle.setStatusBarStyle(options.optString("style", "DEFAULT")))
                    "StatusBar.hide" -> handle.setBarsVisible("StatusBar", false, reply)
                    "StatusBar.show" -> handle.setBarsVisible("StatusBar", true, reply)
                    "SystemBars.setStyle", "SafeArea.setSystemBarsStyle" ->
                        reply(handle.setSystemBarsStyle(options.optString("style", "DEFAULT")))
                    "SafeArea.hideSystemBars" ->
                        handle.setBarsVisible(options.optString("type", "StatusBar"), false, reply)
                    "SafeArea.showSystemBars" ->
                        handle.setBarsVisible(options.optString("type", "StatusBar"), true, reply)
                    "ScreenOrientation.lock" ->
                        handle.lockOrientation(options.optString("orientation", "portrait"), reply)
                    "ScreenOrientation.unlock" -> handle.unlockOrientation(reply)
                    "TextZoom.get" -> reply(handle.getTextZoom())
                    "TextZoom.set" -> reply(handle.setTextZoom(options.optDouble("value", Double.NaN)))
                    else -> complete(error("UNSUPPORTED", "当前 Host 未提供 $pluginId.$methodName"))
                }
            }
        }

        private fun envelope(result: LynxSystemUIResult): JSONObject =
            result.errorCode?.let { error(it, result.message) } ?: JSONObject(result.data)

        private fun error(code: String, message: String): JSONObject =
            JSONObject().put("error", JSONObject().put("code", code).put("message", message))

        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            LynxCapacitorRuntime.onActivityResult(requestCode, resultCode, data)
        }

        override fun onRequestPermissionsResult(
            activity: Activity,
            requestCode: Int,
            permissions: Array<out String>,
            grantResults: IntArray,
        ) {
            LynxCapacitorRuntime.onRequestPermissionsResult(requestCode, permissions, grantResults)
        }

        override fun onNewIntent(activity: Activity, intent: Intent) {
            LynxCapacitorRuntime.onNotificationAction(activity, intent)
            AngularLynxCapabilityRegistrar.onNewIntent(activity, intent)
        }
    }

    companion object {
        const val PLUGIN_ID: String = "capacitor"

        /**
         * 供单测或兼容入口直接恢复默认 `SystemUIAdapter`（当 `LynxHost` 已激活时不覆盖其复合 ModuleHost）。
         */
        @JvmStatic
        fun installHostBridge(application: Application) {
            val hostAlreadyManaged = com.aloka.lynx.LynxHost.isActivated()
            SharedHostBridge.install(application, registerShellModuleHost = !hostAlreadyManaged)
        }
    }
}
