import { readInitialLocaleState } from './locale.js'
import {
  getLynxRuntime,
  getShellModule,
  normalizeShellResult,
  tryGetShellModule,
} from './runtime.js'
import type {
  AppInfo,
  BusinessEventNativeResult,
  LaunchMode,
  NativeResult,
  NativeTransitionSpec,
  OpenContainerSpec,
  OtaHealthResult,
  SharedElementRectTween,
  SharedElementShuttle,
  SharedElementSpec,
  ShellRectStyle,
  SkylineRouteConfig,
  SkylineRouteOptions,
  SkylineRouteType,
  SupportedLocale,
  TransitionState,
} from './types.js'

export interface NavigateResponse<T = unknown> {
  code: number
  nativeCode?: number
  msg?: string
  data?: T
}

export interface NavigationCommandOptions {
  animated?: boolean
  deduplicate?: boolean
  deduplicateWindowMs?: number
  result?: Record<string, unknown>
}

export interface OpenNavigationOptions extends NavigationCommandOptions {
  launchMode?: LaunchMode
  backGestureEnabled?: boolean
  transparent?: boolean
  routeType?: SkylineRouteType
  routeConfig?: SkylineRouteConfig
  routeOptions?: SkylineRouteOptions
  transition?: NativeTransitionSpec
  preparedRouteToken?: string
}

export interface NavigateRequest {
  path: string
  options?: OpenNavigationOptions & {
    params?: Record<string, unknown>
    routeKey?: string
  }
}

export interface OpenRequest {
  scheme: string
  options?: OpenNavigationOptions & Record<string, unknown>
}

export interface NavigationEntry {
  entryID: string
  routeKey: string
  index: number
}

export interface NavigationState {
  sessionID: string
  current: NavigationEntry
  stack: NavigationEntry[]
  depth: number
  canGoBack: boolean
  hasHostAnchor: boolean
  affectedCount: number
}

export interface BackGestureResult {
  backGestureEnabled: boolean
  affectedCount: number
}

export interface NavigationResultPayload {
  hasResult: boolean
  result?: Record<string, unknown>
  sourceEntryID?: string
  sourceRouteKey?: string
  createdAt?: number
  affectedCount: number
}

export type RouteTerminalStatus = 'completed' | 'cancelled' | 'degraded' | 'failed' | 'unknown'

export interface RouteDoneEvent {
  transactionID?: string
  direction?: 'push' | 'pop'
  status: RouteTerminalStatus
  routeKey?: string
  reason?: string
}

export interface PreparedRoute {
  token: string
  expiresAt?: number
  sizeBytes?: number
  routeKey?: string
}

export type TransitionPreset =
  | 'fade'
  | 'slide'
  | 'up'
  | 'upwards'
  | 'zoom'
  | 'modal'
  | 'bottomSheet'
  | 'heroSheet'
  | 'cupertinoModal'
  | 'cupertinoModalInside'
  | 'modalNavigation'
  | 'shared'
  | 'container'
  | 'none'

interface PresetRequestBase {
  bundle: string
  params?: Record<string, unknown>
  routeKey?: string
  routeConfig?: SkylineRouteConfig
  routeOptions?: SkylineRouteOptions
}

export interface BasicTransitionPresetRequest extends PresetRequestBase {
  preset:
    | 'fade'
    | 'slide'
    | 'up'
    | 'upwards'
    | 'zoom'
    | 'modal'
    | 'bottomSheet'
    | 'heroSheet'
    | 'cupertinoModal'
    | 'cupertinoModalInside'
    | 'modalNavigation'
    | 'none'
}

type SharedElementReference =
  | { key: string; source?: never; target?: never }
  | { key?: string; source: string; target: string }

export type SharedElementRouteItem = SharedElementReference & {
  transitionOnGesture?: boolean
  shuttleOnPush?: SharedElementShuttle
  shuttleOnPop?: SharedElementShuttle
  rectTweenType?: SharedElementRectTween
  sourceStyle?: ShellRectStyle
  targetStyle?: ShellRectStyle
}

export type SharedTransitionPresetRequest = PresetRequestBase &
  SharedElementRouteItem & { preset: 'shared' }

export type NavigateSharedElementRequest = PresetRequestBase & SharedElementRouteItem

export interface SharedElementsTransitionPresetRequest extends PresetRequestBase {
  preset: 'shared'
  elements: SharedElementRouteItem[]
}

export interface ContainerTransitionPresetRequest extends PresetRequestBase {
  preset: 'container'
  source: string
  container?: Omit<OpenContainerSpec, 'sourceSelector'>
}

