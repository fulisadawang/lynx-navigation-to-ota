import Foundation
import Lynx

/**
 * 宿主只面向 LynxShellKit 的 OTA 配置；OTA 引擎源码已经编译在同一个 Router Module 内。
 *
 * clientToken 必须由业务安全配置提供；Router 不内置测试令牌，也不会把令牌写入日志。
 */
public struct LynxOtaConfiguration {
    public static let defaultPageRefreshInterval: TimeInterval = 30 * 60

    public let apiBaseURL: URL
    public let hostApp: String
    public let defaultLynxAppId: String
    public let environment: String
    public let appVersion: String?
    public let buildNumber: String?
    public let versionCode: String?
    public let userId: String?
    public let deviceId: String?
    public let deviceModel: String?
    public let osVersion: String?
    public let channel: String?
    public let region: String?
    public let nativeProtocolVersion: String?
    /// Canvas 2D/WebGL2/OffscreenCanvas capability version advertised to OTA.
    public let canvasCapabilityVersion: String?
    public let lynxSDKVersion: String?
    public let clientToken: String
    public let storageDirectory: URL?
    public let pageRefreshInterval: TimeInterval
    public let candidateActivationEnabled: Bool
    public let storeVersion: OtaStoreVersion
    /** 仅用于 TEST loopback OTA fixture；正式环境不得开启。 */
    public let allowLocalHTTPForTest: Bool

    public init(
        apiBaseURL: URL,
        hostApp: String = "capp",
        defaultLynxAppId: String = "10000000",
        environment: String = "PROD",
        appVersion: String? = nil,
        buildNumber: String? = nil,
        userId: String? = nil,
        deviceId: String? = nil,
        deviceModel: String? = nil,
        osVersion: String? = nil,
        channel: String? = nil,
        region: String? = nil,
        nativeProtocolVersion: String? = nil,
        canvasCapabilityVersion: String? = "4.3.0",
        lynxSDKVersion: String? = nil,
        clientToken: String,
        storageDirectory: URL? = nil,
        pageRefreshInterval: TimeInterval = Self.defaultPageRefreshInterval,
        candidateActivationEnabled: Bool = false,
        storeVersion: OtaStoreVersion = .v3,
        allowLocalHTTPForTest: Bool = false,
        versionCode: String? = nil
    ) {
        self.apiBaseURL = apiBaseURL
        self.hostApp = hostApp
        self.defaultLynxAppId = defaultLynxAppId
        self.environment = environment
        self.appVersion = appVersion
        self.buildNumber = buildNumber
        self.versionCode = versionCode
        self.userId = userId
        self.deviceId = deviceId
        self.deviceModel = deviceModel
        self.osVersion = osVersion
        self.channel = channel
        self.region = region
        self.nativeProtocolVersion = nativeProtocolVersion
        self.canvasCapabilityVersion = canvasCapabilityVersion
        self.lynxSDKVersion = lynxSDKVersion
        self.clientToken = clientToken
        self.storageDirectory = storageDirectory
        self.pageRefreshInterval = pageRefreshInterval
        self.candidateActivationEnabled = candidateActivationEnabled
        self.storeVersion = storeVersion
        self.allowLocalHTTPForTest = allowLocalHTTPForTest
    }

    private func makeSDKConfiguration() throws -> OtaSDKConfiguration {
        let resolvedEnvironment = environment.uppercased()
        let allowsLocalHTTP = allowLocalHTTPForTest &&
            resolvedEnvironment == OtaEnvironment.test.rawValue &&
            Self.isLoopbackHost(apiBaseURL.host)
        guard apiBaseURL.scheme?.lowercased() == "https" ||
                (apiBaseURL.scheme?.lowercased() == "http" && allowsLocalHTTP),
              apiBaseURL.host?.isEmpty == false else {
            throw LynxOtaError.invalidConfiguration(
                "OTA apiBaseURL 必须使用 HTTPS 并包含 Host；TEST 本地仅允许显式 loopback HTTP"
            )
        }
        guard !defaultLynxAppId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw LynxOtaError.invalidConfiguration("defaultLynxAppId 不能为空")
        }
        guard !clientToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw LynxOtaError.invalidConfiguration("clientToken 不能为空")
        }
        guard pageRefreshInterval >= 0 else {
            throw LynxOtaError.invalidConfiguration("pageRefreshInterval 不能为负数")
        }
        guard let app = OtaAppID(rawValue: hostApp.lowercased()) else {
            throw LynxOtaError.invalidConfiguration("hostApp 仅支持 capp/gapp/template")
        }
        guard let env = OtaEnvironment(rawValue: resolvedEnvironment) else {
            throw LynxOtaError.invalidConfiguration("environment 仅支持 TEST/STAGING/PROD")
        }
        let info = Bundle.main.infoDictionary ?? [:]
        let resolvedVersion = appVersion
            ?? (info["CFBundleShortVersionString"] as? String)
            ?? "0"
        let resolvedBuild = buildNumber
            ?? (info["CFBundleVersion"] as? String)
            ?? "0"
        let resolvedVersionCode: String
        let resolvedSDKVersion: String
        do {
            resolvedVersionCode = try OtaUserContext.normalizeVersionCode(versionCode ?? resolvedBuild)
        } catch {
            throw LynxOtaError.invalidConfiguration("versionCode 必须是原生正整数构建号；分段 CFBundleVersion 请由宿主显式提供 versionCode")
        }
        do {
            let actualSDKVersion = try Self.bundledLynxSDKVersion()
            resolvedSDKVersion = try OtaUserContext.normalizeLynxSdkVersion(lynxSDKVersion ?? actualSDKVersion)
            guard resolvedSDKVersion == actualSDKVersion else { throw OtaSelectionError.invalidSDKVersion }
        } catch {
            throw LynxOtaError.invalidConfiguration("lynxSDKVersion 必须等于随 Lynx 依赖打包的稳定版本，且版本元数据必须可读取")
        }
        let directory = storageDirectory
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("lynx-ota-store", isDirectory: true)
        return OtaSDKConfiguration(
            apiBaseURL: apiBaseURL,
            app: app,
            lynxAppId: defaultLynxAppId,
            environment: env,
            platform: .ios,
            appVersion: resolvedVersion,
            buildNumber: resolvedBuild,
            versionCode: resolvedVersionCode,
            userId: userId,
            deviceId: deviceId,
            deviceModel: deviceModel,
            osVersion: osVersion,
            channel: channel,
            region: region,
            nativeProtocolVersion: nativeProtocolVersion,
            canvasCapabilityVersion: canvasCapabilityVersion,
            lynxSdkVersion: resolvedSDKVersion,
            otaClientToken: clientToken,
            storageDirectory: directory,
            candidateActivationEnabled: candidateActivationEnabled,
            storeVersion: storeVersion,
            allowLocalHTTPForTest: allowsLocalHTTP
        )
    }

    /**
     * CocoaPods 4.0 源码未定义 Lynx_POD_VERSION 时，LynxVersion 方法会误报 1.4.0；
     * 链接符号 LynxVersionString 又只是 build number。读取同一 Lynx Pod 自带的资源版本，
     * 不把业务配置或写死的 4.0.0 当成实际 Runtime。元数据丢失时明确失败。
     */
    private static func bundledLynxSDKVersion() throws -> String {
        let owner = Bundle(for: LynxVersion.self)
        var metadata: [LynxSDKVersionMetadata] = []
        for container in [owner, Bundle.main] {
            if let url = container.url(forResource: "LynxResources", withExtension: "bundle"),
               let resources = Bundle(url: url) {
                metadata.append(.init(identifier: resources.bundleIdentifier, version: resources.infoDictionary?["CFBundleShortVersionString"] as? String))
            }
        }
        let framework = owner.bundleURL.pathExtension == "framework"
            ? LynxSDKVersionMetadata(identifier: owner.bundleIdentifier, version: owner.infoDictionary?["CFBundleShortVersionString"] as? String)
            : nil
        return try LynxSDKVersionResolver.resolve(resources: metadata, framework: framework, normalize: OtaUserContext.normalizeLynxSdkVersion)
    }

    private static func isLoopbackHost(_ host: String?) -> Bool {
        guard let host else { return false }
        let normalized = host.lowercased()
        return normalized == "localhost" || normalized == "127.0.0.1" || normalized == "::1"
    }

    /// 保留宿主配置内部封装，同时允许同文件的 Runtime 完成一次性 SDK 构造。
    fileprivate func makeSDKConfigurationForRuntime() throws -> OtaSDKConfiguration {
        try makeSDKConfiguration()
    }
}

