/**
 * Stateful fakes for all 38 `AngularLynx*` native modules matching
 * `@aloka-lynx/capabilities` (`packages/lynx-capabilities/src/index.ts`) and
 * `@aloka-lynx/web-standards` (`AngularLynxCrypto`, `AngularLynxWebSocket`,
 * `AngularLynxHttpStream`).
 */

export const TEST_ANGULAR_LYNX_MODULE_NAMES = [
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

export type FakeAngularLynxModuleName = (typeof TEST_ANGULAR_LYNX_MODULE_NAMES)[number]

export interface CapabilityCallRecord {
  module: FakeAngularLynxModuleName | string
  method: string
  args: unknown[]
  timestamp: number
}

export interface FakeCapabilitiesHostAdapter {
  emitGlobalEvent(name: string, payload?: unknown): void
}

export interface FakeCapabilitiesOptions {
  platform?: 'ios' | 'android' | 'harmony'
}

export interface FakeLocationSnapshot {
  latitude: number
  longitude: number
  accuracy?: number
  timestamp?: number
}

export interface FakeAccountsController {
  setAppleSignInResult(result: Record<string, unknown>): void
  setAppleCredentialState(state: string): void
  setGoogleSignInAvailable(available: boolean): void
  setGoogleSignInResult(result: Record<string, unknown>): void
  setWebAuthResult(result: Record<string, unknown>): void
  setProducts(products: Array<Record<string, unknown>>): void
  setEntitlements(entitlements: Array<Record<string, unknown>>): void
  pushPurchaseEvent(payload: Record<string, unknown>): void
  setTrackingStatus(status: string): void
  setAdvertisingId(id: string | null): void
  getReviewRequestCount(): number
}

export interface FakeConnectivityController {
  setBluetoothState(state: string): void
  setBluetoothDevices(devices: Array<Record<string, unknown>>): void
  pushBluetoothEvent(payload: Record<string, unknown>): void
  setNfcState(state: string, available?: boolean): void
  queueNfcTag(tag: Record<string, unknown>): void
  setCurrentWifi(network: { ssid: string | null; bssid?: string | null }): void
}

export interface FakeDeviceController {
  goOffline(): void
  goOnline(type?: string, expensive?: boolean): void
  getNetworkStatus(): { connected: boolean; type: string; expensive: boolean }
  isSplashHidden(): boolean
  isFullyDrawn(): boolean
  isBackHandlerEnabled(): boolean
  getColorScheme(): 'light' | 'dark' | 'system'
  getMarkedEvents(): string[]
  getGcCount(): number
  triggerBack(payload?: Record<string, unknown>): void
  triggerBackGesture(payload?: Record<string, unknown>): void
  setClipboardText(text: string): void
  getClipboardText(): string
  getHapticsHistory(): Array<{ kind: string; value?: string; timestamp: number }>
  getScheduledNotifications(): Array<Record<string, unknown>>
  triggerNotificationTap(payload: Record<string, unknown>): void
  setPushToken(token: string): void
  pushRemoteNotification(notification: Record<string, unknown>): void
}

export interface FakeMediaController {
  setBarcodeScanResult(result: Record<string, unknown>): void
  setImagePickerResult(result: Record<string, unknown>): void
  setPhotoCaptureResult(result: Record<string, unknown>): void
  setFilePickerResult(result: Record<string, unknown>): void
  getSavedPhotos(): Array<Record<string, unknown>>
  getSavedFiles(): Array<Record<string, unknown>>
  getAudioPlayerState(): {
    state: string
    url: string | null
    position: number
    duration: number
    rate: number
    volume: number
    metadata: Record<string, unknown>
  }
  pushAudioPlayerEvent(payload: Record<string, unknown>): void
  getAudioRecorderState(): { state: string; uri: string | null; durationMs: number }
  pushAudioRecorderEvent(payload: Record<string, unknown>): void
}

export interface FakePeopleController {
  setContacts(items: Array<Record<string, unknown>>): void
  getContacts(): Array<Record<string, unknown>>
  setContactPickerResult(result: Record<string, unknown>): void
  setCalendarEvents(items: Array<Record<string, unknown>>): void
  getCalendarEvents(): Array<Record<string, unknown>>
}

export interface FakeSensorsController {
  setLocation(loc: FakeLocationSnapshot): void
  pushLocation(loc: FakeLocationSnapshot): void
  setBiometricAuthorized(authorized: boolean): void
  setBiometricsAvailable(available: boolean, biometryType?: string): void
  pushMotionEvent(payload: Record<string, unknown>): void
  setSteps(steps: number): void
  pushStepEvent(steps: number): void
}

export interface FakeSharingController {
  getShareHistory(): Array<Record<string, unknown>>
  pushSharedItem(item: Record<string, unknown>): void
  pushIncomingLink(url: string): void
  getOpenedLinks(): string[]
  getDynamicShortcuts(): Array<{ id: string; title: string; subtitle?: string; route?: string }>
  pushShortcutActivation(shortcut: { id: string; route?: string }): void
}

export interface FakeStorageController {
  readonly secure: Map<string, string>
  readonly local: Map<string, string>
  readonly session: Map<string, string>
  clearAll(): void
}

export interface FakeWebController {
  getWebSocketConnections(): Array<{
    id: number
    url: string
    protocols: string[]
    closed: boolean
    closeCode?: number
    closeReason?: string
  }>
  getSentWebSocketMessages(id?: number): Array<{
    id: number
    data: string
    binary: boolean
    timestamp: number
  }>
  pushWebSocketOpen(id: number, protocol?: string, extensions?: string): void
  pushWebSocketMessage(id: number, data: string, binary?: boolean): void
  pushWebSocketClose(id: number, code?: number, reason?: string, wasClean?: boolean): void
  pushWebSocketError(id: number, message: string): void
  getHttpStreams(): Array<{
    id: number
    url: string
    method: string
    headers: Record<string, string>
    body?: string
    bodyBase64?: string
    cancelled: boolean
  }>
  pushHttpStreamHead(
    id: number,
    status: number,
    headers?: Record<string, string>,
    statusText?: string,
  ): void
  pushHttpStreamChunk(id: number, chunk: string | Uint8Array): void
  pushHttpStreamEnd(id: number): void
  pushHttpStreamError(id: number, message: string): void
}

export interface FakeCapabilitiesController {
  readonly modules: Record<FakeAngularLynxModuleName, Record<string, (...args: unknown[]) => unknown>>
  readonly accounts: FakeAccountsController
  readonly connectivity: FakeConnectivityController
  readonly device: FakeDeviceController
  readonly media: FakeMediaController
  readonly people: FakePeopleController
  readonly sensors: FakeSensorsController
  readonly sharing: FakeSharingController
  readonly storage: FakeStorageController
  readonly web: FakeWebController
  getCalls(moduleName?: FakeAngularLynxModuleName | string): CapabilityCallRecord[]
  mockModuleMethod(
    moduleName: FakeAngularLynxModuleName | string,
    methodName: string,
    handler: (...args: unknown[]) => unknown,
  ): () => void
  reset(): void
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1] ?? 0
    const c = bytes[i + 2] ?? 0
    const triple = (a << 16) | (b << 8) | c
    out += BASE64_CHARS[(triple >> 18) & 0x3f]
    out += BASE64_CHARS[(triple >> 12) & 0x3f]
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 0x3f] : '='
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '='
  }
  return out
}

