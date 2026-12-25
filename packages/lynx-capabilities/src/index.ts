/**
 * @aloka-lynx/capabilities
 *
 * Typed TypeScript clients for all 38 `AngularLynx*` native modules and
 * `LynxCapacitorModule` capability probing. Zero Angular or playground dependencies.
 */

export type CapabilityCategory =
  | 'Web Standards & Host'
  | 'Storage'
  | 'Hardware'
  | 'Device'
  | 'Media'
  | 'Sharing & Links'
  | 'Accounts'

export interface AngularLynxModuleDescriptor {
  readonly name: AngularLynxModuleName
  readonly category: CapabilityCategory
}

export const ANGULAR_LYNX_MODULE_NAMES = [
  'AngularLynxCrypto',
  'AngularLynxWebSocket',
  'AngularLynxHttpStream',
  'AngularLynxShell',
  'AngularLynxSecureStorage',
  'AngularLynxLocalStorage',
  'AngularLynxSessionStorage',
  'AngularLynxBluetooth',
  'AngularLynxNfc',
  'AngularLynxWifi',
  'AngularLynxGeolocation',
  'AngularLynxMotion',
  'AngularLynxPedometer',
  'AngularLynxBiometrics',
  'AngularLynxBarcodeScanner',
  'AngularLynxAudioPlayer',
  'AngularLynxAudioRecorder',
  'AngularLynxNetwork',
  'AngularLynxHaptics',
  'AngularLynxClipboard',
  'AngularLynxNotifications',
  'AngularLynxPush',
  'AngularLynxImagePicker',
  'AngularLynxPhotoLibrary',
  'AngularLynxFilePicker',
  'AngularLynxContacts',
  'AngularLynxContactPicker',
  'AngularLynxCalendar',
  'AngularLynxShare',
  'AngularLynxShareTarget',
  'AngularLynxLinking',
  'AngularLynxShortcuts',
  'AngularLynxWebAuth',
  'AngularLynxAppleSignIn',
  'AngularLynxGoogleSignIn',
  'AngularLynxPurchases',
  'AngularLynxStoreReview',
  'AngularLynxTracking',
] as const

export type AngularLynxModuleName = (typeof ANGULAR_LYNX_MODULE_NAMES)[number]

export const ANGULAR_LYNX_MODULE_CATALOG: readonly AngularLynxModuleDescriptor[] = Object.freeze([
  { name: 'AngularLynxCrypto', category: 'Web Standards & Host' },
  { name: 'AngularLynxWebSocket', category: 'Web Standards & Host' },
  { name: 'AngularLynxHttpStream', category: 'Web Standards & Host' },
  { name: 'AngularLynxShell', category: 'Web Standards & Host' },
  { name: 'AngularLynxSecureStorage', category: 'Storage' },
  { name: 'AngularLynxLocalStorage', category: 'Storage' },
  { name: 'AngularLynxSessionStorage', category: 'Storage' },
  { name: 'AngularLynxBluetooth', category: 'Hardware' },
  { name: 'AngularLynxNfc', category: 'Hardware' },
  { name: 'AngularLynxWifi', category: 'Hardware' },
  { name: 'AngularLynxGeolocation', category: 'Hardware' },
  { name: 'AngularLynxMotion', category: 'Hardware' },
  { name: 'AngularLynxPedometer', category: 'Hardware' },
  { name: 'AngularLynxBiometrics', category: 'Hardware' },
  { name: 'AngularLynxBarcodeScanner', category: 'Hardware' },
  { name: 'AngularLynxAudioPlayer', category: 'Hardware' },
  { name: 'AngularLynxAudioRecorder', category: 'Hardware' },
  { name: 'AngularLynxNetwork', category: 'Device' },
  { name: 'AngularLynxHaptics', category: 'Device' },
  { name: 'AngularLynxClipboard', category: 'Device' },
  { name: 'AngularLynxNotifications', category: 'Device' },
  { name: 'AngularLynxPush', category: 'Device' },
  { name: 'AngularLynxImagePicker', category: 'Media' },
  { name: 'AngularLynxPhotoLibrary', category: 'Media' },
  { name: 'AngularLynxFilePicker', category: 'Media' },
  { name: 'AngularLynxContacts', category: 'Media' },
  { name: 'AngularLynxContactPicker', category: 'Media' },
  { name: 'AngularLynxCalendar', category: 'Media' },
  { name: 'AngularLynxShare', category: 'Sharing & Links' },
  { name: 'AngularLynxShareTarget', category: 'Sharing & Links' },
  { name: 'AngularLynxLinking', category: 'Sharing & Links' },
  { name: 'AngularLynxShortcuts', category: 'Sharing & Links' },
  { name: 'AngularLynxWebAuth', category: 'Accounts' },
  { name: 'AngularLynxAppleSignIn', category: 'Accounts' },
  { name: 'AngularLynxGoogleSignIn', category: 'Accounts' },
  { name: 'AngularLynxPurchases', category: 'Accounts' },
  { name: 'AngularLynxStoreReview', category: 'Accounts' },
  { name: 'AngularLynxTracking', category: 'Accounts' },
])

