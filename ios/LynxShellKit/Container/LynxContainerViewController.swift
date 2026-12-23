import Lynx
import UIKit

/**
 * 一个 Lynx 页面对应一个原生 UIViewController。
 *
 * 使用系统 UINavigationController，保留 iOS 标准 push/pop 动画和侧滑返回；
 * LynxView 的构造与加载由 LynxNativeRuntime 隔离。
 */
final class LynxContainerViewController: UIViewController, ShellSystemUIOwner {
    private(set) var request: LynxPageRequest
    let navigationSessionID: String
    let navigationEntryID: String
    let navigationParentEntryID: String?
    let navigationOrder: Int
    private let expectedParentSnapshotID: String?
    private let expectedParentSnapshotAppID: String?
    var otaNavigationSnapshotID: String? { bundleRuntimeMetadata?["navigationSnapshotId"] as? String }
    let usesSystemSheetPresentation: Bool
    var routeKey: String { request.resolvedRouteKey }
    /** route preset 的 barrier 与 Lynx 内容分层，避免半屏/模态页面退栈后突然铺满全屏。 */
    private let barrierControl = UIControl()
    private let contentHostView = UIView()
    private let sheetGrabberView = UIView()
    private var transitionBackdropView: UIView?
    /** iOS 13/14 自绘 Sheet 在手势期间覆盖 routeOptions.heightVH。 */
    private var fallbackSheetHeightVH: CGFloat?
    private let errorView = ShellErrorView()
    private let loadingView = ShellLoadingView()
    private var lynxView: LynxView?
    private var templateProvider: ShellTemplateProvider?
    private var releaseLease: OtaBundleLease?
    private var preparedResources: OtaPreparedResources?
    private var resourceFetcher: LynxLocalResourceFetcher?
    private var preparedBundleData: Data?
    private var bundleRuntimeMetadata: [String: Any]?
    private var preparedUserIdentityEpoch: UInt64?
    private var loadGeneration = UUID()
    private let layoutUpdateCoordinator = ShellLayoutUpdateCoordinator()
    private var latestLayoutSnapshot: ShellLayoutSnapshot?
    private var firstScreenObserver: LynxFirstScreenObserver?
    private var monitorScope: LynxMonitorScope?
    private var monitorObserver: LynxMonitorObserver?
    private var monitorVisibility: LynxMonitorVisibility = .hidden
    let lynxSystemUIState = ShellSystemUIState()
    var lynxSystemUIView: LynxView? { lynxView }
    private var firstScreenReady = false
    private var otaHealthGate = LynxOtaHealthGate()
    private var otaHealthCompletion: ((NSDictionary) -> Void)?
    private var otaHealthTask: Task<Void, Never>?
    private var firstScreenFailed = false
    private var readinessWaiters: [UUID: (Bool, String?) -> Void] = [:]
    private var otaPrepareTask: Task<Void, Never>?
    private var otaRecoveryUsed = false
    private var otaRecoveryInFlight = false
#if DEBUG
    private var debugForcedFirstScreenFailure = false
    var debugHoldOtaHealthConfirmation = false
    var debugHealthFacts: (firstScreen: Bool, business: Bool, confirmed: Bool, loaded: Bool, generation: UUID, releaseId: String?, source: String?) {
        (otaHealthGate.firstScreenReached, otaHealthGate.businessHealthMarked, otaHealthGate.confirmed,
         lynxView != nil, loadGeneration, bundleRuntimeMetadata?["releaseId"] as? String,
         bundleRuntimeMetadata?["source"] as? String)
    }
    /** Host 测试注入 SDK lifecycle 事件，继续经过实际错误分类和容器恢复路径。 */
    func debugInjectRuntimeError(_ error: Error) {
        guard let lynxView else { return }
        firstScreenObserver?.lynxView(lynxView, didRecieveError: error)
    }
    private var debugRuntimeStateLabel: UILabel?
    private var debugRollbackMarkerLabel: UILabel?
    private var debugRollbackMarkerTimer: Timer?
#endif

    init(
        request: LynxPageRequest,
        navigationSessionID: String,
        navigationEntryID: String = UUID().uuidString,
        navigationParentEntryID: String? = nil,
        navigationOrder: Int = 0,
        expectedParentSnapshotID: String? = nil,
        expectedParentSnapshotAppID: String? = nil,
        preparedBundleData: Data? = nil,
        usesSystemSheetPresentation: Bool = false
    ) {
        self.request = request
        self.navigationSessionID = navigationSessionID
        self.navigationEntryID = navigationEntryID
        self.navigationParentEntryID = navigationParentEntryID
        self.navigationOrder = navigationOrder
        self.expectedParentSnapshotID = expectedParentSnapshotID
        self.expectedParentSnapshotAppID = expectedParentSnapshotAppID
        self.preparedBundleData = preparedBundleData
        self.usesSystemSheetPresentation = usesSystemSheetPresentation
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("LynxContainerViewController 只允许通过 LynxPageRequest 初始化")
    }