function utf8ToBytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input)
  }
  const bytes: number[] = []
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i)
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    }
  }
  return new Uint8Array(bytes)
}

function fillRandomBytes(length: number): Uint8Array {
  const safeLen = Math.max(0, Math.floor(Number(length) || 0))
  const buffer = new Uint8Array(safeLen)
  if (safeLen === 0) return buffer

  const webCrypto = (
    globalThis as unknown as {
      crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array }
    }
  ).crypto
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    for (let offset = 0; offset < safeLen; offset += 65536) {
      const slice = buffer.subarray(offset, Math.min(safeLen, offset + 65536))
      webCrypto.getRandomValues(slice)
    }
    return buffer
  }

  const proc = (
    globalThis as unknown as {
      process?: { getBuiltinModule?: (name: string) => { randomBytes?: (n: number) => Uint8Array } }
    }
  ).process
  const nodeCrypto = proc?.getBuiltinModule?.('node:crypto')
  if (nodeCrypto && typeof nodeCrypto.randomBytes === 'function') {
    const raw = nodeCrypto.randomBytes(safeLen)
    buffer.set(raw)
    return buffer
  }

  for (let i = 0; i < safeLen; i += 1) {
    buffer[i] = (i * 31 + 17) & 0xff
  }
  return buffer
}

function packWordsWithLength(bytes: Uint8Array): number[] {
  const len = bytes.byteLength
  const padded = new Uint8Array(Math.ceil(len / 4) * 4)
  padded.set(bytes)
  const words = Array.from(new Uint32Array(padded.buffer))
  words.push(len)
  return words
}

function invokeCb(args: unknown[], result: unknown): void {
  const maybeCb = args[args.length - 1]
  if (typeof maybeCb === 'function') {
    ;(maybeCb as (res: unknown) => void)(result)
  }
}