export interface RegisteredModuleProbe {
  name: AngularLynxModuleName
  category: CapabilityCategory
  available: boolean
}

export interface NativeCapabilityError {
  error: string
  message?: string
}

export type CapabilityResult<T extends Record<string, unknown> = Record<string, unknown>> =
  | (T & { error?: undefined })
  | NativeCapabilityError

export interface StorageValueResult {
  value: string | null
  error?: string
  message?: string
}

export interface StorageMutationResult {
  ok?: boolean
  error?: string
  message?: string
}

export interface CapacitorCapabilityEntry {
  name: string
  state: string
  semanticState?: string
  reasonCode?: string
  reason?: string
  methods: string[]
  implementedMethods: string[]
  platform?: string
}

export interface CapacitorCapabilitySummary {
  available: boolean
  platform: string
  totalDomains: number
  totalMethods: number
  nativeCount: number
  partialCount: number
  unsupportedCount: number
  biometricsState: string
  entries: CapacitorCapabilityEntry[]
  error?: string
}

type DynamicNativeModule = Record<string, (...args: unknown[]) => unknown>

interface LynxGlobalLike {
  __globalProps?: Record<string, unknown>
  getJSModule?(name: 'GlobalEventEmitter'): {
    addListener(eventName: string, listener: (payload: unknown) => void): void
    removeListener(eventName: string, listener: (payload: unknown) => void): void
  }
}

function getLynxGlobal(): LynxGlobalLike | undefined {
  return (globalThis as unknown as { lynx?: LynxGlobalLike }).lynx
}

function isAndroidHost(): boolean {
  try {
    const gp = getLynxGlobal()?.__globalProps ?? {}
    return String(gp.os ?? gp.platform ?? '').toLowerCase() === 'android'
  } catch {
    return false
  }
}

function getNativeModulesTable(): Record<string, unknown> | undefined {
  const fromGlobal = (globalThis as unknown as { NativeModules?: Record<string, unknown> })
    .NativeModules
  if (fromGlobal && typeof fromGlobal === 'object') {
    return fromGlobal
  }
  return undefined
}

function getNativeModule(name: string): DynamicNativeModule | undefined {
  const table = getNativeModulesTable()
  if (!table) return undefined
  try {
    const mod = table[name]
    if (mod && (typeof mod === 'object' || typeof mod === 'function')) {
      return mod as DynamicNativeModule
    }
  } catch {
    return undefined
  }
  return undefined
}

function resolveMethod(
  mod: DynamicNativeModule | undefined,
  candidates: string | readonly string[],
): ((...args: unknown[]) => unknown) | undefined {
  if (!mod) return undefined
  const names = typeof candidates === 'string' ? [candidates] : candidates
  for (const methodName of names) {
    try {
      const fn = mod[methodName]
      if (typeof fn === 'function') {
        return fn.bind(mod)
      }
    } catch {
      // Ignore bridge proxy lookup errors for missing methods.
    }
  }
  return undefined
}

function unavailableResult(moduleName: string, methodName: string): NativeCapabilityError {
  return {
    error: 'unavailable',
    message: `${moduleName}.${methodName} is not registered in NativeModules`,
  }
}