    deinit {
        otaHealthTask?.cancel()
        otaHealthCompletion?(["code": 1002, "message": "页面已销毁"])
#if DEBUG
        LynxDebugBridge.detach(view: lynxView)
#endif
        monitorScope?.close(reason: "page_destroyed")
        LynxMonitorViewBinding.unbind(lynxView)
        ShellMessageHub.unregister(pageId: navigationEntryID)
        if let lynxView { LynxNativeRuntime.destroy(view: lynxView) }
        otaPrepareTask?.cancel()
        templateProvider?.cancel()
        releaseCurrentLease()
#if DEBUG
        debugRollbackMarkerTimer?.invalidate()
#endif
        finishReadiness(success: false, reason: "page_destroyed")
        if navigationParentEntryID == nil,
           let runtime = LynxShell.otaRuntime() as? LynxNavigationSnapshotRuntime {
            let sessionID = navigationSessionID
            Task { [runtime, sessionID] in
                await runtime.releaseNavigationSnapshot(
                    navigationSessionID: sessionID
                )
            }
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        applyChrome()

        barrierControl.frame = view.bounds
        barrierControl.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        barrierControl.addTarget(
            self,
            action: #selector(didTapBarrier),
            for: .touchUpInside
        )
        view.addSubview(barrierControl)

        contentHostView.frame = view.bounds
        contentHostView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(contentHostView)

        errorView.translatesAutoresizingMaskIntoConstraints = false
        errorView.onRetry = { [weak self] in self?.rebuildLynxView(resetOtaRecovery: true, monitorLoadKind: .retry) }
        contentHostView.addSubview(errorView)
        NSLayoutConstraint.activate([
            errorView.leadingAnchor.constraint(equalTo: contentHostView.leadingAnchor),
            errorView.trailingAnchor.constraint(equalTo: contentHostView.trailingAnchor),
            errorView.topAnchor.constraint(equalTo: contentHostView.topAnchor),
            errorView.bottomAnchor.constraint(equalTo: contentHostView.bottomAnchor),
        ])

        loadingView.translatesAutoresizingMaskIntoConstraints = false
        loadingView.onCancel = { [weak self] in self?.cancelOtaPreparation() }
        contentHostView.addSubview(loadingView)
        NSLayoutConstraint.activate([
            loadingView.leadingAnchor.constraint(equalTo: contentHostView.leadingAnchor),
            loadingView.trailingAnchor.constraint(equalTo: contentHostView.trailingAnchor),
            loadingView.topAnchor.constraint(equalTo: contentHostView.topAnchor),
            loadingView.bottomAnchor.constraint(equalTo: contentHostView.bottomAnchor),
        ])

        sheetGrabberView.backgroundColor = .tertiaryLabel
        sheetGrabberView.layer.cornerRadius = 2.5
        sheetGrabberView.isUserInteractionEnabled = false
        sheetGrabberView.isAccessibilityElement = false
        sheetGrabberView.isHidden = true
        contentHostView.addSubview(sheetGrabberView)
        layoutPresetContainer()
#if DEBUG
        installDebugRuntimeStateLabelIfNeeded()
#endif
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        let animateChrome = animated &&
            ShellNavigator.shared.allowsSystemChromeAnimation(for: self)
        // 宿主接管返回手势不应强制显示原生栏，Lynx 自绘页面仍遵循自身的显隐请求。
        navigationController?.setNavigationBarHidden(
            request.fullscreen || !request.showNavigationBar,
            animated: animateChrome
        )
        ShellNavigator.shared.updateBackGesture(for: self)
        setNeedsStatusBarAppearanceUpdate()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        monitorVisibility = .hidden
        monitorScope?.setVisibility(.hidden)
#if DEBUG
        LynxDebugBridge.updateVisibility(view: lynxView, visibility: "hidden")
#endif
        // UIKit 的 VC 生命周期是 iOS 端 Native Page Stack 的事实源；这里同步 Lynx
        // Runtime，而不是让页面自己猜测“被覆盖”和“被销毁”的区别。
        lynxView?.onEnterBackground()
        let isDismissingPresentedNavigation = navigationController?.isBeingDismissed == true
        let isLeavingContainer = isMovingFromParent || isBeingDismissed ||
            isDismissingPresentedNavigation
        sendLifecycle(
            state: isLeavingContainer ? "detached" : "covered",
            reason: (isBeingDismissed || isDismissingPresentedNavigation)
                ? "uikit_sheet_will_dismiss"
                : (isMovingFromParent
                    ? "uikit_view_will_disappear_pop"
                    : "uikit_view_will_disappear_cover")
        )
        // 下一个页面会在自己的 viewWillAppear 中决定导航栏状态。
        if isLeavingContainer {
            let animateChrome = animated &&
                ShellNavigator.shared.allowsSystemChromeAnimation(for: self)
            navigationController?.setNavigationBarHidden(
                false,
                animated: animateChrome
            )
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        monitorVisibility = .visible
        monitorScope?.setVisibility(.visible)
#if DEBUG
        LynxDebugBridge.updateVisibility(view: lynxView, visibility: "visible")
#endif
        lynxView?.onEnterForeground()
        sendLifecycle(state: "active", reason: "uikit_view_did_appear")
        // viewWillAppear/didShow 可能仍处于 UIKit transitionCoordinator 生命周期内；
        // 这里再触发一次，交给协调器的有界重试在转场真正收口后落下返回手势状态。
        ShellNavigator.shared.updateBackGesture(for: self)
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        guard previousTraitCollection == nil ||
                previousTraitCollection!.hasDifferentColorAppearance(comparedTo: traitCollection) else {
            return
        }
        updateLynxColorScheme()
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isMovingFromParent || isBeingDismissed ||
            navigationController?.isBeingDismissed == true {
            sendLifecycle(state: "destroyed", reason: "uikit_view_did_disappear_pop")
            ShellMessageHub.unregister(pageId: navigationEntryID)
            ShellNavigator.shared.entryDidClose(navigationEntryID)
        } else if !request.transitionSpec.routeConfig.maintainState,
                  navigationController?.topViewController !== self {
            // maintainState=false：离场动画用 snapshot，settle 后释放真实 LynxView。
            suspendLynxContent()
        }
        if usesSystemSheetPresentation,
           navigationController?.presentingViewController == nil {
            ShellNavigator.shared.systemSheetDidDisappear(self)
        }
        // 系统侧滑/导航栏 Back 不经过 Native Module；在生命周期回调中补一次快照同步。
        ShellNavigator.shared.navigationStackDidChange()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        layoutPresetContainer()
        if lynxView == nil,
           otaPrepareTask == nil,
           !firstScreenFailed,
           !otaRecoveryInFlight,
           contentHostView.bounds.width > 0,
           contentHostView.bounds.height > 0 {
            rebuildLynxView(resetOtaRecovery: true)
        }
        scheduleLayoutUpdate()
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        scheduleLayoutUpdate()
    }

    override var prefersStatusBarHidden: Bool { lynxSystemUIState.statusBarHidden ?? request.hideStatusBar }
    override var preferredStatusBarStyle: UIStatusBarStyle {
        if let style = lynxSystemUIState.statusBarStyle { return style }
        let background = UIColor(shellHex: request.backgroundColor) ?? .systemBackground
        return background.shellIsLightColor ? .darkContent : .lightContent
    }
    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation { .fade }

    override var prefersHomeIndicatorAutoHidden: Bool { lynxSystemUIState.homeIndicatorHidden ?? false }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        if let mask = lynxSystemUIState.orientationMask { return mask }
        switch request.orientation {
        case .portrait: return .portrait
        case .landscape: return .landscape
        case .system: return .allButUpsideDown
        }
    }

    /**
     * singleTop、singleTask 和 redirect 复用当前 entry 时刷新页面请求。
     *
     * entryID/session/order/返回目标不变；旧 Provider 与 LynxView 会先释放，再按新请求
     * 创建，避免两个 Bundle 共享同一个 View 生命周期。
     */
    func replaceRequest(_ newRequest: LynxPageRequest) {
        request = newRequest
        guard isViewLoaded else { return }
        layoutUpdateCoordinator.invalidate()
        applyChrome()
        layoutPresetContainer()
        rebuildLynxView(resetOtaRecovery: true)
        setNeedsStatusBarAppearanceUpdate()
    }

    /** 只替换请求中的返回策略；不触发 chrome 更新或 LynxView 重建。 */
    func setBackGestureEnabled(_ enabled: Bool) {
        request = request.withBackGestureEnabled(enabled)
    }

    /** 当前 NativeModule 是否属于这个真实 Lynx 容器。 */
    func owns(_ candidate: LynxView?) -> Bool {
        guard let candidate, let lynxView else { return false }
        return candidate === lynxView
    }

    /**
     * 目标页首屏门禁。
     *
     * 该方法只预建 VC/LynxView，不修改 UINavigationController 栈。超时或失败仅使视觉
     * 转场降级，真实 open 仍会继续。
     */
    func waitUntilFirstScreen(
        timeoutMilliseconds: Int,
        completion: @escaping (Bool, String?) -> Void
    ) {
        dispatchPrecondition(condition: .onQueue(.main))
        loadViewIfNeeded()
        if view.bounds.isEmpty {
            view.frame = UIScreen.main.bounds
        }
        view.setNeedsLayout()
        view.layoutIfNeeded()
        if lynxView == nil {
            rebuildLynxView(resetOtaRecovery: true)
        }
        if firstScreenReady {
            DispatchQueue.main.async { [weak self] in
                guard let self else {
                    completion(false, "page_destroyed")
                    return
                }
                self.view.layoutIfNeeded()
                completion(true, nil)
            }
            return
        }
        if firstScreenFailed {
            completion(false, "target_not_ready")
            return
        }

        let waiterID = UUID()
        readinessWaiters[waiterID] = completion
        DispatchQueue.main.asyncAfter(
            deadline: .now() + .milliseconds(timeoutMilliseconds)
        ) { [weak self] in
            guard let self,
                  let waiter = self.readinessWaiters.removeValue(forKey: waiterID) else {
                return
            }
            waiter(false, "target_not_ready")
        }
    }

    /** 在 UIKit 主线程解析 Lynx idSelector 对应的真实 UIView。 */
    func resolveElement(idSelector: String) -> UIView? {
        dispatchPrecondition(condition: .onQueue(.main))
        guard firstScreenReady,
              let element = lynxView?.view(withIdSelector: idSelector),
              !element.isHidden,
              element.alpha > 0.001,
              element.bounds.width > 0,
              element.bounds.height > 0,
              element.window != nil || isViewLoaded else {
            return nil
        }
        return element
    }

    /** 降级后立即刷新目标页可观察的 nativeTransition global prop。 */
    func updateNativeTransition(_ metadata: ShellNativeTransitionMetadata) {
        request = request.withNativeTransition(metadata)
        guard isViewLoaded, let lynxView else { return }
        let globalProps = ShellGlobalPropsFactory.make(
            for: contentHostView,
            request: request,
            pageId: navigationEntryID,
            sessionId: navigationSessionID,
            bundleMetadata: bundleRuntimeMetadata,
            layoutSnapshot: latestLayoutSnapshot
        )
        LynxNativeRuntime.updateGlobalProps(globalProps, in: lynxView)
#if DEBUG
        LynxDebugBridge.updateGlobalProps(view: lynxView, globalProps: globalProps)
#endif
    }

    /**
     * 路由真正提交后在 completed/degraded 收口时通知 JS。
     *
     * 该事件是 NativeModules 的异步完成通知，不参与逐帧动画；Worklet on-frame 在
     * Module-only 架构里没有同步调用通道，所有插值均留在 UIKit 主线程。
     */
    func sendRouteDone(_ payload: [String: Any]) {
        dispatchPrecondition(condition: .onQueue(.main))
        guard let lynxView else { return }
        // Skyline 生命周期：只有路由已提交（completed/degraded）才发送。
        lynxView.sendGlobalEvent("onRouteDone", withParams: [payload])
        // 旧 bundle 若仍监听历史事件名，继续收到同一份终态 payload。
        lynxView.sendGlobalEvent("lynxRouteDone", withParams: [payload])
    }

    /** 壳扩展终态事件：包括手势取消，适合业务恢复临时 hero/遮罩状态。 */
    func sendTransitionSettled(_ payload: [String: Any]) {
        dispatchPrecondition(condition: .onQueue(.main))
        guard let lynxView else { return }
        lynxView.sendGlobalEvent("onTransitionSettled", withParams: [payload])
    }

    /** ShellNavigationAnimator 操作的持久内容卡片，不直接改 LynxView 渲染树。 */
    var transitionContentView: UIView {
        loadViewIfNeeded()
        return contentHostView
    }

    /** preset route 的背景遮罩；动画完成后仍由目标 VC 持有。 */
    var transitionBarrierView: UIView {
        loadViewIfNeeded()
        return barrierControl
    }

    /**
     * 半屏页面已经进入导航栈后持有的来源页快照。
     *
     * 返回动画必须继续操作这张可见快照，而不是只操作已经被它遮住的上一层 VC，
     * 否则 bottom-sheet 关闭时背景页不会从“后退”状态自然恢复。
     */
    var transitionBackdropContentView: UIView? {
        loadViewIfNeeded()
        return transitionBackdropView
    }

    /** 仅供 iOS 13/14 fallback 的原生多档位吸附，不影响系统 Page Sheet。 */
    func applyFallbackSheetHeight(_ heightVH: CGFloat) {
        guard !usesSystemSheetPresentation,
              request.transitionSpec.routeType == .bottomSheet else {
            return
        }
        fallbackSheetHeightVH = heightVH
        loadViewIfNeeded()
        layoutPresetContainer()
    }

    /**
     * UINavigationController 完成 push 后会移除 fromView。半屏/模态目标因此持有一张
     * 静态 backdrop，保证透明根视图后仍显示进入前页面，而不改变导航栈语义。
     * transform 与圆角用于保留进入动画的视觉终态，避免 push settle 后背景突然铺满。
     */
    func installTransitionBackdrop(
        _ snapshot: UIView,
        transform: CGAffineTransform = .identity,
        cornerRadius: CGFloat = 0
    ) {
        loadViewIfNeeded()
        transitionBackdropView?.removeFromSuperview()
        snapshot.frame = view.bounds
        snapshot.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        snapshot.layer.cornerCurve = .continuous
        snapshot.layer.cornerRadius = cornerRadius
        snapshot.clipsToBounds = cornerRadius > 0
        snapshot.transform = transform
        view.insertSubview(snapshot, at: 0)
        transitionBackdropView = snapshot
    }

    /** ShellNavigator 持久化栈时使用的 JSON 可序列化 entry 快照。 */
    var navigationSnapshot: [String: Any] {
        var value: [String: Any] = [
            "sessionID": navigationSessionID,
            "entryID": navigationEntryID,
            "order": navigationOrder,
            "request": request.navigationSnapshot,
        ]
        if let navigationParentEntryID {
            value["parentEntryID"] = navigationParentEntryID
        }
        if usesSystemSheetPresentation {
            value["systemSheetPresentation"] = true
        }
        return value
    }

    private func applyChrome() {
        title = request.title
        navigationItem.largeTitleDisplayMode = .never
        let contentColor = UIColor(shellHex: request.backgroundColor) ?? .systemBackground
        contentHostView.backgroundColor = contentColor

        let routeType = request.transitionSpec.routeType
        let isHeroSheet = routeType == .heroSheet
        let routeConfig = request.transitionSpec.routeConfig
        let isTransparentRoute = isHeroSheet || routeConfig.opaque == false
        let isPartial = !usesSystemSheetPresentation &&
            routeType?.isPartialContainer == true &&
            !isHeroSheet
        let opaque = isTransparentRoute ? false : (routeConfig.opaque ?? !isPartial)
        view.isOpaque = opaque
        view.backgroundColor = opaque ? contentColor : .clear
        contentHostView.backgroundColor = isTransparentRoute ? .clear : contentColor
        barrierControl.backgroundColor = UIColor(
            shellHex: routeConfig.barrierColor ?? "#00000066"
        ) ?? UIColor.black.withAlphaComponent(0.4)
        barrierControl.isHidden = isHeroSheet || !isPartial || opaque
        barrierControl.isUserInteractionEnabled =
            isPartial && !isHeroSheet && (routeConfig.barrierDismissible ?? true)
        barrierControl.isAccessibilityElement = barrierControl.isUserInteractionEnabled
        barrierControl.accessibilityTraits = .button
        barrierControl.accessibilityLabel = routeConfig.barrierLabel ?? "关闭页面"
        if routeType?.isPartialContainer != true {
            transitionBackdropView?.removeFromSuperview()
            transitionBackdropView = nil
        }
    }

    private func rebuildLynxView(resetOtaRecovery: Bool, monitorLoadKind: LynxMonitorLoadKind = .initial) {
        closeMonitoring(reason: "view_rebuilt")
        finishReadiness(success: false, reason: "page_destroyed")
        otaPrepareTask?.cancel()
        otaPrepareTask = nil
        cancelOtaHealth()
        loadGeneration = UUID()
        otaHealthGate = LynxOtaHealthGate()
        if resetOtaRecovery {
            otaRecoveryUsed = false
            otaRecoveryInFlight = false
        }
        firstScreenReady = false
        firstScreenFailed = false
        bundleRuntimeMetadata = nil
        preparedUserIdentityEpoch = nil
        loadingView.hide()
        errorView.hide()
        templateProvider?.cancel()
        templateProvider = nil
        ShellMessageHub.unregister(pageId: navigationEntryID)
        if let lynxView { LynxNativeRuntime.destroy(view: lynxView) }
        lynxView?.removeFromSuperview()
        lynxView = nil
        releaseCurrentLease()

        let bundleRuntime = request.isOtaRequest ? LynxShell.otaRuntime() : nil
        monitorScope = LynxMonitor.beginView(kind: .page, loadKind: monitorLoadKind, visibility: monitorVisibility)
        monitorScope?.setRequest(source: request.isOtaRequest ? .ota : (RemoteBundlePolicy.isRemote(request.bundleURL) ? .directHTTPS : .directAsset),
                                 appId: request.lynxAppId, bundleName: request.bundleName,
                                 otaScope: bundleRuntime?.monitoringScope)
        let generation = loadGeneration
        if request.isOtaRequest {
            prepareOtaBundle(generation: generation, runtime: bundleRuntime)
        } else {
            if RemoteBundlePolicy.isRemote(request.bundleURL) && !request.transitionSpec.explicitlyRequested {
                loadingView.show(message: "正在加载远程 Bundle…")
            }
            renderLynxView(generation: generation)
        }
    }

    /** OTA 页面先等待 current/下载/SHA/激活完成；等待期间不会创建空 LynxView。 */
    private func prepareOtaBundle(generation: UUID, runtime: LynxBundleRuntime?) {
        preparedUserIdentityEpoch = LynxRouter.otaUserIdentityEpoch
        guard let appId = request.lynxAppId,
              let bundleName = request.bundleName else {
            handleTemplateLoadFailure(generation: generation, message: "OTA 路由缺少 lynxAppId 或 bundleName")
            return
        }
        guard let runtime else {
            handleTemplateLoadFailure(generation: generation, message: "OTA 页面未配置 Router 内置 OTA runtime")
            return
        }
        let sessionID = navigationSessionID
        let recovering = otaRecoveryUsed
#if DEBUG
        LynxBundleLoadDiagnostics.record("page", generation, "resolve_started")
#endif
        otaPrepareTask = Task { [weak self] in
            var pendingLease: OtaBundleLease?
            var pendingResources: OtaPreparedResources?
            defer {
                if let pendingResources {
                    pendingResources.close(releasing: pendingLease)
                } else if let pendingLease {
                    Task { await pendingLease.close() }
                }
            }
            do {
                if !recovering, let expectedParentSnapshotID = self?.expectedParentSnapshotID,
                   let snapshotRuntime = runtime as? LynxNavigationSnapshotRuntime,
                   !(await snapshotRuntime.isNavigationSnapshotActive(expectedParentSnapshotID)) {
                    await MainActor.run { [weak self] in
                        guard let self, generation == self.loadGeneration else { return }
                        self.loadingView.hide()
                        self.errorView.show(message: "来源页面版本已失效，请返回并重试")
                        self.markFirstScreenFailed()
                    }
                    return
                }
                let cached: PreparedOtaBundle?
                if recovering {
                    // 故障恢复只重读稳定版本，避免试运行另一个刚下载的候选包。
                    if let snapshotRuntime = runtime as? LynxNavigationSnapshotRuntime {
                        cached = try await snapshotRuntime.resolveRecoveredCurrent(lynxAppId: appId,
                            bundleName: bundleName, navigationSessionID: sessionID)
                    } else {
                        cached = try await runtime.resolveCurrent(lynxAppId: appId, bundleName: bundleName)
                    }
                } else if let snapshotRuntime = runtime as? LynxNavigationSnapshotRuntime {
                    cached = try await snapshotRuntime.resolvePage(
                        lynxAppId: appId,
                        bundleName: bundleName,
                        navigationSessionID: sessionID
                    )
                } else {
                    cached = try await runtime.resolvePage(
                        lynxAppId: appId,
                        bundleName: bundleName
                    )
                }
                let prepared: PreparedOtaBundle
                if let cached {
                    prepared = cached
                    if !recovering && cached.source != "embedded_baseline" &&
                        cached.source != "candidate_trial" &&
                        cached.source != "ota_snapshot" {
                        await runtime.refreshAppBundleIfNeeded(lynxAppId: appId)
                    }
                } else {
                    if recovering { throw LynxOtaError.unreadableBundle("\(appId)/\(bundleName) 恢复后无稳定版本") }
                    await MainActor.run { [weak self] in
                        guard let self, generation == self.loadGeneration,
                              !self.request.transitionSpec.explicitlyRequested else { return }
                        self.loadingView.show(message: "正在检查 \(appId)/\(bundleName)…")
                    }
                    if let snapshotRuntime = runtime as? LynxNavigationSnapshotRuntime {
                        prepared = try await snapshotRuntime.prepare(
                            lynxAppId: appId,
                            bundleName: bundleName,
                            navigationSessionID: sessionID
                        )
                    } else {
                        prepared = try await runtime.prepare(
                            lynxAppId: appId,
                            bundleName: bundleName
                        )
                    }
                }
                pendingLease = prepared.releaseLease
                if !recovering, let expected = self?.expectedParentSnapshotID,
                   self?.expectedParentSnapshotAppID == appId, prepared.navigationSnapshotID != expected {
                    await MainActor.run { [weak self] in
                        guard let self, generation == self.loadGeneration else { return }
                        self.loadingView.hide()
                        self.errorView.show(message: "来源页面版本已失效，请返回并重试")
                        self.markFirstScreenFailed()
                    }
                    return
                }

#if DEBUG
                LynxBundleLoadDiagnostics.record("page", generation, "resolve_completed")
                LynxBundleLoadDiagnostics.record("page", generation, "resources_started")
#endif
                let resources = try await runtime.prepareResources(for: prepared)
                pendingResources = resources
#if DEBUG
                LynxBundleLoadDiagnostics.record("page", generation, "resources_completed")
#endif

                if Task.isCancelled { return }
                let data = try await Task.detached(priority: .userInitiated) {
#if DEBUG
                    LynxBundleLoadDiagnostics.record("page", generation, "source_read_started")
#endif
                    let bytes = try Data(contentsOf: prepared.fileURL, options: .mappedIfSafe)
#if DEBUG
                    LynxBundleLoadDiagnostics.record("page", generation, "source_read_completed", bytes: bytes.count)
#endif
                    return bytes
                }.value
                if Task.isCancelled { return }
                let accepted: Bool = await MainActor.run { [weak self] in
                    guard let self, generation == self.loadGeneration else { return false }
                    self.otaPrepareTask = nil
                    if let epoch = prepared.userIdentityEpoch, epoch != LynxRouter.otaUserIdentityEpoch {
                        self.loadingView.hide()
                        self.errorView.show(message: "用户身份已变化，请重新打开页面")
                        return false
                    }
                    self.preparedUserIdentityEpoch = prepared.userIdentityEpoch
                    guard prepared.lynxAppId == appId,
                          prepared.bundleName == bundleName,
                          !data.isEmpty else {
                        self.handleTemplateLoadFailure(
                            generation: generation,
                            message: "OTA Bundle 身份或内容校验失败"
                        )
                        return false
                    }
                    self.releaseCurrentLease()
                    self.releaseLease = prepared.releaseLease
                    self.preparedResources = resources
                    self.preparedBundleData = data
                    self.monitorScope?.setPreparedBundle(prepared)
                    var metadata: [String: Any] = [
                        "lynxAppId": prepared.lynxAppId,
                        "releaseId": prepared.releaseId ?? "unknown",
                        // 只有没有 previous、重新回到 App Bundle baseline 时才标记 fallback；
                        // 回滚到 previous downloaded release 仍必须保留 ota_current 来源。
                        "source": self.otaRecoveryUsed && prepared.source == "embedded_baseline"
                            ? "rollback_fallback"
                            : prepared.source,
                        "bundleName": prepared.bundleName
                    ]
                    if let snapshotID = prepared.navigationSnapshotID {
                        metadata["navigationSnapshotId"] = snapshotID
                    }
                    metadata["selectionKind"] = prepared.selectionKind
                    metadata["releaseSequence"] = prepared.releaseSequence
                    self.bundleRuntimeMetadata = metadata
#if DEBUG
                    self.updateDebugRuntimeState(
                        "prepared:\(prepared.releaseId ?? "unknown"):" +
                            (self.otaRecoveryUsed && prepared.source == "embedded_baseline"
                                ? "rollback_fallback"
                                : prepared.source)
                    )
#endif
                    self.loadingView.hide()
                    self.renderLynxView(generation: generation)
                    return true
                }
                if accepted { pendingLease = nil; pendingResources = nil }
            } catch is CancellationError {
                return
            } catch {
                await MainActor.run { [weak self] in
                    guard let self, generation == self.loadGeneration else { return }
                    self.otaPrepareTask = nil
                    self.handleTemplateLoadFailure(
                        generation: generation,
                        message: error.localizedDescription
                    )
                }
            }
        }
    }

    /** 已准备字节和普通 assets/HTTPS 共用同一 LynxView 创建链。 */
    private func renderLynxView(generation: UUID) {
        guard generation == loadGeneration else { return }

        let monitoredScope = monitorScope
        let monitoredURL = request.bundleURL
        let provider = ShellTemplateProvider(
            allowHTTPInDebug: request.allowHTTPInDebug,
            onLoadError: { [weak self] url, error in
                guard let self, url == self.request.bundleURL else { return }
                self.handleTemplateLoadFailure(
                    generation: generation,
                    message: error.localizedDescription
                )
            },
            prefetchedURL: request.bundleURL,
            prefetchedData: preparedBundleData,
            onTemplateData: monitoredScope.map { scope in
                { url, data in if url == monitoredURL { scope.resolved(data) } }
            }
        )
        preparedBundleData = nil
        templateProvider = provider
        let localFetcher = preparedResources?.makeFetcher(provider: provider)
            ?? provider.makeResourceFetcher()
        resourceFetcher = localFetcher

        let size = resolvedSize()
        let layoutSnapshot = latestLayoutSnapshot ?? ShellLayoutSnapshot(
            revision: 0,
            timestampMillis: Int64(Date().timeIntervalSince1970 * 1000),
            measurement: ShellLayoutSnapshot.measure(
                for: contentHostView,
                viewportSize: size
            )
        )
        let globalProps = ShellGlobalPropsFactory.make(
            for: contentHostView,
            request: request,
            pageId: navigationEntryID,
            sessionId: navigationSessionID,
            bundleMetadata: bundleRuntimeMetadata,
            layoutSnapshot: layoutSnapshot
        )
        let createStarted = ProcessInfo.processInfo.systemUptime

#if DEBUG
        LynxBundleLoadDiagnostics.record("page", generation, "view_create_started")
#endif
        let createdView = LynxNativeRuntime.makeView(
            provider: provider,
            resourceFetcher: localFetcher,
            screenSize: layoutSnapshot.screenSize,
            viewportSize: layoutSnapshot.viewportSize,
            globalProps: globalProps
        )
#if DEBUG
        LynxBundleLoadDiagnostics.record("page", generation, "view_create_completed")
#endif
        if let monitoredScope {
            LynxMonitorViewBinding.bind(monitoredScope, to: createdView)
            let monitor = LynxMonitorObserver(scope: monitoredScope)
            monitorObserver = monitor
            createdView.addLifecycleClient(monitor)
            monitoredScope.didCreate(durationMs: (ProcessInfo.processInfo.systemUptime - createStarted) * 1000)
        }
        let errorMonitor = monitorObserver
        let observer = LynxFirstScreenObserver(
            generation: generation,
            onFirstScreen: { [weak self] generation, view in
                self?.didReachFirstScreen(generation: generation, view: view)
            },
            onFirstScreenError: { [weak self] generation, view, error in
                self?.didFailBeforeFirstScreen(
                    generation: generation,
                    view: view,
                    error: error
                )
            },
            onErrorObserved: errorMonitor.map { monitor in { error in monitor.receivedError(error) } }
        )
        firstScreenObserver = observer
        createdView.addLifecycleClient(observer)
        createdView.backgroundColor = contentHostView.backgroundColor
        contentHostView.insertSubview(createdView, belowSubview: errorView)
        lynxView = createdView
#if DEBUG
        LynxDebugBridge.attach(
            view: createdView,
            viewId: monitorScope?.viewId,
            containerKind: "page",
            pageId: navigationEntryID,
            routeKey: request.resolvedRouteKey,
            title: request.title,
            bundleURL: request.bundleURL,
            bundleMetadata: bundleRuntimeMetadata,
            globalProps: globalProps,
            visibility: monitorVisibility == .visible ? "visible" : "hidden"
        )
#endif
        ShellMessageHub.register(
            info: LynxRouterPageInfo(
                pageId: navigationEntryID,
                containerId: navigationEntryID,
                pageKey: request.resolvedRouteKey,
                hostMode: "uikit_view_controller"
            ),
            view: createdView,
            updateLocale: { [weak self] state in
                self?.synchronizeLocale(state)
            },
            markOtaHealthy: { [weak self, weak createdView] completion in
                guard let self, let createdView else {
                    completion(["code": 1002, "message": "调用页面已销毁"])
                    return
                }
                self.markOtaHealthy(generation: generation, view: createdView, completion: completion)
            }
        )

#if DEBUG
        if forceDebugFirstScreenFailureIfRequested(
            generation: generation,
            view: createdView
        ) {
            // 测试故障必须先进入真实容器 rollback，再让下一代 LynxView 正常加载；
            // 不让首屏事件竞速决定故障是否生效。
            return
        }
#endif

#if DEBUG
        LynxBundleLoadDiagnostics.record("page", generation, "load_submitted")
#endif
        LynxNativeRuntime.load(
            url: request.bundleURL,
            initData: request.initialData,
            in: createdView
        )
    }

    /** 主题由当前容器的有效 trait 决定，同时更新引擎和页面已有 GlobalProps。 */
    private func updateLynxColorScheme() {
        guard Thread.isMainThread, isViewLoaded, let lynxView else { return }
        let darkMode = traitCollection.userInterfaceStyle == .dark
        LynxNativeRuntime.updateColorScheme(for: lynxView, darkMode: darkMode)
        let globalProps = ShellGlobalPropsFactory.make(
            for: contentHostView,
            request: request,
            pageId: navigationEntryID,
            sessionId: navigationSessionID,
            bundleMetadata: bundleRuntimeMetadata,
            layoutSnapshot: latestLayoutSnapshot
        )
        LynxNativeRuntime.updateGlobalProps(globalProps, in: lynxView)
#if DEBUG
        LynxDebugBridge.updateGlobalProps(view: lynxView, globalProps: globalProps)
#endif
    }

    /** 语言状态由宿主统一提交；页面原位接收完整 GlobalProps，不重建 OTA 内容。 */
    func synchronizeLocale(_ state: LynxLocaleState) {
        guard Thread.isMainThread, isViewLoaded, let lynxView else { return }
        let globalProps = ShellGlobalPropsFactory.make(
            for: contentHostView,
            request: request,
            pageId: navigationEntryID,
            sessionId: navigationSessionID,
            bundleMetadata: bundleRuntimeMetadata,
            localeState: state,
            layoutSnapshot: latestLayoutSnapshot
        )
        LynxNativeRuntime.updateGlobalProps(globalProps, in: lynxView)
#if DEBUG
        LynxDebugBridge.updateGlobalProps(view: lynxView, globalProps: globalProps)
#endif
    }

    private func scheduleLayoutUpdate() {
        layoutUpdateCoordinator.schedule(
            for: contentHostView,
            viewportSize: { [weak self] in self?.resolvedSize() ?? .zero },
            onUpdate: { [weak self] snapshot in
                self?.applyLayoutUpdate(snapshot)
            }
        )
    }

    private func applyLayoutUpdate(_ snapshot: ShellLayoutSnapshot) {
        latestLayoutSnapshot = snapshot
        guard let lynxView else { return }
        LynxNativeRuntime.updateLayout(
            view: lynxView,
            size: snapshot.viewportSize,
            screenSize: snapshot.screenSize
        )
        let globalProps = ShellGlobalPropsFactory.make(
            for: contentHostView,
            request: request,
            pageId: navigationEntryID,
            sessionId: navigationSessionID,
            bundleMetadata: bundleRuntimeMetadata,
            layoutSnapshot: snapshot
        )
        LynxNativeRuntime.updateGlobalProps(globalProps, in: lynxView)
#if DEBUG
        LynxDebugBridge.updateGlobalProps(view: lynxView, globalProps: globalProps)
#endif
    }

    /** Provider/首屏错误时，OTA 页面只允许一次 previous/embedded 回滚。 */
    private func handleTemplateLoadFailure(generation: UUID, message: String) {
        guard generation == loadGeneration else { return }
        let mayRecover = !firstScreenReady || (bundleRuntimeMetadata?["source"] as? String == "candidate_trial" && !otaHealthGate.confirmed)
        otaHealthGate.fail()
        monitorScope?.failed(reason: "template_or_first_screen_failure")
        destroyRuntimeContentAndReleaseLease()
#if DEBUG
        updateDebugRuntimeState("failure:\(message)")
#endif
        if request.isOtaRequest, mayRecover, attemptOtaRecovery(generation: generation, reason: message) {
            return
        }
        loadingView.hide()
        errorView.show(message: message)
        markFirstScreenFailed()
    }

    private func attemptOtaRecovery(generation: UUID, reason: String) -> Bool {
        if let epoch = preparedUserIdentityEpoch, epoch != LynxRouter.otaUserIdentityEpoch { return false }
        if otaRecoveryInFlight { return true }
        guard !otaRecoveryUsed,
              let appId = request.lynxAppId,
              let runtime = LynxShell.otaRuntime() else {
            return false
        }
        otaRecoveryUsed = true
        otaRecoveryInFlight = true
#if DEBUG
        updateDebugRuntimeState("rollback_started")
#endif
        loadingView.show(message: "页面加载失败，正在回滚…", canCancel: false)
        let expectedEpoch = preparedUserIdentityEpoch
        let expectedReleaseId = bundleRuntimeMetadata?["releaseId"] as? String
        let failedCandidate = bundleRuntimeMetadata?["source"] as? String == "candidate_trial"
        otaPrepareTask?.cancel()
        otaPrepareTask = Task { [weak self] in
            do {
                let rolledBack = failedCandidate
                    ? try await runtime.recoverFailedCandidate(lynxAppId: appId, expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: expectedEpoch)
                    : try await runtime.rollback(lynxAppId: appId, reason: reason,
                        expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: expectedEpoch)
                await MainActor.run { [weak self] in
                    guard let self, generation == self.loadGeneration else { return }
                    self.otaPrepareTask = nil
                    self.otaRecoveryInFlight = false
                    if rolledBack {
#if DEBUG
                        self.updateDebugRuntimeState("rollback_committed")
#endif
                        self.rebuildLynxView(resetOtaRecovery: false, monitorLoadKind: .retry)
                    } else {
                        self.loadingView.hide()
                        self.errorView.show(message: "\(reason)；OTA 没有可回滚版本")
                        self.markFirstScreenFailed()
                    }
                }
            } catch {
                await MainActor.run { [weak self] in
                    guard let self, generation == self.loadGeneration else { return }
                    self.otaPrepareTask = nil
                    self.otaRecoveryInFlight = false
                    self.loadingView.hide()
                    self.errorView.show(message: "\(reason)；回滚失败：\(error.localizedDescription)")
                    self.markFirstScreenFailed()
                }
            }
        }
        return true
    }

    private func didFailBeforeFirstScreen(generation: UUID, view: LynxView, error: Error) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self, weak view] in
                guard let view else { return }
                self?.didFailBeforeFirstScreen(generation: generation, view: view, error: error)
            }
            return
        }
        guard generation == loadGeneration, view === lynxView else { return }
        handleTemplateLoadFailure(generation: generation, message: error.localizedDescription)
    }

    private func cancelOtaPreparation() {
        closeMonitoring(reason: "preparation_cancelled")
        otaPrepareTask?.cancel()
        otaPrepareTask = nil
        loadingView.hide()
        if navigationController?.topViewController === self,
           navigationController?.viewControllers.first !== self {
            navigationController?.popViewController(animated: true)
        } else {
            errorView.show(message: "OTA 页面准备已取消")
            markFirstScreenFailed()
        }
    }

    private func didReachFirstScreen(generation: UUID, view: LynxView) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self, weak view] in
                guard let view else { return }
                self?.didReachFirstScreen(generation: generation, view: view)
            }
            return
        }
        guard generation == loadGeneration, view === lynxView else { return }
        self.view.setNeedsLayout()
        self.view.layoutIfNeeded()
        // 再等一个主线程 tick，确保目标元素的最终 native frame 已经提交。
        DispatchQueue.main.async { [weak self, weak view] in
            guard let self, let view,
                  generation == self.loadGeneration,
                  view === self.lynxView, !self.otaHealthGate.failed else {
                return
            }
            self.firstScreenReady = true
#if DEBUG
            LynxBundleLoadDiagnostics.record("page", generation, "first_screen")
#endif

            self.otaHealthGate.markFirstScreen()
            self.firstScreenFailed = false
            self.loadingView.hide()
#if DEBUG
            let releaseId = self.bundleRuntimeMetadata?["releaseId"] as? String ?? "unknown"
            let source = self.bundleRuntimeMetadata?["source"] as? String ?? "unknown"
            self.updateDebugRuntimeState("ready:\(releaseId):\(source)")
#endif
            self.finishReadiness(success: true, reason: nil)
            if let appId = self.request.lynxAppId,
               let bundleName = self.request.bundleName,
               let runtime = LynxShell.otaRuntime() {
                let expectedEpoch = self.preparedUserIdentityEpoch
                guard expectedEpoch == nil || expectedEpoch == LynxRouter.otaUserIdentityEpoch else { return }
                Task { await runtime.reportPageOpen(lynxAppId: appId, bundleName: bundleName, expectedIdentityEpoch: expectedEpoch) }
                self.confirmOtaHealthIfReady(generation: generation)
            }
        }
    }

    private func markOtaHealthy(generation: UUID, view: LynxView, completion: @escaping (NSDictionary) -> Void) {
        guard generation == loadGeneration, view === lynxView, !otaHealthGate.failed else {
            completion(["code": 1002, "message": "页面代次已失效"])
            return
        }
        guard bundleRuntimeMetadata?["source"] as? String == "candidate_trial" else {
            completion(["code": 0, "message": "", "data": ["confirmed": otaHealthGate.confirmed, "reason": "not_candidate"]])
            return
        }
        guard otaHealthCompletion == nil else {
            completion(["code": 1006, "message": "健康确认正在等待首屏或提交"])
            return
        }
        otaHealthCompletion = completion
        otaHealthGate.markBusinessHealth()
        confirmOtaHealthIfReady(generation: generation)
    }

    private func confirmOtaHealthIfReady(generation: UUID) {
#if DEBUG
        if debugHoldOtaHealthConfirmation || ProcessInfo.processInfo.environment["LYNX_TEST_HOLD_OTA_HEALTH"] == "1" { return }
#endif
        guard generation == loadGeneration,
              bundleRuntimeMetadata?["source"] as? String == "candidate_trial",
              let appId = request.lynxAppId, let runtime = LynxShell.otaRuntime(),
              otaHealthGate.beginConfirmation() else { return }
        let epoch = preparedUserIdentityEpoch
        let releaseId = bundleRuntimeMetadata?["releaseId"] as? String
        otaHealthTask = Task { [weak self] in
            do {
                try Task.checkCancellation()
                let confirmed = try await runtime.confirmCandidateHealthy(lynxAppId: appId,
                    expectedReleaseId: releaseId, expectedIdentityEpoch: epoch)
                await MainActor.run {
                    guard let self, generation == self.loadGeneration else { return }
                    guard epoch == nil || epoch == LynxRouter.otaUserIdentityEpoch,
                          confirmed, self.otaHealthGate.completeConfirmation() else {
                        self.cancelOtaHealth()
                        return
                    }
                    self.otaHealthTask = nil
                    self.bundleRuntimeMetadata?["source"] = "ota_current"
                    let callback = self.otaHealthCompletion
                    self.otaHealthCompletion = nil
                    callback?(["code": 0, "message": "", "data": ["confirmed": true, "releaseId": releaseId ?? ""]])
#if DEBUG
                    self.updateDebugRuntimeState("ready:\(releaseId ?? "unknown"):ota_current:promoted")
#endif
                }
            } catch is CancellationError {
                return
            } catch {
                guard !Task.isCancelled else { return }
                await MainActor.run {
                    guard let self, generation == self.loadGeneration else { return }
                    let callback = self.otaHealthCompletion
                    self.otaHealthCompletion = nil
                    self.otaHealthTask = nil
                    callback?(["code": 1003, "message": error.localizedDescription])
                    self.handleTemplateLoadFailure(generation: generation, message: "OTA健康确认失败")
                }
            }
        }
    }

    private func cancelOtaHealth() {
        otaHealthTask?.cancel()
        otaHealthTask = nil
        let callback = otaHealthCompletion
        otaHealthCompletion = nil
        callback?(["code": 1002, "message": "页面已销毁或换包"])
    }

    private func markFirstScreenFailed() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.markFirstScreenFailed() }
            return
        }
        firstScreenFailed = true
        finishReadiness(success: false, reason: "target_not_ready")
    }

    /** 向页面发送跨端统一生命周期事件；事件身份由宿主字段决定，业务参数不可覆盖。 */
    private func sendLifecycle(state: String, reason: String) {
        ShellMessageHub.sendLifecycle(
            pageId: navigationEntryID,
            state: state,
            reason: reason
        )
    }

    private func finishReadiness(success: Bool, reason: String?) {
        guard !readinessWaiters.isEmpty else { return }
        let callbacks = Array(readinessWaiters.values)
        readinessWaiters.removeAll()
        callbacks.forEach { $0(success, reason) }
    }

    private func resolvedSize() -> CGSize {
        let scale = UIScreen.main.scale
        let width = request.widthInPhysicalPixels.map { $0 / scale }
            ?? contentHostView.bounds.width
        let height = request.heightInPhysicalPixels.map { $0 / scale }
            ?? contentHostView.bounds.height
        return CGSize(width: max(width, 1), height: max(height, 1))
    }

    /** maintainState=false 离场后释放运行时内容，VC/路由元数据仍留在原生栈中。 */
    private func suspendLynxContent() {
        otaHealthGate.fail()
        cancelOtaHealth()
        closeMonitoring(reason: "view_suspended")
        finishReadiness(success: false, reason: "page_suspended")
        templateProvider?.cancel()
        templateProvider = nil
        firstScreenObserver = nil
        firstScreenReady = false
        firstScreenFailed = false
        ShellMessageHub.unregister(pageId: navigationEntryID)
        if let lynxView { LynxNativeRuntime.destroy(view: lynxView) }
        lynxView?.removeFromSuperview()
        lynxView = nil
        releaseCurrentLease()
    }

    private func destroyRuntimeContentAndReleaseLease() {
        otaHealthGate.fail()
        cancelOtaHealth()
        closeMonitoring(reason: "runtime_content_released")
        templateProvider?.cancel()
        templateProvider = nil
        firstScreenObserver = nil
        ShellMessageHub.unregister(pageId: navigationEntryID)
        if let lynxView { LynxNativeRuntime.destroy(view: lynxView) }
        lynxView?.removeFromSuperview()
        lynxView = nil
        releaseCurrentLease()
    }

    private func closeMonitoring(reason: String) {
#if DEBUG
        LynxDebugBridge.detach(view: lynxView)
#endif
        monitorScope?.close(reason: reason)
        LynxMonitorViewBinding.unbind(lynxView)
        if let monitorObserver { lynxView?.removeLifecycleClient(monitorObserver) }
        monitorObserver = nil
        monitorScope = nil
    }

    private func releaseCurrentLease() {
        resourceFetcher?.cancel()
        resourceFetcher = nil
        let resources = preparedResources
        preparedResources = nil
        let lease = releaseLease
        releaseLease = nil
        if let resources {
            resources.close(releasing: lease)
        } else if let lease {
            Task { await lease.close() }
        }
    }

    /**
     * 七种 preset 的稳定容器几何。
     *
     * UINavigationController 栈中仍是全屏 VC；只有 Lynx 内容宿主被塑造成卡片/半屏，
     * 因此不会破坏高级 popTo/closeAll 语义，也不会在动画结束后恢复为系统全屏形态。
     */
    private func layoutPresetContainer() {
        guard isViewLoaded else { return }
        let bounds = view.bounds
        barrierControl.frame = bounds

        let routeType = request.transitionSpec.routeType
        let options = request.transitionSpec.routeOptions
        let isFullscreenHero = routeType == .heroSheet
        let frame: CGRect
        let radius: CGFloat
        if usesSystemSheetPresentation {
            contentHostView.frame = bounds
            contentHostView.layer.cornerRadius = 0
            contentHostView.clipsToBounds = false
            sheetGrabberView.isHidden = true
            lynxView?.frame = contentHostView.bounds
            errorView.frame = contentHostView.bounds
            return
        }
        switch routeType {
        case .bottomSheet:
            let height = max(
                1,
                bounds.height * (fallbackSheetHeightVH ?? options.heightVH) / 100
            )
            frame = CGRect(
                x: 0,
                y: bounds.maxY - height,
                width: bounds.width,
                height: height
            )
            radius = options.round ? ShellBottomSheetMotion.sheetCornerRadius : 0

        case .heroSheet:
            // heroSheet 的偏移与滚动由 Lynx 页面自己控制；VC 只提供
            // 全屏透明承载，来源页快照仍由转场层放在下面。
            frame = bounds
            radius = 0

        case .cupertinoModal, .cupertinoModalInside:
            frame = bounds.inset(
                by: UIEdgeInsets(top: 44, left: 12, bottom: 12, right: 12)
            )
            radius = 18

        case .modalNavigation:
            let width = min(bounds.width * 0.92, 640)
            let height = min(bounds.height * 0.82, 760)
            frame = CGRect(
                x: bounds.midX - width / 2,
                y: bounds.midY - height / 2,
                width: width,
                height: height
            )
            radius = 18

        case .modal:
            let width = min(bounds.width * 0.86, 560)
            let height = min(bounds.height * 0.62, 620)
            frame = CGRect(
                x: bounds.midX - width / 2,
                y: bounds.midY - height / 2,
                width: width,
                height: height
            )
            radius = 18

        case .upwards, .zoom, .none:
            frame = bounds
            radius = 0
        }

        if contentHostView.frame != frame {
            contentHostView.frame = frame
        }
        contentHostView.layer.cornerRadius = radius
        contentHostView.layer.cornerCurve = .continuous
        contentHostView.clipsToBounds = radius > 0 && !isFullscreenHero
        barrierControl.isHidden = isFullscreenHero
        barrierControl.isUserInteractionEnabled = !isFullscreenHero &&
            (routeType?.isPartialContainer == true) &&
            (request.transitionSpec.routeConfig.barrierDismissible ?? true)
        if routeType == .bottomSheet, options.round, !isFullscreenHero {
            sheetGrabberView.isHidden = false
            sheetGrabberView.frame = CGRect(
                x: max((contentHostView.bounds.width - 36) / 2, 0),
                y: 8,
                width: 36,
                height: 5
            )
            contentHostView.bringSubviewToFront(sheetGrabberView)
        } else {
            sheetGrabberView.isHidden = true
        }
        lynxView?.frame = contentHostView.bounds
        errorView.frame = contentHostView.bounds
    }

    @objc private func didTapBarrier() {
        guard request.transitionSpec.routeType?.isPartialContainer == true,
              request.transitionSpec.routeConfig.barrierDismissible ?? true else {
            return
        }
        _ = ShellNavigator.shared.close()
    }

