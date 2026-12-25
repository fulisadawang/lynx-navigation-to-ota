/**
 * Stateful fake implementation of `NativeModules.LynxCapacitorModule`.
 *
 * Covers all 40 domains / 146 methods matching `LYNX_CAPACITOR_CATALOG`
 * in `@aloka-lynx/bridge` (`packages/lynx-bridge/src/capacitor.ts`).
 */

export const TEST_CAPACITOR_CATALOG = {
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

export type FakeCapacitorDomainName = keyof typeof TEST_CAPACITOR_CATALOG
export type FakeCapacitorMethodName<D extends FakeCapacitorDomainName> =
  (typeof TEST_CAPACITOR_CATALOG)[D][number]

export interface CapacitorCallRecord {
  callbackId: string
  pluginId: string
  methodName: string
  options: Record<string, unknown>
  timestamp: number
}

export type CapacitorMockHandler = (
  options: Record<string, unknown>,
) => Record<string, unknown> | void | Promise<Record<string, unknown> | void>

export interface FakeLynxCapacitorModule {
  handleCall(payloadJSON: string, callback: (rawResult: string) => void): void
  getPluginHeaders(): string
  getPlatform(): string
  getCapabilityStatus(): string
}

export interface FakeCapacitorHostAdapter {
  emitGlobalEvent(name: string, payload?: unknown): void
}

export interface FakeCapacitorOptions {
  platform?: 'ios' | 'android' | 'harmony'
  appVersion?: string
  buildNumber?: string
  locale?: string
}

export interface FakeLynxCapacitorController {
  readonly module: FakeLynxCapacitorModule
  readonly spokenMessages: string[]
  mockMethod<D extends FakeCapacitorDomainName>(
    domain: D,
    method: FakeCapacitorMethodName<D> | string,
    handler: CapacitorMockHandler,
  ): () => void
  mockMethod(domain: string, method: string, handler: CapacitorMockHandler): () => void
  clearMocks(): void
  getCalls(domain?: string, method?: string): CapacitorCallRecord[]
  isSplashVisible(): boolean
  getStatusBarState(): { visible: boolean; style: string; color: string; overlays: boolean }
  getKeyboardState(): { visible: boolean; resizeMode: string; style: string }
  getToastHistory(): Array<{ text: string; duration?: string; position?: string; timestamp: number }>
  getOpenedUrls(): string[]
  getHapticsHistory(): Array<{ method: string; options: Record<string, unknown>; timestamp: number }>
  setNetworkStatus(status: { connected: boolean; connectionType?: string }): void
  setGeolocation(coords: { latitude: number; longitude: number; accuracy?: number }): void
  setBiometricsState(state: {
    available?: boolean
    biometryType?: string
    authorized?: boolean
  }): void
  setScreenReaderEnabled(enabled: boolean): void
  setDialogResponses(responses: { confirm?: boolean; promptValue?: string; promptCancelled?: boolean }): void
  setLaunchUrl(url: string | null): void
  emitEvent(payload: Record<string, unknown>): void
  reset(): void
}

export function createFakeLynxCapacitor(
  adapter: FakeCapacitorHostAdapter,
  options: FakeCapacitorOptions = {},
): FakeLynxCapacitorController {
  const platform = options.platform ?? 'ios'
  const appVersion = options.appVersion ?? '1.0.0'
  const buildNumber = options.buildNumber ?? '100'
  const locale = options.locale ?? 'zh-CN'

  const validMethods = new Map<string, Set<string>>()
  for (const [domain, methods] of Object.entries(TEST_CAPACITOR_CATALOG)) {
    validMethods.set(domain, new Set(methods))
  }

  const mocks = new Map<string, CapacitorMockHandler>()
  let calls: CapacitorCallRecord[] = []
  const spokenMessages: string[] = []

  let preferences = new Map<string, string>()
  let clipboardValue = ''
  let clipboardType = 'text/plain'
  let splashVisible = true
  let statusBarState = { visible: true, style: 'DEFAULT', color: '#FFFFFF', overlays: false }
  let keyboardState = { visible: false, resizeMode: 'body', style: 'DEFAULT' }
  let networkStatus = { connected: true, connectionType: 'wifi' }
  let biometricsState = { available: true, biometryType: platform === 'ios' ? 'faceId' : 'fingerprint', authorized: true }
  let geolocationCoords = {
    latitude: 39.9042,
    longitude: 116.4074,
    accuracy: 5,
    altitude: 43,
    altitudeAccuracy: 5,
    heading: 0,
    speed: 0,
  }
  let screenReaderEnabled = false
  let dialogResponses = { confirm: true, promptValue: '', promptCancelled: false }
  let launchUrl: string | null = null
  let toasts: Array<{ text: string; duration?: string; position?: string; timestamp: number }> = []
  let openedUrls: string[] = []
  let hapticsHistory: Array<{ method: string; options: Record<string, unknown>; timestamp: number }> = []
  let browserOpen = false
  let privacyScreenEnabled = false
  let keptAwake = false
  let textZoom = 1
  let orientation = 'portrait-primary'
  let filesystem = new Map<string, { data: string; isDir: boolean; mtime: number }>()
  let cookies = new Map<string, string>()
  let contacts: Array<Record<string, unknown>> = []
  let calendars: Array<{ id: string; title: string }> = [{ id: 'cal-default', title: 'Default' }]
  let calendarEvents: Array<Record<string, unknown>> = []
  let localNotifications: Array<Record<string, unknown>> = []
  let notificationChannels: Array<Record<string, unknown>> = []
  let audioState: 'idle' | 'recording' | 'playing' = 'idle'

  const resetState = (): void => {
    mocks.clear()
    calls = []
    spokenMessages.length = 0
    preferences = new Map()
    clipboardValue = ''
    clipboardType = 'text/plain'
    splashVisible = true
    statusBarState = { visible: true, style: 'DEFAULT', color: '#FFFFFF', overlays: false }
    keyboardState = { visible: false, resizeMode: 'body', style: 'DEFAULT' }
    networkStatus = { connected: true, connectionType: 'wifi' }
    biometricsState = {
      available: true,
      biometryType: platform === 'ios' ? 'faceId' : 'fingerprint',
      authorized: true,
    }
    geolocationCoords = {
      latitude: 39.9042,
      longitude: 116.4074,
      accuracy: 5,
      altitude: 43,
      altitudeAccuracy: 5,
      heading: 0,
      speed: 0,
    }
    screenReaderEnabled = false
    dialogResponses = { confirm: true, promptValue: '', promptCancelled: false }
    launchUrl = null
    toasts = []
    openedUrls = []
    hapticsHistory = []
    browserOpen = false
    privacyScreenEnabled = false
    keptAwake = false
    textZoom = 1
    orientation = 'portrait-primary'
    filesystem = new Map()
    cookies = new Map()
    contacts = []
    calendars = [{ id: 'cal-default', title: 'Default' }]
    calendarEvents = []
    localNotifications = []
    notificationChannels = []
    audioState = 'idle'
  }

  const dispatchDefault = (
    domain: string,
    method: string,
    opts: Record<string, unknown>,
  ): { ok: true; data: Record<string, unknown> } | { ok: false; code: string; message: string } => {
    const methodSet = validMethods.get(domain)
    if (!methodSet || !methodSet.has(method)) {
      return {
        ok: false,
        code: 'UNIMPLEMENTED',
        message: `Unknown Capacitor call ${domain}.${method}`,
      }
    }

    switch (domain) {
      case 'Preferences': {
        const key = String(opts.key ?? '')
        if (method === 'set') {
          preferences.set(key, String(opts.value ?? ''))
          return { ok: true, data: {} }
        }
        if (method === 'get') {
          return { ok: true, data: { value: preferences.has(key) ? preferences.get(key)! : null } }
        }
        if (method === 'keys') {
          return { ok: true, data: { keys: Array.from(preferences.keys()) } }
        }
        if (method === 'remove') {
          preferences.delete(key)
          return { ok: true, data: {} }
        }
        break
      }

      case 'Clipboard': {
        if (method === 'write') {
          clipboardValue = String(opts.string ?? opts.url ?? opts.image ?? '')
          clipboardType = opts.url ? 'text/uri-list' : 'text/plain'
          return { ok: true, data: {} }
        }
        if (method === 'read') {
          return { ok: true, data: { value: clipboardValue, type: clipboardType } }
        }
        break
      }

      case 'Device': {
        if (method === 'getInfo') {
          return {
            ok: true,
            data: {
              model: platform === 'ios' ? 'iPhone16,1' : platform === 'android' ? 'Pixel 9' : 'Mate 70',
              platform,
              operatingSystem: platform,
              osVersion: platform === 'ios' ? '18.0' : platform === 'android' ? '15' : '5.0',
              manufacturer: platform === 'ios' ? 'Apple' : platform === 'android' ? 'Google' : 'Huawei',
              isVirtual: true,
              memUsed: 128 * 1024 * 1024,
              webViewVersion: '130.0.0',
            },
          }
        }
        if (method === 'getId') {
          return { ok: true, data: { identifier: 'aloka-test-device-id' } }
        }
        if (method === 'getBatteryInfo') {
          return { ok: true, data: { batteryLevel: 0.85, isCharging: true } }
        }
        if (method === 'getLanguageCode') {
          return { ok: true, data: { value: locale.split('-')[0] || 'zh' } }
        }
        if (method === 'getLanguageTag') {
          return { ok: true, data: { value: locale } }
        }
        break
      }

      case 'App': {
        if (method === 'getInfo') {
          return {
            ok: true,
            data: {
              name: 'AlokaTestApp',
              id: 'com.aloka.lynx.test',
              build: buildNumber,
              version: appVersion,
            },
          }
        }
        if (method === 'getState') {
          return { ok: true, data: { isActive: true } }
        }
        if (method === 'getLaunchUrl') {
          return { ok: true, data: { url: launchUrl } }
        }
        break
      }

      case 'AppLauncher': {
        if (method === 'canOpenUrl') return { ok: true, data: { value: true } }
        if (method === 'openUrl') {
          if (typeof opts.url === 'string') openedUrls.push(opts.url)
          return { ok: true, data: { completed: true } }
        }
        break
      }

      case 'Network': {
        return { ok: true, data: { ...networkStatus } }
      }

      case 'Biometrics': {
        if (method === 'isAvailable') {
          return {
            ok: true,
            data: {
              isAvailable: biometricsState.available,
              biometryType: biometricsState.biometryType,
            },
          }
        }
        if (method === 'getBiometryType') {
          return { ok: true, data: { biometryType: biometricsState.biometryType } }
        }
        if (method === 'authenticate') {
          if (!biometricsState.available) {
            return { ok: false, code: 'BIOMETRY_UNAVAILABLE', message: 'Biometrics unavailable' }
          }
          if (!biometricsState.authorized) {
            return { ok: false, code: 'AUTHENTICATION_FAILED', message: 'User authentication failed' }
          }
          return { ok: true, data: { verified: true, authenticated: true } }
        }
        break
      }

      case 'Geolocation': {
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { location: 'granted', coarseLocation: 'granted' } }
        }
        if (method === 'getCurrentPosition') {
          return {
            ok: true,
            data: {
              timestamp: Date.now(),
              coords: { ...geolocationCoords },
            },
          }
        }
        break
      }

      case 'ScreenReader': {
        if (method === 'isEnabled') {
          return { ok: true, data: { value: screenReaderEnabled } }
        }
        if (method === 'speak') {
          const text = String(opts.value ?? opts.text ?? '')
          spokenMessages.push(text)
          return { ok: true, data: { spoken: true, value: text } }
        }
        break
      }

      case 'Haptics': {
        hapticsHistory.push({ method, options: { ...opts }, timestamp: Date.now() })
        if (method === 'getCapabilities') {
          return {
            ok: true,
            data: {
              supported: true,
              amplitudeControl: true,
              predefinedEffects: true,
              composition: true,
            },
          }
        }
        return { ok: true, data: {} }
      }

      case 'SplashScreen': {
        if (method === 'hide') {
          splashVisible = false
          return { ok: true, data: { visible: false } }
        }
        if (method === 'show') {
          splashVisible = true
          return { ok: true, data: { visible: true } }
        }
        break
      }

      case 'StatusBar': {
        if (method === 'getInfo') return { ok: true, data: { ...statusBarState } }
        if (method === 'setStyle') {
          if (typeof opts.style === 'string') statusBarState.style = opts.style
          return { ok: true, data: { ...statusBarState } }
        }
        if (method === 'hide') {
          statusBarState.visible = false
          return { ok: true, data: { ...statusBarState } }
        }
        if (method === 'show') {
          statusBarState.visible = true
          return { ok: true, data: { ...statusBarState } }
        }
        break
      }

      case 'Keyboard': {
        if (method === 'getResizeMode') {
          return { ok: true, data: { mode: keyboardState.resizeMode } }
        }
        if (method === 'setStyle') {
          if (typeof opts.style === 'string') keyboardState.style = opts.style
          return { ok: true, data: { style: keyboardState.style } }
        }
        if (method === 'hide') {
          keyboardState.visible = false
          return { ok: true, data: { hidden: true } }
        }
        break
      }

      case 'Dialog': {
        if (method === 'alert') return { ok: true, data: {} }
        if (method === 'confirm') return { ok: true, data: { value: dialogResponses.confirm } }
        if (method === 'prompt') {
          return {
            ok: true,
            data: {
              value: dialogResponses.promptValue,
              cancelled: dialogResponses.promptCancelled,
            },
          }
        }
        break
      }

      case 'Toast': {
        if (method === 'show') {
          toasts.push({
            text: String(opts.text ?? ''),
            duration: typeof opts.duration === 'string' ? opts.duration : undefined,
            position: typeof opts.position === 'string' ? opts.position : undefined,
            timestamp: Date.now(),
          })
          return { ok: true, data: {} }
        }
        if (method === 'getCapabilities') return { ok: true, data: { supported: true } }
        return { ok: true, data: {} }
      }

      case 'Filesystem': {
        const filePath = String(opts.path ?? '')
        if (method === 'writeFile') {
          filesystem.set(filePath, {
            data: String(opts.data ?? ''),
            isDir: false,
            mtime: Date.now(),
          })
          return { ok: true, data: { uri: `file://${filePath}` } }
        }
        if (method === 'readFile') {
          const entry = filesystem.get(filePath)
          if (!entry || entry.isDir) {
            return { ok: false, code: 'NOT_FOUND', message: `File not found: ${filePath}` }
          }
          return { ok: true, data: { data: entry.data } }
        }
        if (method === 'mkdir') {
          filesystem.set(filePath, { data: '', isDir: true, mtime: Date.now() })
          return { ok: true, data: {} }
        }
        if (method === 'readdir') {
          const prefix = filePath ? (filePath.endsWith('/') ? filePath : `${filePath}/`) : ''
          const files = Array.from(filesystem.entries())
            .filter(([p]) => (prefix ? p.startsWith(prefix) && p !== filePath : true))
            .map(([p, meta]) => ({
              name: prefix ? p.slice(prefix.length) : p,
              type: meta.isDir ? 'directory' : 'file',
              size: meta.data.length,
              mtime: meta.mtime,
              uri: `file://${p}`,
            }))
          return { ok: true, data: { files } }
        }
        if (method === 'stat') {
          const entry = filesystem.get(filePath)
          if (!entry) {
            return { ok: false, code: 'NOT_FOUND', message: `Path not found: ${filePath}` }
          }
          return {
            ok: true,
            data: {
              type: entry.isDir ? 'directory' : 'file',
              size: entry.data.length,
              ctime: entry.mtime,
              mtime: entry.mtime,
              uri: `file://${filePath}`,
            },
          }
        }
        if (method === 'getUri') {
          return { ok: true, data: { uri: `file://${filePath}` } }
        }
        break
      }

      case 'Browser':
      case 'InAppBrowser': {
        if (method === 'open' || method === 'openInWebView') {
          browserOpen = true
          if (typeof opts.url === 'string') openedUrls.push(opts.url)
          return { ok: true, data: { opened: true, browserOpen } }
        }
        if (method === 'close') {
          browserOpen = false
          return { ok: true, data: { closed: true, browserOpen } }
        }
        break
      }

      case 'Contacts': {
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { contacts: 'granted' } }
        }
        if (method === 'save') {
          const id = `contact-${contacts.length + 1}`
          const saved = { id, ...opts }
          contacts.push(saved)
          return { ok: true, data: { contactId: id } }
        }
        if (method === 'find') {
          return { ok: true, data: { contacts: [...contacts] } }
        }
        if (method === 'remove') {
          contacts = contacts.filter((c) => c.id !== opts.contactId)
          return { ok: true, data: {} }
        }
        break
      }

      case 'ActionSheet':
        return { ok: true, data: { index: 0 } }

      case 'Share':
        if (method === 'canShare') return { ok: true, data: { value: true } }
        return { ok: true, data: { activityType: 'com.aloka.test.share' } }

      case 'Camera':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { camera: 'granted', photos: 'granted' } }
        }
        if (method === 'pickImages' || method === 'chooseFromGallery') {
          return {
            ok: true,
            data: { photos: [{ webPath: 'file:///tmp/photo-1.jpg', format: 'jpeg' }] },
          }
        }
        return {
          ok: true,
          data: { webPath: 'file:///tmp/camera-1.jpg', format: 'jpeg', saved: false },
        }

      case 'Audio':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { microphone: 'granted' } }
        }
        if (method === 'record') {
          audioState = 'recording'
          return { ok: true, data: { state: audioState } }
        }
        if (method === 'stopRecording') {
          audioState = 'idle'
          return { ok: true, data: { uri: 'file:///tmp/recording.m4a', durationMs: 1200 } }
        }
        if (method === 'play') {
          audioState = 'playing'
          return { ok: true, data: { state: audioState } }
        }
        if (method === 'stopPlayback') {
          audioState = 'idle'
          return { ok: true, data: { state: audioState } }
        }
        return { ok: true, data: { state: audioState } }

      case 'FileTransfer':
        if (method === 'downloadFile') {
          return { ok: true, data: { path: '/tmp/downloaded.bin', status: 'completed' } }
        }
        if (method === 'getStatus') return { ok: true, data: { status: 'idle' } }
        return { ok: true, data: { cancelled: true } }

      case 'FileViewer':
        return { ok: true, data: { opened: true } }

      case 'CapacitorHttp':
        return {
          ok: true,
          data: {
            status: 200,
            headers: { 'content-type': 'application/json' },
            url: String(opts.url ?? ''),
            data: {},
          },
        }

      case 'CapacitorCookies':
        if (method === 'setCookie') {
          cookies.set(String(opts.key ?? ''), String(opts.value ?? ''))
          return { ok: true, data: {} }
        }
        if (method === 'getCookies') {
          return { ok: true, data: Object.fromEntries(cookies.entries()) }
        }
        if (method === 'clearAllCookies') {
          cookies.clear()
          return { ok: true, data: {} }
        }
        break

      case 'Motion':
        return { ok: true, data: { ok: true } }

      case 'SystemBars':
      case 'SafeArea':
        return { ok: true, data: { applied: true } }

      case 'ScreenOrientation':
        if (method === 'lock' && typeof opts.orientation === 'string') {
          orientation = opts.orientation
        }
        return { ok: true, data: { type: orientation } }

      case 'TextZoom':
        if (method === 'set' && typeof opts.value === 'number') textZoom = opts.value
        return { ok: true, data: { value: textZoom } }

      case 'PrivacyScreen':
        if (method === 'enable') privacyScreenEnabled = true
        if (method === 'disable') privacyScreenEnabled = false
        return { ok: true, data: { enabled: privacyScreenEnabled } }

      case 'Calendar':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { readCalendar: 'granted', writeCalendar: 'granted' } }
        }
        if (method === 'createCalendar') {
          const id = `cal-${calendars.length + 1}`
          calendars.push({ id, title: String(opts.title ?? 'Calendar') })
          return { ok: true, data: { id } }
        }
        if (method === 'listCalendars') return { ok: true, data: { result: [...calendars] } }
        if (method === 'createEvent') {
          const id = `evt-${calendarEvents.length + 1}`
          calendarEvents.push({ id, ...opts })
          return { ok: true, data: { id } }
        }
        if (method === 'findEvents') return { ok: true, data: { result: [...calendarEvents] } }
        if (method === 'deleteEvent') {
          calendarEvents = calendarEvents.filter((e) => e.id !== opts.id)
          return { ok: true, data: {} }
        }
        if (method === 'deleteCalendar') {
          calendars = calendars.filter((c) => c.id !== opts.id)
          return { ok: true, data: {} }
        }
        break

      case 'LocalNotifications':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { display: 'granted' } }
        }
        if (method === 'schedule') {
          const list = Array.isArray(opts.notifications) ? opts.notifications : []
          for (const n of list) localNotifications.push(n as Record<string, unknown>)
          return { ok: true, data: { notifications: list } }
        }
        if (method === 'getPending') return { ok: true, data: { notifications: [...localNotifications] } }
        if (method === 'cancel') {
          const ids = new Set(
            (Array.isArray(opts.notifications) ? opts.notifications : []).map(
              (n) => (n as Record<string, unknown>).id,
            ),
          )
          localNotifications = localNotifications.filter((n) => !ids.has(n.id))
          return { ok: true, data: {} }
        }
        if (method === 'getDeliveredNotifications') return { ok: true, data: { notifications: [] } }
        if (method === 'createChannel') {
          notificationChannels.push({ ...opts })
          return { ok: true, data: {} }
        }
        if (method === 'listChannels') return { ok: true, data: { channels: [...notificationChannels] } }
        break

      case 'PushNotifications':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { receive: 'granted' } }
        }
        return { ok: true, data: { token: 'test-push-token' } }

      case 'CapacitorBarcodeScanner':
        return { ok: true, data: { ScanResult: 'ALOKA-TEST-QR-001', format: 'QR_CODE' } }

      case 'BackgroundRunner':
        if (method === 'checkPermissions' || method === 'requestPermissions') {
          return { ok: true, data: { notifications: 'granted', geolocation: 'granted' } }
        }
        return { ok: true, data: { dispatched: true } }

      case 'KeepAwake':
        if (method === 'isSupported') return { ok: true, data: { isSupported: true } }
        if (method === 'keepAwake') keptAwake = true
        if (method === 'allowSleep') keptAwake = false
        return { ok: true, data: { isKeptAwake: keptAwake } }

      case 'CapacitorSQLite':
        if (method === 'echo') return { ok: true, data: { value: opts.value ?? '' } }
        if (method === 'isAvailable') return { ok: true, data: { available: true } }
        if (method === 'query') return { ok: true, data: { values: [] } }
        if (method === 'run' || method === 'execute') {
          return { ok: true, data: { changes: { changes: 1, lastId: 1 } } }
        }
        return { ok: true, data: { result: true } }
    }

    return { ok: true, data: {} }
  }

  const module: FakeLynxCapacitorModule = {
    handleCall(payloadJSON, callback) {
      let parsed: Record<string, unknown> = {}
      try {
        parsed =
          typeof payloadJSON === 'string'
            ? (JSON.parse(payloadJSON) as Record<string, unknown>)
            : ((payloadJSON ?? {}) as Record<string, unknown>)
      } catch {
        callback(
          JSON.stringify({
            success: false,
            error: { code: 'INVALID_REQUEST', message: 'Invalid JSON payload' },
          }),
        )
        return
      }

      const callbackId = typeof parsed.callbackId === 'string' ? parsed.callbackId : ''
      const pluginId = String(parsed.pluginId ?? '')
      const methodName = String(parsed.methodName ?? '')
      const callOptions =
        parsed.options && typeof parsed.options === 'object' && !Array.isArray(parsed.options)
          ? (parsed.options as Record<string, unknown>)
          : {}

      calls.push({
        callbackId,
        pluginId,
        methodName,
        options: { ...callOptions },
        timestamp: Date.now(),
      })

      const mockKey = `${pluginId}.${methodName}`
      const mockHandler = mocks.get(mockKey)
      if (mockHandler) {
        const respondSuccess = (data: Record<string, unknown> | void) => {
          callback(
            JSON.stringify({
              callbackId,
              pluginId,
              methodName,
              success: true,
              data: data ?? {},
            }),
          )
        }
        const respondError = (err: unknown) => {
          callback(
            JSON.stringify({
              callbackId,
              pluginId,
              methodName,
              success: false,
              error: {
                code: 'MOCK_ERROR',
                message: err instanceof Error ? err.message : String(err),
              },
            }),
          )
        }
        try {
          const out = mockHandler(callOptions)
          if (out && typeof (out as Promise<unknown>).then === 'function') {
            ;(out as Promise<Record<string, unknown> | void>).then(respondSuccess, respondError)
          } else {
            respondSuccess(out as Record<string, unknown> | void)
          }
        } catch (err) {
          respondError(err)
        }
        return
      }

      const result = dispatchDefault(pluginId, methodName, callOptions)
      if (result.ok) {
        callback(
          JSON.stringify({
            callbackId,
            pluginId,
            methodName,
            success: true,
            data: result.data,
          }),
        )
      } else {
        callback(
          JSON.stringify({
            callbackId,
            pluginId,
            methodName,
            success: false,
            error: { code: result.code, message: result.message },
          }),
        )
      }
    },

    getPlatform() {
      return platform
    },

    getPluginHeaders() {
      const headers = Object.entries(TEST_CAPACITOR_CATALOG).map(([name, methods]) => ({
        name,
        methods: methods.map((m) => ({ name: m, rtype: 'promise' })),
      }))
      return JSON.stringify(headers)
    },

    getCapabilityStatus() {
      const entries = Object.entries(TEST_CAPACITOR_CATALOG).map(([name, methods]) => ({
        name,
        methods: [...methods],
        implementedMethods: [...methods],
        state: 'native',
        semanticState: 'native',
        platform,
        contractVersion: '1.2.0',
        hostConfigured: true,
        runtimeAvailability: 'available',
      }))
      return JSON.stringify(entries)
    },
  }

  return {
    module,
    spokenMessages,

    mockMethod(domain: string, method: string, handler: CapacitorMockHandler) {
      const key = `${domain}.${method}`
      mocks.set(key, handler)
      return () => {
        if (mocks.get(key) === handler) {
          mocks.delete(key)
        }
      }
    },

    clearMocks() {
      mocks.clear()
    },

    getCalls(domain?: string, method?: string) {
      return calls
        .filter((call) => (!domain || call.pluginId === domain) && (!method || call.methodName === method))
        .map((call) => ({ ...call, options: { ...call.options } }))
    },

    isSplashVisible() {
      return splashVisible
    },

    getStatusBarState() {
      return { ...statusBarState }
    },

    getKeyboardState() {
      return { ...keyboardState }
    },

    getToastHistory() {
      return toasts.map((item) => ({ ...item }))
    },

    getOpenedUrls() {
      return [...openedUrls]
    },

    getHapticsHistory() {
      return hapticsHistory.map((item) => ({ ...item, options: { ...item.options } }))
    },

    setNetworkStatus(status) {
      networkStatus = {
        connected: Boolean(status.connected),
        connectionType: status.connectionType ?? (status.connected ? 'wifi' : 'none'),
      }
    },

    setGeolocation(coords) {
      geolocationCoords = {
        ...geolocationCoords,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy ?? geolocationCoords.accuracy,
      }
    },

    setBiometricsState(state) {
      biometricsState = {
        available: state.available ?? biometricsState.available,
        biometryType: state.biometryType ?? biometricsState.biometryType,
        authorized: state.authorized ?? biometricsState.authorized,
      }
    },

    setScreenReaderEnabled(enabled) {
      screenReaderEnabled = Boolean(enabled)
    },

    setDialogResponses(responses) {
      dialogResponses = {
        confirm: responses.confirm ?? dialogResponses.confirm,
        promptValue: responses.promptValue ?? dialogResponses.promptValue,
        promptCancelled: responses.promptCancelled ?? dialogResponses.promptCancelled,
      }
    },

    setLaunchUrl(url) {
      launchUrl = url
    },

    emitEvent(payload) {
      adapter.emitGlobalEvent('lynx-capacitor-result', payload)
    },

    reset() {
      resetState()
    },
  }
}