function invokeCallback<T = Record<string, unknown>>(
  moduleName: string,
  methodNames: string | readonly string[],
  args: unknown[] = [],
  timeoutMs = 15_000,
): Promise<T> {
  const primaryName = typeof methodNames === 'string' ? methodNames : (methodNames[0] ?? 'unknown')
  const mod = getNativeModule(moduleName)
  const fn = resolveMethod(mod, methodNames)
  if (!fn) {
    return Promise.resolve(unavailableResult(moduleName, primaryName) as unknown as T)
  }

  return new Promise<T>((resolve) => {
    let settled = false
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            if (settled) return
            settled = true
            resolve({
              error: 'timeout',
              message: `${moduleName}.${primaryName} timed out after ${timeoutMs}ms`,
            } as unknown as T)
          }, timeoutMs)
        : undefined

    const finish = (value: unknown) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      resolve((value ?? {}) as T)
    }

    try {
      fn(...args, (result: unknown) => {
        finish(result)
      })
    } catch (error) {
      finish({
        error: 'failed',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

function invokeVoid(
  moduleName: string,
  methodNames: string | readonly string[],
  args: unknown[] = [],
): boolean {
  const mod = getNativeModule(moduleName)
  const fn = resolveMethod(mod, methodNames)
  if (!fn) return false
  try {
    fn(...args)
    return true
  } catch {
    return false
  }
}

function subscribeGlobalEvent<T = Record<string, unknown>>(
  eventName: string,
  listener: (payload: T) => void,
): () => void {
  try {
    const emitter = getLynxGlobal()?.getJSModule?.('GlobalEventEmitter')
    if (!emitter) return () => {}
    const handler = (raw: unknown) => {
      const normalized = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw
      listener((normalized ?? {}) as T)
    }
    emitter.addListener(eventName, handler)
    return () => {
      try {
        emitter.removeListener(eventName, handler)
      } catch {
        // Ignore cleanup errors during view teardown.
      }
    }
  } catch {
    return () => {}
  }
}

/** Probes all 38 `AngularLynx*` NativeModules registered by the current host. */
export function probeRegisteredModules(): RegisteredModuleProbe[] {
  return ANGULAR_LYNX_MODULE_CATALOG.map((descriptor) => ({
    name: descriptor.name,
    category: descriptor.category,
    available: getNativeModule(descriptor.name) !== undefined,
  }))
}

/** Summarizes runtime availability across the 40-domain / 146-method `LynxCapacitorModule`. */
export function getLynxCapacitorCapabilitySummary(): CapacitorCapabilitySummary {
  const mod = getNativeModule('LynxCapacitorModule')
  if (!mod) {
    return {
      available: false,
      platform: 'unknown',
      totalDomains: 0,
      totalMethods: 0,
      nativeCount: 0,
      partialCount: 0,
      unsupportedCount: 0,
      biometricsState: 'unavailable',
      entries: [],
      error: 'LynxCapacitorModule is not registered',
    }
  }

  try {
    const platformFn = resolveMethod(mod, 'getPlatform')
    const statusFn = resolveMethod(mod, 'getCapabilityStatus')
    const platform = platformFn ? String(platformFn() ?? 'unknown') : 'unknown'
    const raw = statusFn ? statusFn() : '[]'
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    const entries: CapacitorCapabilityEntry[] = Array.isArray(parsed)
      ? (parsed as CapacitorCapabilityEntry[])
      : []

    let nativeCount = 0
    let partialCount = 0
    let unsupportedCount = 0
    let totalMethods = 0
    let biometricsState = 'unknown'

    for (const entry of entries) {
      totalMethods += Array.isArray(entry.methods) ? entry.methods.length : 0
      const state = entry.semanticState ?? entry.state
      if (state === 'native') nativeCount += 1
      else if (state === 'partial') partialCount += 1
      else unsupportedCount += 1
      if (entry.name === 'Biometrics') {
        biometricsState = `${state} (${entry.implementedMethods?.length ?? 0}/${entry.methods?.length ?? 0})`
      }
    }

    return {
      available: true,
      platform,
      totalDomains: entries.length,
      totalMethods,
      nativeCount,
      partialCount,
      unsupportedCount,
      biometricsState,
      entries,
    }
  } catch (error) {
    return {
      available: true,
      platform: 'unknown',
      totalDomains: 0,
      totalMethods: 0,
      nativeCount: 0,
      partialCount: 0,
      unsupportedCount: 0,
      biometricsState: 'error',
      entries: [],
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Web Standards & Host                                                       */
/* -------------------------------------------------------------------------- */

export const cryptoBridge = {
  isAvailable(): boolean {
    return getNativeModule('AngularLynxCrypto') !== undefined
  },
  randomBytes(length: number): Promise<CapabilityResult<{ bytes?: number[]; base64?: string }>> {
    return invokeCallback('AngularLynxCrypto', ['randomBytes', 'getRandomBytes'], [length])
  },
}

export const webSocketBridge = {
  isAvailable(): boolean {
    return getNativeModule('AngularLynxWebSocket') !== undefined
  },
  connect(id: number, url: string, protocols: string[] = []): boolean {
    return invokeVoid('AngularLynxWebSocket', 'connect', [id, url, protocols])
  },
  send(id: number, data: string, isBinary = false): boolean {
    return invokeVoid('AngularLynxWebSocket', 'send', [id, data, isBinary])
  },
  close(id: number, code = 1000, reason = ''): boolean {
    return invokeVoid('AngularLynxWebSocket', 'close', [id, code, reason])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxWebSocket', listener)
  },
}

export const httpStreamBridge = {
  isAvailable(): boolean {
    return getNativeModule('AngularLynxHttpStream') !== undefined
  },
  start(
    id: number,
    request: {
      url: string
      method?: string
      headers?: Record<string, string>
      body?: string
      bodyBase64?: string
    },
  ): boolean {
    return invokeVoid('AngularLynxHttpStream', 'start', [id, request])
  },
  cancel(id: number): boolean {
    return invokeVoid('AngularLynxHttpStream', 'cancel', [id])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxHttpStream', listener)
  },
}

export const angularShell = {
  isAvailable(): boolean {
    return getNativeModule('AngularLynxShell') !== undefined
  },
  collectGarbage(): boolean {
    return invokeVoid('AngularLynxShell', 'collectGarbage')
  },
  hideSplashScreen(): boolean {
    return invokeVoid('AngularLynxShell', 'hideSplashScreen')
  },
  reportFullyDrawn(): boolean {
    return invokeVoid('AngularLynxShell', 'reportFullyDrawn')
  },
  setBackHandlerEnabled(enabled: boolean): boolean {
    return invokeVoid('AngularLynxShell', 'setBackHandlerEnabled', [enabled])
  },
  setColorScheme(scheme: 'light' | 'dark' | 'system'): boolean {
    return invokeVoid('AngularLynxShell', 'setColorScheme', [scheme])
  },
  markEvent(name: string): boolean {
    return invokeVoid('AngularLynxShell', 'markEvent', [name])
  },
  onBack(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxBack', listener)
  },
  onBackGesture(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxBackGesture', listener)
  },
}

/* -------------------------------------------------------------------------- */
/* Storage                                                                    */
/* -------------------------------------------------------------------------- */

function createStorageBridge(moduleName: AngularLynxModuleName) {
  return {
    getItem(key: string): Promise<StorageValueResult> {
      return invokeCallback<StorageValueResult>(moduleName, 'getItem', [key]).then((res) => ({
        ...res,
        value: typeof res.value === 'string' ? res.value : null,
      }))
    },
    setItem(key: string, value: string): Promise<StorageMutationResult> {
      return invokeCallback<StorageMutationResult>(moduleName, 'setItem', [key, value])
    },
    removeItem(key: string): Promise<StorageMutationResult> {
      return invokeCallback<StorageMutationResult>(moduleName, 'removeItem', [key])
    },
    clear(): Promise<StorageMutationResult> {
      return invokeCallback<StorageMutationResult>(moduleName, 'clear', [])
    },
  }
}

export const secureStorage = createStorageBridge('AngularLynxSecureStorage')
export const localStorageBridge = createStorageBridge('AngularLynxLocalStorage')
export const sessionStorageBridge = createStorageBridge('AngularLynxSessionStorage')

/* -------------------------------------------------------------------------- */
/* Hardware                                                                   */
/* -------------------------------------------------------------------------- */

export const biometrics = {
  availability(): Promise<
    CapabilityResult<{ available?: boolean; biometryType?: string; types?: string[] }>
  > {
    return invokeCallback('AngularLynxBiometrics', 'availability')
  },
  authenticate(
    options: { reason?: string; title?: string; subtitle?: string; allowDeviceCredential?: boolean } = {},
  ): Promise<CapabilityResult<{ authenticated?: boolean; success?: boolean }>> {
    return invokeCallback('AngularLynxBiometrics', 'authenticate', [options], 60_000)
  },
}

export const bluetooth = {
  state(): Promise<CapabilityResult<{ state?: string }>> {
    return invokeCallback('AngularLynxBluetooth', ['state', 'getState'])
  },
  requestPermission(): Promise<CapabilityResult<{ state?: string; granted?: boolean }>> {
    return invokeCallback('AngularLynxBluetooth', 'requestPermission', [], 60_000)
  },
  startScan(
    options: { serviceUUIDs?: string[]; allowDuplicates?: boolean } = {},
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'startScan', [options])
  },
  stopScan(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'stopScan')
  },
  connect(deviceId: string, options: { timeoutMs?: number } = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'connect', [deviceId, options], 30_000)
  },
  disconnect(deviceId: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'disconnect', [deviceId])
  },
  discoverServices(deviceId: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'discoverServices', [deviceId])
  },
  read(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
  ): Promise<CapabilityResult<{ value?: string }>> {
    return invokeCallback('AngularLynxBluetooth', 'read', [
      deviceId,
      serviceUUID,
      characteristicUUID,
    ])
  },
  write(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
    valueBase64: string,
    options: { withResponse?: boolean } = {},
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'write', [
      deviceId,
      serviceUUID,
      characteristicUUID,
      valueBase64,
      options.withResponse ?? true,
    ])
  },
  subscribe(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'subscribe', [
      deviceId,
      serviceUUID,
      characteristicUUID,
    ])
  },
  unsubscribe(
    deviceId: string,
    serviceUUID: string,
    characteristicUUID: string,
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxBluetooth', 'unsubscribe', [
      deviceId,
      serviceUUID,
      characteristicUUID,
    ])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxBluetooth', listener)
  },
}

