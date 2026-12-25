/**
 * Stateful fake implementation of `NativeModules.LynxShellModule`.
 *
 * Matches the real native wire protocol consumed by `@aloka-lynx/bridge`:
 * - Native status code `0` means success (`normalizeShellResult` maps `0 -> 1`).
 * - `getAppInfo(cb)` passes `AppInfo` directly (unwrapped).
 * - `setLocale` updates `__globalProps` and emits `lynxShellLocaleChanged`.
 * - `setTheme` updates `__globalProps.theme` and emits `lynxShellThemeChanged`.
 * - `setLayout` updates `__globalProps` + `__lynxShellLayout` and emits `lynxShellLayoutChanged`.
 */

export type SupportedLocale = 'zh-CN' | 'en-US'
export type LocaleSelection = SupportedLocale | 'system' | null
export type ThemeScheme = 'Light' | 'Dark' | 'Auto'

export interface FakeNativeResult<T = unknown> {
  code: number
  message?: string
  msg?: string
  data?: T
}

export interface FakeSafeAreaInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface FakeLayoutUpdate {
  screenWidth?: number
  screenHeight?: number
  viewportWidth?: number
  viewportHeight?: number
  orientation?: string
  windowMode?: string
  safeAreaInsets?: Partial<FakeSafeAreaInsets>
  fold?: Record<string, unknown>
}

export interface FakeAppInfo {
  platform: 'ios' | 'android' | 'harmony' | string
  appVersion: string
  buildNumber: string
  systemVersion: string
  nativeSdkVersion: string
  sdkVersion: string
}

export interface FakeLocaleState {
  schemaVersion: number
  revision: number
  systemLocale: string
  appLocale?: SupportedLocale | null
  appLocaleOverride?: SupportedLocale | null
  locale: SupportedLocale
  effectiveLocale: SupportedLocale
  language: 'zh' | 'en'
  source: string
  status: string
  direction: 'ltr'
}

export interface FakeRouteEntry {
  entryID: string
  routeKey: string
  url: string
  options: Record<string, unknown>
  backGestureEnabled: boolean
  openedAt: number
}

export interface FakeRouteHistoryEntry {
  action:
    | 'open'
    | 'redirect'
    | 'back'
    | 'popTo'
    | 'close'
    | 'closeAll'
    | 'reLaunch'
    | 'closeWithResult'
  url?: string
  routeKey?: string
  delta?: number
  options?: Record<string, unknown>
  timestamp: number
}

export interface FakeRouteDoneEvent {
  transactionID?: string
  direction?: 'push' | 'pop'
  status: 'completed' | 'cancelled' | 'degraded' | 'failed' | 'unknown'
  routeKey?: string
  reason?: string
}

export interface FakeTransitionState {
  transactionID: string
  status:
    | 'idle'
    | 'accepted'
    | 'waitingTarget'
    | 'running'
    | 'settling'
    | 'completed'
    | 'cancelled'
    | 'degraded'
    | 'failed'
  requestedTransition: string
  effectiveTransition: string
  direction: 'push' | 'pop'
  progress: number
  reason?: string
  routeKey?: string
  updatedAt: number
}

export interface RecordedBusinessEvent {
  eventId: string
  group: string
  name: string
  attributes: Record<string, unknown>
  timestamp: number
}

export interface RecordedShellEvent {
  eventName: string
  payload: Record<string, unknown>
  timestamp: number
}

export interface RecordedPageMessage {
  targetPageId: string
  eventName: string
  payload: Record<string, unknown>
  timestamp: number
}

export interface FakeShellHostAdapter {
  readonly globalProps: Record<string, unknown>
  emitGlobalEvent(name: string, payload?: unknown): void
  updateGlobalProps(partial: Record<string, unknown>): Record<string, unknown>
}

export interface FakeLynxShellOptions {
  platform?: 'ios' | 'android' | 'harmony'
  appVersion?: string
  buildNumber?: string
  systemVersion?: string
  nativeSdkVersion?: string
  initialRoute?: string
  initialRouteKey?: string
  locale?: SupportedLocale
  systemLocale?: SupportedLocale
  theme?: ThemeScheme
  storage?: Record<string, string>
  otaReleaseId?: string
}