export type TransitionPresetRequest =
  | BasicTransitionPresetRequest
  | SharedTransitionPresetRequest
  | SharedElementsTransitionPresetRequest
  | ContainerTransitionPresetRequest

export type OpenResponse = NavigateResponse<Record<string, unknown>>
type Callback<T = unknown> = (result: NavigateResponse<T>) => void

export interface BridgeOtaConfig {
  /** Optional default OTA appId injected into local bundle navigation queries. */
  otaAppId?: string
  /** Optional set of local bundle names that bypass OTA identity injection. */
  directBundleNames?: Iterable<string>
}

const RESERVED_ROUTE_QUERY_KEYS = new Set(['bundle', 'url', 'route_key'])

let bridgeOtaAppId: string | undefined
let bridgeDirectBundles = new Set<string>()

export function configureBridgeOta(config: BridgeOtaConfig): void {
  bridgeOtaAppId = config.otaAppId?.trim() || undefined
  bridgeDirectBundles = new Set(config.directBundleNames ?? [])
}

function currentShellLocale(): SupportedLocale {
  return readInitialLocaleState().locale
}

function withShellLocale(route: string): string {
  if (!/^(?:hybrid:\/\/lynxview_page|lynxshell:\/\/open)(?:\?|$)/i.test(route)) return route
  const hashIndex = route.indexOf('#')
  const hash = hashIndex >= 0 ? route.slice(hashIndex) : ''
  const withoutHash = hashIndex >= 0 ? route.slice(0, hashIndex) : route
  const queryIndex = withoutHash.indexOf('?')
  const base = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : ''
  const retained = query.split('&').filter((part) => {
    if (!part) return false
    const key = part.split('=', 1)[0]
    try {
      return decodeURIComponent(key) !== 'locale'
    } catch {
      return key !== 'locale'
    }
  })
  retained.push(`locale=${encodeURIComponent(currentShellLocale())}`)
  return `${base}?${retained.join('&')}${hash}`
}

function localBundleName(value: string): string | undefined {
  let normalized = value.trim()
  if (/^https?:\/\//i.test(normalized)) return undefined
  normalized = normalized.replace(/^assets:\/\//i, '').replace(/^bundles\//i, '')
  if (normalized.includes('://')) return undefined
  return normalized.toLowerCase().endsWith('.lynx.bundle') ? normalized : undefined
}

function otaIdentityForBundle(value: string): Record<string, string> {
  if (!bridgeOtaAppId) return {}
  const bundleName = localBundleName(value)
  if (!bundleName || bridgeDirectBundles.has(bundleName)) return {}
  return { lynxAppId: bridgeOtaAppId, bundleName }
}

function withConfiguredOtaIdentity(route: string): string {
  if (!bridgeOtaAppId) return route
  if (!/^(?:hybrid:\/\/lynxview_page|lynxshell:\/\/open)\?/i.test(route)) return route
  if (/[?&](?:lynxAppId|appId|lynx_app_id)=/i.test(route)) return route
  const match = route.match(/[?&](?:bundle|url)=([^&]*)/i)
  if (!match) return route
  let rawBundle = match[1]
  try {
    rawBundle = decodeURIComponent(rawBundle)
  } catch {
    return route
  }
  const identity = otaIdentityForBundle(rawBundle)
  if (!identity.bundleName) return route
  return `${route}&lynxAppId=${encodeURIComponent(identity.lynxAppId)}&bundleName=${encodeURIComponent(identity.bundleName)}`
}

function queryValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  const serialized = JSON.stringify(value)
  if (serialized === undefined) {
    throw new TypeError('Query parameter must be string/number/boolean or JSON-serializable')
  }
  return serialized
}

function safeRouteParams(params: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(params).filter(([key]) => !RESERVED_ROUTE_QUERY_KEYS.has(key)),
  )
}

function queryString(params: Record<string, unknown>): string {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(queryValue(value))}`)
    .join('&')
}

function nativeOptions(options: NavigateRequest['options'] = {}): Record<string, unknown> {
  const { params: _params, ...rest } = options
  return rest
}

function invokeRoute(
  method: 'open' | 'redirect',
  route: string,
  options: Record<string, unknown>,
  callback?: Callback,
): void {
  getShellModule()[method](route, JSON.stringify(options), (result: NativeResult) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function navigate(request: NavigateRequest, callback?: Callback): void {
  const params = safeRouteParams(request.options?.params || {})
  const routeKey = request.options?.routeKey
  const otaIdentity = otaIdentityForBundle(request.path)
  const query = queryString({
    ...params,
    locale: currentShellLocale(),
    ...otaIdentity,
    bundle: request.path,
    ...(routeKey ? { route_key: routeKey } : {}),
  })
  invokeRoute('open', `hybrid://lynxview_page?${query}`, nativeOptions(request.options), callback)
}

