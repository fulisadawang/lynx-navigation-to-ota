package com.example.lynxshell

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.example.lynxshell.model.LynxPageRequest
import com.example.lynxshell.routing.AppHomeHandler
import com.example.lynxshell.routing.LynxNavigationOptions
import com.example.lynxshell.routing.LynxNavigationResult
import com.example.lynxshell.routing.LynxNavigator
import com.example.lynxshell.routing.LynxRouteParser
import com.example.lynxshell.routing.SessionExitHandler
import com.example.lynxshell.runtime.LynxRuntimeInitializer
import com.example.lynxshell.ota.ActivityBundleRuntime
import com.example.lynxshell.container.LynxTemplateGroupCache
import com.example.lynxshell.transition.LynxSnapshotStore
import com.example.lynxshell.transition.PreparedRouteStore
import com.example.lynxshell.web.HttpStreamModule
import com.example.lynxshell.web.WebSocketModule
import com.lynx.tasm.LynxEnv

/**
 * Android Lynx 壳对业务 App 暴露的唯一高层入口。
 *
 * Interface 只负责 Runtime 初始化、宿主 Handler 安装和页面打开；Activity、Provider、
 * NativeModules、路由栈与转场全部留在本 Library 的 Implementation 内。业务工程无需
 * 复制壳源码，也不需要 Sparkling autolink。
 */
object LynxShell {
    private val viewHostsLock = Any()
    private val destroyedViews = java.util.Collections.newSetFromMap(
        java.util.WeakHashMap<com.lynx.tasm.LynxView, Boolean>(),
    )
    private data class ViewHosts(val module: com.example.lynxshell.runtime.LynxNativeModuleHost?,
        val media: com.example.lynxshell.runtime.LynxNativeMediaHost?)
    private val viewHosts = java.util.WeakHashMap<com.lynx.tasm.LynxView, ViewHosts>()
    internal fun bindViewHosts(view: com.lynx.tasm.LynxView) {
        synchronized(viewHostsLock) {
            viewHosts[view] = ViewHosts(nativeModuleHost, nativeMediaHost)
        }
    }
    internal fun hasNoActiveViews(): Boolean =
        synchronized(viewHostsLock) { viewHosts.isEmpty() } &&
            com.example.lynxshell.bridge.ShellMessageHub.pages().isEmpty()
    @Volatile
    private var nativeModuleHost: com.example.lynxshell.runtime.LynxNativeModuleHost? = null

    /** 宿主在首个 LynxView 创建前安装额外能力的生命周期接线。 */
    fun installNativeModuleHost(host: com.example.lynxshell.runtime.LynxNativeModuleHost) {
        if (nativeModuleHost !== host) LynxTemplateGroupCache.clear()
        nativeModuleHost = host
    }

    internal fun nativeModuleHost(): com.example.lynxshell.runtime.LynxNativeModuleHost? = nativeModuleHost

    @Volatile
    private var nativeMediaHost: com.example.lynxshell.runtime.LynxNativeMediaHost? = null

    fun installNativeMediaHost(host: com.example.lynxshell.runtime.LynxNativeMediaHost) {
        if (nativeMediaHost !== host) LynxTemplateGroupCache.clear()
        nativeMediaHost = host
    }

    internal fun nativeMediaHost(): com.example.lynxshell.runtime.LynxNativeMediaHost? = nativeMediaHost

    private const val DESTROY_TRIM_DELAY_MS = 1_000L
    private const val DESTROY_TRIM_COOLDOWN_MS = 10_000L
    private val mainHandler by lazy { Handler(Looper.getMainLooper()) }
    private var lastDestroyTrimUptimeMs = Long.MIN_VALUE / 4
    private val pendingEmptyViewsFrescoCleanup = Runnable {
        if (hasNoActiveViews()) {
            LynxRuntimeInitializer.clearImageMemoryCaches()
        }
    }
    private val pendingDestroyTrim = Runnable {
        if (hasNoActiveViews()) {
            LynxRuntimeInitializer.clearImageMemoryCaches()
        }
        val now = SystemClock.uptimeMillis()
        if (now - lastDestroyTrimUptimeMs < DESTROY_TRIM_COOLDOWN_MS) return@Runnable
        lastDestroyTrimUptimeMs = now
        runCatching { LynxEnv.inst().trimMemory(1) }
    }

    private fun scheduleDestroyTrimMemory() {
        runCatching {
            mainHandler.removeCallbacks(pendingEmptyViewsFrescoCleanup)
            mainHandler.post(pendingEmptyViewsFrescoCleanup)
            mainHandler.removeCallbacks(pendingDestroyTrim)
            mainHandler.postDelayed(pendingDestroyTrim, DESTROY_TRIM_DELAY_MS)
        }
    }

