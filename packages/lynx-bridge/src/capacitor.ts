import { getLynxRuntime, tryGetCapacitorModule } from './runtime.js'

/**
 * Canonical 40-domain / 146-method catalog of `LynxCapacitorModule`,
 * matching both Android (`com.aloka.lynx:lynx-capacitor-android`) and
 * iOS (`LynxCapacitorKit`).
 */
export const LYNX_CAPACITOR_CATALOG = {
  Device: ['getInfo', 'getId', 'getBatteryInfo', 'getLanguageCode', 'getLanguageTag'],
  Biometrics: ['isAvailable', 'getBiometryType', 'authenticate'],
  App: ['getInfo', 'getState', 'getLaunchUrl'],
  AppLauncher: ['canOpenUrl', 'openUrl'],
  Contacts: ['checkPermissions', 'requestPermissions', 'save', 'find', 'remove'],
  Preferences: ['set', 'get', 'keys', 'remove'],
  Dialog: ['alert', 'confirm', 'prompt'],
  ActionSheet: ['showActions'],
  Toast: ['show', 'getCapabilities', 'cancel'],
  Haptics: [
    'impact',
    'notification',
    'selection',
    'vibrate',
    'vibrateLong',
    'vibrateWaveform',
    'vibratePredefined',
    'vibrateComposition',
    'getCapabilities',
    'cancel',
  ],
  Share: ['canShare', 'share'],
  Clipboard: ['write', 'read'],
  Filesystem: ['writeFile', 'readFile', 'readdir', 'stat', 'mkdir', 'getUri'],
  Camera: [
    'checkPermissions',
    'requestPermissions',
    'getPhoto',
    'pickImages',
    'chooseFromGallery',
    'takePhoto',
    'recordVideo',
    'playVideo',
  ],
  Audio: [
    'checkPermissions',
    'requestPermissions',
    'record',
    'stopRecording',
    'play',
    'stopPlayback',
    'getState',
  ],
  FileTransfer: ['downloadFile', 'getStatus', 'cancel'],
  FileViewer: ['openDocumentFromLocalPath'],
  Network: ['getStatus'],
  CapacitorHttp: ['request', 'get', 'post'],
  CapacitorCookies: ['setCookie', 'getCookies', 'clearAllCookies'],
  Browser: ['open', 'close'],
  InAppBrowser: ['openInWebView', 'close'],
  Geolocation: ['checkPermissions', 'requestPermissions', 'getCurrentPosition'],
  Motion: ['addListener', 'removeListener', 'removeAllListeners', 'start', 'stop'],
  StatusBar: ['getInfo', 'setStyle', 'hide', 'show'],
  SystemBars: ['setStyle'],
  ScreenOrientation: ['orientation', 'lock', 'unlock'],
  ScreenReader: ['isEnabled', 'speak'],
  TextZoom: ['getPreferred', 'get', 'set'],
  Keyboard: ['getResizeMode', 'setStyle', 'hide'],
  SplashScreen: ['hide', 'show'],
  PrivacyScreen: ['isEnabled', 'enable', 'disable'],
  Calendar: [
    'createCalendar',
    'createEvent',
    'findEvents',
    'deleteEvent',
    'deleteCalendar',
    'checkPermissions',
    'requestPermissions',
    'listCalendars',
  ],
  LocalNotifications: [
    'checkPermissions',
    'requestPermissions',
    'schedule',
    'getPending',
    'cancel',
    'getDeliveredNotifications',
    'createChannel',
    'listChannels',
  ],
  PushNotifications: ['checkPermissions', 'requestPermissions', 'register'],
  CapacitorBarcodeScanner: ['scanBarcode'],
  BackgroundRunner: ['checkPermissions', 'requestPermissions', 'dispatchEvent'],
  KeepAwake: ['isSupported', 'isKeptAwake', 'keepAwake', 'allowSleep'],
  SafeArea: ['setSystemBarsStyle', 'hideSystemBars', 'showSystemBars'],
  CapacitorSQLite: [
    'echo',
    'createConnection',
    'open',
    'execute',
    'run',
    'query',
    'close',
    'isAvailable',
  ],
} as const

export type CapacitorDomainName = keyof typeof LYNX_CAPACITOR_CATALOG
export type CapacitorMethodName<D extends CapacitorDomainName> =
  (typeof LYNX_CAPACITOR_CATALOG)[D][number]

export const LYNX_CAPACITOR_DOMAIN_COUNT = Object.keys(LYNX_CAPACITOR_CATALOG).length
export const LYNX_CAPACITOR_METHOD_COUNT = Object.values(LYNX_CAPACITOR_CATALOG).reduce(
  (sum, methods) => sum + methods.length,
  0,
)

export interface CapacitorPluginHeader {
  name: string
  methods: Array<{ name: string; rtype?: string }>
}

export interface CapacitorCapabilityStatusEntry {
  name: string
  methods: string[]
  implementedMethods: string[]
  state: 'native' | 'partial' | 'unsupported' | string
  semanticState?: string
  reasonCode?: string
  reason?: string
  platform?: string
  contractVersion?: string
  hostConfigured?: boolean
  runtimeAvailability?: string
}