public enum LynxOtaError: LocalizedError {
    case invalidConfiguration(String)
    case runtimeNotInstalled
    case invalidIdentity(String)
    case unreadableBundle(String)

    public var errorDescription: String? {
        switch self {
        case let .invalidConfiguration(message): return message
        case .runtimeNotInstalled: return "当前没有安装 Router OTA runtime"
        case let .invalidIdentity(message): return message
        case let .unreadableBundle(path): return "OTA SDK 返回的 Bundle 不可读：\(path)"
        }
    }
}

/** 只包含 Runtime 初始化时固定的 OTA 作用域，不暴露 SDK 或用户身份。 */
struct LynxBundleMonitoringScope: Sendable {
    let env: String
    let hostApp: String
}

/** OTA Runtime 向页面容器交付的已校验 current，不暴露 Manifest 或 staging 路径。 */
struct PreparedOtaBundle {
    let lynxAppId: String
    let bundleName: String
    let fileURL: URL
    let releaseId: String?
    /** 页面可见的来源标签；不参与 Bundle 解析或 OTA 激活。 */
    let source: String
    /** downloaded Release 的进程内租约；容器放弃结果或销毁时必须 close。 */
    let releaseLease: OtaBundleLease?
    /** 当前页面继承的导航会话快照；同一 session 不允许混用不同 release。 */
    let navigationSnapshotID: String?
    let userIdentityEpoch: UInt64?
    let selectionKind: String?
    let releaseSequence: String?
    let resourceSnapshot: OtaInstalledRelease?
    let env: String?
    let hostApp: String?
    let expectedSha256: String?
    let bundlePath: String?

    init(
        lynxAppId: String,
        bundleName: String,
        fileURL: URL,
        releaseId: String?,
        source: String = "ota_current",
        releaseLease: OtaBundleLease? = nil,
        navigationSnapshotID: String? = nil,
        userIdentityEpoch: UInt64? = nil,
        selectionKind: String? = nil,
        releaseSequence: String? = nil,
        resourceSnapshot: OtaInstalledRelease? = nil,
        env: String? = nil,
        hostApp: String? = nil,
        expectedSha256: String? = nil,
        bundlePath: String? = nil
    ) {
        self.lynxAppId = lynxAppId
        self.bundleName = bundleName
        self.fileURL = fileURL
        self.releaseId = releaseId
        self.source = source
        self.releaseLease = releaseLease
        self.navigationSnapshotID = navigationSnapshotID
        self.userIdentityEpoch = userIdentityEpoch
        self.selectionKind = selectionKind
        self.releaseSequence = releaseSequence
        let snapshot = resourceSnapshot ?? releaseLease?.release
        let snapshotBundle = snapshot?.bundles.first(where: { $0.bundleName == bundleName || $0.bundlePath == bundleName })
        self.resourceSnapshot = snapshot
        self.env = snapshot?.context.env.rawValue ?? env
        self.hostApp = snapshot?.context.app.rawValue ?? hostApp
        self.expectedSha256 = releaseLease?.bundle.bundleSha256
            ?? snapshotBundle?.bundleSha256
            ?? expectedSha256
        self.bundlePath = releaseLease?.bundle.bundlePath ?? snapshotBundle?.bundlePath ?? bundlePath
    }
}