export interface FakeLynxShellModule {
  open(url: string, optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  redirect(url: string, optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  back(delta: number, optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  popTo(routeKey: string, callback?: (result: FakeNativeResult) => void): void
  popToWithOptions(
    routeKey: string,
    optionsJSON: string,
    callback?: (result: FakeNativeResult) => void,
  ): void
  close(callback?: (result: FakeNativeResult) => void): void
  closeAll(callback?: (result: FakeNativeResult) => void): void
  closeAllWithOptions(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  reLaunch(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  getNavigationState(callback: (result: FakeNativeResult) => void): void
  setBackGestureEnabled(
    enabled: boolean,
    callback?: (result: FakeNativeResult<{ backGestureEnabled: boolean; affectedCount: number }>) => void,
  ): void
  closeWithResult(resultJSON: string, callback?: (result: FakeNativeResult) => void): void
  consumeNavigationResult(callback: (result: FakeNativeResult) => void): void
  prepareRoute(
    url: string,
    optionsJSON: string,
    callback: (
      result: FakeNativeResult<{
        token: string
        expiresAt: number
        sizeBytes: number
        routeKey: string
      }>,
    ) => void,
  ): void
  cancelPreparedRoute(token: string, callback?: (result: FakeNativeResult) => void): void
  markTransitionReady(transactionID: string, callback?: (result: FakeNativeResult) => void): void
  getTransitionState(callback: (result: FakeNativeResult<FakeTransitionState>) => void): void
  setStorageItem(key: string, value: string): void
  getStorageItem(key: string, callback: (value: string) => void): void
  removeStorageItem(key: string): void
  clearStorage(callback?: (result: FakeNativeResult) => void): void
  setStorage(key: string, value: string, callback?: (result: FakeNativeResult) => void): void
  getStorage(
    key: string,
    callback: (result: FakeNativeResult<{ key: string; value: string | null }>) => void,
  ): void
  removeStorage(key: string, callback?: (result: FakeNativeResult) => void): void
  getStorageInfo(
    callback: (
      result: FakeNativeResult<{
        keys: string[]
        count: number
        currentSize: number
        limitSize: number
      }>,
    ) => void,
  ): void
  getLocale(callback: (result: FakeNativeResult<FakeLocaleState>) => void): void
  setLocale(
    locale: LocaleSelection,
    callback?: (result: FakeNativeResult<FakeLocaleState & { affectedCount: number }>) => void,
  ): void
  markOtaHealthy(
    callback?: (result: FakeNativeResult<{ confirmed: boolean; releaseId?: string }>) => void,
  ): void
  deleteOtaBundles(
    lynxAppId: string,
    callback?: (result: FakeNativeResult<{ lynxAppId: string; deleted: boolean }>) => void,
  ): void
  deleteAllOtaBundles(
    callback?: (result: FakeNativeResult<{ scope: 'all'; deleted: boolean }>) => void,
  ): void
  getAppInfo(callback: (info: FakeAppInfo) => void): void
  emitToNative(
    eventName: string,
    payload: Record<string, unknown>,
    callback?: (result: FakeNativeResult) => void,
  ): void
  broadcast(
    eventName: string,
    payload: Record<string, unknown>,
    callback?: (result: FakeNativeResult) => void,
  ): void
  sendToPage(
    targetPageId: string,
    eventName: string,
    payload: Record<string, unknown>,
    callback?: (result: FakeNativeResult) => void,
  ): void
  reportBusinessEvent(
    group: string,
    name: string,
    attributesJSON: string,
    callback?: (
      result: FakeNativeResult<{
        stage: 'queued'
        eventId: string
        monitorState: 'ready'
      }>,
    ) => void,
  ): void
  chooseMedia(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  uploadFile(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  uploadImage(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  downloadFile(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
  saveDataURL(optionsJSON: string, callback?: (result: FakeNativeResult) => void): void
}

export interface FakeLynxShellController {
  readonly module: FakeLynxShellModule
  getStack(): FakeRouteEntry[]
  getRouteHistory(): FakeRouteHistoryEntry[]
  getBusinessEvents(): RecordedBusinessEvent[]
  getNativeEvents(): RecordedShellEvent[]
  getBroadcastEvents(): RecordedShellEvent[]
  getPageMessages(): RecordedPageMessage[]
  getStorageSnapshot(): Record<string, string>
  getPreparedRoutes(): ReadonlyArray<{ token: string; url: string; routeKey: string; expiresAt: number }>
  getOtaHealthyCount(): number
  getDeletedOtaBundles(): string[]
  emitRouteDone(event: FakeRouteDoneEvent): void
  setTheme(scheme: ThemeScheme | 'light' | 'dark' | 'auto'): void
  setLayout(partial: FakeLayoutUpdate): void
  reset(): void
}

function safeParseJson(raw: unknown): Record<string, unknown> {
  if (!raw) return {}
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  if (typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function extractQueryParam(url: string, key: string): string | undefined {
  const queryStart = url.indexOf('?')
  if (queryStart < 0) return undefined
  const hashIndex = url.indexOf('#', queryStart)
  const query = hashIndex >= 0 ? url.slice(queryStart + 1, hashIndex) : url.slice(queryStart + 1)
  for (const part of query.split('&')) {
    if (!part) continue
    const eq = part.indexOf('=')
    const rawKey = eq >= 0 ? part.slice(0, eq) : part
    const rawVal = eq >= 0 ? part.slice(eq + 1) : ''
    try {
      if (decodeURIComponent(rawKey) === key) {
        return decodeURIComponent(rawVal)
      }
    } catch {
      if (rawKey === key) return rawVal
    }
  }
  return undefined
}

function deriveRouteKey(url: string, options: Record<string, unknown>, fallback: string): string {
  if (typeof options.routeKey === 'string' && options.routeKey.trim()) {
    return options.routeKey.trim()
  }
  const fromRouteKey = extractQueryParam(url, 'route_key')
  if (fromRouteKey && fromRouteKey.trim()) return fromRouteKey.trim()
  const fromBundle = extractQueryParam(url, 'bundle')
  if (fromBundle && fromBundle.trim()) return fromBundle.trim()
  return url.trim() || fallback
}

function normalizeSupportedLocale(value: unknown, fallback: SupportedLocale): SupportedLocale {
  const raw = String(value ?? '').trim().replace(/_/g, '-').toLowerCase()
  if (raw === 'en' || raw.startsWith('en-')) return 'en-US'
  if (raw === 'zh' || raw.startsWith('zh-')) return 'zh-CN'
  return fallback
}

function normalizeThemeScheme(value: string): ThemeScheme {
  const lower = String(value ?? '').trim().toLowerCase()
  if (lower === 'dark') return 'Dark'
  if (lower === 'auto' || lower === 'system') return 'Auto'
  return 'Light'
}

export function createFakeLynxShell(
  adapter: FakeShellHostAdapter,
  options: FakeLynxShellOptions = {},
): FakeLynxShellController {
  const platform = options.platform ?? 'ios'
  const appVersion = options.appVersion ?? '1.0.0'
  const buildNumber = options.buildNumber ?? '100'
  const systemVersion =
    options.systemVersion ?? (platform === 'android' ? '15' : platform === 'harmony' ? '5.0' : '18.0')
  const nativeSdkVersion = options.nativeSdkVersion ?? '1.2.0'
  const initialRoute =
    options.initialRoute ?? 'hybrid://lynxview_page?bundle=main.lynx.bundle&route_key=main'
  const initialRouteKey = options.initialRouteKey ?? 'main'
  const initialLocale: SupportedLocale = options.locale ?? 'zh-CN'
  const systemLocale: SupportedLocale = options.systemLocale ?? initialLocale
  const initialTheme: ThemeScheme = options.theme ?? 'Light'
  const otaReleaseId = options.otaReleaseId ?? 'test-release-1.2.0'
  const initialStorage = options.storage ?? {}

  let sessionID = 'aloka-test-session-1'
  let entrySeq = 0
  let prepSeq = 0
  let txSeq = 0
  let eventSeq = 0
  let layoutRevision = 0
  let otaHealthyCount = 0

  let stack: FakeRouteEntry[] = []
  let routeHistory: FakeRouteHistoryEntry[] = []
  let businessEvents: RecordedBusinessEvent[] = []
  let nativeEvents: RecordedShellEvent[] = []
  let broadcastEvents: RecordedShellEvent[] = []
  let pageMessages: RecordedPageMessage[] = []
  let deletedOtaBundles: string[] = []
  let preparedRoutes = new Map<
    string,
    { token: string; url: string; routeKey: string; options: Record<string, unknown>; expiresAt: number }
  >()
  let storage = new Map<string, string>()

  let pendingNavigationResult: {
    hasResult: boolean
    result?: Record<string, unknown>
    sourceEntryID?: string
    sourceRouteKey?: string
    createdAt?: number
    affectedCount: number
  } | null = null

  let localeState: FakeLocaleState
  let transitionState: FakeTransitionState

  const makeEntry = (
    url: string,
    opts: Record<string, unknown> = {},
    explicitRouteKey?: string,
  ): FakeRouteEntry => {
    entrySeq += 1
    return {
      entryID: `entry-${entrySeq}`,
      routeKey: explicitRouteKey ?? deriveRouteKey(url, opts, `route-${entrySeq}`),
      url,
      options: { ...opts },
      backGestureEnabled: opts.backGestureEnabled !== false,
      openedAt: Date.now(),
    }
  }

  const syncLocaleProps = (state: FakeLocaleState): void => {
    adapter.updateGlobalProps({
      locale: state.locale,
      language: state.language,
      systemLocale: state.systemLocale,
      localeSource: state.source,
      localeStatus: state.status,
      localeRevision: state.revision,
      __lynxShellLocale: { ...state },
    })
  }

  const initState = (): void => {
    entrySeq = 0
    prepSeq = 0
    txSeq = 0
    eventSeq = 0
    layoutRevision = 0
    otaHealthyCount = 0
    sessionID = 'aloka-test-session-1'
    stack = [makeEntry(initialRoute, {}, initialRouteKey)]
    routeHistory = []
    businessEvents = []
    nativeEvents = []
    broadcastEvents = []
    pageMessages = []
    deletedOtaBundles = []
    preparedRoutes = new Map()
    pendingNavigationResult = null
    storage = new Map(Object.entries(initialStorage))

    localeState = {
      schemaVersion: 1,
      revision: 0,
      systemLocale,
      appLocale: null,
      appLocaleOverride: null,
      locale: initialLocale,
      effectiveLocale: initialLocale,
      language: initialLocale === 'en-US' ? 'en' : 'zh',
      source: 'system',
      status: 'ready',
      direction: 'ltr',
    }
    syncLocaleProps(localeState)

    transitionState = {
      transactionID: 'tx-0',
      status: 'idle',
      requestedTransition: 'default',
      effectiveTransition: 'default',
      direction: 'push',
      progress: 1,
      routeKey: initialRouteKey,
      updatedAt: Date.now(),
    }

    adapter.updateGlobalProps({
      theme: initialTheme,
    })
  }

  initState()

  const currentEntry = (): FakeRouteEntry => stack[stack.length - 1] ?? stack[0]

  const recordPendingResult = (
    result: Record<string, unknown> | undefined,
    source: FakeRouteEntry | undefined,
  ): void => {
    if (!result || typeof result !== 'object') return
    pendingNavigationResult = {
      hasResult: true,
      result: { ...result },
      sourceEntryID: source?.entryID,
      sourceRouteKey: source?.routeKey,
      createdAt: Date.now(),
      affectedCount: 1,
    }
  }

  const module: FakeLynxShellModule = {
    open(url, optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      const routeKey = deriveRouteKey(url, opts, `route-${entrySeq + 1}`)
      const launchMode = typeof opts.launchMode === 'string' ? opts.launchMode : 'push'
      let entry: FakeRouteEntry

      if (launchMode === 'singleTop' && currentEntry()?.routeKey === routeKey) {
        entry = {
          ...currentEntry(),
          url,
          options: { ...opts },
          openedAt: Date.now(),
        }
        stack[stack.length - 1] = entry
      } else if (launchMode === 'clearTop' || launchMode === 'singleTask') {
        const existingIndex = stack.findIndex((item) => item.routeKey === routeKey)
        if (existingIndex >= 0) {
          stack = stack.slice(0, existingIndex + 1)
          entry = {
            ...stack[existingIndex],
            url,
            options: { ...opts },
            openedAt: Date.now(),
          }
          stack[existingIndex] = entry
        } else {
          entry = makeEntry(url, opts, routeKey)
          stack.push(entry)
        }
      } else {
        entry = makeEntry(url, opts, routeKey)
        stack.push(entry)
      }

      if (typeof opts.preparedRouteToken === 'string') {
        preparedRoutes.delete(opts.preparedRouteToken)
      }

      txSeq += 1
      const requestedStyle =
        typeof (opts.transition as Record<string, unknown> | undefined)?.style === 'string'
          ? String((opts.transition as Record<string, unknown>).style)
          : 'default'
      transitionState = {
        transactionID: `tx-${txSeq}`,
        status: 'completed',
        requestedTransition: requestedStyle,
        effectiveTransition: requestedStyle,
        direction: 'push',
        progress: 1,
        routeKey: entry.routeKey,
        updatedAt: Date.now(),
      }

      routeHistory.push({
        action: 'open',
        url,
        routeKey: entry.routeKey,
        options: opts,
        timestamp: Date.now(),
      })

      callback?.({
        code: 0,
        message: 'ok',
        data: {
          entryID: entry.entryID,
          routeKey: entry.routeKey,
          depth: stack.length,
          transactionID: transitionState.transactionID,
          affectedCount: 1,
        },
      })
    },

    redirect(url, optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      const entry = makeEntry(url, opts)
      if (stack.length > 0) {
        stack[stack.length - 1] = entry
      } else {
        stack.push(entry)
      }
      routeHistory.push({
        action: 'redirect',
        url,
        routeKey: entry.routeKey,
        options: opts,
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          entryID: entry.entryID,
          routeKey: entry.routeKey,
          depth: stack.length,
          affectedCount: 1,
        },
      })
    },

    back(delta, optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      const requestedDelta = Math.max(1, Math.floor(Number(delta) || 1))
      const source = currentEntry()
      const poppable = Math.max(0, stack.length - 1)
      const poppedCount = Math.min(requestedDelta, poppable)

      if (opts.result && typeof opts.result === 'object') {
        recordPendingResult(opts.result as Record<string, unknown>, source)
      }

      if (poppedCount > 0) {
        stack.splice(stack.length - poppedCount, poppedCount)
      }

      routeHistory.push({
        action: 'back',
        delta: requestedDelta,
        routeKey: currentEntry()?.routeKey,
        options: opts,
        timestamp: Date.now(),
      })

      callback?.({
        code: 0,
        message: 'ok',
        data: {
          affectedCount: poppedCount,
          depth: stack.length,
          currentRouteKey: currentEntry()?.routeKey,
        },
      })
    },

    popTo(routeKey, callback) {
      module.popToWithOptions(routeKey, '{}', callback)
    },

    popToWithOptions(routeKey, optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      let targetIndex = -1
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].routeKey === routeKey) {
          targetIndex = i
          break
        }
      }
      if (targetIndex < 0) {
        callback?.({
          code: 1004,
          message: `Route "${routeKey}" not found in navigation stack`,
          data: { affectedCount: 0 },
        })
        return
      }

      const source = currentEntry()
      if (opts.result && typeof opts.result === 'object') {
        recordPendingResult(opts.result as Record<string, unknown>, source)
      }

      const poppedCount = stack.length - 1 - targetIndex
      if (poppedCount > 0) {
        stack = stack.slice(0, targetIndex + 1)
      }

      routeHistory.push({
        action: 'popTo',
        routeKey,
        options: opts,
        timestamp: Date.now(),
      })

      callback?.({
        code: 0,
        message: 'ok',
        data: {
          routeKey,
          depth: stack.length,
          affectedCount: poppedCount,
        },
      })
    },

    close(callback) {
      const popped = stack.length > 1 ? stack.pop() : undefined
      routeHistory.push({
        action: 'close',
        routeKey: popped?.routeKey ?? currentEntry()?.routeKey,
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          affectedCount: popped ? 1 : 0,
          depth: stack.length,
          currentRouteKey: currentEntry()?.routeKey,
        },
      })
    },

    closeAll(callback) {
      module.closeAllWithOptions('{}', callback)
    },

    closeAllWithOptions(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      const affectedCount = Math.max(0, stack.length - 1)
      if (opts.result && typeof opts.result === 'object') {
        recordPendingResult(opts.result as Record<string, unknown>, currentEntry())
      }
      if (stack.length > 1) {
        stack = [stack[0]]
      }
      routeHistory.push({
        action: 'closeAll',
        routeKey: currentEntry()?.routeKey,
        options: opts,
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          affectedCount,
          depth: stack.length,
        },
      })
    },

    reLaunch(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      const previousCount = stack.length
      const nextUrl =
        typeof opts.scheme === 'string' && opts.scheme.trim()
          ? opts.scheme.trim()
          : typeof opts.url === 'string' && opts.url.trim()
            ? opts.url.trim()
            : typeof opts.bundle === 'string' && opts.bundle.trim()
              ? `hybrid://lynxview_page?bundle=${encodeURIComponent(opts.bundle.trim())}`
              : initialRoute
      const entry = makeEntry(nextUrl, opts)
      stack = [entry]
      pendingNavigationResult = null

      routeHistory.push({
        action: 'reLaunch',
        url: nextUrl,
        routeKey: entry.routeKey,
        options: opts,
        timestamp: Date.now(),
      })

      callback?.({
        code: 0,
        message: 'ok',
        data: {
          entryID: entry.entryID,
          routeKey: entry.routeKey,
          depth: 1,
          affectedCount: previousCount,
        },
      })
    },

    getNavigationState(callback) {
      const mapped = stack.map((entry, index) => ({
        entryID: entry.entryID,
        routeKey: entry.routeKey,
        index,
      }))
      const current = mapped[mapped.length - 1]
      callback({
        code: 0,
        message: 'ok',
        data: {
          sessionID,
          current,
          stack: mapped,
          depth: mapped.length,
          canGoBack: mapped.length > 1,
          hasHostAnchor: true,
          affectedCount: mapped.length,
        },
      })
    },

    setBackGestureEnabled(enabled, callback) {
      const flag = Boolean(enabled)
      const top = currentEntry()
      if (top) {
        top.backGestureEnabled = flag
      }
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          backGestureEnabled: flag,
          affectedCount: top ? 1 : 0,
        },
      })
    },

    closeWithResult(resultJSON, callback) {
      const parsed = safeParseJson(resultJSON)
      const source = currentEntry()
      recordPendingResult(parsed, source)
      const popped = stack.length > 1 ? stack.pop() : undefined
      routeHistory.push({
        action: 'closeWithResult',
        routeKey: source?.routeKey,
        options: { result: parsed },
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          affectedCount: popped ? 1 : 0,
          hasResult: true,
          depth: stack.length,
        },
      })
    },

    consumeNavigationResult(callback) {
      if (!pendingNavigationResult) {
        callback({
          code: 0,
          message: 'ok',
          data: {
            hasResult: false,
            affectedCount: 0,
          },
        })
        return
      }
      const payload = pendingNavigationResult
      pendingNavigationResult = null
      callback({
        code: 0,
        message: 'ok',
        data: payload,
      })
    },

    prepareRoute(url, optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      prepSeq += 1
      const token = `prepared-route-${prepSeq}`
      const routeKey = deriveRouteKey(url, opts, token)
      const expiresAt = Date.now() + 60_000
      preparedRoutes.set(token, { token, url, routeKey, options: opts, expiresAt })
      callback({
        code: 0,
        message: 'ok',
        data: {
          token,
          expiresAt,
          sizeBytes: 1024,
          routeKey,
        },
      })
    },

    cancelPreparedRoute(token, callback) {
      const cancelled = preparedRoutes.delete(token)
      callback?.({
        code: 0,
        message: 'ok',
        data: { token, cancelled },
      })
    },

    markTransitionReady(transactionID, callback) {
      transitionState = {
        ...transitionState,
        transactionID,
        status: 'running',
        updatedAt: Date.now(),
      }
      callback?.({
        code: 0,
        message: 'ok',
        data: { transactionID, ready: true },
      })
    },

    getTransitionState(callback) {
      callback({
        code: 0,
        message: 'ok',
        data: { ...transitionState },
      })
    },

    setStorageItem(key, value) {
      storage.set(String(key), String(value))
    },

    getStorageItem(key, callback) {
      callback(storage.get(String(key)) ?? '')
    },

    removeStorageItem(key) {
      storage.delete(String(key))
    },

    clearStorage(callback) {
      storage.clear()
      callback?.({
        code: 0,
        message: 'ok',
        data: { cleared: true },
      })
    },

    setStorage(key, value, callback) {
      storage.set(String(key), String(value))
      callback?.({
        code: 0,
        message: 'ok',
        data: { key: String(key) },
      })
    },

    getStorage(key, callback) {
      const k = String(key)
      callback({
        code: 0,
        message: 'ok',
        data: {
          key: k,
          value: storage.has(k) ? (storage.get(k) ?? null) : null,
        },
      })
    },

    removeStorage(key, callback) {
      const k = String(key)
      const removed = storage.delete(k)
      callback?.({
        code: 0,
        message: 'ok',
        data: { key: k, removed },
      })
    },

    getStorageInfo(callback) {
      const keys = Array.from(storage.keys())
      let currentSize = 0
      for (const [k, v] of storage.entries()) {
        currentSize += k.length + v.length
      }
      callback({
        code: 0,
        message: 'ok',
        data: {
          keys,
          count: keys.length,
          currentSize,
          limitSize: 10 * 1024 * 1024,
        },
      })
    },

    getLocale(callback) {
      callback({
        code: 0,
        message: 'ok',
        data: { ...localeState },
      })
    },

    setLocale(selection, callback) {
      const isSystem = selection === 'system' || selection === null
      const resolved = isSystem
        ? systemLocale
        : normalizeSupportedLocale(selection, localeState.locale)
      localeState = {
        ...localeState,
        revision: localeState.revision + 1,
        appLocale: isSystem ? null : resolved,
        appLocaleOverride: isSystem ? null : resolved,
        locale: resolved,
        effectiveLocale: resolved,
        language: resolved === 'en-US' ? 'en' : 'zh',
        source: isSystem ? 'system' : 'app',
      }
      syncLocaleProps(localeState)
      adapter.emitGlobalEvent('lynxShellLocaleChanged', { ...localeState })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          ...localeState,
          affectedCount: stack.length,
        },
      })
    },

    markOtaHealthy(callback) {
      otaHealthyCount += 1
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          confirmed: true,
          releaseId: otaReleaseId,
        },
      })
    },

    deleteOtaBundles(lynxAppId, callback) {
      deletedOtaBundles.push(String(lynxAppId))
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          lynxAppId: String(lynxAppId),
          deleted: true,
        },
      })
    },

    deleteAllOtaBundles(callback) {
      deletedOtaBundles.push('*')
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          scope: 'all',
          deleted: true,
        },
      })
    },

    getAppInfo(callback) {
      callback({
        platform,
        appVersion,
        buildNumber,
        systemVersion,
        nativeSdkVersion,
        sdkVersion: nativeSdkVersion,
      })
    },

    emitToNative(eventName, payload, callback) {
      nativeEvents.push({
        eventName,
        payload: { ...(payload ?? {}) },
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: { eventName },
      })
    },

    broadcast(eventName, payload, callback) {
      const copy = { ...(payload ?? {}) }
      broadcastEvents.push({
        eventName,
        payload: copy,
        timestamp: Date.now(),
      })
      adapter.emitGlobalEvent(eventName, copy)
      callback?.({
        code: 0,
        message: 'ok',
        data: { eventName, affectedCount: stack.length },
      })
    },

    sendToPage(targetPageId, eventName, payload, callback) {
      pageMessages.push({
        targetPageId,
        eventName,
        payload: { ...(payload ?? {}) },
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: { targetPageId, eventName },
      })
    },

    reportBusinessEvent(group, name, attributesJSON, callback) {
      eventSeq += 1
      const eventId = `biz-evt-${eventSeq}`
      const attributes = safeParseJson(attributesJSON)
      businessEvents.push({
        eventId,
        group,
        name,
        attributes,
        timestamp: Date.now(),
      })
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          stage: 'queued',
          eventId,
          monitorState: 'ready',
        },
      })
    },

    chooseMedia(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          files: [
            {
              uri: 'file:///tmp/test-media-1.jpg',
              mimeType: 'image/jpeg',
              width: 1080,
              height: 1920,
              options: opts,
            },
          ],
        },
      })
    },

    uploadFile(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      callback?.({
        code: 0,
        message: 'ok',
        data: { statusCode: 200, url: opts.url ?? 'https://example.test/upload', uploaded: true },
      })
    },

    uploadImage(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      callback?.({
        code: 0,
        message: 'ok',
        data: { statusCode: 200, url: opts.url ?? 'https://example.test/upload-image', uploaded: true },
      })
    },

    downloadFile(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      callback?.({
        code: 0,
        message: 'ok',
        data: {
          statusCode: 200,
          tempFilePath: '/tmp/test-download.bin',
          sourceUrl: opts.url ?? '',
        },
      })
    },

    saveDataURL(optionsJSON, callback) {
      const opts = safeParseJson(optionsJSON)
      callback?.({
        code: 0,
        message: 'ok',
        data: { saved: true, filename: opts.filename ?? 'export.png', path: '/tmp/export.png' },
      })
    },
  }

  return {
    module,

    getStack() {
      return stack.map((entry) => ({ ...entry, options: { ...entry.options } }))
    },

    getRouteHistory() {
      return routeHistory.map((item) => ({
        ...item,
        options: item.options ? { ...item.options } : undefined,
      }))
    },

    getBusinessEvents() {
      return businessEvents.map((evt) => ({ ...evt, attributes: { ...evt.attributes } }))
    },

    getNativeEvents() {
      return nativeEvents.map((evt) => ({ ...evt, payload: { ...evt.payload } }))
    },

    getBroadcastEvents() {
      return broadcastEvents.map((evt) => ({ ...evt, payload: { ...evt.payload } }))
    },

    getPageMessages() {
      return pageMessages.map((msg) => ({ ...msg, payload: { ...msg.payload } }))
    },

    getStorageSnapshot() {
      return Object.fromEntries(storage.entries())
    },

    getPreparedRoutes() {
      return Array.from(preparedRoutes.values()).map(({ token, url, routeKey, expiresAt }) => ({
        token,
        url,
        routeKey,
        expiresAt,
      }))
    },

    getOtaHealthyCount() {
      return otaHealthyCount
    },

    getDeletedOtaBundles() {
      return [...deletedOtaBundles]
    },

    emitRouteDone(event) {
      const normalized: FakeRouteDoneEvent = {
        transactionID: event.transactionID ?? transitionState.transactionID,
        direction: event.direction ?? transitionState.direction,
        status: event.status,
        routeKey: event.routeKey ?? currentEntry()?.routeKey,
        reason: event.reason,
      }
      transitionState = {
        ...transitionState,
        transactionID: normalized.transactionID ?? transitionState.transactionID,
        direction: normalized.direction ?? transitionState.direction,
        status: normalized.status === 'unknown' ? 'failed' : normalized.status,
        routeKey: normalized.routeKey,
        reason: normalized.reason,
        updatedAt: Date.now(),
      }
      adapter.emitGlobalEvent('onRouteDone', normalized)
      adapter.emitGlobalEvent('onTransitionSettled', normalized)
    },

    setTheme(scheme) {
      const normalized = normalizeThemeScheme(scheme)
      adapter.updateGlobalProps({ theme: normalized })
      adapter.emitGlobalEvent('lynxShellThemeChanged', {
        preference: normalized,
        theme: normalized,
      })
    },

    setLayout(partial) {
      layoutRevision += 1
      const currentInsets = (adapter.globalProps.safeAreaInsets ?? {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      }) as FakeSafeAreaInsets
      const mergedInsets: FakeSafeAreaInsets = {
        top: partial.safeAreaInsets?.top ?? currentInsets.top,
        right: partial.safeAreaInsets?.right ?? currentInsets.right,
        bottom: partial.safeAreaInsets?.bottom ?? currentInsets.bottom,
        left: partial.safeAreaInsets?.left ?? currentInsets.left,
      }
      const nextLayout: Record<string, unknown> = {
        screenWidth: partial.screenWidth ?? adapter.globalProps.screenWidth ?? 390,
        screenHeight: partial.screenHeight ?? adapter.globalProps.screenHeight ?? 844,
        viewportWidth: partial.viewportWidth ?? adapter.globalProps.viewportWidth ?? 390,
        viewportHeight: partial.viewportHeight ?? adapter.globalProps.viewportHeight ?? 844,
        orientation: partial.orientation ?? adapter.globalProps.orientation ?? 'portrait',
        windowMode: partial.windowMode ?? adapter.globalProps.windowMode ?? 'fullscreen',
        layoutRevision,
        safeAreaInsets: mergedInsets,
        ...(partial.fold ? { fold: partial.fold } : {}),
      }
      adapter.updateGlobalProps({
        screenWidth: nextLayout.screenWidth,
        screenHeight: nextLayout.screenHeight,
        viewportWidth: nextLayout.viewportWidth,
        viewportHeight: nextLayout.viewportHeight,
        orientation: nextLayout.orientation,
        windowMode: nextLayout.windowMode,
        layoutRevision,
        safeAreaInsets: mergedInsets,
        __lynxShellLayout: nextLayout,
      })
      adapter.emitGlobalEvent('lynxShellLayoutChanged', nextLayout)
    },

    reset() {
      initState()
    },
  }
}