export function shareElementSelector(key: string): string {
  const normalized = key.trim()
  if (!normalized) {
    throw new Error('share-element key must not be empty')
  }
  const slug = normalized
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56)
  let hash = 2166136261
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `lynx-share-${slug || 'element'}-${(hash >>> 0).toString(36)}`
}

function normalizeSharedElement(item: SharedElementRouteItem): SharedElementSpec {
  if ('source' in item && item.source && item.target) {
    return {
      key: item.key || `${item.source}:${item.target}`.slice(0, 128),
      sourceSelector: item.source,
      targetSelector: item.target,
      transitionOnGesture: item.transitionOnGesture ?? true,
      shuttleOnPush: item.shuttleOnPush || 'to',
      shuttleOnPop: item.shuttleOnPop || 'to',
      rectTweenType: item.rectTweenType || 'materialRectArc',
      sourceStyle: item.sourceStyle,
      targetStyle: item.targetStyle,
    }
  }
  const key = item.key
  if (!key) {
    throw new Error('share-element requires either key or both source and target')
  }
  const selector = shareElementSelector(key)
  return {
    key,
    sourceSelector: selector,
    targetSelector: selector,
    transitionOnGesture: item.transitionOnGesture ?? true,
    shuttleOnPush: item.shuttleOnPush || 'to',
    shuttleOnPop: item.shuttleOnPop || 'to',
    rectTweenType: item.rectTweenType || 'materialRectArc',
    sourceStyle: item.sourceStyle,
    targetStyle: item.targetStyle,
  }
}

function presetTransition(
  request: TransitionPresetRequest,
): Pick<OpenNavigationOptions, 'routeType' | 'transition' | 'animated' | 'transparent'> {
  switch (request.preset) {
    case 'shared': {
      const items = 'elements' in request ? request.elements : [request]
      if (items.length === 0 || items.length > 8) {
        throw new Error('share-element elements count must be within 1..8')
      }
      return {
        transition: {
          style: 'sharedElement',
          sharedElements: items.map(normalizeSharedElement),
          popGesture: { enabled: true, direction: 'horizontal', fullScreen: false, edgeWidth: 48 },
        },
      }
    }
    case 'container':
      return {
        transition: {
          style: 'openContainer',
          openContainer: { sourceSelector: request.source, ...request.container },
          popGesture: { enabled: true, direction: 'horizontal', fullScreen: false, edgeWidth: 48 },
        },
      }
    case 'up':
    case 'upwards':
      return { routeType: 'wx://upwards' }
    case 'zoom':
      return { routeType: 'wx://zoom' }
    case 'bottomSheet':
      return { routeType: 'wx://bottom-sheet' }
    case 'heroSheet':
      return { routeType: 'wx://hero-sheet', transparent: true, animated: false }
    case 'cupertinoModal':
      return { routeType: 'wx://cupertino-modal' }
    case 'cupertinoModalInside':
      return { routeType: 'wx://cupertino-modal-inside' }
    case 'modalNavigation':
      return { routeType: 'wx://modal-navigation' }
    case 'modal':
      return { routeType: 'wx://modal' }
    default:
      return { transition: { style: request.preset } }
  }
}

export function navigateWithPreset(request: TransitionPresetRequest, callback?: Callback): void {
  navigate(
    {
      path: request.bundle,
      options: {
        routeKey: request.routeKey || request.bundle,
        params: request.params,
        routeConfig: request.routeConfig,
        routeOptions: request.routeOptions,
        ...presetTransition(request),
      },
    },
    callback,
  )
}

export function navigateSharedElement(
  request: NavigateSharedElementRequest,
  callback?: Callback,
): void {
  navigateWithPreset({ ...request, preset: 'shared' }, callback)
}

export function navigateSharedElements(
  request: Omit<SharedElementsTransitionPresetRequest, 'preset'>,
  callback?: Callback,
): void {
  navigateWithPreset({ ...request, preset: 'shared' }, callback)
}

export function navigateOpenContainer(
  request: Omit<ContainerTransitionPresetRequest, 'preset'>,
  callback?: Callback,
): void {
  navigateWithPreset({ ...request, preset: 'container' }, callback)
}

