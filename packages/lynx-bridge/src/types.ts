/**
 * @aloka/lynx-bridge — Complete TypeScript protocol declarations for
 * LynxShellModule, LynxCapacitorModule (40 domains / 146 methods), and LynxDebugModule.
 */

export interface NativeResult<T = unknown> {
  code: number
  message?: string
  msg?: string
  /** Original native status code retained after wrapper normalization (0 = native ok). */
  nativeCode?: number
  data?: T
}

export interface AppInfo {
  platform: 'android' | 'ios' | 'harmony' | string
  appVersion: string
  buildNumber: string
  systemVersion: string
  /** Aloka Native SDK version (e.g. "1.2.0"). */
  nativeSdkVersion?: string
  sdkVersion?: string
}

export type SupportedLocale = 'zh-CN' | 'en-US'
export type LocaleSelection = SupportedLocale | 'system' | null

export interface LocaleState {
  schemaVersion: number
  revision: number
  systemLocale: string
  appLocale?: SupportedLocale | null
  appLocaleOverride?: SupportedLocale | null
  locale: SupportedLocale
  effectiveLocale?: SupportedLocale
  language: 'zh' | 'en'
  source: 'system' | 'app' | 'fallback' | 'route' | string
  status: string
  direction: 'ltr' | string
}

export interface SafeAreaInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface ShellLayoutSnapshot {
  screenWidth?: number
  screenHeight?: number
  viewportWidth?: number
  viewportHeight?: number
  orientation?: string
  windowMode?: string
  layoutRevision?: number
  safeAreaInsets: SafeAreaInsets
  fold?: Record<string, unknown>
}

export interface BusinessEventReceipt {
  stage: 'queued'
  eventId: string
  monitorState: 'initializing' | 'ready'
}

export type BusinessEventRejectionReason =
  | 'invalid_argument'
  | 'event_too_large'
  | 'page_context_unavailable'
  | 'not_configured'
  | 'not_ready'
  | 'monitor_closed'
  | 'event_unsupported'
  | 'queue_rejected'
  | 'internal_error'

export type BusinessEventNativeResult =
  | { code: 0; message: string; data: BusinessEventReceipt }
  | {
      code: 1001 | 1002 | 1004 | 1500
      message: string
      data: { stage: 'rejected'; reasonCode: BusinessEventRejectionReason }
    }

export type LaunchMode = 'push' | 'singleTop' | 'clearTop' | 'singleTask'

export type TransitionStyle =
  | 'default'
  | 'fade'
  | 'slide'
  | 'slideUp'
  | 'zoom'
  | 'sharedElement'
  | 'openContainer'
  | 'none'

export type SharedElementShuttle = 'from' | 'to'

export type SharedElementRectTween =
  | 'materialRectArc'
  | 'materialRectCenterArc'
  | 'linear'
  | 'elasticIn'
  | 'elasticOut'
  | 'elasticInOut'
  | 'bounceIn'
  | 'bounceOut'
  | 'bounceInOut'
  | `cubic-bezier(${string})`

export interface ShellRectStyle {
  backgroundColor?: string
  cornerRadius?: number
  elevation?: number
}

export interface SharedElementSpec {
  key: string
  sourceSelector: string
  targetSelector: string
  transitionOnGesture?: boolean
  shuttleOnPush?: SharedElementShuttle
  shuttleOnPop?: SharedElementShuttle
  rectTweenType?: SharedElementRectTween
  sourceStyle?: ShellRectStyle
  targetStyle?: ShellRectStyle
}

export interface OpenContainerSpec {
  sourceSelector: string
  closedColor?: string
  middleColor?: string
  openColor?: string
  closedCornerRadius?: number
  openCornerRadius?: number
  closedElevation?: number
  openElevation?: number
  transitionType?: 'fade' | 'fadeThrough'
  transitionDuration?: number
  contentTransition?: 'fade' | 'fadeThrough'
}

export interface PopGestureSpec {
  enabled?: boolean
  direction?: 'horizontal' | 'vertical' | 'multi'
  fullScreen?: boolean
  edgeWidth?: number
}

export interface NativeTransitionSpec {
  style?: TransitionStyle
  fallbackStyle?: 'fade' | 'slide' | 'none'
  durationMs?: number
  readyTimeoutMs?: number
  sharedElement?: SharedElementSpec
  sharedElements?: SharedElementSpec[]
  openContainer?: OpenContainerSpec
  popGesture?: PopGestureSpec
}

export type SkylineRouteType =
  | 'wx://bottom-sheet'
  | 'wx://hero-sheet'
  | 'wx://upwards'
  | 'wx://zoom'
  | 'wx://cupertino-modal'
  | 'wx://cupertino-modal-inside'
  | 'wx://modal-navigation'
  | 'wx://modal'

export interface SkylineRouteConfig {
  opaque?: boolean
  maintainState?: boolean
  transitionDuration?: number
  reverseTransitionDuration?: number
  barrierColor?: string
  barrierDismissible?: boolean
  barrierLabel?: string
  canTransitionTo?: boolean
  canTransitionFrom?: boolean
  allowEnterRouteSnapshotting?: boolean
  allowExitRouteSnapshotting?: boolean
  fullscreenDrag?: boolean
  popGestureDirection?: 'horizontal' | 'vertical' | 'multi'
}