#if DEBUG
    private var debugRuntimeStateEnabled: Bool {
        ProcessInfo.processInfo.environment["LYNX_UI_TEST_EXPOSE_RUNTIME_STATE"] == "1"
    }

    private func installDebugRuntimeStateLabelIfNeeded() {
        guard debugRuntimeStateEnabled else { return }
        let label = UILabel()
        label.translatesAutoresizingMaskIntoConstraints = false
        label.accessibilityIdentifier = "lynx-debug-ota-state"
        label.accessibilityTraits = .staticText
        label.font = UIFont.monospacedSystemFont(ofSize: 11, weight: .medium)
        label.textColor = .secondaryLabel
        label.backgroundColor = UIColor.systemBackground.withAlphaComponent(0.92)
        label.numberOfLines = 2
        label.textAlignment = .center
        contentHostView.addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: contentHostView.leadingAnchor, constant: 8),
            label.trailingAnchor.constraint(equalTo: contentHostView.trailingAnchor, constant: -8),
            label.topAnchor.constraint(equalTo: contentHostView.topAnchor, constant: 8),
            label.heightAnchor.constraint(greaterThanOrEqualToConstant: 20),
        ])
        debugRuntimeStateLabel = label
        updateDebugRuntimeState("created")

        if ProcessInfo.processInfo.environment["LYNX_TEST_PAUSE_AFTER_ROLLBACK_COMMIT"] == "1" {
            let marker = UILabel()
            marker.translatesAutoresizingMaskIntoConstraints = false
            marker.accessibilityIdentifier = "lynx-debug-rollback-marker"
            marker.accessibilityTraits = .staticText
            marker.font = UIFont.monospacedSystemFont(ofSize: 10, weight: .semibold)
            marker.textColor = .systemOrange
            marker.backgroundColor = UIColor.systemBackground.withAlphaComponent(0.92)
            marker.textAlignment = .center
            contentHostView.addSubview(marker)
            NSLayoutConstraint.activate([
                marker.leadingAnchor.constraint(equalTo: contentHostView.leadingAnchor, constant: 8),
                marker.trailingAnchor.constraint(equalTo: contentHostView.trailingAnchor, constant: -8),
                marker.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 2),
                marker.heightAnchor.constraint(equalToConstant: 18),
            ])
            debugRollbackMarkerLabel = marker
            updateDebugRollbackMarker()
            debugRollbackMarkerTimer = Timer.scheduledTimer(
                withTimeInterval: 0.1,
                repeats: true
            ) { [weak self] _ in
                self?.updateDebugRollbackMarker()
            }
        }
    }

    private func updateDebugRuntimeState(_ value: String) {
        guard debugRuntimeStateEnabled else { return }
        debugRuntimeStateLabel?.text = value
        debugRuntimeStateLabel?.accessibilityValue = value
    }

    private func updateDebugRollbackMarker() {
        guard let debugRollbackMarkerLabel else { return }
        let state = OtaDebugProcessFaultMarker.state() ?? "pending"
        let value = "rollback_marker:\(state)"
        debugRollbackMarkerLabel.text = value
        debugRollbackMarkerLabel.accessibilityValue = value
    }

    private func forceDebugFirstScreenFailureIfRequested(
        generation: UUID,
        view: LynxView
    ) -> Bool {
        guard ProcessInfo.processInfo.environment["LYNX_TEST_FORCE_FIRST_SCREEN_FAILURE"] == "1",
              !debugForcedFirstScreenFailure else {
            return false
        }
        debugForcedFirstScreenFailure = true
        let error = NSError(
            domain: "LynxShellTestFault",
            code: 1001,
            userInfo: [NSLocalizedDescriptionKey: "测试注入：首屏 Bundle 故障"]
        )
        didFailBeforeFirstScreen(
            generation: generation,
            view: view,
            error: error
        )
        return true
    }
#endif

}