export interface CapacitorCallResult<T = Record<string, unknown>> {
  callbackId?: string
  pluginId: string
  methodName: string
  success: boolean
  data?: T
  error?: { message?: string; code?: string }
}

export const CAPACITOR_RESULT_EVENT = 'lynx-capacitor-result'

let nextCallSequence = 1

export function getCapacitorPlatform(): string {
  const mod = tryGetCapacitorModule()
  if (!mod) return 'unavailable'
  try {
    return String(mod.getPlatform() ?? 'unknown')
  } catch {
    return 'unknown'
  }
}

export function getCapacitorPluginHeaders(): CapacitorPluginHeader[] {
  const mod = tryGetCapacitorModule()
  if (!mod) return []
  try {
    const raw = mod.getPluginHeaders()
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(parsed) ? (parsed as CapacitorPluginHeader[]) : []
  } catch {
    return []
  }
}

export function getCapacitorCapabilityStatus(): CapacitorCapabilityStatusEntry[] {
  const mod = tryGetCapacitorModule()
  if (!mod) return []
  try {
    const raw = mod.getCapabilityStatus()
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(parsed) ? (parsed as CapacitorCapabilityStatusEntry[]) : []
  } catch {
    return []
  }
}

export function callCapacitor<
  D extends CapacitorDomainName,
  M extends CapacitorMethodName<D>,
  T = Record<string, unknown>,
>(
  pluginId: D,
  methodName: M,
  options: Record<string, unknown> = {},
): Promise<CapacitorCallResult<T>> {
  const mod = tryGetCapacitorModule()
  if (!mod) {
    return Promise.resolve({
      pluginId,
      methodName,
      success: false,
      error: {
        code: 'UNAVAILABLE',
        message: 'NativeModules.LynxCapacitorModule is not registered in the current host',
      },
    })
  }

  const callbackId = `aloka-cap-${nextCallSequence++}`
  const payload = JSON.stringify({
    callbackId,
    pluginId,
    methodName,
    options,
  })

  return new Promise<CapacitorCallResult<T>>((resolve) => {
    try {
      mod.handleCall(payload, (rawResult: string) => {
        try {
          const parsed =
            typeof rawResult === 'string'
              ? (JSON.parse(rawResult) as Record<string, unknown>)
              : ((rawResult ?? {}) as Record<string, unknown>)
          const error = parsed.error as { message?: string; code?: string } | undefined
          const success = parsed.success !== false && !error
          resolve({
            callbackId: typeof parsed.callbackId === 'string' ? parsed.callbackId : callbackId,
            pluginId,
            methodName,
            success,
            data: (parsed.data ?? parsed) as T,
            error,
          })
        } catch (parseError) {
          resolve({
            callbackId,
            pluginId,
            methodName,
            success: false,
            error: {
              code: 'INVALID_RESPONSE',
              message: parseError instanceof Error ? parseError.message : String(parseError),
            },
          })
        }
      })
    } catch (callError) {
      resolve({
        callbackId,
        pluginId,
        methodName,
        success: false,
        error: {
          code: 'CALL_FAILED',
          message: callError instanceof Error ? callError.message : String(callError),
        },
      })
    }
  })
}

export function onCapacitorEvent(
  listener: (payload: Record<string, unknown>) => void,
): () => void {
  const emitter = getLynxRuntime()?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}
  const handler = (raw: unknown) => {
    let candidate = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw
    if (typeof candidate === 'string') {
      try {
        candidate = JSON.parse(candidate)
      } catch {
        return
      }
    }
    if (candidate && typeof candidate === 'object') {
      listener(candidate as Record<string, unknown>)
    }
  }
  emitter.addListener(CAPACITOR_RESULT_EVENT, handler)
  return () => emitter.removeListener(CAPACITOR_RESULT_EVENT, handler)
}

export type CapacitorDomainClient<D extends CapacitorDomainName> = {
  [M in CapacitorMethodName<D>]: <T = Record<string, unknown>>(
    options?: Record<string, unknown>,
  ) => Promise<CapacitorCallResult<T>>
}

export type CapacitorClient = {
  [D in CapacitorDomainName]: CapacitorDomainClient<D>
}

function createCapacitorClient(): CapacitorClient {
  const client = {} as Record<string, Record<string, unknown>>
  for (const domain of Object.keys(LYNX_CAPACITOR_CATALOG) as CapacitorDomainName[]) {
    const methods: Record<string, unknown> = {}
    for (const method of LYNX_CAPACITOR_CATALOG[domain]) {
      methods[method] = (options?: Record<string, unknown>) =>
        callCapacitor(domain, method as CapacitorMethodName<typeof domain>, options)
    }
    client[domain] = methods
  }
  return client as CapacitorClient
}

/** Typed domain-grouped proxy for all 40 domains / 146 methods of `LynxCapacitorModule`. */
export const capacitor: CapacitorClient = createCapacitorClient()