function normalizeRouteEvent(payload: unknown): RouteDoneEvent {
  let candidate = payload
  if (Array.isArray(candidate) && candidate.length === 1) candidate = candidate[0]
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate) as unknown
    } catch {
      return { status: 'unknown', reason: 'invalid_event_json' }
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { status: 'unknown', reason: 'invalid_event_payload' }
  }
  const value = candidate as Record<string, unknown>
  const allowedStatus: RouteTerminalStatus[] = ['completed', 'cancelled', 'degraded', 'failed']
  const status =
    typeof value.status === 'string' && allowedStatus.includes(value.status as RouteTerminalStatus)
      ? (value.status as RouteTerminalStatus)
      : 'unknown'
  const direction =
    value.direction === 'push' || value.direction === 'pop' ? value.direction : undefined
  return {
    status,
    direction,
    transactionID: typeof value.transactionID === 'string' ? value.transactionID : undefined,
    routeKey: typeof value.routeKey === 'string' ? value.routeKey : undefined,
    reason:
      typeof value.reason === 'string'
        ? value.reason
        : status === 'unknown'
          ? 'invalid_event_status'
          : undefined,
  }
}

function listenRouteEvent(
  eventName: 'onRouteDone' | 'onTransitionSettled',
  listener: (event: RouteDoneEvent) => void,
): () => void {
  const emitter = getLynxRuntime()?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}
  const nativeListener = (payload: unknown) => listener(normalizeRouteEvent(payload))
  emitter.addListener(eventName, nativeListener)
  return () => emitter.removeListener(eventName, nativeListener)
}

export function onRouteDone(listener: (event: RouteDoneEvent) => void): () => void {
  return listenRouteEvent('onRouteDone', listener)
}

export function onTransitionSettled(listener: (event: RouteDoneEvent) => void): () => void {
  return listenRouteEvent('onTransitionSettled', listener)
}

export function open(request: OpenRequest, callback?: Callback): void {
  invokeRoute(
    'open',
    withShellLocale(withConfiguredOtaIdentity(request.scheme)),
    request.options || {},
    callback,
  )
}

export function close(callback?: Callback): void {
  getShellModule().close((result: NativeResult) => callback?.(normalizeShellResult(result)))
}