/** 页面容器只依赖这个最小能力；无 OTA 服务配置时由 embedded-only runtime 实现。 */
protocol LynxBundleRuntime {
    var monitoringScope: LynxBundleMonitoringScope? { get }
    func prepareResources(for prepared: PreparedOtaBundle) async throws -> OtaPreparedResources?
    func prepare(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle
    func resolveCurrent(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle?
    /** 普通页面可在 candidate trial 期间读取候选；Native Tab 继续只读 current。 */
    func resolvePage(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle?
    /** 普通页面命中 remote current 后的非阻塞 App ID 级 30 分钟后台检查；Tab 不调用。 */
    func refreshAppBundleIfNeeded(lynxAppId: String) async
    func rollback(lynxAppId: String, reason: String) async throws -> Bool
    func confirmCandidateHealthy(lynxAppId: String) async throws -> Bool
    func confirmCandidateHealthy(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool
    func rollback(lynxAppId: String, reason: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool
    func recoverFailedCandidate(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool
    func reportPageOpen(lynxAppId: String, bundleName: String) async
    func reportPageOpen(lynxAppId: String, bundleName: String, expectedIdentityEpoch: UInt64?) async
    func deleteBundles(lynxAppId: String) async throws
    func deleteAllBundles() async throws
    func storageSnapshot() async throws -> OtaStorageSnapshot?
}

/**
 * 需要按导航 session 固定 OTA release 的 runtime 扩展。
 *
 * 旧的 embedded-only/debug runtime 不需要实现；容器会自动回退到原有入口。
 */
protocol LynxNavigationSnapshotRuntime: AnyObject {
    func prepare(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String
    ) async throws -> PreparedOtaBundle
    func resolvePage(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String
    ) async throws -> PreparedOtaBundle?
    func releaseNavigationSnapshot(navigationSessionID: String) async
    func resolveRecoveredCurrent(lynxAppId: String, bundleName: String, navigationSessionID: String) async throws -> PreparedOtaBundle?
    func isNavigationSnapshotActive(_ id: String) async -> Bool
}

extension LynxBundleRuntime {
    var monitoringScope: LynxBundleMonitoringScope? { nil }
    func recoverFailedCandidate(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        try await rollback(lynxAppId: lynxAppId, reason: "candidate_failed", expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: expectedIdentityEpoch)
    }

    func prepareResources(for prepared: PreparedOtaBundle) async throws -> OtaPreparedResources? { nil }
    func storageSnapshot() async throws -> OtaStorageSnapshot? { nil }
    func confirmCandidateHealthy(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        try await confirmCandidateHealthy(lynxAppId: lynxAppId)
    }
    func rollback(lynxAppId: String, reason: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        try await rollback(lynxAppId: lynxAppId, reason: reason)
    }
    func reportPageOpen(lynxAppId: String, bundleName: String, expectedIdentityEpoch: UInt64?) async {
        await reportPageOpen(lynxAppId: lynxAppId, bundleName: bundleName)
    }
}

/**
 * 串行化同一个 Router 实例对 OTA SDK 的写操作。
 *
 * `OtaSDK` 本身是 actor，但 actor 在网络下载、文件移动等 `await` 期间可以
 * 重入。启动全量同步、页面补包和删除若同时进入，就可能在 release 目录上形成
 * 竞争：一个任务刚创建目录，另一个任务已经把目录删掉。这里用一个轻量异步锁，
 * 保证一次只有一个 SDK 操作触碰本地 release/store。
 */
private actor OtaSDKGate {
    private var locked = false
    private var waiters: [CheckedContinuation<Void, Never>] = []

    func acquire() async {
        if !locked {
            locked = true
            return
        }
        await withCheckedContinuation { continuation in
            waiters.append(continuation)
        }
    }

    func release() {
        if let next = waiters.first {
            waiters.removeFirst()
            next.resume()
        } else {
            locked = false
        }
    }
}

#if DEBUG
/** Debug/XCUITest 进程中断标记；写入 UserDefaults 只用于测试时序观测。 */
enum OtaDebugProcessFaultMarker {
    private static let key = "lynx.shell.debug.rollback.process.marker"

    static func reset() {
        UserDefaults.standard.removeObject(forKey: key)
    }

    static func markAfterRollbackCommit() {
        UserDefaults.standard.set("after_rollback_commit", forKey: key)
    }

    static func state() -> String? {
        UserDefaults.standard.string(forKey: key)
    }
}

/**
 * 只在显式 Debug 环境中暂停真实 CanonicalOtaStore 的 afterRollbackCommit 点。
 * state 已经原子写入后才设置 marker，XCUITest 可以 terminate 进程并验证冷启动读取。
 */
final class OtaDebugPauseAfterRollbackCommitFaultInjector: OtaTransactionFaultInjecting, @unchecked Sendable {
    func check(_ point: OtaTransactionFaultPoint) throws {
        guard point == .afterRollbackCommit else { return }
        OtaDebugProcessFaultMarker.markAfterRollbackCommit()
        Thread.sleep(forTimeInterval: 30)
    }
}
#endif

/**
 * Router 与内置 OTA 引擎之间的真实异步接缝。
 *
 * 启动/回前台使用 host 全量接口；页面命中 current 时立即返回并按 appId 30 分钟门控后台
 * 刷新；缺包或 SHA 损坏时忽略门控，等待定向下载、校验和原子激活。
 */
public actor LynxOtaRuntime: LynxBundleRuntime, LynxNavigationSnapshotRuntime {
    nonisolated let monitoringScope: LynxBundleMonitoringScope?
    private let sdk: OtaSDK
    private let embeddedBundleRegistry: EmbeddedBundleRegistry
    private let sdkGate = OtaSDKGate()
    private let otaEnvironment: OtaEnvironment
    private let otaApp: OtaAppID
    private let pageRefreshInterval: TimeInterval
    private let candidateActivationEnabled: Bool
    private var lastPageRefreshAt: [String: Date] = [:]
    private var lastPageRefreshEpoch: [String: UInt64] = [:]
    private var pageRefreshTasks: [String: Task<Void, Never>] = [:]
    private var pageTaskEpoch: [String: UInt64] = [:]
    private var fullSyncTask: Task<OtaHostBundleListSyncResult?, Never>?
    private var fullSyncTaskID: UUID?
    private var fullSyncEpoch: UInt64?
    private var reconciliationTask: Task<Void, Error>?
    private var reconciliationEpoch: UInt64?
    private var reconciledEpoch: UInt64?
    private var completedFullSyncEpoch: UInt64?
    private var fullSyncPending = false

    private struct NavigationSnapshotEntry {
        let id: String
        let sessionID: String
        let lynxAppId: String
        let release: OtaInstalledRelease?
        let embeddedReleaseId: String?
        let lease: OtaBundleLease?
        let identityEpoch: UInt64
        var source: String
        var closing = false
        var resourceTokens: Set<UUID> = []
    }

    /** 进程内 session -> release 引用；持久化 State 不保存短生命周期的 UI session。 */
    private var navigationSnapshots: [String: NavigationSnapshotEntry] = [:]
    private var closedNavigationSessions: Set<String> = []
    private var recoveringNavigationKeys: Set<String> = []

    public init(configuration: LynxOtaConfiguration) throws {
        let sdkConfiguration = try configuration.makeSDKConfigurationForRuntime()
        otaEnvironment = sdkConfiguration.environment
        otaApp = sdkConfiguration.app
        monitoringScope = .init(env: sdkConfiguration.environment.rawValue, hostApp: sdkConfiguration.app.rawValue)
#if DEBUG
        if ProcessInfo.processInfo.environment["LYNX_TEST_PAUSE_AFTER_ROLLBACK_COMMIT"] == "1" {
            if ProcessInfo.processInfo.environment["LYNX_TEST_RESET_PROCESS_FAULT_MARKER"] == "1" {
                OtaDebugProcessFaultMarker.reset()
            }
            sdk = OtaSDK(
                configuration: sdkConfiguration,
                transactionFaultInjector: OtaDebugPauseAfterRollbackCommitFaultInjector()
            )
        } else {
            sdk = OtaSDK(configuration: sdkConfiguration)
        }
#else
        sdk = OtaSDK(configuration: sdkConfiguration)
#endif
        embeddedBundleRegistry = EmbeddedBundleRegistry()
        pageRefreshInterval = configuration.pageRefreshInterval
        candidateActivationEnabled = configuration.candidateActivationEnabled
    }

    public nonisolated var userIdentityEpoch: UInt64 { sdk.userIdentityEpoch }

    /** 返回时内存身份已切换；文件整理和网络在后台执行。 */
    nonisolated func registerUserId(_ userId: String?) throws -> Bool {
        let changed = try sdk.registerUserId(userId)
        if changed {
            let epoch = sdk.userIdentityEpoch
            Task { await self.synchronizeRegisteredUser(epoch: epoch) }
        }
        return changed
    }

    /** install 前已注册的用户不触发额外同步，由启动路径统一执行。 */
    nonisolated func registerInitialUserId(_ userId: String?) throws {
        _ = try sdk.registerUserId(userId)
    }

    private func synchronizeRegisteredUser(epoch: UInt64) async {
        guard epoch == sdk.userIdentityEpoch else { return }
        let success: Bool
        if completedFullSyncEpoch == epoch { success = true }
        else { success = await synchronizeAllBundles(coalesce: true) }
        guard epoch == sdk.userIdentityEpoch else { return }
        await MainActor.run {
            NotificationCenter.default.post(name: .lynxOtaUserSyncCompleted, object: self, userInfo: ["epoch": epoch, "success": success])
        }
    }

    /** 注册和紧接着的主动刷新共享身份整理屏障，避免取消已经开始的新用户请求。 */
    private func reconcileIdentityIfNeeded(epoch: UInt64) async throws {
        guard epoch == sdk.userIdentityEpoch else { throw CancellationError() }
        if reconciledEpoch == epoch { return }
        let task: Task<Void, Error>
        if let existing = reconciliationTask, reconciliationEpoch == epoch {
            task = existing
        } else {
            reconciliationTask?.cancel()
            fullSyncTask?.cancel()
            fullSyncTask = nil
            fullSyncTaskID = nil
            fullSyncEpoch = nil
            fullSyncPending = false
            for old in pageRefreshTasks.values { old.cancel() }
            pageRefreshTasks.removeAll()
            pageTaskEpoch.removeAll()
            lastPageRefreshAt.removeAll()
            lastPageRefreshEpoch.removeAll()
            // Snapshot 保留 lease 到页面退出，旧代际不允许继续发起导航。
            task = Task { try await self.withSDK(expectedIdentityEpoch: epoch) { try await $0.reconcileUserContext() } }
            reconciliationTask = task
            reconciliationEpoch = epoch
        }
        do {
            try await task.value
            guard epoch == sdk.userIdentityEpoch else { throw CancellationError() }
            reconciledEpoch = epoch
            if reconciliationEpoch == epoch { reconciliationTask = nil; reconciliationEpoch = nil }
        } catch {
            if reconciliationEpoch == epoch { reconciliationTask = nil; reconciliationEpoch = nil }
            throw error
        }
    }

    /** 先登记 App Bundle baseline，再启动 host 全量同步。登记只写元数据，不复制字节。 */
    func registerEmbeddedReleases() async {
        do {
            let releases = try embeddedBundleRegistry.installedReleases(
                env: otaEnvironment,
                app: otaApp,
                platform: .ios
            )
            try await withSDK { sdk in
                for release in releases {
                    try await sdk.initializeEmbeddedRelease(release)
                }
            }
        } catch {
#if DEBUG
            NSLog("[LynxShell][OTA] 内置 baseline 登记失败：%@", error.localizedDescription)
#endif
        }
    }

    /** App 启动和每次回前台都执行；并发触发时合并为当前任务之后再补一次。 */
    func synchronizeAllBundles(coalesce: Bool = false) async -> Bool {
        let epoch = sdk.userIdentityEpoch
        do { try await reconcileIdentityIfNeeded(epoch: epoch) }
        catch { return false }
        if let existingTask = fullSyncTask, fullSyncEpoch == epoch {
            if !coalesce { fullSyncPending = true }
            let result = await existingTask.value
            return epoch == sdk.userIdentityEpoch && result != nil
        }
        var succeeded = true
        repeat {
            guard epoch == sdk.userIdentityEpoch else { return false }
            fullSyncPending = false
            let task = Task<OtaHostBundleListSyncResult?, Never> { [weak self] in
                guard let self else { return nil }
                do {
                    return try await self.withSDK(expectedIdentityEpoch: epoch) { sdk in
                        try await sdk.pruneUnreferencedBundles()
                        return try await sdk.updateToLatestBundleLists()
                    }
                } catch {
                    if let partial = error as? OtaHostBundleListSyncError {
                        await self.recordSyncedApps(partial.partialResult, epoch: epoch)
                    }
#if DEBUG
                    NSLog("[LynxShell][OTA] 全量同步失败：%@", error.localizedDescription)
#endif
                    return nil
                }
            }
            let taskID = UUID()
            fullSyncTask = task
            fullSyncTaskID = taskID
            fullSyncEpoch = epoch
            if let result = await task.value {
                guard epoch == sdk.userIdentityEpoch else { return false }
                completedFullSyncEpoch = epoch
                recordSyncedApps(result, epoch: epoch)
            } else {
                succeeded = false
            }
            if fullSyncTaskID == taskID {
                fullSyncTask = nil
                fullSyncTaskID = nil
                fullSyncEpoch = nil
            }
        } while fullSyncPending
        return succeeded
    }

    private func recordSyncedApps(_ result: OtaHostBundleListSyncResult, epoch: UInt64) {
        guard epoch == sdk.userIdentityEpoch else { return }
        let now = Date()
        for appId in result.results.keys {
            lastPageRefreshAt[appId] = now
            lastPageRefreshEpoch[appId] = epoch
        }
    }

#if DEBUG
    /** XCUITest F12 准备真实 canonical current/previous downloaded pair。 */
    func debugSeedRollbackPair(lynxAppId: String, bundleName: String) async throws {
        fullSyncPending = false
        let startupTask = fullSyncTask
        startupTask?.cancel()
        if let startupTask {
            _ = await startupTask.value
        }
        fullSyncTask = nil
        fullSyncTaskID = nil
        guard let embedded = try embeddedBundleRegistry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        try await withSDK { sdk in
            try await sdk.debugSeedRollbackPair(
                lynxAppId: lynxAppId,
                bundleName: bundleName,
                sourceURL: embedded.fileURL
            )
        }
    }
#endif

    /** 页面打开：有 current 立即交付；缺失/损坏才等待网络修复。 */
    func prepare(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle {
        try await prepare(
            lynxAppId: lynxAppId,
            bundleName: bundleName,
            navigationSessionID: nil
        )
    }

    func prepare(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String?
    ) async throws -> PreparedOtaBundle {
        let epoch = sdk.userIdentityEpoch
        try await reconcileIdentityIfNeeded(epoch: epoch)
        try validateIdentity(lynxAppId: lynxAppId, bundleName: bundleName)
        if let navigationSessionID, closedNavigationSessions.contains(navigationSessionID) { throw CancellationError() }
        if let navigationSessionID, recoveringNavigationKeys.contains(snapshotKey(sessionID: navigationSessionID, lynxAppId: lynxAppId)) { throw CancellationError() }
        if let navigationSessionID,
           let pinned = try pinnedBundle(
               lynxAppId: lynxAppId,
               bundleName: bundleName,
               navigationSessionID: navigationSessionID
           ) {
            return pinned
        }
        if let lease = try await withSDKRead(expectedIdentityEpoch: epoch, { sdk in
            try await sdk.acquireCurrentBundleLease(lynxAppId: lynxAppId, bundleName: bundleName)
        }) {
            schedulePageRefreshIfNeeded(lynxAppId: lynxAppId)
            let value = try prepared(lynxAppId: lynxAppId, bundleName: bundleName, lease: lease, identityEpoch: epoch)
            return try await pinIfNeeded(value, navigationSessionID: navigationSessionID)
        }

        // App Bundle 内置版本是无网络 baseline；启动全量同步尚未完成时可先直接交付。
        if let embedded = try embeddedBundleRegistry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) {
            let value = PreparedOtaBundle(
                lynxAppId: embedded.lynxAppId,
                bundleName: embedded.bundleName,
                fileURL: embedded.fileURL,
                releaseId: embedded.releaseId,
                source: "embedded_baseline",
                userIdentityEpoch: epoch,
                env: monitoringScope?.env,
                hostApp: monitoringScope?.hostApp,
                expectedSha256: embedded.sha256,
                bundlePath: embedded.bundlePath
            )
            return try await pinIfNeeded(value, navigationSessionID: navigationSessionID)
        }

        // 缺包/损坏不受 30 分钟门控影响，等待内置 OTA 引擎完整校验和激活。
        let repairedURL = try await withSDK(expectedIdentityEpoch: epoch) { sdk in
            try await sdk.ensureBundleReady(
                lynxAppId: lynxAppId,
                bundleName: bundleName
            )
        }
        guard epoch == sdk.userIdentityEpoch else { throw CancellationError() }
        lastPageRefreshAt[lynxAppId] = Date()
        lastPageRefreshEpoch[lynxAppId] = epoch
        let repairedLease = try await withSDKRead(expectedIdentityEpoch: epoch) { sdk in
            try await sdk.acquireCurrentBundleLease(lynxAppId: lynxAppId, bundleName: bundleName)
        }
        guard let repairedLease else {
            throw LynxOtaError.unreadableBundle(repairedURL.path)
        }
        let value = try prepared(lynxAppId: lynxAppId, bundleName: bundleName, lease: repairedLease, identityEpoch: epoch)
        return try await pinIfNeeded(value, navigationSessionID: navigationSessionID)
    }

    func prepare(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String
    ) async throws -> PreparedOtaBundle {
        try await prepare(
            lynxAppId: lynxAppId,
            bundleName: bundleName,
            navigationSessionID: Optional(navigationSessionID)
        )
    }

    /**
     * 只读取启动/前台同步后已经提交的 current；不会触发定向网络刷新或 repair。
     * Native Tab 容器只能使用这个入口，切换 Tab 不应重新检查每个 Bundle。
     */
    func resolveCurrent(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        let epoch = sdk.userIdentityEpoch
        try await reconcileIdentityIfNeeded(epoch: epoch)
        try validateIdentity(lynxAppId: lynxAppId, bundleName: bundleName)
        guard let lease = try await withSDKRead(expectedIdentityEpoch: epoch, { sdk in
            try await sdk.acquireCurrentBundleLease(lynxAppId: lynxAppId, bundleName: bundleName)
        }) else {
            guard let embedded = try embeddedBundleRegistry.resolve(
                lynxAppId: lynxAppId,
                bundleName: bundleName
            ) else {
                return nil
            }
            return PreparedOtaBundle(
                lynxAppId: embedded.lynxAppId,
                bundleName: embedded.bundleName,
                fileURL: embedded.fileURL,
                releaseId: embedded.releaseId,
                source: "embedded_baseline",
                userIdentityEpoch: epoch,
                env: monitoringScope?.env,
                hostApp: monitoringScope?.hostApp,
                expectedSha256: embedded.sha256,
                bundlePath: embedded.bundlePath
            )
        }
        return try prepared(lynxAppId: lynxAppId, bundleName: bundleName, lease: lease, identityEpoch: epoch)
    }

    func resolvePage(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        try await resolvePage(
            lynxAppId: lynxAppId,
            bundleName: bundleName,
            navigationSessionID: nil
        )
    }

    func resolvePage(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String?
    ) async throws -> PreparedOtaBundle? {
        let epoch = sdk.userIdentityEpoch
        try await reconcileIdentityIfNeeded(epoch: epoch)
        try validateIdentity(lynxAppId: lynxAppId, bundleName: bundleName)
        if let navigationSessionID, closedNavigationSessions.contains(navigationSessionID) { throw CancellationError() }
        if let navigationSessionID, recoveringNavigationKeys.contains(snapshotKey(sessionID: navigationSessionID, lynxAppId: lynxAppId)) { throw CancellationError() }
        if let navigationSessionID,
           let snapshot = navigationSnapshots[snapshotKey(
               sessionID: navigationSessionID,
               lynxAppId: lynxAppId
           )] {
            guard let pinned = try pinnedBundle(
                from: snapshot,
                bundleName: bundleName
            ) else {
                throw LynxOtaError.unreadableBundle(
                    "snapshot/\(snapshot.id)/\(bundleName)"
                )
            }
            return pinned
        }
        let value: PreparedOtaBundle?
        if candidateActivationEnabled,
           try await withSDKRead(expectedIdentityEpoch: epoch, { sdk in await sdk.candidate(lynxAppId: lynxAppId) }) != nil,
           let candidateLease = try await withSDK(expectedIdentityEpoch: epoch, { sdk -> OtaBundleLease? in
               guard var candidate = await sdk.candidate(lynxAppId: lynxAppId) else {
                   return nil
               }
               // 先验证目标包可用，缺包不能把尚未展示的候选提前变成 trial。
               guard let lease = try await sdk.acquireCandidateBundleLease(lynxAppId: lynxAppId, bundleName: bundleName) else { return nil }
               if candidate.status == .pending {
                   do {
                       candidate = try await sdk.beginCandidateTrial(lynxAppId: lynxAppId)
                   } catch {
                       await lease.close()
                       throw error
                   }
               }
               guard lease.release.context.releaseId == candidate.release.context.releaseId else {
                   await lease.close()
                   throw OtaSelectionError.staleCandidate
               }
               return lease
           }) {
            value = try prepared(
                lynxAppId: lynxAppId,
                bundleName: bundleName,
                lease: candidateLease,
                releaseId: candidateLease.release.context.releaseId,
                source: "candidate_trial",
                identityEpoch: epoch
            )
        } else {
            value = try await resolveCurrent(lynxAppId: lynxAppId, bundleName: bundleName)
        }
        guard let value else { return nil }
        guard value.userIdentityEpoch == epoch, epoch == sdk.userIdentityEpoch else {
            if let lease = value.releaseLease { await lease.close() }
            throw CancellationError()
        }
        return try await pinIfNeeded(value, navigationSessionID: navigationSessionID)
    }

    func resolvePage(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String
    ) async throws -> PreparedOtaBundle? {
        try await resolvePage(
            lynxAppId: lynxAppId,
            bundleName: bundleName,
            navigationSessionID: Optional(navigationSessionID)
        )
    }

    func releaseNavigationSnapshot(navigationSessionID: String) async {
        closedNavigationSessions.insert(navigationSessionID)
        recoveringNavigationKeys = recoveringNavigationKeys.filter { !$0.hasPrefix("\(navigationSessionID)::") }
        let keys = navigationSnapshots.keys.filter { $0.hasPrefix("\(navigationSessionID)::") }
        var leasesToClose: [OtaBundleLease] = []
        for key in keys {
            guard var entry = navigationSnapshots[key] else { continue }
            entry.closing = true
            if entry.resourceTokens.isEmpty {
                navigationSnapshots.removeValue(forKey: key)
                if let lease = entry.lease { leasesToClose.append(lease) }
            } else {
                navigationSnapshots[key] = entry
            }
        }
        for lease in leasesToClose { await lease.close() }
    }

    func resolveRecoveredCurrent(lynxAppId: String, bundleName: String, navigationSessionID: String) async throws -> PreparedOtaBundle? {
        let key = snapshotKey(sessionID: navigationSessionID, lynxAppId: lynxAppId)
        recoveringNavigationKeys.insert(key)
        defer { recoveringNavigationKeys.remove(key) }
        guard let value = try await resolveCurrent(lynxAppId: lynxAppId, bundleName: bundleName) else { return nil }
        return try await pinIfNeeded(value, navigationSessionID: navigationSessionID)
    }

    func isNavigationSnapshotActive(_ id: String) -> Bool {
        navigationSnapshots.values.contains { $0.id == id && !$0.closing && $0.identityEpoch == sdk.userIdentityEpoch }
    }

    /** 失效快照停止接纳新页；仍在使用的资源保留到最后一个句柄归还。 */
    private func retireFailedSnapshots(lynxAppId: String, releaseId: String?, epoch: UInt64, candidateOnly: Bool = true) async {
        var leases: [OtaBundleLease] = []
        for key in Array(navigationSnapshots.keys) {
            guard var entry = navigationSnapshots[key], !entry.closing,
                  !candidateOnly || entry.source == "candidate_trial",
                  entry.lynxAppId == lynxAppId, entry.identityEpoch == epoch,
                  releaseId == nil || entry.release?.context.releaseId == releaseId else { continue }
            entry.closing = true
            navigationSnapshots.removeValue(forKey: key)
            recoveringNavigationKeys.insert(key)
            if entry.resourceTokens.isEmpty {
                if let lease = entry.lease { leases.append(lease) }
            } else {
                navigationSnapshots[key + "::retired::" + entry.id] = entry
            }
        }
        for lease in leases { await lease.close() }
    }

    /** cache-first 普通页面使用的后台刷新入口；schedulePageRefreshIfNeeded 自带 AppId 门控。 */
    func refreshAppBundleIfNeeded(lynxAppId: String) async {
#if DEBUG
        // F12 只验证 rollback commit 的进程边界；禁止旁路的 30 分钟刷新抢占同一 SDK gate。
        if ProcessInfo.processInfo.environment["LYNX_TEST_PAUSE_AFTER_ROLLBACK_COMMIT"] == "1" {
            return
        }
#endif
        schedulePageRefreshIfNeeded(lynxAppId: lynxAppId)
    }

    func recoverFailedCandidate(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        let epoch = expectedIdentityEpoch ?? sdk.userIdentityEpoch
        guard epoch == sdk.userIdentityEpoch else { throw CancellationError() }
        try validateAppId(lynxAppId)
        let recovered = try await withSDK(expectedIdentityEpoch: epoch) { sdk in
            if let candidate = await sdk.candidate(lynxAppId: lynxAppId),
               expectedReleaseId == nil || candidate.release.context.releaseId == expectedReleaseId {
                do {
                    try await sdk.discardCandidate(lynxAppId: lynxAppId,
                        expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: epoch)
                } catch OtaSelectionError.staleCandidate {
                    // 其他页面已丢弃/确认；不触碰后来候选或已提交 current。
                }
            }
            return await sdk.current(lynxAppId: lynxAppId) != nil
        }
        await retireFailedSnapshots(lynxAppId: lynxAppId, releaseId: expectedReleaseId, epoch: epoch)
        return recovered
    }

    /** 首屏失败最多由容器调用一次；恢复 previous/embedded 后重新走 prepare。 */
    func rollback(lynxAppId: String, reason: String) async throws -> Bool {
        try await rollback(lynxAppId: lynxAppId, reason: reason, expectedReleaseId: nil, expectedIdentityEpoch: sdk.userIdentityEpoch)
    }

    func rollback(lynxAppId: String, reason: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        let epoch = expectedIdentityEpoch ?? sdk.userIdentityEpoch
        guard epoch == sdk.userIdentityEpoch else { return false }
        try validateAppId(lynxAppId)
        if candidateActivationEnabled,
           let candidate = try await withSDK(expectedIdentityEpoch: epoch, { sdk in await sdk.candidate(lynxAppId: lynxAppId) }),
           expectedReleaseId == nil || candidate.release.context.releaseId == expectedReleaseId {
            try await withSDK(expectedIdentityEpoch: epoch) { sdk in
                try await sdk.discardCandidate(lynxAppId: lynxAppId, expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: epoch)
            }
            lastPageRefreshAt.removeValue(forKey: lynxAppId)
            await retireFailedSnapshots(lynxAppId: lynxAppId, releaseId: expectedReleaseId, epoch: epoch)
            return true
        }
        let restoredRemote = try await withSDK(expectedIdentityEpoch: epoch) { sdk in
            if let expectedReleaseId, let current = await sdk.getCurrentRelease(lynxAppId: lynxAppId), current.context.releaseId != expectedReleaseId { throw CancellationError() }
            return try await sdk.rollback(lynxAppId: lynxAppId, reason: reason)
        }
        if restoredRemote != nil {
            await retireFailedSnapshots(lynxAppId: lynxAppId, releaseId: expectedReleaseId, epoch: epoch, candidateOnly: false)
            return true
        }
        guard embeddedBundleRegistry.containsApp(lynxAppId: lynxAppId) else { return false }

        // 没有 previous remote release 时丢弃坏的 downloaded current；下一次 prepare
        // 会直接从 App Bundle 读取 baseline，不需要把 baseline 复制到沙盒磁盘。
        do {
            try await withSDK(expectedIdentityEpoch: epoch) { sdk in
                try await sdk.deleteDownloadedBundles(lynxAppId: lynxAppId)
            }
            lastPageRefreshAt.removeValue(forKey: lynxAppId)
            await retireFailedSnapshots(lynxAppId: lynxAppId, releaseId: expectedReleaseId, epoch: epoch, candidateOnly: false)
            return true
        } catch {
            return false
        }
    }

    func confirmCandidateHealthy(lynxAppId: String) async throws -> Bool {
        try await confirmCandidateHealthy(lynxAppId: lynxAppId, expectedReleaseId: nil, expectedIdentityEpoch: sdk.userIdentityEpoch)
    }

    func confirmCandidateHealthy(lynxAppId: String, expectedReleaseId: String?, expectedIdentityEpoch: UInt64?) async throws -> Bool {
        let epoch = expectedIdentityEpoch ?? sdk.userIdentityEpoch
        guard epoch == sdk.userIdentityEpoch else { return false }
        try validateAppId(lynxAppId)
        guard candidateActivationEnabled else { return false }
        let confirmed = try await withSDK(expectedIdentityEpoch: epoch) { sdk in
            try Task.checkCancellation()
            if let expectedReleaseId, await sdk.candidate(lynxAppId: lynxAppId) == nil,
               let current = await sdk.current(lynxAppId: lynxAppId), current.context.releaseId == expectedReleaseId {
                return current
            }
            return try await sdk.confirmCandidateHealthy(lynxAppId: lynxAppId, expectedReleaseId: expectedReleaseId, expectedIdentityEpoch: epoch)
        }
        guard epoch == sdk.userIdentityEpoch else { return false }
        for key in Array(navigationSnapshots.keys) {
            guard var snapshot = navigationSnapshots[key], !snapshot.closing, snapshot.lynxAppId == lynxAppId,
                  snapshot.identityEpoch == epoch, snapshot.release?.context.releaseId == confirmed.context.releaseId else { continue }
            snapshot.source = "ota_snapshot"
            navigationSnapshots[key] = snapshot
        }
        lastPageRefreshAt[lynxAppId] = Date()
        lastPageRefreshEpoch[lynxAppId] = epoch
        return true
    }

    func reportPageOpen(lynxAppId: String, bundleName: String) async {
        await reportPageOpen(lynxAppId: lynxAppId, bundleName: bundleName, expectedIdentityEpoch: sdk.userIdentityEpoch)
    }

    func reportPageOpen(lynxAppId: String, bundleName: String, expectedIdentityEpoch: UInt64?) async {
        guard expectedIdentityEpoch == nil || expectedIdentityEpoch == sdk.userIdentityEpoch else { return }
        try? await withSDK(expectedIdentityEpoch: expectedIdentityEpoch) { sdk in
            await sdk.reportPageOpen(
                pageId: nil,
                lynxAppId: lynxAppId,
                bundleName: bundleName,
                bundlePath: bundleName
            )
        }
    }

    public func deleteBundles(lynxAppId: String) async throws {
        try validateAppId(lynxAppId)
        // host 全量任务也可能正在写这个 appId；删除优先，先取消再清磁盘，避免被回填。
        fullSyncPending = false
        fullSyncTask?.cancel()
        fullSyncTask = nil
        fullSyncTaskID = nil
        pageRefreshTasks.removeValue(forKey: lynxAppId)?.cancel()
        try await withSDK { sdk in
            try await sdk.deleteDownloadedBundles(lynxAppId: lynxAppId)
        }
        lastPageRefreshAt.removeValue(forKey: lynxAppId)
    }

    public func deleteAllBundles() async throws {
        fullSyncPending = false
        fullSyncTask?.cancel()
        fullSyncTask = nil
        fullSyncTaskID = nil
        for task in pageRefreshTasks.values { task.cancel() }
        pageRefreshTasks.removeAll()
        try await withSDK { sdk in
            try await sdk.deleteAllDownloadedBundles()
        }
        lastPageRefreshAt.removeAll()
    }

    public func storageSnapshot() async throws -> OtaStorageSnapshot? {
        try await withSDK { sdk in
            try await sdk.storageSnapshot()
        }
    }

    func prepareResources(for prepared: PreparedOtaBundle) async throws -> OtaPreparedResources? {
        guard let release = prepared.resourceSnapshot,
              let owner = release.bundles.first(where: { $0.bundleName == prepared.bundleName || $0.bundlePath == prepared.bundleName }) else { return nil }
        if let epoch = prepared.userIdentityEpoch, epoch != sdk.userIdentityEpoch { throw CancellationError() }
        let retained = try retainNavigationResource(for: prepared)
        do {
            let result = try await sdk.prepareResources(release: release, ownerBundlePath: owner.bundlePath)
            if let epoch = prepared.userIdentityEpoch, epoch != sdk.userIdentityEpoch {
                result?.close()
                throw CancellationError()
            }
            if let retained {
                guard let entry = navigationSnapshots[retained.key],
                      entry.id == retained.id, !entry.closing else {
                    result?.close()
                    throw CancellationError()
                }
                if let result {
                    result.onDrained { [self] in
                        await releaseNavigationResource(retained)
                    }
                } else {
                    await releaseNavigationResource(retained)
                }
            }
            return result
        } catch {
            if let retained { await releaseNavigationResource(retained) }
            throw error
        }
    }

    private func retainNavigationResource(for prepared: PreparedOtaBundle) throws -> (key: String, id: String, token: UUID)? {
        guard let id = prepared.navigationSnapshotID else { return nil }
        guard let key = navigationSnapshots.first(where: { $0.value.id == id && $0.value.lynxAppId == prepared.lynxAppId })?.key,
              var entry = navigationSnapshots[key], !entry.closing else { throw CancellationError() }
        let token = UUID()
        entry.resourceTokens.insert(token)
        navigationSnapshots[key] = entry
        return (key, id, token)
    }

    private func releaseNavigationResource(_ retained: (key: String, id: String, token: UUID)) async {
        let key = navigationSnapshots[retained.key]?.id == retained.id ? retained.key
            : navigationSnapshots.first(where: { $0.value.id == retained.id })?.key
        guard let key, var entry = navigationSnapshots[key],
              entry.resourceTokens.remove(retained.token) != nil else { return }
        if entry.closing && entry.resourceTokens.isEmpty {
            navigationSnapshots.removeValue(forKey: key)
            await entry.lease?.close()
        } else {
            navigationSnapshots[key] = entry
        }
    }

    private func schedulePageRefreshIfNeeded(lynxAppId: String) {
        let epoch = sdk.userIdentityEpoch
        guard fullSyncTask == nil, pageRefreshTasks[lynxAppId] == nil else { return }
        if let last = lastPageRefreshAt[lynxAppId],
           lastPageRefreshEpoch[lynxAppId] == epoch,
           pageRefreshInterval > 0,
           Date().timeIntervalSince(last) < pageRefreshInterval {
            return
        }
        pageTaskEpoch[lynxAppId] = epoch
        pageRefreshTasks[lynxAppId] = Task { [weak self] in
            guard let self else { return }
            await self.refreshPageApp(lynxAppId, epoch: epoch)
        }
    }

    private func refreshPageApp(_ lynxAppId: String, epoch: UInt64) async {
        defer {
            if pageTaskEpoch[lynxAppId] == epoch {
                pageRefreshTasks.removeValue(forKey: lynxAppId)
                pageTaskEpoch.removeValue(forKey: lynxAppId)
            }
        }
        guard epoch == sdk.userIdentityEpoch else { return }
        guard fullSyncTask == nil else { return }
        if (try? await withSDK(expectedIdentityEpoch: epoch, { sdk in
            try await sdk.updateToLatestBundleList(lynxAppId: lynxAppId)
        })) != nil, epoch == sdk.userIdentityEpoch {
            lastPageRefreshAt[lynxAppId] = Date()
            lastPageRefreshEpoch[lynxAppId] = epoch
        }
    }

    private func prepared(
        lynxAppId: String,
        bundleName: String,
        lease: OtaBundleLease,
        releaseId: String? = nil,
        source: String = "ota_current",
        identityEpoch: UInt64
    ) throws -> PreparedOtaBundle {
        guard identityEpoch == sdk.userIdentityEpoch else {
            Task { await lease.close() }
            throw CancellationError()
        }
        let url = lease.fileURL
        guard url.isFileURL,
              FileManager.default.fileExists(atPath: url.path),
              FileManager.default.isReadableFile(atPath: url.path) else {
            Task { await lease.close() }
            throw LynxOtaError.unreadableBundle(url.path)
        }
        let resolvedSource = source == "ota_current" &&
            embeddedBundleRegistry.isEmbeddedRelease(
                lynxAppId: lynxAppId,
                releaseId: lease.release.context.releaseId
            )
            ? "embedded_baseline"
            : source
        return PreparedOtaBundle(
            lynxAppId: lynxAppId,
            bundleName: bundleName,
            fileURL: url,
            releaseId: releaseId ?? lease.release.context.releaseId,
            source: resolvedSource,
            releaseLease: lease,
            userIdentityEpoch: identityEpoch,
            selectionKind: lease.release.selection?.kind.rawValue,
            releaseSequence: lease.release.selection?.releaseSequence
        )
    }

    private func snapshotKey(sessionID: String, lynxAppId: String) -> String {
        "\(sessionID)::\(lynxAppId)"
    }

    private func pinIfNeeded(
        _ value: PreparedOtaBundle,
        navigationSessionID: String?
    ) async throws -> PreparedOtaBundle {
        guard value.userIdentityEpoch == sdk.userIdentityEpoch else {
            if let lease = value.releaseLease { await lease.close() }
            throw CancellationError()
        }
        guard let navigationSessionID, !navigationSessionID.isEmpty else { return value }
        guard !closedNavigationSessions.contains(navigationSessionID) else {
            if let lease = value.releaseLease { await lease.close() }
            throw CancellationError()
        }
        let key = snapshotKey(sessionID: navigationSessionID, lynxAppId: value.lynxAppId)
        if let existing = navigationSnapshots[key] {
            if let lease = value.releaseLease {
                await lease.close()
            }
            guard !closedNavigationSessions.contains(navigationSessionID),
                  let current = navigationSnapshots[key], current.id == existing.id,
                  let pinned = try pinnedBundle(from: current, bundleName: value.bundleName) else {
                throw LynxOtaError.unreadableBundle("snapshot/\(existing.id)/\(value.bundleName)")
            }
            return pinned
        }
        let entry = NavigationSnapshotEntry(
            id: UUID().uuidString,
            sessionID: navigationSessionID,
            lynxAppId: value.lynxAppId,
            release: value.releaseLease?.release,
            embeddedReleaseId: value.releaseLease == nil ? value.releaseId : nil,
            lease: value.releaseLease,
            identityEpoch: value.userIdentityEpoch ?? sdk.userIdentityEpoch,
            source: value.source
        )
        navigationSnapshots[key] = entry
        guard let pinned = try pinnedBundle(from: entry, bundleName: value.bundleName) else {
            navigationSnapshots.removeValue(forKey: key)
            if let lease = value.releaseLease { await lease.close() }
            throw LynxOtaError.unreadableBundle("snapshot/\(entry.id)/\(value.bundleName)")
        }
        return pinned
    }

    private func pinnedBundle(
        lynxAppId: String,
        bundleName: String,
        navigationSessionID: String
    ) throws -> PreparedOtaBundle? {
        guard !closedNavigationSessions.contains(navigationSessionID) else { throw CancellationError() }
        guard let snapshot = navigationSnapshots[snapshotKey(
            sessionID: navigationSessionID,
            lynxAppId: lynxAppId
        )] else {
            return nil
        }
        return try pinnedBundle(from: snapshot, bundleName: bundleName)
    }

    private func pinnedBundle(
        from snapshot: NavigationSnapshotEntry,
        bundleName: String
    ) throws -> PreparedOtaBundle? {
        guard !snapshot.closing else { throw CancellationError() }
        guard snapshot.identityEpoch == sdk.userIdentityEpoch else { throw CancellationError() }
        if let release = snapshot.release,
           let bundle = release.bundles.first(where: {
               $0.bundleName == bundleName || $0.bundlePath == bundleName
           }) {
            let fileURL = URL(fileURLWithPath: bundle.localFilePath)
            guard FileManager.default.fileExists(atPath: fileURL.path),
                  FileManager.default.isReadableFile(atPath: fileURL.path) else {
                return nil
            }
            return PreparedOtaBundle(
                lynxAppId: snapshot.lynxAppId,
                bundleName: bundleName,
                fileURL: fileURL,
                releaseId: release.context.releaseId,
                source: snapshot.source == "candidate_trial" ? "candidate_trial" : "ota_snapshot",
                navigationSnapshotID: snapshot.id,
                userIdentityEpoch: snapshot.identityEpoch,
                selectionKind: release.selection?.kind.rawValue,
                releaseSequence: release.selection?.releaseSequence,
                resourceSnapshot: release
            )
        }
        if let embeddedReleaseId = snapshot.embeddedReleaseId,
           let embedded = try embeddedBundleRegistry.resolve(
               lynxAppId: snapshot.lynxAppId,
               bundleName: bundleName
           ),
           embedded.releaseId == embeddedReleaseId {
            return PreparedOtaBundle(
                lynxAppId: embedded.lynxAppId,
                bundleName: embedded.bundleName,
                fileURL: embedded.fileURL,
                releaseId: embedded.releaseId,
                source: "embedded_baseline",
                navigationSnapshotID: snapshot.id,
                userIdentityEpoch: snapshot.identityEpoch,
                env: monitoringScope?.env,
                hostApp: monitoringScope?.hostApp,
                expectedSha256: embedded.sha256,
                bundlePath: embedded.bundlePath
            )
        }
        return nil
    }

    /** 写操作串行化；不让网络事务持有的锁阻塞本地 current/lease 读取。 */
    private func withSDK<T: Sendable>(
        expectedIdentityEpoch: UInt64? = nil,
        _ operation: @escaping @Sendable (OtaSDK) async throws -> T
    ) async throws -> T {
        let epoch = expectedIdentityEpoch ?? sdk.userIdentityEpoch
        await sdkGate.acquire()
        do {
            let value = try await withSDKRead(expectedIdentityEpoch: epoch, operation)
            await sdkGate.release()
            return value
        } catch {
            await sdkGate.release()
            throw error
        }
    }

    /** Store actor 原子读取 State 并登记 lease；背景下载期间也可立即安全读取本地版本。 */
    private func withSDKRead<T: Sendable>(
        expectedIdentityEpoch: UInt64,
        _ operation: @escaping @Sendable (OtaSDK) async throws -> T
    ) async throws -> T {
        try Task.checkCancellation()
        guard expectedIdentityEpoch == sdk.userIdentityEpoch else { throw CancellationError() }
        let sdk = self.sdk
        let value = try await sdk.withUserIdentity(expectedIdentityEpoch: expectedIdentityEpoch) { try await operation(sdk) }
        guard expectedIdentityEpoch == sdk.userIdentityEpoch else {
            if let lease = value as? OtaBundleLease { await lease.close() }
            throw CancellationError()
        }
        return value
    }

    private func validateIdentity(lynxAppId: String, bundleName: String) throws {
        try validateAppId(lynxAppId)
        let trimmed = bundleName.trimmingCharacters(in: .whitespacesAndNewlines)
        let segments = trimmed.split(separator: "/", omittingEmptySubsequences: false)
        guard trimmed.lowercased().hasSuffix(".lynx.bundle"),
              !(trimmed as NSString).isAbsolutePath,
              !trimmed.contains("\\"),
              !trimmed.contains("\0"),
              !segments.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }) else {
            throw LynxOtaError.invalidIdentity("bundleName 必须是安全的相对 .lynx.bundle 路径")
        }
    }

    private func validateAppId(_ value: String) throws {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.range(of: "^[0-9]{8}$", options: .regularExpression) != nil else {
            throw LynxOtaError.invalidIdentity("lynxAppId 必须是 8 位数字")
        }
    }
}

/** 没有 API 地址或 clientToken 时仍可消费 App Bundle 内置版本，不会发起网络请求。 */
actor LynxEmbeddedOnlyRuntime: LynxBundleRuntime {
    private let registry: EmbeddedBundleRegistry

    init(registry: EmbeddedBundleRegistry = EmbeddedBundleRegistry()) {
        self.registry = registry
    }

    func prepare(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle {
        guard let embedded = try registry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        return PreparedOtaBundle(
            lynxAppId: embedded.lynxAppId,
            bundleName: embedded.bundleName,
            fileURL: embedded.fileURL,
            releaseId: embedded.releaseId,
            source: "embedded_baseline",
            expectedSha256: embedded.sha256,
            bundlePath: embedded.bundlePath
        )
    }

    func resolveCurrent(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        guard let embedded = try registry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) else {
            return nil
        }
        return PreparedOtaBundle(
            lynxAppId: embedded.lynxAppId,
            bundleName: embedded.bundleName,
            fileURL: embedded.fileURL,
            releaseId: embedded.releaseId,
            source: "embedded_baseline",
            expectedSha256: embedded.sha256,
            bundlePath: embedded.bundlePath
        )
    }

    func resolvePage(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        try await resolveCurrent(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func refreshAppBundleIfNeeded(lynxAppId: String) async {}

    func rollback(lynxAppId: String, reason: String) async throws -> Bool { false }

    func confirmCandidateHealthy(lynxAppId: String) async throws -> Bool { false }

    func reportPageOpen(lynxAppId: String, bundleName: String) async {}

    func deleteBundles(lynxAppId: String) async throws {}

    func deleteAllBundles() async throws {}

    func storageSnapshot() async throws -> OtaStorageSnapshot? { nil }
}

#if DEBUG
/**
 * 只供 LynxShellUITests 使用的真实容器故障 runtime。
 *
 * 它仍然读取 App Bundle 内的真实 Manifest/Bundle 字节，只替换 OTA current/previous
 * 的可控指针和 rollback 结果；Release 构建不会编译这段代码，也不会改变生产 runtime。
 */
actor LynxDebugFaultRuntime: LynxBundleRuntime {
    enum Scenario: String {
        case firstScreenPrevious = "first_screen_previous"
        case firstScreenEmbedded = "first_screen_embedded"
    }

    private let registry: EmbeddedBundleRegistry
    private let scenario: Scenario
    private var currentRelease: String? = "fault-v2"

    init(
        scenario: Scenario,
        registry: EmbeddedBundleRegistry = EmbeddedBundleRegistry()
    ) {
        self.scenario = scenario
        self.registry = registry
    }

    func prepare(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle {
        try await resolvePage(lynxAppId: lynxAppId, bundleName: bundleName)
            ?? embedded(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func resolveCurrent(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        if let currentRelease {
            return try bundle(
                lynxAppId: lynxAppId,
                bundleName: bundleName,
                releaseId: currentRelease,
                source: "ota_current"
            )
        }
        return try? embedded(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func resolvePage(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        try await resolveCurrent(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func refreshAppBundleIfNeeded(lynxAppId: String) async {}

    func rollback(lynxAppId: String, reason: String) async throws -> Bool {
        switch scenario {
        case .firstScreenPrevious:
            currentRelease = "fault-v1"
        case .firstScreenEmbedded:
            currentRelease = nil
        }
        return true
    }

    func confirmCandidateHealthy(lynxAppId: String) async throws -> Bool { false }

    func reportPageOpen(lynxAppId: String, bundleName: String) async {}

    func deleteBundles(lynxAppId: String) async throws {
        currentRelease = nil
    }

    func deleteAllBundles() async throws {
        currentRelease = nil
    }

    private func bundle(
        lynxAppId: String,
        bundleName: String,
        releaseId: String,
        source: String
    ) throws -> PreparedOtaBundle {
        guard let descriptor = try registry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        return PreparedOtaBundle(
            lynxAppId: descriptor.lynxAppId,
            bundleName: descriptor.bundleName,
            fileURL: descriptor.fileURL,
            releaseId: releaseId,
            source: source,
            expectedSha256: descriptor.sha256,
            bundlePath: descriptor.bundlePath
        )
    }

    private func embedded(lynxAppId: String, bundleName: String) throws -> PreparedOtaBundle {
        guard let descriptor = try registry.resolve(
            lynxAppId: lynxAppId,
            bundleName: bundleName
        ) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        return PreparedOtaBundle(
            lynxAppId: descriptor.lynxAppId,
            bundleName: descriptor.bundleName,
            fileURL: descriptor.fileURL,
            releaseId: descriptor.releaseId,
            source: "embedded_baseline",
            expectedSha256: descriptor.sha256,
            bundlePath: descriptor.bundlePath
        )
    }
}

/**
 * 外网不可用时的 Debug OTA 语义模拟器：使用真实 embedded Bundle 字节，但模拟
 * latest-list/下载成功后的 current，并让主动刷新继续走同一 Router/Tab 协议。
 */
actor LynxDebugMockOtaRuntime: LynxBundleRuntime {
    private let registry: EmbeddedBundleRegistry
    private var releaseId = "mock-ota-r20260825"

    init(registry: EmbeddedBundleRegistry = EmbeddedBundleRegistry()) {
        self.registry = registry
    }

    func synchronizeAllBundles() async -> Bool {
        OtaDebugHTTPMetrics.recordRequest()
        return true
    }

    func prepare(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle {
        try await resolvePage(lynxAppId: lynxAppId, bundleName: bundleName)
            ?? embedded(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func resolveCurrent(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        try bundle(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func resolvePage(lynxAppId: String, bundleName: String) async throws -> PreparedOtaBundle? {
        try await resolveCurrent(lynxAppId: lynxAppId, bundleName: bundleName)
    }

    func refreshAppBundleIfNeeded(lynxAppId: String) async {}

    func rollback(lynxAppId: String, reason: String) async throws -> Bool {
        releaseId = "mock-embedded-baseline"
        return true
    }

    func confirmCandidateHealthy(lynxAppId: String) async throws -> Bool { false }
    func reportPageOpen(lynxAppId: String, bundleName: String) async {}
    func deleteBundles(lynxAppId: String) async throws {}
    func deleteAllBundles() async throws {}

    private func bundle(lynxAppId: String, bundleName: String) throws -> PreparedOtaBundle {
        guard let descriptor = try registry.resolve(lynxAppId: lynxAppId, bundleName: bundleName) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        return PreparedOtaBundle(
            lynxAppId: descriptor.lynxAppId,
            bundleName: descriptor.bundleName,
            fileURL: descriptor.fileURL,
            releaseId: releaseId,
            source: "ota_current",
            expectedSha256: descriptor.sha256,
            bundlePath: descriptor.bundlePath
        )
    }

    private func embedded(lynxAppId: String, bundleName: String) throws -> PreparedOtaBundle {
        guard let descriptor = try registry.resolve(lynxAppId: lynxAppId, bundleName: bundleName) else {
            throw LynxOtaError.unreadableBundle("embedded/\(lynxAppId)/\(bundleName)")
        }
        return PreparedOtaBundle(
            lynxAppId: descriptor.lynxAppId,
            bundleName: descriptor.bundleName,
            fileURL: descriptor.fileURL,
            releaseId: descriptor.releaseId,
            source: "embedded_baseline",
            expectedSha256: descriptor.sha256,
            bundlePath: descriptor.bundlePath
        )
    }
}
#endif