export const nfc = {
  state(): Promise<CapabilityResult<{ state?: string; available?: boolean }>> {
    return invokeCallback('AngularLynxNfc', ['state', 'getState'])
  },
  start(options: { alertMessage?: string; keepOpen?: boolean } = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNfc', 'start', [options], 60_000)
  },
  next(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNfc', 'next', [], 60_000)
  },
  stop(options: { alertMessage?: string; errorMessage?: string } = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNfc', 'stop', [options])
  },
}

export const wifi = {
  currentNetwork(): Promise<CapabilityResult<{ ssid?: string | null; bssid?: string | null }>> {
    return invokeCallback('AngularLynxWifi', 'currentNetwork')
  },
  join(options: {
    ssid: string
    password?: string
    isWEP?: boolean
    joinOnce?: boolean
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxWifi', 'join', [options], 45_000)
  },
  leave(ssid: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxWifi', 'leave', [ssid])
  },
}

export const geolocation = {
  permission(): Promise<CapabilityResult<{ status?: string; state?: string }>> {
    return invokeCallback('AngularLynxGeolocation', ['permission', 'getState'])
  },
  requestPermission(options?: {
    always?: boolean
  }): Promise<CapabilityResult<{ status?: string; state?: string }>> {
    const methods = options?.always
      ? (['requestAlwaysPermission', 'requestPermission'] as const)
      : 'requestPermission'
    return invokeCallback('AngularLynxGeolocation', methods, [], 60_000)
  },
  getCurrentPosition(
    options: { accuracy?: 'high' | 'balanced' | 'low'; timeoutMs?: number } = {},
  ): Promise<
    CapabilityResult<{
      latitude?: number
      longitude?: number
      accuracy?: number
      timestamp?: number
    }>
  > {
    return invokeCallback('AngularLynxGeolocation', 'getCurrentPosition', [options], 30_000)
  },
  watchPosition(
    options: { accuracy?: 'high' | 'balanced' | 'low'; distanceFilter?: number } = {},
  ): Promise<CapabilityResult<{ watchId?: number; id?: number }>> {
    return invokeCallback('AngularLynxGeolocation', ['watchPosition', 'startWatch'], [options])
  },
  clearWatch(watchId: number): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxGeolocation', ['clearWatch', 'stopWatch'], [watchId])
  },
  watchRegion(options: {
    id: string
    latitude: number
    longitude: number
    radius: number
    notifyOnEntry?: boolean
    notifyOnExit?: boolean
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxGeolocation', ['watchRegion', 'startRegionWatch'], [options])
  },
  clearRegionWatch(watchId: number | string): Promise<CapabilityResult> {
    return invokeCallback(
      'AngularLynxGeolocation',
      ['clearRegionWatch', 'stopRegionWatch'],
      [watchId],
    )
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxGeolocation', listener)
  },
}

export const motion = {
  availability(): Promise<
    CapabilityResult<{
      accelerometer?: boolean
      gyroscope?: boolean
      magnetometer?: boolean
      compass?: boolean
      deviceMotion?: boolean
    }>
  > {
    return invokeCallback('AngularLynxMotion', 'availability')
  },
  start(
    options: { sensor?: string; intervalMs?: number; shakeThreshold?: number } = {},
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxMotion', 'start', [options])
  },
  stop(options: { sensor?: string } = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxMotion', 'stop', [options])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxMotion', listener)
  },
}