export function back(
  delta = 1,
  options: NavigationCommandOptions = {},
  callback?: Callback,
): void {
  getShellModule().back(delta, JSON.stringify(options), (result: NativeResult) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function popTo(routeKey: string, callback?: Callback): void
export function popTo(
  routeKey: string,
  options: NavigationCommandOptions,
  callback?: Callback,
): void
export function popTo(
  routeKey: string,
  optionsOrCallback: NavigationCommandOptions | Callback = {},
  callback?: Callback,
): void {
  if (typeof optionsOrCallback === 'function') {
    getShellModule().popTo(routeKey, (result: NativeResult) =>
      optionsOrCallback(normalizeShellResult(result)),
    )
    return
  }
  getShellModule().popToWithOptions(
    routeKey,
    JSON.stringify(optionsOrCallback),
    (result: NativeResult) => callback?.(normalizeShellResult(result)),
  )
}

export function closeAll(callback?: Callback): void
export function closeAll(options: NavigationCommandOptions, callback?: Callback): void
export function closeAll(
  optionsOrCallback: NavigationCommandOptions | Callback = {},
  callback?: Callback,
): void {
  if (typeof optionsOrCallback === 'function') {
    getShellModule().closeAll((result: NativeResult) =>
      optionsOrCallback(normalizeShellResult(result)),
    )
    return
  }
  getShellModule().closeAllWithOptions(
    JSON.stringify(optionsOrCallback),
    (result: NativeResult) => callback?.(normalizeShellResult(result)),
  )
}

export function reLaunch(
  options: NavigationCommandOptions & Record<string, unknown> = {},
  callback?: Callback,
): void {
  getShellModule().reLaunch(JSON.stringify(options), (result: NativeResult) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function redirect(request: NavigateRequest, callback?: Callback): void {
  const params = safeRouteParams(request.options?.params || {})
  const routeKey = request.options?.routeKey
  const otaIdentity = otaIdentityForBundle(request.path)
  const query = queryString({
    ...params,
    ...otaIdentity,
    bundle: request.path,
    ...(routeKey ? { route_key: routeKey } : {}),
  })
  invokeRoute(
    'redirect',
    `hybrid://lynxview_page?${query}`,
    nativeOptions(request.options),
    callback,
  )
}

export function getNavigationState(callback: Callback<NavigationState>): void {
  getShellModule().getNavigationState((result) =>
    callback(normalizeShellResult(result as NativeResult<NavigationState>)),
  )
}

export function setBackGestureEnabled(
  enabled: boolean,
  callback?: Callback<BackGestureResult>,
): void {
  getShellModule().setBackGestureEnabled(enabled, (result: NativeResult<BackGestureResult>) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function closeWithResult(result: Record<string, unknown>, callback?: Callback): void {
  getShellModule().closeWithResult(JSON.stringify(result), (value: NativeResult) =>
    callback?.(normalizeShellResult(value)),
  )
}

export function consumeNavigationResult(callback: Callback<NavigationResultPayload>): void {
  getShellModule().consumeNavigationResult((result) =>
    callback(normalizeShellResult(result as NativeResult<NavigationResultPayload>)),
  )
}

export function prepareRoute(request: OpenRequest, callback: Callback<PreparedRoute>): void {
  getShellModule().prepareRoute(
    withConfiguredOtaIdentity(request.scheme),
    JSON.stringify(request.options || {}),
    (result: NativeResult<PreparedRoute>) => callback(normalizeShellResult(result)),
  )
}

export function cancelPreparedRoute(token: string, callback?: Callback): void {
  getShellModule().cancelPreparedRoute(token, (result: NativeResult) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function markTransitionReady(transactionID: string, callback?: Callback): void {
  getShellModule().markTransitionReady(transactionID, (result: NativeResult) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function getTransitionState(callback: Callback<TransitionState>): void {
  getShellModule().getTransitionState((result: NativeResult<TransitionState>) =>
    callback(normalizeShellResult(result)),
  )
}

export function markOtaHealthy(): Promise<NativeResult<OtaHealthResult>> {
  const shell = tryGetShellModule()
  if (!shell?.markOtaHealthy) {
    return Promise.resolve({
      code: 1004,
      message: 'LynxShellModule.markOtaHealthy is not supported by this host',
    })
  }
  return new Promise((resolve) => {
    shell.markOtaHealthy!((result) => resolve(result))
  })
}

export function deleteOtaBundles(
  lynxAppId: string,
): Promise<NativeResult<{ lynxAppId: string; deleted: boolean }>> {
  const shell = tryGetShellModule()
  if (!shell?.deleteOtaBundles) {
    return Promise.resolve({
      code: 1004,
      message: 'LynxShellModule.deleteOtaBundles is not supported by this host',
    })
  }
  return new Promise((resolve) => {
    shell.deleteOtaBundles!(lynxAppId, (result) => resolve(result))
  })
}

export function deleteAllOtaBundles(): Promise<
  NativeResult<{ scope: 'all'; deleted: boolean }>
> {
  const shell = tryGetShellModule()
  if (!shell?.deleteAllOtaBundles) {
    return Promise.resolve({
      code: 1004,
      message: 'LynxShellModule.deleteAllOtaBundles is not supported by this host',
    })
  }
  return new Promise((resolve) => {
    shell.deleteAllOtaBundles!((result) => resolve(result))
  })
}

export function getAppInfo(): Promise<AppInfo> {
  return new Promise((resolve, reject) => {
    const shell = tryGetShellModule()
    if (!shell?.getAppInfo) {
      reject(new Error('LynxShellModule.getAppInfo is unavailable'))
      return
    }
    shell.getAppInfo((info) => resolve(info))
  })
}

export function emitToNative(
  eventName: string,
  payload: Record<string, unknown>,
  callback?: Callback,
): void {
  getShellModule().emitToNative(eventName, payload, (result) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function broadcast(
  eventName: string,
  payload: Record<string, unknown>,
  callback?: Callback,
): void {
  getShellModule().broadcast(eventName, payload, (result) =>
    callback?.(normalizeShellResult(result)),
  )
}

export function sendToPage(
  targetPageId: string,
  eventName: string,
  payload: Record<string, unknown>,
  callback?: Callback,
): void {
  getShellModule().sendToPage(targetPageId, eventName, payload, (result) =>
    callback?.(normalizeShellResult(result)),
  )
}

export type BusinessEventAttributes = Record<string, string | number | boolean>

export function reportBusinessEvent(
  group: string,
  name: string,
  attributes: BusinessEventAttributes = {},
): Promise<BusinessEventNativeResult> {
  const shell = tryGetShellModule()
  if (!shell?.reportBusinessEvent) {
    return Promise.resolve({
      code: 1004,
      message: 'LynxShellModule.reportBusinessEvent is unavailable',
      data: { stage: 'rejected', reasonCode: 'not_configured' },
    })
  }
  return new Promise((resolve) => {
    shell.reportBusinessEvent!(group, name, JSON.stringify(attributes), (result) =>
      resolve(result),
    )
  })
}