export interface SkylineRouteOptions {
  round?: boolean
  height?: number
  detents?: number[]
  initialDetent?: number
}

export type TransitionStatus =
  | 'idle'
  | 'accepted'
  | 'waitingTarget'
  | 'running'
  | 'settling'
  | 'completed'
  | 'cancelled'
  | 'degraded'
  | 'failed'

export interface TransitionState {
  transactionID: string
  status: TransitionStatus
  requestedTransition: TransitionStyle
  effectiveTransition: TransitionStyle
  direction: 'push' | 'pop'
  progress: number
  reason?: string
  routeKey?: string
  updatedAt: number
}

export interface OtaHealthResult {
  confirmed: boolean
  releaseId?: string
  reason?: 'not_candidate' | string
}

export interface LynxShellModule {
  reportBusinessEvent?(
    group: string,
    name: string,
    attributesJSON: string,
    callback: (result: BusinessEventNativeResult) => void,
  ): void
  open(url: string, optionsJSON: string, callback: (result: NativeResult) => void): void
  close(callback: (result: NativeResult) => void): void
  back(delta: number, optionsJSON: string, callback: (result: NativeResult) => void): void
  popTo(routeKey: string, callback: (result: NativeResult) => void): void
  popToWithOptions(
    routeKey: string,
    optionsJSON: string,
    callback: (result: NativeResult) => void,
  ): void
  closeAll(callback: (result: NativeResult) => void): void
  closeAllWithOptions(
    optionsJSON: string,
    callback: (result: NativeResult) => void,
  ): void
  reLaunch(optionsJSON: string, callback: (result: NativeResult) => void): void
  redirect(url: string, optionsJSON: string, callback: (result: NativeResult) => void): void
  getNavigationState(callback: (result: NativeResult) => void): void
  setBackGestureEnabled(
    enabled: boolean,
    callback: (result: NativeResult<{ backGestureEnabled: boolean; affectedCount: number }>) => void,
  ): void
  closeWithResult(resultJSON: string, callback: (result: NativeResult) => void): void
  consumeNavigationResult(callback: (result: NativeResult) => void): void
  emitToNative(
    eventName: string,
    payload: Record<string, unknown>,
    callback: (result: NativeResult) => void,
  ): void
  broadcast(
    eventName: string,
    payload: Record<string, unknown>,
    callback: (result: NativeResult) => void,
  ): void
  sendToPage(
    targetPageId: string,
    eventName: string,
    payload: Record<string, unknown>,
    callback: (result: NativeResult) => void,
  ): void
  prepareRoute(
    url: string,
    optionsJSON: string,
    callback: (
      result: NativeResult<{
        token: string
        expiresAt?: number
        sizeBytes?: number
        routeKey?: string
      }>,
    ) => void,
  ): void
  cancelPreparedRoute(token: string, callback: (result: NativeResult) => void): void
  markTransitionReady(transactionID: string, callback: (result: NativeResult) => void): void
  markOtaHealthy?: (callback: (result: NativeResult<OtaHealthResult>) => void) => void
  getTransitionState(callback: (result: NativeResult<TransitionState>) => void): void
  setStorageItem(key: string, value: string): void
  getStorageItem(key: string, callback: (value: string) => void): void
  removeStorageItem(key: string): void
  clearStorage(): void
  getAppInfo(callback: (info: AppInfo) => void): void
  setLocale(
    locale: LocaleSelection,
    callback: (result: NativeResult<LocaleState & { affectedCount?: number }>) => void,
  ): void
  getLocale(callback: (result: NativeResult<LocaleState>) => void): void
  deleteOtaBundles?: (
    lynxAppId: string,
    callback: (result: NativeResult<{ lynxAppId: string; deleted: boolean }>) => void,
  ) => void
  deleteAllOtaBundles?: (
    callback: (result: NativeResult<{ scope: 'all'; deleted: boolean }>) => void,
  ) => void
  chooseMedia(optionsJSON: string, callback: (result: NativeResult) => void): void
  uploadFile(optionsJSON: string, callback: (result: NativeResult) => void): void
  uploadImage(optionsJSON: string, callback: (result: NativeResult) => void): void
  downloadFile(optionsJSON: string, callback: (result: NativeResult) => void): void
  saveDataURL(optionsJSON: string, callback: (result: NativeResult) => void): void
}

export interface LynxCapacitorModule {
  handleCall(payloadJSON: string, callback: (rawResult: string) => void): void
  getPluginHeaders(): string
  getPlatform(): string
  getCapabilityStatus(): string
}

export interface LynxDebugModule {
  getSnapshot(callback: (snapshotJSON: string) => void): void
  clear(callback: (result: NativeResult) => void): void
  open(callback: (result: NativeResult) => void): void
}

export interface AlokaNativeModulesTable {
  LynxShellModule?: LynxShellModule
  LynxCapacitorModule?: LynxCapacitorModule
  LynxDebugModule?: LynxDebugModule
  [moduleName: string]: unknown
}
