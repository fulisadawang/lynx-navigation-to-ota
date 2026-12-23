package com.example.lynxshell.container

import android.content.pm.ActivityInfo
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.example.lynxshell.R
import com.example.lynxshell.LynxShell
import com.example.lynxshell.LynxRouter
// LYNX_DEBUG_TOOL_BEGIN
import com.example.lynxshell.debug.LynxDebugBridge
// LYNX_DEBUG_TOOL_END
import com.example.lynxshell.model.KeyboardBehavior
import com.example.lynxshell.model.LynxPageRequest
import com.example.lynxshell.monitoring.BundleIdentities
import com.example.lynxshell.monitoring.ContainerKind
import com.example.lynxshell.monitoring.LoadKind
import com.example.lynxshell.monitoring.LynxMonitor
import com.example.lynxshell.monitoring.LynxViewMonitor
import com.example.lynxshell.monitoring.Visibility
import com.example.lynxshell.model.PageOrientation
import com.example.lynxshell.resource.ShellTemplateProvider
import com.example.lynxshell.bridge.LynxRouterPageInfo
import com.example.lynxshell.bridge.ShellMessageHub
import com.example.lynxshell.bridge.LynxOtaHealthCompletion
import com.example.lynxshell.bridge.LynxOtaHealthReply
import com.example.lynxshell.routing.LynxNavigator
import com.example.lynxshell.routing.LynxRouteParser
import com.example.lynxshell.transition.AndroidTransitionTicket
import com.example.lynxshell.transition.LynxTransitionCoordinator
import com.example.lynxshell.transition.LynxTransitionIntent
import com.example.lynxshell.transition.LynxRoutePreset
import com.example.lynxshell.transition.LynxTransitionRuntime
import com.example.lynxshell.transition.LynxTransitionSpec
import com.example.lynxshell.transition.LynxTransitionStatus
import com.example.lynxshell.transition.PreparedRouteStore
import com.example.lynxshell.ui.ShellErrorView
import com.example.lynxshell.ui.ShellLoadingView
import com.example.lynxshell.ota.ActivityBundleRuntime
import com.example.lynxshell.ota.PreparedActivityBundle
import com.example.lynxshell.runtime.LynxEnvironmentCoordinator
import com.example.lynxshell.runtime.LynxOtaHealthGate
import com.example.lynxshell.runtime.LynxLoadFailure
import com.example.lynxshell.util.JsonObjectCodec
import com.google.android.material.appbar.MaterialToolbar
import com.lynx.tasm.LynxError
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewClient
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.CancellationException

/**
 * Android Lynx 页面容器。
 *
 * Activity 只处理页面生命周期、原生导航外观和错误态；Builder、Provider、
 * Router、Bridge 均在独立类中，便于替换为业务 App 自己的实现。
 */