export const pedometer = {
  availability(): Promise<
    CapabilityResult<{ available?: boolean; stepCounting?: boolean; distance?: boolean }>
  > {
    return invokeCallback('AngularLynxPedometer', 'availability')
  },
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxPedometer', 'permission')
  },
  requestPermission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxPedometer', 'requestPermission', [], 60_000)
  },
  steps(): Promise<CapabilityResult<{ steps?: number }>> {
    return invokeCallback('AngularLynxPedometer', 'steps')
  },
  start(options: Record<string, unknown> = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPedometer', ['start', 'startSteps'], [options])
  },
  stop(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPedometer', ['stop', 'stopSteps'])
  },
  stepsBetween(startMs: number, endMs: number): Promise<CapabilityResult<{ steps?: number }>> {
    return invokeCallback('AngularLynxPedometer', 'stepsBetween', [startMs, endMs])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxSteps', listener)
  },
}

export const barcodeScanner = {
  scan(
    options: { formats?: string[]; prompt?: string } = {},
  ): Promise<CapabilityResult<{ value?: string; format?: string; canceled?: boolean }>> {
    return invokeCallback('AngularLynxBarcodeScanner', 'scan', [options], 120_000)
  },
}

export const audioPlayer = {
  load(options: {
    url: string
    title?: string
    artist?: string
    artwork?: string
    autoplay?: boolean
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'load', [options], 30_000)
  },
  play(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'play')
  },
  pause(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'pause')
  },
  stop(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'stop')
  },
  seek(positionSeconds: number): Promise<CapabilityResult> {
    return invokeCallback(
      'AngularLynxAudioPlayer',
      'seek',
      isAndroidHost() ? [positionSeconds] : [{ position: positionSeconds }],
    )
  },
  setRate(rate: number): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'setRate', [rate])
  },
  setVolume(volume: number): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'setVolume', [volume])
  },
  setMetadata(metadata: {
    title?: string
    artist?: string
    album?: string
    artwork?: string
    duration?: number
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioPlayer', 'setMetadata', [metadata])
  },
  state(): Promise<CapabilityResult<{ state?: string; position?: number; duration?: number }>> {
    return invokeCallback('AngularLynxAudioPlayer', 'state')
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxAudioPlayer', listener)
  },
}