    /** 先释放 exact Context 的原生任务，再进入 SDK Module/View 销毁链。 */
    internal fun destroyView(view: com.lynx.tasm.LynxView) {
        val hosts = synchronized(viewHostsLock) {
            if (!destroyedViews.add(view)) return
            viewHosts.remove(view)
        } ?: ViewHosts(nativeModuleHost, nativeMediaHost)
        val lifecycle = hosts.module as? com.example.lynxshell.runtime.LynxNativeModuleLifecycleHost
        try {
            try {
                lifecycle?.onViewDestroy(view.lynxContext)
            } finally {
                try {
                    if (hosts.media !== lifecycle) hosts.media?.onViewDestroy(view.lynxContext)
                } finally {
                    try {
                        WebSocketModule.destroyForContext(view.lynxContext)
                    } finally {
                        HttpStreamModule.destroyForContext(view.lynxContext)
                    }
                }
            }
        } finally {
            LynxTemplateGroupCache.destroy(view)
            scheduleDestroyTrimMemory()
        }
    }

    /**
     * 当前宿主注入的 Activity-first OTA runtime。
     *
     * 默认由 Router 内置的 LynxOtaRuntime 提供；保留接口引用是为了允许已有宿主替换
     * 网络层或存储实现，Activity 创建页面时再读取最新 runtime。
     */
    @Volatile
    private var installedActivityBundleRuntime: ActivityBundleRuntime? = null

    /** 示例默认 Bundle；真实业务通常传自己的 assets 或 HTTPS 地址。 */
    val defaultBundleUrl: String get() = BuildConfig.DEFAULT_BUNDLE_URL

    /** 供宿主决定是否展示“允许 HTTP”调试开关，Release 恒为 false。 */
    val isDebugBuild: Boolean get() = BuildConfig.DEBUG

    /** 必须在 Application.onCreate 中、创建首个 LynxView 前调用。 */
    fun initialize(application: Application) {
        LynxRuntimeInitializer.initialize(application)
        LynxTemplateGroupCache.initialize(application)
    }

    /** 安装宿主 OTA 适配器；传 null 表示关闭显式 appId + bundleName 页面。 */
    fun installActivityBundleRuntime(runtime: ActivityBundleRuntime?) {
        if (installedActivityBundleRuntime !== runtime) LynxTemplateGroupCache.clear()
        installedActivityBundleRuntime = runtime
    }

    /** 仅由 Shell Activity 读取，不把 OTA SDK 的内部类型暴露给页面。 */
    internal fun activityBundleRuntime(): ActivityBundleRuntime? = installedActivityBundleRuntime

    /** 注入“回到业务主 Tab/主页”的实现；后续注入会替换旧 Handler。 */
    fun installAppHomeHandler(handler: AppHomeHandler) {
        LynxNavigator.installAppHomeHandler(handler)
    }

    /** 可选：混合原生页面与 Lynx 页面时，注入返回 session 锚点的业务 Router。 */
    fun installSessionExitHandler(handler: SessionExitHandler?) {
        LynxNavigator.installSessionExitHandler(handler)
    }

    /** 原生宿主已经构造好 request 时使用。 */
    fun open(
        context: Context,
        request: LynxPageRequest,
        options: LynxNavigationOptions = LynxNavigationOptions(),
    ): LynxNavigationResult = LynxNavigator.open(context, request.validated(), options)

    /**
     * 最适合其他项目的字符串入口，与页面侧 NativeModules.open 使用相同协议。
     *
     * route 支持 assets、https、lynxshell、hybrid 和 Explorer local 地址；
     * optionsJson 同时承载页面参数、launchMode 与 transition。
     */
    fun open(
        context: Context,
        route: String,
        optionsJson: String = "{}",
    ): LynxNavigationResult {
        val request = LynxRouteParser.fromBridge(route, optionsJson)
        val options = LynxNavigationOptions.fromJson(optionsJson)
        return LynxNavigator.open(context, request, options)
    }

    /** 低内存时只清性能缓存与图片内存池，不破坏导航身份和页面结果。 */
    fun onTrimMemory(level: Int) {
        if (level >= Application.TRIM_MEMORY_RUNNING_LOW || level >= Application.TRIM_MEMORY_UI_HIDDEN) {
            LynxRuntimeInitializer.clearImageMemoryCaches()
        }
        if (level >= Application.TRIM_MEMORY_RUNNING_LOW) {
            LynxTemplateGroupCache.clear()
            PreparedRouteStore.clear()
            LynxSnapshotStore.clear()
            runCatching {
                LynxEnv.inst().trimMemory(
                    if (level >= Application.TRIM_MEMORY_COMPLETE || level == Application.TRIM_MEMORY_RUNNING_CRITICAL) 2 else 1,
                )
            }
        }
    }

    /** 便于 Java 宿主使用 SAM；参数语义与 LynxNavigator 保持一致。 */
    fun interface HomeHandler {
        fun openHome(activity: Activity, optionsJson: String): Boolean
    }

    fun installAppHomeHandler(handler: HomeHandler) {
        installAppHomeHandler(AppHomeHandler(handler::openHome))
    }
}