class LynxShellActivity : AppCompatActivity() {
    private var monitoringView: LynxViewMonitor? = null
    private var monitoringVisible = false
    private lateinit var container: FrameLayout
    private lateinit var toolbar: MaterialToolbar
    private lateinit var errorView: ShellErrorView
    private lateinit var loadingView: ShellLoadingView
    private lateinit var transitionRoot: FrameLayout
    private lateinit var transitionUnderlay: ImageView
    private lateinit var liveContent: ViewGroup
    private lateinit var transitionOverlay: FrameLayout
    private lateinit var transitionCoordinator: LynxTransitionCoordinator
    private lateinit var request: LynxPageRequest
    private var navigationSnapshotID: String? = null
    private var lynxView: LynxView? = null
    private var lynxViewClient: LynxViewClient? = null
    private var templateProvider: ShellTemplateProvider? = null
    private var releaseLease: AutoCloseable? = null
    private var contentGeneration = 0L
    private var rebuildAfterSnapshotRelease = false
    /** OTA prepare/rollback 任务；Activity 销毁或 replace 时必须取消。 */
    private var bundleFuture: Future<*>? = null
    /** 一个页面 generation 最多自动回滚一次，避免坏版本形成无限重试。 */
    private var otaRecoveryUsed = false
    /** 当前 generation 交付给 Lynx 的 Bundle 元数据；首屏健康确认只消费一次。 */
    private var bundleRuntimeMetadata: Map<String, Any>? = null
    private var firstScreenReadyGeneration: Long? = null
    private var fullyDrawnReported = false
    private var loadFailureHandledGeneration: Long? = null
    private var otaHealthGate = LynxOtaHealthGate()
    private var healthFuture: Future<*>? = null
    private var pendingHealthCompletion: LynxOtaHealthCompletion? = null
    private var preparedUserEpoch: Long? = null
    private var preparedRuntime: ActivityBundleRuntime? = null
    private var debugOtaLabel: TextView? = null
    private val otaUserListener: (Long) -> Unit = {
        if (::request.isInitialized && request.isOtaRequest() && preparedRuntime != null && !isPreparedUserCurrent()) {
            if (firstScreenReadyGeneration != contentGeneration) {
                handleTemplateLoadFailure(contentGeneration, "OTA 用户已切换，请重新打开页面", 1002)
            } else {
                cancelOtaHealth("OTA 用户已切换，旧页面健康确认已失效")
            }
        }
    }
    /** 当前页面的键盘布局策略；默认保持 Android 系统行为。 */
    private var keyboardBehavior = KeyboardBehavior.SYSTEM
    private var baseContainerPaddingLeft = 0
    private var baseContainerPaddingTop = 0
    private var baseContainerPaddingRight = 0
    private var baseContainerPaddingBottom = 0
    private val otaExecutor: ExecutorService = Executors.newCachedThreadPool { runnable ->
        Thread(runnable, "lynx-shell-ota").apply { isDaemon = true }
    }
    private val disabledSystemBackCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            // 页面显式关闭系统 Back 时只消费事件；原生 Toolbar 和 NativeModules.close
            // 仍可退出，避免把页面变成无法关闭的死路。
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        LynxRouter.addOtaUserContextListener(otaUserListener)
        configureTransitionWindowAnimations()
        setContentView(R.layout.activity_lynx_shell)
        transitionRoot = findViewById(R.id.transition_root)
        transitionUnderlay = findViewById(R.id.transition_underlay)
        liveContent = findViewById(R.id.live_content)
        transitionOverlay = findViewById(R.id.transition_overlay)
        container = findViewById(R.id.lynx_container)
        if (LynxRouter.exposeOtaDebugState) {
            debugOtaLabel = TextView(this).apply {
                textSize = 10f
                setTextColor(Color.DKGRAY)
                setBackgroundColor(0xEFFFFFFF.toInt())
                setPadding(8, 4, 8, 4)
            }.also { label ->
                container.addView(label, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, android.view.Gravity.BOTTOM))
            }
        }
        baseContainerPaddingLeft = container.paddingLeft
        baseContainerPaddingTop = container.paddingTop
        baseContainerPaddingRight = container.paddingRight
        baseContainerPaddingBottom = container.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(transitionRoot) { _, insets ->
            applyKeyboardInsets(insets)
            insets
        }
        toolbar = findViewById(R.id.shell_toolbar)
        errorView = ShellErrorView(this).also { view ->
            container.addView(
                view,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
        }
        loadingView = ShellLoadingView(this).also { view ->
            container.addView(
                view,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
        }

        val parsed = LynxRouteParser.parse(intent)
        if (parsed.isFailure) {
            configureFallbackChrome()
            errorView.show(parsed.exceptionOrNull()?.message ?: "无法解析页面路由")
            return
        }
        request = parsed.getOrThrow()
        // 登记 routeKey/sessionID 后，Native Module 才能执行 popTo/closeAll/redirect。
        LynxNavigator.register(this, request)
        navigationSnapshotID = intent.getStringExtra(LynxNavigator.EXTRA_SOURCE_OTA_SNAPSHOT_ID)
            ?: LynxNavigator.routerPageIdentity(this)?.sessionID
        LynxShell.activityBundleRuntime()?.retainNavigationSnapshot(navigationSnapshotID)
        onBackPressedDispatcher.addCallback(this, disabledSystemBackCallback)
        configureWindow(request)
        transitionCoordinator = LynxTransitionCoordinator(
            activity = this,
            root = transitionRoot,
            underlay = transitionUnderlay,
            liveContent = liveContent,
            overlay = transitionOverlay,
            targetContent = container,
            restoredAfterRecreation = savedInstanceState != null,
            onSystemBackCommit = { animated -> LynxNavigator.commitSystemBack(this, animated) },
        )
        transitionCoordinator.setBackGestureEnabled(request.backGestureEnabled)
        errorView.onRetry = { renderPage(resetOtaRecovery = true) }
        renderPage()
    }

    /**
     * 所有显式 transition/routeType 都由 Activity 内容层绘制。
     *
     * 这里不再按 style 分支：fade/slide/preset/fallback 同样必须关闭 Window open/close，
     * 否则系统动画会与自定义 renderer 叠加。
     */
    @Suppress("DEPRECATION")
    private fun configureTransitionWindowAnimations() {
        val customTransition = LynxTransitionIntent.transactionID(intent) != null
        val instantOpen = intent.flags and android.content.Intent.FLAG_ACTIVITY_NO_ANIMATION != 0
        if (!customTransition && !instantOpen) return
        if (Build.VERSION.SDK_INT >= 34) {
            if (customTransition) {
                overrideActivityTransition(
                    OVERRIDE_TRANSITION_CLOSE,
                    R.anim.lynx_no_animation,
                    R.anim.lynx_no_animation,
                )
            }
            overrideActivityTransition(
                OVERRIDE_TRANSITION_OPEN,
                R.anim.lynx_no_animation,
                R.anim.lynx_no_animation,
            )
        }
        overridePendingTransition(0, 0)
    }

    private fun configureFallbackChrome() {
        toolbar.title = "Lynx"
        toolbar.visibility = android.view.View.VISIBLE
        toolbar.setNavigationOnClickListener { requestToolbarBack() }
    }

    private fun configureWindow(request: LynxPageRequest) {
        disabledSystemBackCallback.isEnabled = !request.backGestureEnabled
        if (::transitionCoordinator.isInitialized) {
            transitionCoordinator.setBackGestureEnabled(request.backGestureEnabled)
        }
        requestedOrientation = when (request.orientation) {
            PageOrientation.PORTRAIT -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            PageOrientation.LANDSCAPE -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            PageOrientation.SYSTEM -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }

        val background = Color.parseColor(request.backgroundColor)
        val transitionTicket = LynxTransitionRuntime.ticket(
            LynxTransitionIntent.transactionID(intent),
        )
        val isBottomSheet = transitionTicket?.spec?.routePreset?.isSheet == true
        val isHeroSheet = transitionTicket?.spec?.routePreset == LynxRoutePreset.HERO_SHEET
        val isTransparentRoute = isHeroSheet || transitionTicket?.spec?.routeConfig?.opaque == false
        val sourceBackdropColor = transitionTicket?.sourceBackdropColor ?: Color.BLACK
        // heroSheet 的最后一档必须能真正铺到状态栏下方；即使业务请求没有显式
        // fullscreen，也由原生预设保证 edge-to-edge。状态栏仍保持可见，只有
        // hideStatusBar 才会真正隐藏系统图标。
        val edgeToEdge = request.fullscreen || isTransparentRoute
        window.statusBarColor = when {
            isTransparentRoute || request.fullscreen -> Color.TRANSPARENT
            isBottomSheet -> sourceBackdropColor
            else -> background
        }
        window.navigationBarColor = if (edgeToEdge) Color.TRANSPARENT else background
        window.decorView.setBackgroundColor(
            when {
                isTransparentRoute -> Color.TRANSPARENT
                isBottomSheet -> sourceBackdropColor
                else -> background
            },
        )
        WindowCompat.setDecorFitsSystemWindows(window, !edgeToEdge)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = !edgeToEdge
            window.isNavigationBarContrastEnforced = !edgeToEdge
        }
        if (request.hideStatusBar) {
            // 只有页面显式请求隐藏时才使用 Window 级兜底。
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        }
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = if (isTransparentRoute || isBottomSheet) {
                transitionTicket?.sourceLightStatusBars ?: isLightColor(sourceBackdropColor)
            } else {
                isLightColor(background)
            }
            isAppearanceLightNavigationBars = isLightColor(background)
            if (request.hideStatusBar) {
                hide(WindowInsetsCompat.Type.statusBars())
            } else {
                show(WindowInsetsCompat.Type.statusBars())
            }
        }

        configureKeyboardWindow(request)

        toolbar.title = request.title
        toolbar.visibility = if (request.showToolbar) android.view.View.VISIBLE else android.view.View.GONE
        toolbar.setNavigationOnClickListener { requestToolbarBack() }
        container.setBackgroundColor(if (isTransparentRoute) Color.TRANSPARENT else background)
    }

    /**
     * 应用页面级 IME 策略。
     *
     * `fullscreen=true` 时 Window 采用 edge-to-edge，Android R+ 不能只依赖
     * `adjustResize`，因此 RESIZE 同时由 applyKeyboardInsets() 调整 Lynx 容器的可用高度。
     */
    @Suppress("DEPRECATION")
    private fun configureKeyboardWindow(request: LynxPageRequest) {
        keyboardBehavior = request.keyboardBehavior
        val adjustMode = when (request.keyboardBehavior) {
            KeyboardBehavior.SYSTEM -> WindowManager.LayoutParams.SOFT_INPUT_ADJUST_UNSPECIFIED
            KeyboardBehavior.RESIZE -> WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
            KeyboardBehavior.PAN -> WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN
            KeyboardBehavior.NOTHING -> WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
        }
        window.setSoftInputMode(
            adjustMode or WindowManager.LayoutParams.SOFT_INPUT_STATE_UNSPECIFIED,
        )
        ViewCompat.requestApplyInsets(transitionRoot)
    }

    /** 仅在 edge-to-edge + RESIZE 时手动避让 IME，避免普通 Window 的 adjustResize 双重缩放。 */
    private fun applyKeyboardInsets(insets: WindowInsetsCompat) {
        val shouldResizeForIme =
            keyboardBehavior == KeyboardBehavior.RESIZE &&
                ::request.isInitialized && request.fullscreen
        val bottomInset = if (shouldResizeForIme) {
            val imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            val navigationBottom = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
            maxOf(imeBottom, navigationBottom)
        } else {
            0
        }
        container.setPadding(
            baseContainerPaddingLeft,
            baseContainerPaddingTop,
            baseContainerPaddingRight,
            baseContainerPaddingBottom + bottomInset,
        )
    }

    /**
     * 供 singleTop、singleTask 和 redirect 原位刷新当前 entry。
     *
     * 导航身份 extra 保留在原 Intent 中，只覆盖页面请求字段；旧 Provider/LynxView 会先
     * 释放再重建，因此不会让两个 Bundle 共用同一个 Runtime View。
     */
    fun replaceRequest(newRequest: LynxPageRequest) {
        monitoringView?.close("replaced")
        bundleFuture?.cancel(true)
        request = newRequest.validated()
        request.writeTo(intent)
        configureWindow(request)
        renderPage()
    }

    /** 同步当前请求和 Intent，确保旋转重建仍使用最新返回策略。 */
    fun setBackGestureEnabled(enabled: Boolean): Boolean {
        if (transitionCoordinator.isBusy) return false
        request = request.copy(backGestureEnabled = enabled)
        request.writeTo(intent)
        disabledSystemBackCallback.isEnabled = !enabled
        transitionCoordinator.setBackGestureEnabled(enabled)
        return true
    }

    private fun renderPage(resetOtaRecovery: Boolean = true) {
        cancelOtaHealth("页面已重新加载")
        otaHealthGate = LynxOtaHealthGate()
        monitoringView?.close("replaced")
        bundleFuture?.cancel(true)
        bundleFuture = null
        if (resetOtaRecovery) otaRecoveryUsed = false
        errorView.hide()
        loadingView.hide()
        unregisterMessageEndpoint()
        templateProvider?.close()
        templateProvider = null
        lynxView?.let { oldView ->
            LynxEnvironmentCoordinator.unbind(oldView)
            // LYNX_DEBUG_TOOL_BEGIN
            LynxDebugBridge.detach(oldView)
            // LYNX_DEBUG_TOOL_END
            lynxViewClient?.let(oldView::removeLynxViewClient)
            container.removeView(oldView)
            LynxShell.destroyView(oldView)
        }
        lynxView = null
        lynxViewClient = null
        releaseCurrentLease()
        bundleRuntimeMetadata = null
        firstScreenReadyGeneration = null
        loadFailureHandledGeneration = null
        preparedUserEpoch = null
        preparedRuntime = if (request.isOtaRequest()) LynxShell.activityBundleRuntime() else null
        contentGeneration += 1L
        val generation = contentGeneration
        monitoringView = LynxMonitor.reserve(
            ContainerKind.PAGE,
            if (generation == 1L) LoadKind.INITIAL else LoadKind.RETRY,
            BundleIdentities.attempted(request, preparedRuntime?.monitoringScope),
            if (monitoringVisible) Visibility.VISIBLE else Visibility.HIDDEN,
        )

        val preparedToken = intent.getStringExtra(
            LynxTransitionIntent.EXTRA_PREPARED_ROUTE_TOKEN,
        )
        val preparedClaim = preparedToken?.let { token ->
            intent.removeExtra(LynxTransitionIntent.EXTRA_PREPARED_ROUTE_TOKEN)
            PreparedRouteStore.consume(token, request)
        }
        if (preparedClaim?.reason != null) {
            LynxTransitionIntent.transactionID(intent)?.let { transactionID ->
                val currentStatus = LynxTransitionRuntime.state(transactionID)?.status
                    ?: LynxTransitionStatus.DEGRADED
                LynxTransitionRuntime.update(
                    transactionID,
                    currentStatus,
                    reason = preparedClaim.reason,
                )
            }
        }

        // OTA prepare 必须先完成；这里不能提前创建空 LynxView，否则下载期间会出现白/黑闪烁。
        if (request.isOtaRequest()) {
            prepareOtaBundle(generation)
            return
        }

        // HTTPS 官方示例是 Direct Remote，不属于 OTA current；远程下载期间显示明确状态，
        // 避免用户看到无反馈的白屏。显式转场仍由首屏门禁保持 source underlay，不把 Loading
        // 盖到 BottomSheet/HeroSheet 的转场前画面上。
        if (
            LynxPageRequest.isRemoteBundleUrl(request.bundleUrl) &&
            LynxTransitionIntent.transactionID(intent) == null
        ) {
            loadingView.show("正在加载远程 Bundle…")
        }

        renderPreparedPage(
            generation = generation,
            preparedBytes = preparedClaim?.bytes,
            preparedFile = null,
        )
    }

    /** 将已准备的来源交给 LynxView；普通 Assets/HTTPS 与 OTA 共用渲染链路。 */
    private fun renderPreparedPage(
        generation: Long,
        preparedBytes: ByteArray?,
        preparedFile: File?,
        bundleMetadata: Map<String, Any>? = null,
        sidecarResources: com.ota.android.sdk.OtaSidecarViewResources? = null,
        preparedBundle: PreparedActivityBundle? = null,
    ) {
        val monitoring = monitoringView
        val provider = ShellTemplateProvider(
            context = applicationContext,
            allowHttpInDebug = request.allowHttpInDebug,
            preparedUrl = request.bundleUrl,
            preparedBytes = preparedBytes,
            preparedFile = preparedFile,
            monitoring = monitoring,
            onLoadError = { url, message ->
                runOnUiThread {
                    if (!isFinishing && !isDestroyed && url == request.bundleUrl) {
                        handleTemplateLoadFailure(generation, message)
                    }
                }
            },
        )
        templateProvider = provider

        runCatching {
            fun notifyTargetVisualReady(actualFirstFrame: Boolean) {
                runOnUiThread {
                    if (!isCurrentGeneration(generation)) return@runOnUiThread
                    if (request.isOtaRequest() && !isPreparedUserCurrent()) return@runOnUiThread
                    if (LynxRouter.consumeDebugFirstScreenFailure()) {
                        handleTemplateLoadFailure(generation, "Debug 注入：OTA 首屏失败")
                        return@runOnUiThread
                    }
                    loadingView.hide()
                    transitionCoordinator.onFirstScreen(
                        lynxView = lynxView ?: return@runOnUiThread,
                        generation = generation,
                    )
                    if (actualFirstFrame && firstScreenReadyGeneration != generation) {
                        firstScreenReadyGeneration = generation
                        if (!fullyDrawnReported) {
                            fullyDrawnReported = true
                            runCatching { reportFullyDrawn() }
                        }
                        otaHealthGate.markFirstScreen()
                        updateDebugOtaState("ready")
                        confirmCandidateHealthyIfNeeded(generation)
                    }
                }
            }
            val client = object : LynxViewClient() {
                override fun onFirstScreen() {
                    notifyTargetVisualReady(actualFirstFrame = true)
                }

                override fun onLoadSuccess() {
                    if (!LynxTemplateGroupCache.isReused(lynxView)) notifyTargetVisualReady(actualFirstFrame = false)
                }

                override fun onReceivedError(error: LynxError) {
                    val failure = LynxLoadFailure(error.errorCode, error.subCode, error.isFatal, error.level, error.msg)
                    if (!failure.requiresErrorState) return
                    runOnUiThread {
                        handleTemplateLoadFailure(generation, "Lynx 页面失败（${failure.code}/${failure.subCode}）：${failure.message}")
                    }
                }
            }
            val view = LynxContainerFactory.create(
                activity = this,
                request = request,
                templateProvider = provider,
                lynxViewClient = client,
                bundleMetadata = bundleMetadata,
                sidecarResources = sidecarResources,
                monitoring = monitoring,
                preparedBundle = preparedBundle,
                onCachedFrame = { notifyTargetVisualReady(actualFirstFrame = true) },
            )
            // 错误 View 已经在容器中，因此 LynxView 插到最底层。
            container.addView(
                view,
                0,
                FrameLayout.LayoutParams(
                    request.widthPx ?: ViewGroup.LayoutParams.MATCH_PARENT,
                    request.heightPx ?: ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
            lynxView = view
            lynxViewClient = client
            registerMessageEndpoint(view)
            LynxEnvironmentCoordinator.bind(this, view)
            transitionCoordinator.onPageGenerationChanged(view, generation)
            if (lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
                LynxShell.nativeModuleHost()?.onViewActive(this, view)
            }
            val initData = JsonObjectCodec.toMap(request.initDataJson, "initData")
            view.renderTemplateUrl(request.bundleUrl, initData)
        }.onFailure { error ->
            provider.close()
            if (templateProvider === provider) templateProvider = null
            handleTemplateLoadFailure(generation, error.message ?: "LynxView 创建失败")
        }
    }

    /** 在创建 LynxView 前等待 OTA SDK 完成 current 解析、下载、校验和激活。 */
    private fun prepareOtaBundle(generation: Long) {
        val appId = request.lynxAppId
        val bundleName = request.bundleName
        val runtime: ActivityBundleRuntime? = preparedRuntime
        if (appId.isNullOrBlank() || bundleName.isNullOrBlank() || runtime == null) {
            handleTemplateLoadFailure(generation, "OTA 页面未配置 ActivityBundleRuntime")
            return
        }
        preparedRuntime = runtime
        preparedUserEpoch = runtime.userIdentityEpoch
        val expectedEpoch = preparedUserEpoch

        bundleFuture = otaExecutor.submit {
            // 本地 current/baseline 命中时，转场不应该先露出 OTA Loading。
            // resolveCurrent 只读已经提交的本地状态，不检查 Manifest、不联网；启动/回前台
            // 的全量同步负责把新的 current 提前准备好。
            if (runtime !== LynxShell.activityBundleRuntime() || expectedEpoch != runtime.userIdentityEpoch) return@submit
            val cachedResult = runCatching {
                if (otaRecoveryUsed) runtime.resolveRecoveredCurrent(appId, bundleName, navigationSnapshotID)
                else runtime.resolvePage(appId, bundleName, navigationSnapshotID)
            }
            val cached = cachedResult.getOrNull()
            if (cached != null) {
                runOnUiThread {
                    if (!isCurrentGeneration(generation) || !isPreparedUserCurrent() ||
                        (cached.userIdentityEpoch != null && cached.userIdentityEpoch != expectedEpoch)) {
                        runCatching { cached.releaseLease?.close() }
                        return@runOnUiThread
                    }
                    bundleFuture = null
                    if (!otaRecoveryUsed && cached.source != "embedded_baseline" && cached.source != "candidate_trial") {
                        // 页面先使用本地 current；版本检查在后台按 App ID 30 分钟门控执行，
                        // 不把网络检查放到 BottomSheet/HeroSheet 的首屏门禁前。
                        runtime.refreshAppBundleIfNeeded(appId)
                    }
                    renderPreparedOtaBundle(generation, appId, cached)
                }
                return@submit
            }

            if (!isPreparedUserCurrent() || Thread.currentThread().isInterrupted) return@submit
            if (otaRecoveryUsed) {
                runOnUiThread {
                    if (isCurrentGeneration(generation) && isPreparedUserCurrent()) {
                        handleTemplateLoadFailure(generation, cachedResult.exceptionOrNull()?.message ?: "恢复后没有稳定 Bundle")
                    }
                }
                return@submit
            }
            if (cachedResult.exceptionOrNull() is InterruptedException || cachedResult.exceptionOrNull() is CancellationException) return@submit

            // 只有本地没有可用 Bundle 时才展示 Loading，并进入缺包 repair/下载路径。
            runOnUiThread {
                if (isCurrentGeneration(generation) && isPreparedUserCurrent()) {
                    loadingView.show("正在检查 $appId/$bundleName…")
                }
            }
            val result = runCatching {
                runtime.prepare(appId, bundleName, navigationSnapshotID)
            }
            runOnUiThread {
                if (!isCurrentGeneration(generation) || !isPreparedUserCurrent()) {
                    result.getOrNull()?.let { runCatching { it.releaseLease?.close() } }
                    return@runOnUiThread
                }
                bundleFuture = null
                result.fold(
                    onSuccess = { prepared ->
                        renderPreparedOtaBundle(generation, appId, prepared)
                    },
                    onFailure = { error ->
                        if (error !is InterruptedException && error !is CancellationException) {
                            handleTemplateLoadFailure(generation, error.message ?: "OTA Bundle 准备失败")
                        }
                    },
                )
            }
        }
    }

    private fun renderPreparedOtaBundle(
        generation: Long,
        appId: String,
        prepared: PreparedActivityBundle,
    ) {
        val checked = runCatching {
            require(isPreparedUserCurrent() && (prepared.userIdentityEpoch == null || prepared.userIdentityEpoch == preparedUserEpoch)) {
                "OTA 用户已切换，旧页面准备结果已丢弃"
            }
            require(prepared.lynxAppId == appId) {
                "OTA prepare 返回了错误的 lynxAppId"
            }
            require(prepared.bundleName == request.bundleName) {
                "OTA prepare 返回了错误的 bundleName"
            }
            prepared
        }
        checked.fold(
            onSuccess = { value ->
                if (value.navigationSnapshotID != null && value.navigationSnapshotID != navigationSnapshotID) {
                    preparedRuntime?.releaseNavigationSnapshot(navigationSnapshotID)
                    navigationSnapshotID = value.navigationSnapshotID
                    intent.putExtra(LynxNavigator.EXTRA_SOURCE_OTA_SNAPSHOT_ID, navigationSnapshotID)
                }
                monitoringView?.resolvePrepared(value)
                replaceReleaseLease(value.releaseLease)
                bundleRuntimeMetadata = mapOf(
                    "lynxAppId" to value.lynxAppId,
                    "releaseId" to (value.releaseId ?: "unknown"),
                    // 只有实际恢复到 embedded baseline 才标记 fallback；previous
                    // remote release 仍然必须保持 ota_current，便于手机端识别真实来源。
                    "source" to if (otaRecoveryUsed && value.source == "embedded_baseline") {
                        "rollback_fallback"
                    } else {
                        value.source
                    },
                    "bundleName" to value.bundleName,
                    "sha256" to (value.sha256 ?: ""),
                    "selectionKind" to (value.selectionKind ?: "embedded"),
                    "releaseSequence" to (value.releaseSequence ?: ""),
                    "userIdentityEpoch" to (value.userIdentityEpoch ?: 0L),
                )
                updateDebugOtaState("prepared")
                renderPreparedPage(
                    generation = generation,
                    preparedBytes = value.bytes,
                    preparedFile = value.file,
                    bundleMetadata = bundleRuntimeMetadata,
                    sidecarResources = value.sidecarResources,
                    preparedBundle = value,
                )
            },
            onFailure = { error ->
                runCatching { prepared.releaseLease?.close() }
                handleTemplateLoadFailure(
                    generation,
                    error.message ?: "OTA Bundle 身份校验失败",
                )
            },
        )
    }

    /** 根 Bundle prepare/首屏失败时按 appId 回滚一次并重新准备。 */
    private fun handleTemplateLoadFailure(generation: Long, message: String, healthFailureCode: Int = 1002) {
        if (!isCurrentGeneration(generation) || loadFailureHandledGeneration == generation) return
        LynxTemplateGroupCache.reject(lynxView)
        loadFailureHandledGeneration = generation
        val wasConfirmed = otaHealthGate.confirmed
        cancelOtaHealth("页面健康确认已被加载错误中止", healthFailureCode)
        monitoringView?.failed("bundle_or_first_screen_failed")
        monitoringView?.close("load_failed")
        monitoringView = null
        unregisterMessageEndpoint()
        templateProvider?.close()
        templateProvider = null
        lynxView?.let { view ->
            LynxEnvironmentCoordinator.unbind(view)
            // LYNX_DEBUG_TOOL_BEGIN
            LynxDebugBridge.detach(view)
            // LYNX_DEBUG_TOOL_END
            lynxViewClient?.let(view::removeLynxViewClient)
            container.removeView(view)
            LynxShell.destroyView(view)
        }
        lynxView = null
        lynxViewClient = null
        releaseCurrentLease()
        loadingView.hide()
        if (
            request.isOtaRequest() &&
            isPreparedUserCurrent() &&
            !wasConfirmed &&
            (bundleRuntimeMetadata?.get("source") == "candidate_trial" || firstScreenReadyGeneration != generation) &&
            attemptOtaRecovery(generation, message)
        ) return
        if (::transitionCoordinator.isInitialized) transitionCoordinator.onLoadError()
        errorView.show(message)
        updateDebugOtaState("error")
    }

    private fun markOtaHealthy(sourceView: LynxView, generation: Long, completion: LynxOtaHealthCompletion) {
        if (!isCurrentGeneration(generation) || sourceView !== lynxView || otaHealthGate.failed ||
            (request.isOtaRequest() && !isPreparedHealthCurrent())) {
            completion(LynxOtaHealthReply(1002, "页面或 OTA 身份已失效"))
            return
        }
        val metadata = bundleRuntimeMetadata
        if (otaHealthGate.confirmed) {
            completion(LynxOtaHealthReply(0, data = mapOf("confirmed" to true, "releaseId" to metadata?.get("releaseId"))))
        } else if (metadata?.get("source") != "candidate_trial") {
            completion(LynxOtaHealthReply(0, data = mapOf("confirmed" to false, "reason" to "not_candidate")))
        } else if (pendingHealthCompletion != null || otaHealthGate.confirming) {
            completion(LynxOtaHealthReply(1006, "页面健康确认正在等待首屏或提交"))
        } else {
            pendingHealthCompletion = completion
            otaHealthGate.markBusinessHealth()
            confirmCandidateHealthyIfNeeded(generation)
        }
    }

    private fun confirmCandidateHealthyIfNeeded(generation: Long) {
        if (!isCurrentGeneration(generation) || pendingHealthCompletion == null) return
        if (!isPreparedHealthCurrent()) {
            cancelOtaHealth("页面 OTA 身份或导航快照已失效")
            return
        }
        val metadata = bundleRuntimeMetadata ?: return
        if (metadata["source"] != "candidate_trial" || !otaHealthGate.beginConfirmation()) return
        val appId = request.lynxAppId ?: return
        val runtime = preparedRuntime ?: return
        val epoch = preparedUserEpoch
        val releaseId = metadata["releaseId"] as? String
        val sourceView = lynxView
        val snapshotID = navigationSnapshotID
        healthFuture = otaExecutor.submit {
            val result = runCatching {
                if (!runtime.isNavigationSnapshotValid(snapshotID)) throw CancellationException("导航快照已失效")
                runtime.confirmCandidateHealthy(appId, releaseId, epoch)
            }
            if (Thread.currentThread().isInterrupted || result.exceptionOrNull() is InterruptedException) return@submit
            runOnUiThread {
                if (!isCurrentGeneration(generation) || sourceView !== lynxView || otaHealthGate.failed) return@runOnUiThread
                if (!isPreparedHealthCurrent() || result.exceptionOrNull() is CancellationException) {
                    cancelOtaHealth("页面 OTA 身份或导航快照已失效")
                    return@runOnUiThread
                }
                healthFuture = null
                val completion = pendingHealthCompletion
                pendingHealthCompletion = null
                if (result.getOrNull() == true && otaHealthGate.completeConfirmation()) {
                    bundleRuntimeMetadata = metadata + mapOf("source" to "ota_current", "promoted" to true)
                    updateDebugOtaState("ready")
                    completion?.invoke(LynxOtaHealthReply(0, data = mapOf("confirmed" to true, "releaseId" to releaseId)))
                } else {
                    otaHealthGate.fail()
                    completion?.invoke(LynxOtaHealthReply(1003, result.exceptionOrNull()?.message ?: "候选版本健康确认已失效"))
                }
            }
        }
    }

    private fun cancelOtaHealth(message: String, code: Int = 1002) {
        otaHealthGate.fail()
        healthFuture?.cancel(true)
        healthFuture = null
        val completion = pendingHealthCompletion
        pendingHealthCompletion = null
        completion?.invoke(LynxOtaHealthReply(code, message))
    }

    private fun attemptOtaRecovery(generation: Long, reason: String): Boolean {
        if (otaRecoveryUsed || !isPreparedUserCurrent()) return false
        val appId = request.lynxAppId ?: return false
        val runtime = LynxShell.activityBundleRuntime() ?: return false
        val epoch = preparedUserEpoch
        val releaseId = bundleRuntimeMetadata?.get("releaseId") as? String
        val failedCandidate = bundleRuntimeMetadata?.get("source") == "candidate_trial"
        otaRecoveryUsed = true
        loadingView.show("页面加载失败，正在回滚…")
        bundleFuture = otaExecutor.submit {
            val result = runCatching {
                if (failedCandidate) runtime.recoverFailedCandidate(appId, releaseId, epoch)
                else runtime.rollback(appId, reason, releaseId, epoch)
            }
            if (Thread.currentThread().isInterrupted || result.exceptionOrNull() is InterruptedException ||
                result.exceptionOrNull() is CancellationException) return@submit
            runOnUiThread {
                if (!isCurrentGeneration(generation) || !isPreparedUserCurrent()) return@runOnUiThread
                bundleFuture = null
                if (result.getOrNull() == true) {
                    // 保留 otaRecoveryUsed=true，禁止坏版本再次失败后形成无限回滚循环。
                    renderPage(resetOtaRecovery = false)
                } else {
                    val rollbackMessage = result.exceptionOrNull()?.message
                        ?: "OTA 回滚后没有可用 Bundle"
                    loadingView.hide()
                    if (::transitionCoordinator.isInitialized) transitionCoordinator.onLoadError()
                    errorView.show("$reason；$rollbackMessage")
                }
            }
        }
        return true
    }

    private fun isCurrentGeneration(generation: Long): Boolean =
        generation == contentGeneration && !isFinishing && !isDestroyed

    private fun isPreparedUserCurrent(): Boolean =
        preparedRuntime === LynxShell.activityBundleRuntime() && preparedUserEpoch == preparedRuntime?.userIdentityEpoch

    private fun isPreparedHealthCurrent(): Boolean =
        isPreparedUserCurrent() && preparedRuntime?.isNavigationSnapshotValid(navigationSnapshotID) == true

    internal fun currentOtaNavigationSnapshotID(): String? = navigationSnapshotID

    private fun updateDebugOtaState(state: String) {
        val metadata = bundleRuntimeMetadata.orEmpty()
        val value = "state=$state;release=${metadata["releaseId"] ?: "none"};source=${metadata["source"] ?: "none"};kind=${metadata["selectionKind"] ?: "none"};sequence=${metadata["releaseSequence"] ?: "none"};epoch=${preparedUserEpoch ?: 0};promoted=${metadata["promoted"] ?: false}"
        debugOtaLabel?.text = value
        debugOtaLabel?.contentDescription = "lynx-debug-ota-state:$value"
    }

    /** Navigator/转场层只读当前 generation 的 LynxView，不持有跨 Activity 强引用。 */
    fun currentLynxView(): LynxView? = lynxView

    /**
     * maintainState=false 的 Android 近似实现。
     *
     * Runtime 已经冻结 Window 后销毁源 LynxView/Provider；Activity 身份仍留在返回栈，
     * 回来时按原 request 重建。这样释放大部分 Lynx Runtime 资源，同时不破坏 Android
     * Activity back stack。若当前尚无 LynxView，返回 false 让 Runtime 写明降级 reason。
     */
    internal fun releaseContentForRouteSnapshot(): Boolean {
        val view = lynxView ?: return false
        cancelOtaHealth("页面已释放内容快照")
        contentGeneration += 1L
        bundleFuture?.cancel(true)
        bundleFuture = null
        unregisterMessageEndpoint()
        monitoringView?.close("route_snapshot_released")
        monitoringView = null
        templateProvider?.close()
        templateProvider = null
        LynxEnvironmentCoordinator.unbind(view)
        // LYNX_DEBUG_TOOL_BEGIN
        LynxDebugBridge.detach(view)
        // LYNX_DEBUG_TOOL_END
        lynxViewClient?.let(view::removeLynxViewClient)
        container.removeView(view)
        LynxShell.destroyView(view)
        lynxView = null
        lynxViewClient = null
        releaseCurrentLease()
        rebuildAfterSnapshotRelease = true
        return true
    }

    /** startActivity 失败时立即恢复；正常路径则由 onResume 恢复。 */
    internal fun restoreContentReleasedForRouteSnapshot() {
        if (!rebuildAfterSnapshotRelease || isFinishing || isDestroyed) return
        rebuildAfterSnapshotRelease = false
        renderPage()
    }

    /**
     * Navigator 发起普通或批量 pop 时进入同一状态机；返回 false 表示当前有事务在执行。
     */
    fun requestNavigationBack(
        animated: Boolean,
        useStoredTransition: Boolean,
        transitionSpecOverride: LynxTransitionSpec? = null,
        snapshotTicket: AndroidTransitionTicket? = null,
        forceTransaction: Boolean = false,
        routeKey: String? = null,
        transactionReason: String? = null,
        commit: (animated: Boolean) -> Unit,
    ): Boolean = transitionCoordinator.requestBack(
        animated = animated,
        useStoredTransition = useStoredTransition,
        transitionSpecOverride = transitionSpecOverride,
        snapshotTicket = snapshotTicket,
        forceTransaction = forceTransaction,
        routeKey = routeKey,
        transactionReason = transactionReason,
        commit = commit,
    )

    private fun requestToolbarBack() {
        if (!::transitionCoordinator.isInitialized) {
            // 路由解析失败等极早期错误页也复用 Navigator 的 finish 前后 suppress，
            // 避免显式 ticket 在异常分支重新出现系统 close 动画。
            LynxNavigator.commitSystemBack(
                this,
                animated = LynxTransitionIntent.transactionID(intent) == null,
            )
            return
        }
        val accepted = transitionCoordinator.requestBack(
            animated = true,
            useStoredTransition = true,
        ) { animated ->
            LynxNavigator.commitSystemBack(this, animated)
        }
        if (!accepted) return
    }

    override fun onPause() {
        monitoringVisible = false
        monitoringView?.visibility(Visibility.HIDDEN)
        // LYNX_DEBUG_TOOL_BEGIN
        LynxDebugBridge.updateVisibility(lynxView, "hidden")
        // LYNX_DEBUG_TOOL_END
        routerPageId()?.let { pageId ->
            ShellMessageHub.sendLifecycle(pageId, "covered", "activity_on_pause")
        }
        if (::transitionCoordinator.isInitialized) transitionCoordinator.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        monitoringVisible = true
        monitoringView?.visibility(Visibility.VISIBLE)
        // LYNX_DEBUG_TOOL_BEGIN
        LynxDebugBridge.updateVisibility(lynxView, "visible")
        // LYNX_DEBUG_TOOL_END
        restoreContentReleasedForRouteSnapshot()
        lynxView?.let { LynxShell.nativeModuleHost()?.onViewActive(this, it) }
        syncColorScheme()
        routerPageId()?.let { pageId ->
            ShellMessageHub.sendLifecycle(pageId, "active", "activity_on_resume")
        }
    }

    /** 宿主选择不因夜间模式重建 Activity 时，更新当前 LynxView 的引擎与页面主题。 */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        syncColorScheme()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (::transitionCoordinator.isInitialized) {
            transitionCoordinator.onWindowFocusChanged(hasFocus)
        }
    }

    @Deprecated("沿用现有能力模块的 Activity Result 协议")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        LynxShell.nativeModuleHost()?.onActivityResult(this, requestCode, resultCode, data)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        LynxShell.nativeModuleHost()?.onRequestPermissionsResult(this, requestCode, permissions, grantResults)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        LynxShell.nativeModuleHost()?.onNewIntent(this, intent)
    }

    override fun onDestroy() {
        cancelOtaHealth("页面已销毁")
        monitoringView?.close(if (isFinishing) "cancelled" else "activity_destroyed")
        monitoringView = null
        LynxRouter.removeOtaUserContextListener(otaUserListener)
        bundleFuture?.cancel(true)
        bundleFuture = null
        otaExecutor.shutdownNow()
        routerPageId()?.let { pageId ->
            if (isFinishing) {
                ShellMessageHub.sendLifecycle(pageId, "destroyed", "activity_on_destroy")
            }
            ShellMessageHub.unregister(pageId)
        }
        if (::transitionCoordinator.isInitialized) {
            transitionCoordinator.onDestroy(isChangingConfigurations)
        }
        LynxNavigator.unregister(this)
        LynxShell.activityBundleRuntime()?.releaseNavigationSnapshot(navigationSnapshotID)
        navigationSnapshotID = null
        templateProvider?.close()
        templateProvider = null
        lynxView?.let { view ->
            LynxEnvironmentCoordinator.unbind(view)
            // LYNX_DEBUG_TOOL_BEGIN
            LynxDebugBridge.detach(view)
            // LYNX_DEBUG_TOOL_END
            lynxViewClient?.let(view::removeLynxViewClient)
            LynxShell.destroyView(view)
        }
        lynxView = null
        lynxViewClient = null
        releaseCurrentLease()
        super.onDestroy()
    }

    private fun replaceReleaseLease(next: AutoCloseable?) {
        if (releaseLease === next) return
        releaseCurrentLease()
        releaseLease = next
    }

    private fun releaseCurrentLease() {
        val current = releaseLease
        releaseLease = null
        runCatching { current?.close() }
    }

    /** 登记当前 Activity 对应的活体 LynxView；原位换 Bundle 时会重新登记。 */
    private fun registerMessageEndpoint(view: LynxView) {
        val generation = contentGeneration
        val owner = WeakReference(this)
        val source = WeakReference(view)
        val identity = LynxNavigator.routerPageIdentity(this) ?: return
        ShellMessageHub.register(
            info = LynxRouterPageInfo(
                pageId = identity.entryID,
                containerId = identity.entryID,
                pageKey = identity.routeKey,
                hostMode = "android_activity",
            ),
            activity = this,
            view = view,
            otaHealthHandler = { completion ->
                val activity = owner.get()
                val sourceView = source.get()
                if (activity == null || sourceView == null) completion(LynxOtaHealthReply(1002, "页面已销毁"))
                else activity.markOtaHealthy(sourceView, generation, completion)
            },
        )
    }

    private fun unregisterMessageEndpoint() {
        routerPageId()?.let(ShellMessageHub::unregister)
    }

    private fun routerPageId(): String? =
        LynxNavigator.routerPageIdentity(this)?.entryID

    private fun syncColorScheme() {
        if (!::container.isInitialized || isFinishing || isDestroyed) return
        LynxEnvironmentCoordinator.synchronize(this)
    }

    private fun isLightColor(color: Int): Boolean {
        val luminance = (
            0.299 * Color.red(color) +
                0.587 * Color.green(color) +
                0.114 * Color.blue(color)
            ) / 255.0
        return luminance > 0.6
    }

    private companion object {
        const val TAG = "LynxShellActivity"
    }
}