export const audioRecorder = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxAudioRecorder', 'permission')
  },
  requestPermission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxAudioRecorder', 'requestPermission', [], 60_000)
  },
  start(
    options: { sampleRate?: number; bitRate?: number; metering?: boolean } = {},
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioRecorder', 'start', [options])
  },
  pause(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioRecorder', 'pause')
  },
  resume(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxAudioRecorder', 'resume')
  },
  stop(): Promise<CapabilityResult<{ uri?: string; path?: string; durationMs?: number }>> {
    return invokeCallback('AngularLynxAudioRecorder', 'stop')
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxAudioRecorder', listener)
  },
}

/* -------------------------------------------------------------------------- */
/* Device                                                                     */
/* -------------------------------------------------------------------------- */

export const networkStatus = {
  status(): Promise<CapabilityResult<{ connected?: boolean; type?: string; expensive?: boolean }>> {
    return invokeCallback('AngularLynxNetwork', 'status')
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxNetwork', listener)
  },
}

export const haptics = {
  impact(
    style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'medium',
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxHaptics', 'impact', [style])
  },
  notification(type: 'success' | 'warning' | 'error' = 'success'): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxHaptics', 'notification', [type])
  },
  selection(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxHaptics', 'selection')
  },
}

export const clipboard = {
  getText(): Promise<CapabilityResult<{ text?: string | null; value?: string | null }>> {
    return invokeCallback('AngularLynxClipboard', ['getText', 'getString'])
  },
  setText(text: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxClipboard', ['setText', 'setString'], [text])
  },
  hasText(): Promise<CapabilityResult<{ hasText?: boolean }>> {
    return invokeCallback('AngularLynxClipboard', 'hasText')
  },
}

export const notifications = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxNotifications', 'permission')
  },
  requestPermission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxNotifications', 'requestPermission', [], 60_000)
  },
  schedule(options: {
    id: string
    title: string
    body?: string
    delaySeconds?: number
    triggerAt?: number
    data?: Record<string, unknown>
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNotifications', 'schedule', [options])
  },
  cancel(id: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNotifications', 'cancel', [{ id }])
  },
  cancelAll(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxNotifications', 'cancelAll')
  },
  pending(): Promise<CapabilityResult<{ notifications?: unknown[] }>> {
    return invokeCallback('AngularLynxNotifications', 'pending')
  },
  onTap(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxNotificationTap', listener)
  },
}

export const pushNotifications = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxPush', 'permission')
  },
  register(): Promise<CapabilityResult<{ token?: string }>> {
    return invokeCallback('AngularLynxPush', 'register', [], 30_000)
  },
  unregister(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPush', 'unregister')
  },
  takeNotifications(): Promise<CapabilityResult<{ notifications?: unknown[] }>> {
    return invokeCallback('AngularLynxPush', ['takeNotifications', 'take'])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxPush', listener)
  },
}