export function createFakeCapabilities(
  adapter: FakeCapabilitiesHostAdapter,
  options: FakeCapabilitiesOptions = {},
): FakeCapabilitiesController {
  const platform = options.platform ?? 'ios'

  let calls: CapabilityCallRecord[] = []
  const methodOverrides = new Map<string, (...args: unknown[]) => unknown>()

  // Storage
  const secureMap = new Map<string, string>()
  const localMap = new Map<string, string>()
  const sessionMap = new Map<string, string>()

  // Web
  let wsConnections = new Map<
    number,
    { id: number; url: string; protocols: string[]; closed: boolean; closeCode?: number; closeReason?: string }
  >()
  let wsSent: Array<{ id: number; data: string; binary: boolean; timestamp: number }> = []
  let httpStreams = new Map<
    number,
    {
      id: number
      url: string
      method: string
      headers: Record<string, string>
      body?: string
      bodyBase64?: string
      cancelled: boolean
    }
  >()

  // Device & Shell
  let splashHidden = false
  let fullyDrawn = false
  let backHandlerEnabled = false
  let colorScheme: 'light' | 'dark' | 'system' = 'system'
  let markedEvents: string[] = []
  let gcCount = 0
  let networkState = { connected: true, type: 'wifi', expensive: false }
  let clipboardText = ''
  let hapticsHistory: Array<{ kind: string; value?: string; timestamp: number }> = []
  let scheduledNotifications: Array<Record<string, unknown>> = []
  let pushToken = 'aloka-test-push-token'
  let pushQueue: Array<Record<string, unknown>> = []

  // Connectivity
  let bluetoothState = 'poweredOn'
  let bluetoothDevices: Array<Record<string, unknown>> = []
  let nfcState = { state: 'available', available: true }
  let nfcTagQueue: Array<Record<string, unknown>> = []
  let currentWifi: { ssid: string | null; bssid: string | null } = {
    ssid: 'AlokaTestWiFi',
    bssid: '00:11:22:33:44:55',
  }

  // Sensors
  let locationState: FakeLocationSnapshot = {
    latitude: 39.9042,
    longitude: 116.4074,
    accuracy: 5,
    timestamp: Date.now(),
  }
  let watchSeq = 0
  let biometricsAvailable = true
  let biometricsType = platform === 'ios' ? 'faceID' : 'fingerprint'
  let biometricAuthorized = true
  let stepsCount = 1234

  // Media
  let barcodeScanResult: Record<string, unknown> = {
    value: 'ALOKA-QR-2026',
    format: 'qr',
    canceled: false,
  }
  let imagePickerResult: Record<string, unknown> = {
    items: [{ uri: 'file:///tmp/picked-1.jpg', width: 1080, height: 1080, mimeType: 'image/jpeg' }],
    canceled: false,
  }
  let photoCaptureResult: Record<string, unknown> = {
    uri: 'file:///tmp/photo-capture.jpg',
    path: '/tmp/photo-capture.jpg',
    width: 1080,
    height: 1920,
    canceled: false,
  }
  let filePickerResult: Record<string, unknown> = {
    files: [{ name: 'document.pdf', uri: 'file:///tmp/document.pdf', mimeType: 'application/pdf', size: 2048 }],
    canceled: false,
  }
  let savedPhotos: Array<Record<string, unknown>> = []
  let savedFiles: Array<Record<string, unknown>> = []
  let audioPlayerState = {
    state: 'idle',
    url: null as string | null,
    position: 0,
    duration: 180,
    rate: 1,
    volume: 1,
    metadata: {} as Record<string, unknown>,
  }
  let audioRecorderState = {
    state: 'idle',
    uri: null as string | null,
    durationMs: 0,
  }

  // People
  let contactsList: Array<Record<string, unknown>> = [
    { id: 'c-1', givenName: 'Aloka', familyName: 'Tester', phone: '+8613800138000', email: 'test@aloka.dev' },
  ]
  let contactPickerResult: Record<string, unknown> = {
    contact: { id: 'c-1', givenName: 'Aloka', familyName: 'Tester', phone: '+8613800138000' },
    canceled: false,
  }
  let calendarEvents: Array<Record<string, unknown>> = []

  // Sharing & Links
  let shareHistory: Array<Record<string, unknown>> = []
  let sharedTargetQueue: Array<Record<string, unknown>> = []
  let incomingLinksQueue: string[] = []
  let openedLinks: string[] = []
  let dynamicShortcuts: Array<{ id: string; title: string; subtitle?: string; route?: string }> = []
  let shortcutActivationsQueue: Array<{ id: string; route?: string }> = []

  // Accounts
  let webAuthResult: Record<string, unknown> = {
    url: 'aloka://auth/callback?code=test-auth-code',
    canceled: false,
  }
  let appleSignInResult: Record<string, unknown> = {
    user: 'apple-user-001',
    email: 'tester@example.com',
    fullName: 'Aloka Tester',
    identityToken: 'apple-id-token-test',
    authorizationCode: 'apple-auth-code-test',
  }
  let appleCredentialState = 'authorized'
  let googleSignInAvailable = true
  let googleSignInResult: Record<string, unknown> = {
    id: 'google-user-001',
    email: 'tester@gmail.com',
    displayName: 'Aloka Tester',
    idToken: 'google-id-token-test',
  }
  let storeProducts: Array<Record<string, unknown>> = [
    { id: 'pro_monthly', title: 'Pro Monthly', price: '¥18.00', currency: 'CNY' },
  ]
  let storeEntitlements: Array<Record<string, unknown>> = []
  let reviewRequestCount = 0
  let trackingStatus = 'authorized'
  let advertisingId: string | null = '00000000-0000-0000-0000-000000000000'

  const resetAll = (): void => {
    calls = []
    methodOverrides.clear()
    secureMap.clear()
    localMap.clear()
    sessionMap.clear()
    wsConnections = new Map()
    wsSent = []
    httpStreams = new Map()

    splashHidden = false
    fullyDrawn = false
    backHandlerEnabled = false
    colorScheme = 'system'
    markedEvents = []
    gcCount = 0
    networkState = { connected: true, type: 'wifi', expensive: false }
    clipboardText = ''
    hapticsHistory = []
    scheduledNotifications = []
    pushToken = 'aloka-test-push-token'
    pushQueue = []

    bluetoothState = 'poweredOn'
    bluetoothDevices = []
    nfcState = { state: 'available', available: true }
    nfcTagQueue = []
    currentWifi = { ssid: 'AlokaTestWiFi', bssid: '00:11:22:33:44:55' }

    locationState = { latitude: 39.9042, longitude: 116.4074, accuracy: 5, timestamp: Date.now() }
    watchSeq = 0
    biometricsAvailable = true
    biometricsType = platform === 'ios' ? 'faceID' : 'fingerprint'
    biometricAuthorized = true
    stepsCount = 1234

    barcodeScanResult = { value: 'ALOKA-QR-2026', format: 'qr', canceled: false }
    imagePickerResult = {
      items: [{ uri: 'file:///tmp/picked-1.jpg', width: 1080, height: 1080, mimeType: 'image/jpeg' }],
      canceled: false,
    }
    photoCaptureResult = {
      uri: 'file:///tmp/photo-capture.jpg',
      path: '/tmp/photo-capture.jpg',
      width: 1080,
      height: 1920,
      canceled: false,
    }
    filePickerResult = {
      files: [{ name: 'document.pdf', uri: 'file:///tmp/document.pdf', mimeType: 'application/pdf', size: 2048 }],
      canceled: false,
    }
    savedPhotos = []
    savedFiles = []
    audioPlayerState = {
      state: 'idle',
      url: null,
      position: 0,
      duration: 180,
      rate: 1,
      volume: 1,
      metadata: {},
    }
    audioRecorderState = { state: 'idle', uri: null, durationMs: 0 }

    contactsList = [
      { id: 'c-1', givenName: 'Aloka', familyName: 'Tester', phone: '+8613800138000', email: 'test@aloka.dev' },
    ]
    contactPickerResult = {
      contact: { id: 'c-1', givenName: 'Aloka', familyName: 'Tester', phone: '+8613800138000' },
      canceled: false,
    }
    calendarEvents = []

    shareHistory = []
    sharedTargetQueue = []
    incomingLinksQueue = []
    openedLinks = []
    dynamicShortcuts = []
    shortcutActivationsQueue = []

    webAuthResult = { url: 'aloka://auth/callback?code=test-auth-code', canceled: false }
    appleSignInResult = {
      user: 'apple-user-001',
      email: 'tester@example.com',
      fullName: 'Aloka Tester',
      identityToken: 'apple-id-token-test',
      authorizationCode: 'apple-auth-code-test',
    }
    appleCredentialState = 'authorized'
    googleSignInAvailable = true
    googleSignInResult = {
      id: 'google-user-001',
      email: 'tester@gmail.com',
      displayName: 'Aloka Tester',
      idToken: 'google-id-token-test',
    }
    storeProducts = [{ id: 'pro_monthly', title: 'Pro Monthly', price: '¥18.00', currency: 'CNY' }]
    storeEntitlements = []
    reviewRequestCount = 0
    trackingStatus = 'authorized'
    advertisingId = '00000000-0000-0000-0000-000000000000'
  }

  const wrapModule = <T extends Record<string, (...args: unknown[]) => unknown>>(
    moduleName: FakeAngularLynxModuleName,
    raw: T,
  ): Record<string, (...args: unknown[]) => unknown> => {
    const wrapped: Record<string, (...args: unknown[]) => unknown> = {}
    for (const [methodName, impl] of Object.entries(raw)) {
      wrapped[methodName] = (...args: unknown[]) => {
        const recordArgs = args.filter((arg) => typeof arg !== 'function')
        calls.push({
          module: moduleName,
          method: methodName,
          args: recordArgs,
          timestamp: Date.now(),
        })
        const override = methodOverrides.get(`${moduleName}.${methodName}`)
        if (override) {
          return override(...args)
        }
        return impl(...args)
      }
    }
    return wrapped
  }

  const makeStorageModule = (
    moduleName: FakeAngularLynxModuleName,
    store: Map<string, string>,
  ) =>
    wrapModule(moduleName, {
      getItem(key: unknown, ...rest: unknown[]) {
        const k = String(key ?? '')
        invokeCb([key, ...rest], { value: store.has(k) ? store.get(k)! : null })
      },
      setItem(key: unknown, value: unknown, ...rest: unknown[]) {
        store.set(String(key ?? ''), String(value ?? ''))
        invokeCb([key, value, ...rest], { ok: true })
      },
      removeItem(key: unknown, ...rest: unknown[]) {
        store.delete(String(key ?? ''))
        invokeCb([key, ...rest], { ok: true })
      },
      clear(...args: unknown[]) {
        store.clear()
        invokeCb(args, { ok: true })
      },
    })

  const modules: Record<
    FakeAngularLynxModuleName,
    Record<string, (...args: unknown[]) => unknown>
  > = {
    AngularLynxCrypto: wrapModule('AngularLynxCrypto', {
      randomBytes(length: unknown, ...rest: unknown[]) {
        const bytes = fillRandomBytes(Number(length) || 0)
        invokeCb([length, ...rest], { bytes: Array.from(bytes), base64: bytesToBase64(bytes) })
      },
      getRandomBytes(length: unknown, ...rest: unknown[]) {
        const bytes = fillRandomBytes(Number(length) || 0)
        invokeCb([length, ...rest], { bytes: Array.from(bytes), base64: bytesToBase64(bytes) })
      },
      getRandomValues(byteLength: unknown) {
        const bytes = fillRandomBytes(Number(byteLength) || 0)
        return packWordsWithLength(bytes)
      },
    }),

    AngularLynxWebSocket: wrapModule('AngularLynxWebSocket', {
      connect(id: unknown, url: unknown, protocols: unknown = []) {
        const numericId = Number(id)
        wsConnections.set(numericId, {
          id: numericId,
          url: String(url ?? ''),
          protocols: Array.isArray(protocols) ? protocols.map(String) : [],
          closed: false,
        })
      },
      send(id: unknown, data: unknown, isBinary: unknown = false) {
        wsSent.push({
          id: Number(id),
          data: String(data ?? ''),
          binary: Boolean(isBinary),
          timestamp: Date.now(),
        })
      },
      sendText(id: unknown, text: unknown) {
        wsSent.push({
          id: Number(id),
          data: String(text ?? ''),
          binary: false,
          timestamp: Date.now(),
        })
      },
      sendBinary(id: unknown, base64: unknown) {
        wsSent.push({
          id: Number(id),
          data: String(base64 ?? ''),
          binary: true,
          timestamp: Date.now(),
        })
      },
      close(id: unknown, code: unknown = 1000, reason: unknown = '') {
        const conn = wsConnections.get(Number(id))
        if (conn) {
          conn.closed = true
          conn.closeCode = Number(code) || 1000
          conn.closeReason = String(reason ?? '')
        }
      },
      bufferedAmount(_id: unknown) {
        return 0
      },
    }),

    AngularLynxHttpStream: wrapModule('AngularLynxHttpStream', {
      start(id: unknown, arg1: unknown, method?: unknown, headers?: unknown, body?: unknown, bodyBase64?: unknown) {
        const numericId = Number(id)
        if (arg1 && typeof arg1 === 'object' && !Array.isArray(arg1)) {
          const req = arg1 as Record<string, unknown>
          httpStreams.set(numericId, {
            id: numericId,
            url: String(req.url ?? ''),
            method: String(req.method ?? 'GET'),
            headers:
              req.headers && typeof req.headers === 'object'
                ? { ...(req.headers as Record<string, string>) }
                : {},
            body: typeof req.body === 'string' ? req.body : undefined,
            bodyBase64: typeof req.bodyBase64 === 'string' ? req.bodyBase64 : undefined,
            cancelled: false,
          })
        } else {
          httpStreams.set(numericId, {
            id: numericId,
            url: String(arg1 ?? ''),
            method: String(method ?? 'GET'),
            headers:
              headers && typeof headers === 'object'
                ? { ...(headers as Record<string, string>) }
                : {},
            body: typeof body === 'string' ? body : undefined,
            bodyBase64: typeof bodyBase64 === 'string' ? bodyBase64 : undefined,
            cancelled: false,
          })
        }
      },
      cancel(id: unknown) {
        const entry = httpStreams.get(Number(id))
        if (entry) entry.cancelled = true
      },
    }),

    AngularLynxShell: wrapModule('AngularLynxShell', {
      collectGarbage() {
        gcCount += 1
      },
      hideSplashScreen() {
        splashHidden = true
      },
      reportFullyDrawn() {
        fullyDrawn = true
      },
      setBackHandlerEnabled(enabled: unknown) {
        backHandlerEnabled = Boolean(enabled)
      },
      setColorScheme(scheme: unknown) {
        if (scheme === null || scheme === undefined || scheme === 'system') {
          colorScheme = 'system'
        } else if (scheme === 'light' || scheme === 'dark') {
          colorScheme = scheme
        }
      },
      markEvent(name: unknown) {
        markedEvents.push(String(name ?? ''))
      },
    }),

    AngularLynxSecureStorage: makeStorageModule('AngularLynxSecureStorage', secureMap),
    AngularLynxLocalStorage: makeStorageModule('AngularLynxLocalStorage', localMap),
    AngularLynxSessionStorage: makeStorageModule('AngularLynxSessionStorage', sessionMap),

    AngularLynxBluetooth: wrapModule('AngularLynxBluetooth', {
      state(...args: unknown[]) {
        invokeCb(args, { state: bluetoothState })
      },
      getState(...args: unknown[]) {
        invokeCb(args, { state: bluetoothState })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { state: 'granted', granted: true })
      },
      startScan(...args: unknown[]) {
        invokeCb(args, { ok: true, devices: [...bluetoothDevices] })
      },
      stopScan(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      connect(deviceId: unknown, ...rest: unknown[]) {
        invokeCb([deviceId, ...rest], { ok: true, deviceId: String(deviceId ?? ''), connected: true })
      },
      disconnect(deviceId: unknown, ...rest: unknown[]) {
        invokeCb([deviceId, ...rest], { ok: true, deviceId: String(deviceId ?? ''), connected: false })
      },
      discoverServices(deviceId: unknown, ...rest: unknown[]) {
        invokeCb([deviceId, ...rest], { ok: true, deviceId: String(deviceId ?? ''), services: [] })
      },
      read(...args: unknown[]) {
        invokeCb(args, { value: '' })
      },
      write(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      subscribe(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      unsubscribe(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxNfc: wrapModule('AngularLynxNfc', {
      state(...args: unknown[]) {
        invokeCb(args, { ...nfcState })
      },
      getState(...args: unknown[]) {
        invokeCb(args, { ...nfcState })
      },
      start(...args: unknown[]) {
        invokeCb(args, { ok: true, started: true })
      },
      next(...args: unknown[]) {
        const tag = nfcTagQueue.shift() ?? { id: 'nfc-tag-1', records: [] }
        invokeCb(args, tag)
      },
      stop(...args: unknown[]) {
        invokeCb(args, { ok: true, stopped: true })
      },
    }),

    AngularLynxWifi: wrapModule('AngularLynxWifi', {
      currentNetwork(...args: unknown[]) {
        invokeCb(args, { ...currentWifi })
      },
      join(opts: unknown, ...rest: unknown[]) {
        const cfg = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>
        if (typeof cfg.ssid === 'string') {
          currentWifi = { ssid: cfg.ssid, bssid: 'aa:bb:cc:dd:ee:ff' }
        }
        invokeCb([opts, ...rest], { ok: true, ssid: currentWifi.ssid })
      },
      leave(ssid: unknown, ...rest: unknown[]) {
        if (currentWifi.ssid === String(ssid ?? '')) {
          currentWifi = { ssid: null, bssid: null }
        }
        invokeCb([ssid, ...rest], { ok: true })
      },
    }),

    AngularLynxGeolocation: wrapModule('AngularLynxGeolocation', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted', state: 'granted' })
      },
      getState(...args: unknown[]) {
        invokeCb(args, { status: 'granted', state: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted', state: 'granted' })
      },
      requestAlwaysPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted', state: 'granted' })
      },
      getCurrentPosition(...args: unknown[]) {
        invokeCb(args, {
          latitude: locationState.latitude,
          longitude: locationState.longitude,
          accuracy: locationState.accuracy ?? 5,
          timestamp: locationState.timestamp ?? Date.now(),
        })
      },
      watchPosition(...args: unknown[]) {
        watchSeq += 1
        invokeCb(args, { watchId: watchSeq, id: watchSeq })
      },
      startWatch(...args: unknown[]) {
        watchSeq += 1
        invokeCb(args, { watchId: watchSeq, id: watchSeq })
      },
      clearWatch(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stopWatch(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      watchRegion(...args: unknown[]) {
        watchSeq += 1
        invokeCb(args, { watchId: watchSeq, id: watchSeq })
      },
      startRegionWatch(...args: unknown[]) {
        watchSeq += 1
        invokeCb(args, { watchId: watchSeq, id: watchSeq })
      },
      clearRegionWatch(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stopRegionWatch(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxMotion: wrapModule('AngularLynxMotion', {
      availability(...args: unknown[]) {
        invokeCb(args, {
          accelerometer: true,
          gyroscope: true,
          magnetometer: true,
          compass: true,
          deviceMotion: true,
        })
      },
      start(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stop(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxPedometer: wrapModule('AngularLynxPedometer', {
      availability(...args: unknown[]) {
        invokeCb(args, { available: true, stepCounting: true, distance: true })
      },
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      steps(...args: unknown[]) {
        invokeCb(args, { steps: stepsCount })
      },
      start(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      startSteps(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stop(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stopSteps(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      stepsBetween(...args: unknown[]) {
        invokeCb(args, { steps: stepsCount })
      },
    }),

    AngularLynxBiometrics: wrapModule('AngularLynxBiometrics', {
      availability(...args: unknown[]) {
        invokeCb(args, {
          available: biometricsAvailable,
          biometryType: biometricsType,
          types: biometricsAvailable ? [biometricsType] : [],
        })
      },
      authenticate(...args: unknown[]) {
        if (!biometricsAvailable) {
          invokeCb(args, {
            error: 'unavailable',
            message: 'Biometrics not available',
            authenticated: false,
            success: false,
          })
          return
        }
        if (!biometricAuthorized) {
          invokeCb(args, {
            error: 'authentication_failed',
            message: 'Biometric authentication rejected',
            authenticated: false,
            success: false,
          })
          return
        }
        invokeCb(args, { authenticated: true, success: true })
      },
    }),

    AngularLynxBarcodeScanner: wrapModule('AngularLynxBarcodeScanner', {
      scan(...args: unknown[]) {
        invokeCb(args, { ...barcodeScanResult })
      },
    }),

    AngularLynxAudioPlayer: wrapModule('AngularLynxAudioPlayer', {
      load(opts: unknown, ...rest: unknown[]) {
        const cfg = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>
        audioPlayerState.url = typeof cfg.url === 'string' ? cfg.url : null
        audioPlayerState.position = 0
        audioPlayerState.state = cfg.autoplay ? 'playing' : 'paused'
        if (cfg.title || cfg.artist || cfg.artwork) {
          audioPlayerState.metadata = {
            title: cfg.title,
            artist: cfg.artist,
            artwork: cfg.artwork,
          }
        }
        invokeCb([opts, ...rest], { ok: true, state: audioPlayerState.state })
      },
      play(...args: unknown[]) {
        audioPlayerState.state = 'playing'
        invokeCb(args, { ok: true, state: audioPlayerState.state })
      },
      pause(...args: unknown[]) {
        audioPlayerState.state = 'paused'
        invokeCb(args, { ok: true, state: audioPlayerState.state })
      },
      stop(...args: unknown[]) {
        audioPlayerState.state = 'stopped'
        audioPlayerState.position = 0
        invokeCb(args, { ok: true, state: audioPlayerState.state })
      },
      seek(target: unknown, ...rest: unknown[]) {
        const pos =
          typeof target === 'number'
            ? target
            : typeof (target as Record<string, unknown> | undefined)?.position === 'number'
              ? Number((target as Record<string, unknown>).position)
              : 0
        audioPlayerState.position = pos
        invokeCb([target, ...rest], { ok: true, position: pos })
      },
      setRate(rate: unknown, ...rest: unknown[]) {
        audioPlayerState.rate = Number(rate) || 1
        invokeCb([rate, ...rest], { ok: true, rate: audioPlayerState.rate })
      },
      setVolume(volume: unknown, ...rest: unknown[]) {
        audioPlayerState.volume = Number(volume)
        invokeCb([volume, ...rest], { ok: true, volume: audioPlayerState.volume })
      },
      setMetadata(meta: unknown, ...rest: unknown[]) {
        audioPlayerState.metadata =
          meta && typeof meta === 'object' ? { ...(meta as Record<string, unknown>) } : {}
        invokeCb([meta, ...rest], { ok: true })
      },
      state(...args: unknown[]) {
        invokeCb(args, {
          state: audioPlayerState.state,
          position: audioPlayerState.position,
          duration: audioPlayerState.duration,
        })
      },
    }),

    AngularLynxAudioRecorder: wrapModule('AngularLynxAudioRecorder', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      start(...args: unknown[]) {
        audioRecorderState = { state: 'recording', uri: 'file:///tmp/rec.m4a', durationMs: 0 }
        invokeCb(args, { ok: true, state: 'recording' })
      },
      pause(...args: unknown[]) {
        audioRecorderState.state = 'paused'
        invokeCb(args, { ok: true, state: 'paused' })
      },
      resume(...args: unknown[]) {
        audioRecorderState.state = 'recording'
        invokeCb(args, { ok: true, state: 'recording' })
      },
      stop(...args: unknown[]) {
        const uri = audioRecorderState.uri ?? 'file:///tmp/rec.m4a'
        audioRecorderState = { state: 'idle', uri, durationMs: 1500 }
        invokeCb(args, { uri, path: '/tmp/rec.m4a', durationMs: 1500 })
      },
    }),

    AngularLynxNetwork: wrapModule('AngularLynxNetwork', {
      status(...args: unknown[]) {
        invokeCb(args, { ...networkState })
      },
    }),

    AngularLynxHaptics: wrapModule('AngularLynxHaptics', {
      impact(style: unknown, ...rest: unknown[]) {
        hapticsHistory.push({ kind: 'impact', value: String(style ?? 'medium'), timestamp: Date.now() })
        invokeCb([style, ...rest], { ok: true })
      },
      notification(type: unknown, ...rest: unknown[]) {
        hapticsHistory.push({
          kind: 'notification',
          value: String(type ?? 'success'),
          timestamp: Date.now(),
        })
        invokeCb([type, ...rest], { ok: true })
      },
      selection(...args: unknown[]) {
        hapticsHistory.push({ kind: 'selection', timestamp: Date.now() })
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxClipboard: wrapModule('AngularLynxClipboard', {
      getText(...args: unknown[]) {
        invokeCb(args, { text: clipboardText || null, value: clipboardText || null })
      },
      getString(...args: unknown[]) {
        invokeCb(args, { text: clipboardText || null, value: clipboardText || null })
      },
      setText(text: unknown, ...rest: unknown[]) {
        clipboardText = String(text ?? '')
        invokeCb([text, ...rest], { ok: true })
      },
      setString(text: unknown, ...rest: unknown[]) {
        clipboardText = String(text ?? '')
        invokeCb([text, ...rest], { ok: true })
      },
      hasText(...args: unknown[]) {
        invokeCb(args, { hasText: clipboardText.length > 0 })
      },
    }),

    AngularLynxNotifications: wrapModule('AngularLynxNotifications', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      schedule(opts: unknown, ...rest: unknown[]) {
        if (opts && typeof opts === 'object') {
          scheduledNotifications.push({ ...(opts as Record<string, unknown>) })
        }
        invokeCb([opts, ...rest], { ok: true })
      },
      cancel(opts: unknown, ...rest: unknown[]) {
        const id =
          typeof opts === 'string'
            ? opts
            : String((opts as Record<string, unknown> | undefined)?.id ?? '')
        scheduledNotifications = scheduledNotifications.filter((n) => String(n.id ?? '') !== id)
        invokeCb([opts, ...rest], { ok: true })
      },
      cancelAll(...args: unknown[]) {
        scheduledNotifications = []
        invokeCb(args, { ok: true })
      },
      pending(...args: unknown[]) {
        invokeCb(args, { notifications: [...scheduledNotifications] })
      },
    }),

    AngularLynxPush: wrapModule('AngularLynxPush', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      register(...args: unknown[]) {
        invokeCb(args, { token: pushToken })
      },
      unregister(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
      takeNotifications(...args: unknown[]) {
        const taken = [...pushQueue]
        pushQueue = []
        invokeCb(args, { notifications: taken })
      },
      take(...args: unknown[]) {
        const taken = [...pushQueue]
        pushQueue = []
        invokeCb(args, { notifications: taken })
      },
    }),

    AngularLynxImagePicker: wrapModule('AngularLynxImagePicker', {
      pick(...args: unknown[]) {
        invokeCb(args, { ...imagePickerResult })
      },
      takePhoto(...args: unknown[]) {
        invokeCb(args, { ...photoCaptureResult })
      },
      recover(...args: unknown[]) {
        invokeCb(args, { canceled: false, items: [] })
      },
    }),

    AngularLynxPhotoLibrary: wrapModule('AngularLynxPhotoLibrary', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      save(opts: unknown, ...rest: unknown[]) {
        if (opts && typeof opts === 'object') {
          savedPhotos.push({ ...(opts as Record<string, unknown>) })
        }
        invokeCb([opts, ...rest], { ok: true, saved: true })
      },
    }),

    AngularLynxFilePicker: wrapModule('AngularLynxFilePicker', {
      pick(...args: unknown[]) {
        invokeCb(args, { ...filePickerResult })
      },
      save(opts: unknown, ...rest: unknown[]) {
        if (opts && typeof opts === 'object') {
          savedFiles.push({ ...(opts as Record<string, unknown>) })
        }
        invokeCb([opts, ...rest], { ok: true, saved: true })
      },
      recover(...args: unknown[]) {
        invokeCb(args, { ok: true, files: [] })
      },
    }),

    AngularLynxContacts: wrapModule('AngularLynxContacts', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      getAll(opts: unknown, ...rest: unknown[]) {
        const cfg = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>
        const query = typeof cfg.query === 'string' ? cfg.query.trim().toLowerCase() : ''
        const filtered = query
          ? contactsList.filter((c) => JSON.stringify(c).toLowerCase().includes(query))
          : contactsList
        const limit = typeof cfg.limit === 'number' ? cfg.limit : filtered.length
        invokeCb([opts, ...rest], { contacts: filtered.slice(0, limit) })
      },
      save(contact: unknown, ...rest: unknown[]) {
        const id = `c-${contactsList.length + 1}`
        const item = { id, ...(contact && typeof contact === 'object' ? (contact as Record<string, unknown>) : {}) }
        contactsList.push(item)
        invokeCb([contact, ...rest], { ok: true, id })
      },
    }),

    AngularLynxContactPicker: wrapModule('AngularLynxContactPicker', {
      pick(...args: unknown[]) {
        invokeCb(args, { ...contactPickerResult })
      },
    }),

    AngularLynxCalendar: wrapModule('AngularLynxCalendar', {
      permission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: 'granted' })
      },
      addEvent(evt: unknown, ...rest: unknown[]) {
        const id = `cal-evt-${calendarEvents.length + 1}`
        const record = { id, ...(evt && typeof evt === 'object' ? (evt as Record<string, unknown>) : {}) }
        calendarEvents.push(record)
        invokeCb([evt, ...rest], { ok: true, id })
      },
      events(range: unknown, ...rest: unknown[]) {
        const cfg = (range && typeof range === 'object' ? range : {}) as Record<string, unknown>
        const start = typeof cfg.startDate === 'number' ? cfg.startDate : -Infinity
        const end = typeof cfg.endDate === 'number' ? cfg.endDate : Infinity
        const matched = calendarEvents.filter((e) => {
          const s = Number(e.startDate ?? 0)
          return s >= start && s <= end
        })
        invokeCb([range, ...rest], { events: matched })
      },
      saveEvent(evt: unknown, ...rest: unknown[]) {
        const obj = (evt && typeof evt === 'object' ? evt : {}) as Record<string, unknown>
        const id = typeof obj.id === 'string' && obj.id ? obj.id : `cal-evt-${calendarEvents.length + 1}`
        const idx = calendarEvents.findIndex((e) => e.id === id)
        const saved = { ...obj, id }
        if (idx >= 0) calendarEvents[idx] = saved
        else calendarEvents.push(saved)
        invokeCb([evt, ...rest], { ok: true, id })
      },
      deleteEvent(eventId: unknown, ...rest: unknown[]) {
        const id = String(eventId ?? '')
        calendarEvents = calendarEvents.filter((e) => String(e.id ?? '') !== id)
        invokeCb([eventId, ...rest], { ok: true })
      },
    }),

    AngularLynxShare: wrapModule('AngularLynxShare', {
      share(opts: unknown, ...rest: unknown[]) {
        if (opts && typeof opts === 'object') {
          shareHistory.push({ ...(opts as Record<string, unknown>) })
        }
        invokeCb([opts, ...rest], { shared: true, dismissed: false })
      },
    }),

    AngularLynxShareTarget: wrapModule('AngularLynxShareTarget', {
      take(...args: unknown[]) {
        const items = [...sharedTargetQueue]
        sharedTargetQueue = []
        invokeCb(args, { items })
      },
    }),

    AngularLynxLinking: wrapModule('AngularLynxLinking', {
      openURL(url: unknown, ...rest: unknown[]) {
        openedLinks.push(String(url ?? ''))
        invokeCb([url, ...rest], { opened: true })
      },
      openInApp(url: unknown, ...rest: unknown[]) {
        openedLinks.push(String(url ?? ''))
        invokeCb([url, ...rest], { opened: true })
      },
      canOpenURL(_url: unknown, ...rest: unknown[]) {
        invokeCb([_url, ...rest], { canOpen: true })
      },
      openAppSettings(...args: unknown[]) {
        openedLinks.push('app-settings:')
        invokeCb(args, { opened: true })
      },
      openMailApp(...args: unknown[]) {
        openedLinks.push('mailto:')
        invokeCb(args, { opened: true })
      },
      takeURLs(...args: unknown[]) {
        const urls = [...incomingLinksQueue]
        incomingLinksQueue = []
        invokeCb(args, { urls })
      },
    }),

    AngularLynxShortcuts: wrapModule('AngularLynxShortcuts', {
      setDynamic(items: unknown, ...rest: unknown[]) {
        dynamicShortcuts = Array.isArray(items)
          ? items.map((item) => ({ ...(item as { id: string; title: string; subtitle?: string; route?: string }) }))
          : []
        invokeCb([items, ...rest], { ok: true })
      },
      take(...args: unknown[]) {
        const list = [...shortcutActivationsQueue]
        shortcutActivationsQueue = []
        invokeCb(args, { shortcuts: list })
      },
    }),

    AngularLynxWebAuth: wrapModule('AngularLynxWebAuth', {
      start(...args: unknown[]) {
        invokeCb(args, { ...webAuthResult })
      },
    }),

    AngularLynxAppleSignIn: wrapModule('AngularLynxAppleSignIn', {
      signIn(...args: unknown[]) {
        invokeCb(args, { ...appleSignInResult })
      },
      credentialState(...args: unknown[]) {
        invokeCb(args, { state: appleCredentialState })
      },
    }),

    AngularLynxGoogleSignIn: wrapModule('AngularLynxGoogleSignIn', {
      available(...args: unknown[]) {
        invokeCb(args, { available: googleSignInAvailable })
      },
      signIn(...args: unknown[]) {
        invokeCb(args, { ...googleSignInResult })
      },
      signOut(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxPurchases: wrapModule('AngularLynxPurchases', {
      products(opts: unknown, ...rest: unknown[]) {
        const cfg = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>
        const ids = Array.isArray(cfg.ids) ? cfg.ids.map(String) : []
        const list =
          ids.length > 0
            ? storeProducts.filter((p) => ids.includes(String(p.id ?? '')))
            : [...storeProducts]
        invokeCb([opts, ...rest], { products: list })
      },
      purchase(opts: unknown, ...rest: unknown[]) {
        const cfg = (opts && typeof opts === 'object' ? opts : {}) as Record<string, unknown>
        const productId = String(cfg.id ?? 'pro_monthly')
        const tx = {
          transactionId: `tx-${Date.now()}`,
          productId,
          active: true,
        }
        storeEntitlements.push(tx)
        invokeCb([opts, ...rest], { ok: true, ...tx })
      },
      entitlements(...args: unknown[]) {
        invokeCb(args, { entitlements: [...storeEntitlements] })
      },
      restore(...args: unknown[]) {
        invokeCb(args, { entitlements: [...storeEntitlements] })
      },
      finish(...args: unknown[]) {
        invokeCb(args, { ok: true })
      },
    }),

    AngularLynxStoreReview: wrapModule('AngularLynxStoreReview', {
      request(...args: unknown[]) {
        reviewRequestCount += 1
        invokeCb(args, { requested: true })
      },
    }),

    AngularLynxTracking: wrapModule('AngularLynxTracking', {
      status(...args: unknown[]) {
        invokeCb(args, { status: trackingStatus })
      },
      requestPermission(...args: unknown[]) {
        invokeCb(args, { status: trackingStatus })
      },
      request(...args: unknown[]) {
        invokeCb(args, { status: trackingStatus })
      },
      advertisingId(...args: unknown[]) {
        invokeCb(args, { id: advertisingId })
      },
    }),
  }

  const accounts: FakeAccountsController = {
    setAppleSignInResult(result) {
      appleSignInResult = { ...result }
    },
    setAppleCredentialState(state) {
      appleCredentialState = state
    },
    setGoogleSignInAvailable(available) {
      googleSignInAvailable = available
    },
    setGoogleSignInResult(result) {
      googleSignInResult = { ...result }
    },
    setWebAuthResult(result) {
      webAuthResult = { ...result }
    },
    setProducts(products) {
      storeProducts = products.map((p) => ({ ...p }))
    },
    setEntitlements(entitlements) {
      storeEntitlements = entitlements.map((e) => ({ ...e }))
    },
    pushPurchaseEvent(payload) {
      adapter.emitGlobalEvent('angularLynxPurchases', payload)
    },
    setTrackingStatus(status) {
      trackingStatus = status
    },
    setAdvertisingId(id) {
      advertisingId = id
    },
    getReviewRequestCount() {
      return reviewRequestCount
    },
  }

  const connectivity: FakeConnectivityController = {
    setBluetoothState(state) {
      bluetoothState = state
    },
    setBluetoothDevices(devices) {
      bluetoothDevices = devices.map((d) => ({ ...d }))
    },
    pushBluetoothEvent(payload) {
      adapter.emitGlobalEvent('angularLynxBluetooth', payload)
    },
    setNfcState(state, available = state === 'available') {
      nfcState = { state, available }
    },
    queueNfcTag(tag) {
      nfcTagQueue.push({ ...tag })
    },
    setCurrentWifi(network) {
      currentWifi = { ssid: network.ssid, bssid: network.bssid ?? null }
    },
  }

  const device: FakeDeviceController = {
    goOffline() {
      networkState = { connected: false, type: 'none', expensive: false }
      adapter.emitGlobalEvent('angularLynxNetwork', { ...networkState })
    },
    goOnline(type = 'wifi', expensive = false) {
      networkState = { connected: true, type, expensive }
      adapter.emitGlobalEvent('angularLynxNetwork', { ...networkState })
    },
    getNetworkStatus() {
      return { ...networkState }
    },
    isSplashHidden() {
      return splashHidden
    },
    isFullyDrawn() {
      return fullyDrawn
    },
    isBackHandlerEnabled() {
      return backHandlerEnabled
    },
    getColorScheme() {
      return colorScheme
    },
    getMarkedEvents() {
      return [...markedEvents]
    },
    getGcCount() {
      return gcCount
    },
    triggerBack(payload = {}) {
      adapter.emitGlobalEvent('angularLynxBack', payload)
    },
    triggerBackGesture(payload = {}) {
      adapter.emitGlobalEvent('angularLynxBackGesture', payload)
    },
    setClipboardText(text) {
      clipboardText = text
    },
    getClipboardText() {
      return clipboardText
    },
    getHapticsHistory() {
      return hapticsHistory.map((h) => ({ ...h }))
    },
    getScheduledNotifications() {
      return scheduledNotifications.map((n) => ({ ...n }))
    },
    triggerNotificationTap(payload) {
      adapter.emitGlobalEvent('angularLynxNotificationTap', payload)
    },
    setPushToken(token) {
      pushToken = token
    },
    pushRemoteNotification(notification) {
      const copy = { ...notification }
      pushQueue.push(copy)
      adapter.emitGlobalEvent('angularLynxPush', copy)
    },
  }

  const media: FakeMediaController = {
    setBarcodeScanResult(result) {
      barcodeScanResult = { ...result }
    },
    setImagePickerResult(result) {
      imagePickerResult = { ...result }
    },
    setPhotoCaptureResult(result) {
      photoCaptureResult = { ...result }
    },
    setFilePickerResult(result) {
      filePickerResult = { ...result }
    },
    getSavedPhotos() {
      return savedPhotos.map((p) => ({ ...p }))
    },
    getSavedFiles() {
      return savedFiles.map((f) => ({ ...f }))
    },
    getAudioPlayerState() {
      return { ...audioPlayerState, metadata: { ...audioPlayerState.metadata } }
    },
    pushAudioPlayerEvent(payload) {
      adapter.emitGlobalEvent('angularLynxAudioPlayer', payload)
    },
    getAudioRecorderState() {
      return { ...audioRecorderState }
    },
    pushAudioRecorderEvent(payload) {
      adapter.emitGlobalEvent('angularLynxAudioRecorder', payload)
    },
  }

  const people: FakePeopleController = {
    setContacts(items) {
      contactsList = items.map((c) => ({ ...c }))
    },
    getContacts() {
      return contactsList.map((c) => ({ ...c }))
    },
    setContactPickerResult(result) {
      contactPickerResult = { ...result }
    },
    setCalendarEvents(items) {
      calendarEvents = items.map((e) => ({ ...e }))
    },
    getCalendarEvents() {
      return calendarEvents.map((e) => ({ ...e }))
    },
  }

  const sensors: FakeSensorsController = {
    setLocation(loc) {
      locationState = {
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: loc.accuracy ?? locationState.accuracy ?? 5,
        timestamp: loc.timestamp ?? Date.now(),
      }
    },
    pushLocation(loc) {
      sensors.setLocation(loc)
      adapter.emitGlobalEvent('angularLynxGeolocation', { ...locationState })
    },
    setBiometricAuthorized(authorized) {
      biometricAuthorized = Boolean(authorized)
    },
    setBiometricsAvailable(available, biometryType) {
      biometricsAvailable = Boolean(available)
      if (biometryType !== undefined) biometricsType = biometryType
    },
    pushMotionEvent(payload) {
      adapter.emitGlobalEvent('angularLynxMotion', payload)
    },
    setSteps(steps) {
      stepsCount = steps
    },
    pushStepEvent(steps) {
      stepsCount = steps
      adapter.emitGlobalEvent('angularLynxSteps', { steps, timestamp: Date.now() })
    },
  }

  const sharing: FakeSharingController = {
    getShareHistory() {
      return shareHistory.map((item) => ({ ...item }))
    },
    pushSharedItem(item) {
      const copy = { ...item }
      sharedTargetQueue.push(copy)
      adapter.emitGlobalEvent('angularLynxShare', copy)
    },
    pushIncomingLink(url) {
      incomingLinksQueue.push(url)
      adapter.emitGlobalEvent('angularLynxURL', { url })
    },
    getOpenedLinks() {
      return [...openedLinks]
    },
    getDynamicShortcuts() {
      return dynamicShortcuts.map((s) => ({ ...s }))
    },
    pushShortcutActivation(shortcut) {
      const copy = { ...shortcut }
      shortcutActivationsQueue.push(copy)
      adapter.emitGlobalEvent('angularLynxShortcut', copy)
    },
  }

  const storage: FakeStorageController = {
    secure: secureMap,
    local: localMap,
    session: sessionMap,
    clearAll() {
      secureMap.clear()
      localMap.clear()
      sessionMap.clear()
    },
  }

  const web: FakeWebController = {
    getWebSocketConnections() {
      return Array.from(wsConnections.values()).map((c) => ({
        ...c,
        protocols: [...c.protocols],
      }))
    },
    getSentWebSocketMessages(id?: number) {
      return wsSent
        .filter((msg) => id === undefined || msg.id === id)
        .map((msg) => ({ ...msg }))
    },
    pushWebSocketOpen(id, protocol = '', extensions = '') {
      adapter.emitGlobalEvent('angularLynxWebSocket', {
        type: 'open',
        id,
        protocol,
        extensions,
      })
    },
    pushWebSocketMessage(id, data, binary = false) {
      adapter.emitGlobalEvent('angularLynxWebSocket', {
        type: 'message',
        id,
        data,
        binary,
      })
    },
    pushWebSocketClose(id, code = 1000, reason = '', wasClean = true) {
      const conn = wsConnections.get(id)
      if (conn) {
        conn.closed = true
        conn.closeCode = code
        conn.closeReason = reason
      }
      adapter.emitGlobalEvent('angularLynxWebSocket', {
        type: 'close',
        id,
        code,
        reason,
        wasClean,
      })
    },
    pushWebSocketError(id, message) {
      adapter.emitGlobalEvent('angularLynxWebSocket', {
        type: 'error',
        id,
        message,
      })
    },
    getHttpStreams() {
      return Array.from(httpStreams.values()).map((s) => ({
        ...s,
        headers: { ...s.headers },
      }))
    },
    pushHttpStreamHead(id, status, headers = {}, statusText = 'OK') {
      adapter.emitGlobalEvent('angularLynxHttpStream', {
        type: 'head',
        id,
        status,
        statusText,
        headers,
      })
    },
    pushHttpStreamChunk(id, chunk) {
      const bytes = typeof chunk === 'string' ? utf8ToBytes(chunk) : chunk
      adapter.emitGlobalEvent('angularLynxHttpStream', {
        type: 'chunk',
        id,
        base64: bytesToBase64(bytes),
      })
    },
    pushHttpStreamEnd(id) {
      adapter.emitGlobalEvent('angularLynxHttpStream', {
        type: 'end',
        id,
      })
    },
    pushHttpStreamError(id, message) {
      adapter.emitGlobalEvent('angularLynxHttpStream', {
        type: 'error',
        id,
        message,
      })
    },
  }

  return {
    modules,
    accounts,
    connectivity,
    device,
    media,
    people,
    sensors,
    sharing,
    storage,
    web,

    getCalls(moduleName) {
      return calls
        .filter((call) => !moduleName || call.module === moduleName)
        .map((call) => ({ ...call, args: [...call.args] }))
    },

    mockModuleMethod(moduleName, methodName, handler) {
      const key = `${moduleName}.${methodName}`
      methodOverrides.set(key, handler)
      return () => {
        if (methodOverrides.get(key) === handler) {
          methodOverrides.delete(key)
        }
      }
    },

    reset() {
      resetAll()
    },
  }
}