/* -------------------------------------------------------------------------- */
/* Media                                                                      */
/* -------------------------------------------------------------------------- */

export const imagePicker = {
  pick(
    options: { maxCount?: number; maxDimension?: number; quality?: number } = {},
  ): Promise<CapabilityResult<{ items?: unknown[]; canceled?: boolean }>> {
    return invokeCallback('AngularLynxImagePicker', 'pick', [options], 120_000)
  },
  takePhoto(
    options: { maxDimension?: number; quality?: number; camera?: 'front' | 'rear' } = {},
  ): Promise<
    CapabilityResult<{
      uri?: string
      path?: string
      width?: number
      height?: number
      canceled?: boolean
    }>
  > {
    return invokeCallback('AngularLynxImagePicker', 'takePhoto', [options], 120_000)
  },
  recover(): Promise<CapabilityResult<{ canceled?: boolean; items?: unknown[] }>> {
    return invokeCallback('AngularLynxImagePicker', 'recover')
  },
}

export const photoLibrary = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxPhotoLibrary', 'permission')
  },
  save(options: {
    uri?: string
    path?: string
    base64?: string
    mimeType?: string
    album?: string
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPhotoLibrary', 'save', [options], 60_000)
  },
}

export const filePicker = {
  pick(
    options: { types?: string[]; multiple?: boolean } = {},
  ): Promise<CapabilityResult<{ files?: unknown[]; canceled?: boolean }>> {
    return invokeCallback('AngularLynxFilePicker', 'pick', [options], 120_000)
  },
  save(options: {
    name: string
    mimeType?: string
    base64?: string
    text?: string
    path?: string
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxFilePicker', 'save', [options], 120_000)
  },
  recover(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxFilePicker', 'recover')
  },
}

export const contacts = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxContacts', 'permission')
  },
  requestPermission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxContacts', 'requestPermission', [], 60_000)
  },
  getAll(
    options: { query?: string; limit?: number } = {},
  ): Promise<CapabilityResult<{ contacts?: unknown[] }>> {
    return invokeCallback('AngularLynxContacts', 'getAll', [options])
  },
  save(contact: {
    givenName?: string
    familyName?: string
    phone?: string
    email?: string
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxContacts', 'save', [contact])
  },
}

export const contactPicker = {
  pick(
    options: { property?: 'contact' | 'phone' | 'email' | 'address' } = {},
  ): Promise<CapabilityResult<{ contact?: Record<string, unknown>; canceled?: boolean }>> {
    return invokeCallback('AngularLynxContactPicker', 'pick', [options], 120_000)
  },
}

export const calendar = {
  permission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxCalendar', 'permission')
  },
  requestPermission(
    options: { writeOnly?: boolean } = {},
  ): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxCalendar', 'requestPermission', [options], 60_000)
  },
  addEvent(event: {
    title: string
    startDate: number
    endDate: number
    location?: string
    notes?: string
    allDay?: boolean
  }): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxCalendar', 'addEvent', [event], 60_000)
  },
  events(range: {
    startDate: number
    endDate: number
  }): Promise<CapabilityResult<{ events?: unknown[] }>> {
    return invokeCallback('AngularLynxCalendar', 'events', [range])
  },
  saveEvent(event: {
    id?: string
    title: string
    startDate: number
    endDate: number
    location?: string
    notes?: string
    allDay?: boolean
  }): Promise<CapabilityResult<{ id?: string }>> {
    return invokeCallback('AngularLynxCalendar', 'saveEvent', [event])
  },
  deleteEvent(eventId: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxCalendar', 'deleteEvent', [eventId])
  },
}

/* -------------------------------------------------------------------------- */
/* Sharing & Links                                                            */
/* -------------------------------------------------------------------------- */

export const share = {
  share(options: {
    title?: string
    text?: string
    url?: string
    files?: Array<{ path?: string; uri?: string; base64?: string; name?: string; mimeType?: string }>
  }): Promise<CapabilityResult<{ shared?: boolean; dismissed?: boolean }>> {
    return invokeCallback('AngularLynxShare', 'share', [options], 120_000)
  },
}

export const shareTarget = {
  take(): Promise<CapabilityResult<{ items?: unknown[] }>> {
    return invokeCallback('AngularLynxShareTarget', 'take')
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxShare', listener)
  },
}

export const linking = {
  openURL(url: string): Promise<CapabilityResult<{ opened?: boolean }>> {
    return invokeCallback('AngularLynxLinking', 'openURL', [url])
  },
  openInApp(
    url: string,
    options: { toolbarColor?: string; controlTintColor?: string } = {},
  ): Promise<CapabilityResult<{ opened?: boolean }>> {
    return invokeCallback('AngularLynxLinking', 'openInApp', [url, options])
  },
  canOpenURL(url: string): Promise<CapabilityResult<{ canOpen?: boolean }>> {
    return invokeCallback('AngularLynxLinking', 'canOpenURL', [url])
  },
  openAppSettings(): Promise<CapabilityResult<{ opened?: boolean }>> {
    return invokeCallback('AngularLynxLinking', 'openAppSettings')
  },
  openMailApp(): Promise<CapabilityResult<{ opened?: boolean }>> {
    return invokeCallback('AngularLynxLinking', 'openMailApp')
  },
  takeURLs(): Promise<CapabilityResult<{ urls?: string[] }>> {
    return invokeCallback('AngularLynxLinking', 'takeURLs')
  },
  onURL(listener: (payload: { url?: string }) => void): () => void {
    return subscribeGlobalEvent('angularLynxURL', listener)
  },
}

export const shortcuts = {
  setDynamic(
    items: Array<{ id: string; title: string; subtitle?: string; route?: string }>,
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxShortcuts', 'setDynamic', [items])
  },
  take(): Promise<CapabilityResult<{ shortcuts?: Array<{ id: string; route?: string }> }>> {
    return invokeCallback('AngularLynxShortcuts', 'take')
  },
  onShortcut(listener: (payload: { id?: string; route?: string }) => void): () => void {
    return subscribeGlobalEvent('angularLynxShortcut', listener)
  },
}

/* -------------------------------------------------------------------------- */
/* Accounts                                                                   */
/* -------------------------------------------------------------------------- */

export const webAuth = {
  start(options: {
    url: string
    callbackURLScheme: string
    ephemeralSession?: boolean
  }): Promise<CapabilityResult<{ url?: string; canceled?: boolean }>> {
    return invokeCallback('AngularLynxWebAuth', 'start', [options], 180_000)
  },
}

export const appleSignIn = {
  signIn(
    options: { scopes?: Array<'email' | 'fullName'>; nonce?: string; state?: string } = {},
  ): Promise<
    CapabilityResult<{
      user?: string
      email?: string | null
      fullName?: string | null
      identityToken?: string | null
      authorizationCode?: string | null
    }>
  > {
    return invokeCallback('AngularLynxAppleSignIn', 'signIn', [options], 120_000)
  },
  credentialState(userId: string): Promise<CapabilityResult<{ state?: string }>> {
    return invokeCallback('AngularLynxAppleSignIn', 'credentialState', [userId])
  },
}

export const googleSignIn = {
  available(): Promise<CapabilityResult<{ available?: boolean }>> {
    return invokeCallback('AngularLynxGoogleSignIn', 'available')
  },
  signIn(options: { serverClientId?: string; nonce?: string } = {}): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxGoogleSignIn', 'signIn', [options], 120_000)
  },
  signOut(): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxGoogleSignIn', 'signOut')
  },
}

export const purchases = {
  products(productIds: string[]): Promise<CapabilityResult<{ products?: unknown[] }>> {
    return invokeCallback('AngularLynxPurchases', 'products', [{ ids: productIds }])
  },
  purchase(
    productId: string,
    options: Record<string, unknown> = {},
  ): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPurchases', 'purchase', [{ id: productId, ...options }], 120_000)
  },
  entitlements(): Promise<CapabilityResult<{ entitlements?: unknown[] }>> {
    return invokeCallback('AngularLynxPurchases', 'entitlements')
  },
  restore(): Promise<CapabilityResult<{ entitlements?: unknown[] }>> {
    return invokeCallback('AngularLynxPurchases', 'restore', [], 60_000)
  },
  finish(transactionId: string): Promise<CapabilityResult> {
    return invokeCallback('AngularLynxPurchases', 'finish', [{ transactionId }])
  },
  onEvent(listener: (payload: Record<string, unknown>) => void): () => void {
    return subscribeGlobalEvent('angularLynxPurchases', listener)
  },
}

export const storeReview = {
  request(): Promise<CapabilityResult<{ requested?: boolean }>> {
    return invokeCallback('AngularLynxStoreReview', 'request')
  },
}

export const tracking = {
  status(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxTracking', 'status')
  },
  requestPermission(): Promise<CapabilityResult<{ status?: string }>> {
    return invokeCallback('AngularLynxTracking', ['requestPermission', 'request'], [], 60_000)
  },
  advertisingId(): Promise<CapabilityResult<{ id?: string | null }>> {
    return invokeCallback('AngularLynxTracking', 'advertisingId')
  },
}
