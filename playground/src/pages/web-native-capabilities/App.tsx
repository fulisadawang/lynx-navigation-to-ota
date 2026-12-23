import {
  runOnBackground,
  runOnMainThread,
  useEffect,
  useRef,
  useState,
} from '@lynx-js/react'
import {
  installCrypto,
  installWebSocket,
  LynxEventSource,
  LynxReadableStream,
  LynxTextDecoder,
  LynxTextEncoder,
  LynxWebSocket,
  seedRandomPool,
  streamFetch,
  randomUUID,
  getRandomValues,
  structuredClonePolyfill,
} from '../../lib/web-standards/index.js'
import {
  angularShell,
  biometrics,
  bluetooth,
  clipboard,
  getLynxCapacitorCapabilitySummary,
  haptics,
  linking,
  localStorageBridge,
  motion,
  networkStatus,
  nfc,
  pedometer,
  probeRegisteredModules,
  secureStorage,
  sessionStorageBridge,
  storeReview,
  tracking,
  type CapabilityCategory,
  type CapacitorCapabilitySummary,
} from '../../lib/angularLynxCapabilities.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

type CheckState = 'running' | 'pass' | 'fail' | 'ready'

interface CheckItem {
  status: CheckState
  summary: string
  detail: string
}

interface ModuleProbeItem {
  name: string
  category: CapabilityCategory
  available: boolean
}

interface MainThreadCryptoPayload {
  ok: boolean
  summary: string
  detail: string
  seedWords: number[]
}

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

let mainThreadCryptoListener: ((payload: MainThreadCryptoPayload) => void) | null = null

function emitMainThreadCryptoResult(payload: MainThreadCryptoPayload) {
  'background only'
  mainThreadCryptoListener?.(payload)
}

function runMainThreadCryptoCheck() {
  'main thread'
  try {
    const mtsLynx = lynx as unknown as {
      module?: (name: string) => { invoke?: (method: string, ...args: unknown[]) => unknown } | undefined
    }
    const cryptoMod = typeof mtsLynx.module === 'function' ? mtsLynx.module('AngularLynxCrypto') : undefined
    if (!cryptoMod || typeof cryptoMod.invoke !== 'function') {
      runOnBackground(emitMainThreadCryptoResult)({
        ok: false,
        summary: 'MT Crypto: FAIL',
        detail: 'lynx.module("AngularLynxCrypto") unavailable on main thread',
        seedWords: [],
      })
      return
    }

    const rawSample = cryptoMod.invoke('getRandomValues', 16) as number[] | undefined
    if (!Array.isArray(rawSample) || rawSample.length < 5) {
      runOnBackground(emitMainThreadCryptoResult)({
        ok: false,
        summary: 'MT Crypto: FAIL',
        detail: `unexpected words length=${Array.isArray(rawSample) ? rawSample.length : 'non-array'}`,
        seedWords: [],
      })
      return
    }

    const byteLen = rawSample[rawSample.length - 1] >>> 0
    if (byteLen !== 16) {
      runOnBackground(emitMainThreadCryptoResult)({
        ok: false,
        summary: 'MT Crypto: FAIL',
        detail: `trailing byteLength mismatch: expected 16, got ${byteLen}`,
        seedWords: [],
      })
      return
    }

    const bytes = new Uint8Array(16)
    let nonZero = 0
    for (let i = 0; i < 16; i += 1) {
      const b = (rawSample[i >>> 2] >>> ((i & 3) * 8)) & 0xff
      bytes[i] = b
      if (b !== 0) nonZero += 1
    }

    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const uuid =
      `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`

    const rawSeedWords = cryptoMod.invoke('getRandomValues', 512) as number[] | undefined
    const seedWords: number[] = Array.isArray(rawSeedWords)
      ? Array.from(rawSeedWords, (v) => Number(v))
      : []
    runOnBackground(emitMainThreadCryptoResult)({
      ok: nonZero > 0 && seedWords.length > 16,
      summary: nonZero > 0 ? 'MT Crypto: PASS' : 'MT Crypto: FAIL',
      detail: `uuid=${uuid} (nonZero=${nonZero}/16, seedWords=${seedWords.length})`,
      seedWords,
    })
  } catch (error) {
    runOnBackground(emitMainThreadCryptoResult)({
      ok: false,
      summary: 'MT Crypto: FAIL',
      detail: String(error),
      seedWords: [],
    })
  }
}

function compactJSON(value: unknown): string {
  try {
    const raw = JSON.stringify(value)
    return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw
  } catch {
    return String(value)
  }
}

function badgeClass(status: CheckState): string {
  return `wn-badge wn-badge--${status}`
}

function badgeTextClass(status: CheckState): string {
  return `wn-badge-text wn-badge-text--${status}`
}

function badgeLabel(status: CheckState): string {
  switch (status) {
    case 'pass': return 'PASS'
    case 'fail': return 'FAIL'
    case 'ready': return 'READY'
    default: return 'RUN'
  }
}

function hasNativeModule(name: string): boolean {
  try {
    const fromGlobal = (globalThis as unknown as { NativeModules?: Record<string, unknown> })
      .NativeModules
    if (fromGlobal && typeof fromGlobal === 'object' && fromGlobal[name]) {
      return true
    }
  } catch {
    // Ignore global lookup error.
  }
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules) {
      const table = NativeModules as unknown as Record<string, unknown>
      if (table[name]) return true
    }
  } catch {
    // Ignore closure lookup error.
  }
  return false
}

const TEXT_CODEC_SAMPLE = '你好 Lynx 🚀 AI流式'

function runTextCodecCheck(): CheckItem {
  try {
    const encoder = new LynxTextEncoder()
    const encoded = encoder.encode(TEXT_CODEC_SAMPLE)
    // Split into alternating 1-byte / 2-byte chunks so 3-byte Chinese chars and 4-byte emoji
    // are intentionally split across chunk boundaries.
    const chunks: Uint8Array[] = []
    let offset = 0
    let step = 1
    while (offset < encoded.length) {
      const end = Math.min(offset + step, encoded.length)
      chunks.push(encoded.subarray(offset, end))
      offset = end
      step = step === 1 ? 2 : 1
    }

    const decoder = new LynxTextDecoder('utf-8')
    let decoded = ''
    for (const chunk of chunks) {
      decoded += decoder.decode(chunk, { stream: true })
    }
    decoded += decoder.decode()

    const ok = encoded.length === 25 && chunks.length >= 15 && decoded === TEXT_CODEC_SAMPLE
    return {
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'TextCodec (UTF-8 Stream): PASS' : 'TextCodec (UTF-8 Stream): FAIL',
      detail: `${encoded.length}B / ${chunks.length} split chunks -> "${decoded}"`,
    }
  } catch (error) {
    return {
      status: 'fail',
      summary: 'TextCodec (UTF-8 Stream): FAIL',
      detail: String(error),
    }
  }
}

async function runReadableStreamAndFetchCheck(
  streamEndpoint: string,
  httpStreamAvailable: boolean,
): Promise<CheckItem> {
  try {
    // 1. Local LynxReadableStream getReader() sequence verification.
    const localEnc = new LynxTextEncoder()
    const expectedLocal = 'chunk-1|你好|🚀'
    const localStream = new LynxReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(localEnc.encode('chunk-1|'))
        controller.enqueue(localEnc.encode('你好|'))
        controller.enqueue(localEnc.encode('🚀'))
        controller.close()
      },
    })
    const localReader = localStream.getReader()
    const localDec = new LynxTextDecoder('utf-8')
    let localChunks = 0
    let localDecoded = ''
    while (true) {
      const step = await localReader.read()
      if (step.done) break
      if (step.value) {
        localChunks += 1
        localDecoded += localDec.decode(step.value, { stream: true })
      }
    }
    localDecoded += localDec.decode()
    if (localChunks !== 3 || localDecoded !== expectedLocal) {
      return {
        status: 'fail',
        summary: 'ReadableStream & streamFetch: FAIL',
        detail: `local stream mismatch: chunks=${localChunks}, text="${localDecoded}"`,
      }
    }

    if (!streamEndpoint) {
      return {
        status: httpStreamAvailable ? 'pass' : 'fail',
        summary: httpStreamAvailable
          ? 'ReadableStream & streamFetch: PASS'
          : 'ReadableStream & streamFetch: FAIL',
        detail: httpStreamAvailable
          ? 'local getReader() 3 chunks OK · AngularLynxHttpStream registered (pass ?streamUrl= or ?cookieUrl= for live streamFetch)'
          : 'local getReader() OK, but AngularLynxHttpStream native module is missing',
      }
    }

    // 2. Live chunked streamFetch against streamEndpoint.
    let timedOut = false
    const response = await new Promise<Awaited<ReturnType<typeof streamFetch>>>(
      (resolve, reject) => {
        const timer = setTimeout(() => {
          timedOut = true
          reject(new Error(`timeout waiting streamFetch head from ${streamEndpoint}`))
        }, 10_000)
        streamFetch(streamEndpoint).then(
          (res) => {
            clearTimeout(timer)
            if (!timedOut) resolve(res)
          },
          (err) => {
            clearTimeout(timer)
            if (!timedOut) reject(err)
          },
        )
      },
    )

    const reader = response.body.getReader()
    const decoder = new LynxTextDecoder('utf-8')
    let chunkCount = 0
    let bodyText = ''
    const bodyTimer = setTimeout(() => {
      void reader.cancel('timeout')
    }, 10_000)

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value && value.length > 0) {
          chunkCount += 1
          bodyText += decoder.decode(value, { stream: true })
        }
      }
      bodyText += decoder.decode()
    } finally {
      clearTimeout(bodyTimer)
    }

    const preview = bodyText.replace(/\s+/g, ' ').trim()
    const ok = response.ok && chunkCount >= 2 && preview.length > 0
    return {
      status: ok ? 'pass' : 'fail',
      summary: ok
        ? `ReadableStream & streamFetch: PASS (${chunkCount} chunks)`
        : 'ReadableStream & streamFetch: FAIL',
      detail: `status=${response.status}, chunks=${chunkCount}, body="${preview.slice(0, 72)}"`,
    }
  } catch (error) {
    return {
      status: 'fail',
      summary: 'ReadableStream & streamFetch: FAIL',
      detail: String(error),
    }
  }
}

async function runEventSourceCheck(sseEndpoint: string): Promise<CheckItem> {
  const constantsOk =
    typeof LynxEventSource === 'function' &&
    LynxEventSource.CONNECTING === 0 &&
    LynxEventSource.OPEN === 1 &&
    LynxEventSource.CLOSED === 2

  if (!constantsOk) {
    return {
      status: 'fail',
      summary: 'EventSource (SSE): FAIL',
      detail: 'LynxEventSource class or CONNECTING/OPEN/CLOSED constants invalid',
    }
  }

  if (!sseEndpoint) {
    return {
      status: 'pass',
      summary: 'EventSource (SSE): PASS',
      detail: 'LynxEventSource constants (0/1/2) OK (pass ?sseUrl= or ?cookieUrl= for live SSE)',
    }
  }

  return new Promise<CheckItem>((resolve) => {
    let settled = false
    const collected: string[] = []
    let es: LynxEventSource

    const finish = (item: CheckItem) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        es?.close()
      } catch {
        // Ignore close errors.
      }
      resolve(item)
    }

    const timer = setTimeout(() => {
      finish({
        status: collected.length >= 3 ? 'pass' : 'fail',
        summary:
          collected.length >= 3
            ? `EventSource (SSE): PASS (${collected.length} events)`
            : 'EventSource (SSE): FAIL',
        detail: `timeout waiting SSE from ${sseEndpoint} (collected=${collected.length})`,
      })
    }, 10_000)

    try {
      es = new LynxEventSource(sseEndpoint)
    } catch (error) {
      finish({
        status: 'fail',
        summary: 'EventSource (SSE): FAIL',
        detail: `construct failed: ${String(error)}`,
      })
      return
    }

    const recordEvent = (label: string, event: { data?: unknown }) => {
      if (settled) return
      const text = typeof event?.data === 'string' ? event.data : String(event?.data ?? '')
      collected.push(`${label}:${text}`)
      if (collected.length >= 3) {
        es.close()
        finish({
          status: 'pass',
          summary: `EventSource (SSE): PASS (${collected.length} events)`,
          detail: `events=[${collected.join(' | ').slice(0, 72)}], readyState=${es.readyState}`,
        })
      }
    }

    es.addEventListener('token', (event: { data?: unknown }) => {
      recordEvent('token', event)
    })

    es.onmessage = (event: { data?: unknown }) => {
      recordEvent('message', event)
    }

    es.addEventListener('done', () => {
      es.close()
      const ok = collected.length > 0
      finish({
        status: ok ? 'pass' : 'fail',
        summary: ok
          ? `EventSource (SSE): PASS (${collected.length} events)`
          : 'EventSource (SSE): FAIL',
        detail: `done received after ${collected.length} events [${collected.join(' | ').slice(0, 68)}]`,
      })
    })

    es.onerror = () => {
      if (settled) return
      if (es.readyState === LynxEventSource.CLOSED) {
        const ok = collected.length >= 3
        finish({
          status: ok ? 'pass' : 'fail',
          summary: ok
            ? `EventSource (SSE): PASS (${collected.length} events)`
            : 'EventSource (SSE): FAIL',
          detail: `SSE closed with error on ${sseEndpoint} (collected=${collected.length})`,
        })
      }
    }
  })
}

async function runWebSocketEcho(wsUrl: string): Promise<CheckItem> {
  return new Promise<CheckItem>((resolve) => {
    let settled = false
    let gotText = false
    let gotBinary = false
    const expectedBin = [1, 2, 3, 4, 255]
    const finish = (item: CheckItem) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(item)
    }

    const timer = setTimeout(() => {
      try {
        ws.close(1000, 'timeout')
      } catch {
        // Ignore close error on timeout.
      }
      finish({
        status: 'fail',
        summary: 'WS Echo: FAIL',
        detail: `timeout waiting echo from ${wsUrl} (text=${gotText}, binary=${gotBinary})`,
      })
    }, 10_000)

    let ws: LynxWebSocket
    try {
      ws = new LynxWebSocket(wsUrl)
      ws.binaryType = 'arraybuffer'
    } catch (error) {
      finish({
        status: 'fail',
        summary: 'WS Echo: FAIL',
        detail: `construct failed: ${String(error)}`,
      })
      return
    }

    ws.onopen = () => {
      try {
        ws.send('lynx-ws-ping')
        ws.send(new Uint8Array(expectedBin))
      } catch (error) {
        finish({
          status: 'fail',
          summary: 'WS Echo: FAIL',
          detail: `send failed: ${String(error)}`,
        })
      }
    }

    ws.onmessage = (event: { data: unknown }) => {
      const payload = event.data
      if (typeof payload === 'string') {
        if (payload === 'lynx-ws-ping') {
          gotText = true
        }
      } else if (payload instanceof ArrayBuffer) {
        const view = new Uint8Array(payload)
        if (
          view.length === expectedBin.length &&
          expectedBin.every((byte, idx) => view[idx] === byte)
        ) {
          gotBinary = true
        }
      } else if (ArrayBuffer.isView(payload)) {
        const view = new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength)
        if (
          view.length === expectedBin.length &&
          expectedBin.every((byte, idx) => view[idx] === byte)
        ) {
          gotBinary = true
        }
      }

      if (gotText && gotBinary) {
        ws.close(1000, 'self-test-ok')
      }
    }

    ws.onerror = () => {
      if (!gotText || !gotBinary) {
        finish({
          status: 'fail',
          summary: 'WS Echo: FAIL',
          detail: `socket error on ${wsUrl}`,
        })
      }
    }

    ws.onclose = (event: { code?: number; reason?: string }) => {
      if (gotText && gotBinary && (event.code === 1000 || event.code === undefined)) {
        finish({
          status: 'pass',
          summary: 'WS Echo: PASS (text+binary)',
          detail: `echoed text + [1,2,3,4,255], closed code=${event.code ?? 1000}`,
        })
      } else if (!settled) {
        finish({
          status: 'fail',
          summary: 'WS Echo: FAIL',
          detail: `closed early code=${event.code ?? -1} reason=${event.reason ?? ''} (text=${gotText}, binary=${gotBinary})`,
        })
      }
    }
  })
}

async function runCookiePersistence(cookieBaseUrl: string): Promise<CheckItem> {
  const base = cookieBaseUrl.replace(/\/+$/, '')
  try {
    const setResp = await fetch(`${base}/cookie-set`, { credentials: 'include' })
    const setText = await setResp.text()
    const checkResp = await fetch(`${base}/cookie-check`, { credentials: 'include' })
    const checkText = await checkResp.text()
    const ok = checkResp.ok && checkText.includes('lynx_test_cookie=persisted_ok')
    return {
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Cookie Persist: PASS' : 'Cookie Persist: FAIL',
      detail: ok
        ? `set=${setResp.status}, check=${checkResp.status} (${checkText.trim().slice(0, 80)})`
        : `set=${setResp.status}(${setText.slice(0, 40)}), check=${checkResp.status}(${checkText.slice(0, 80)})`,
    }
  } catch (error) {
    return {
      status: 'fail',
      summary: 'Cookie Persist: FAIL',
      detail: String(error),
    }
  }
}

export function App() {
  const rawProps = (lynx.__globalProps || {}) as unknown as Record<string, unknown>
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0' ||
    String(queryItems.showToolbar ?? '') === '1' ||
    String(queryItems.showNavigationBar ?? '') === '1'
  const isAndroid = String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  const wsUrl = typeof queryItems.wsUrl === 'string' ? queryItems.wsUrl.trim() : ''
  const cookieUrl = typeof queryItems.cookieUrl === 'string' ? queryItems.cookieUrl.trim() : ''
  const streamUrlParam = typeof queryItems.streamUrl === 'string' ? queryItems.streamUrl.trim() : ''
  const sseUrlParam = typeof queryItems.sseUrl === 'string' ? queryItems.sseUrl.trim() : ''
  const normalizedCookieBase = cookieUrl.replace(/\/+$/, '')
  const streamEndpoint =
    streamUrlParam || (normalizedCookieBase ? `${normalizedCookieBase}/stream-chunks` : '')
  const sseEndpoint =
    sseUrlParam || (normalizedCookieBase ? `${normalizedCookieBase}/sse-test` : '')

  const [mtCryptoCheck, setMtCryptoCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'MT Crypto: RUNNING',
    detail: 'probing AngularLynxCrypto on main thread…',
  })
  const [bgCryptoCheck, setBgCryptoCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'BG Crypto & Clone: RUNNING',
    detail: 'waiting for MT entropy seed…',
  })
  const [wsCheck, setWsCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'WS Runtime: RUNNING',
    detail: 'validating AngularLynxWebSocket & LynxWebSocket…',
  })
  const [cookieCheck, setCookieCheck] = useState<CheckItem>({
    status: cookieUrl ? 'running' : 'ready',
    summary: cookieUrl ? 'Cookie Persist: RUNNING' : 'Cookie Persist: READY',
    detail: cookieUrl ? `testing ${cookieUrl}` : 'pass ?cookieUrl=http://host:port to run live roundtrip',
  })
  const [secureStorageCheck, setSecureStorageCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'SecureStorage: RUNNING',
    detail: 'running setItem -> getItem -> removeItem -> getItem…',
  })
  const [localStorageCheck, setLocalStorageCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'LocalStorage: RUNNING',
    detail: 'running setItem -> getItem -> removeItem -> getItem…',
  })
  const [sessionStorageCheck, setSessionStorageCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'SessionStorage: RUNNING',
    detail: 'running setItem -> getItem -> removeItem -> getItem…',
  })
  const [shellCheck, setShellCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'Host Shell GC & Drawn: RUNNING',
    detail: 'invoking collectGarbage() & reportFullyDrawn()…',
  })
  const [textCodecCheck, setTextCodecCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'TextCodec (UTF-8 Stream): RUNNING',
    detail: 'splitting multi-byte Chinese & emoji UTF-8 across chunks…',
  })
  const [streamFetchCheck, setStreamFetchCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'ReadableStream & streamFetch: RUNNING',
    detail: streamEndpoint ? `streaming ${streamEndpoint}…` : 'verifying LynxReadableStream getReader()…',
  })
  const [sseCheck, setSseCheck] = useState<CheckItem>({
    status: 'running',
    summary: 'EventSource (SSE): RUNNING',
    detail: sseEndpoint ? `connecting ${sseEndpoint}…` : 'verifying LynxEventSource constants…',
  })

  const [probes, setProbes] = useState<ModuleProbeItem[]>([])
  const [capSummary, setCapSummary] = useState<CapacitorCapabilitySummary>(() =>
    getLynxCapacitorCapabilitySummary(),
  )
  const [safeStatuses, setSafeStatuses] = useState<Array<{ label: string; value: string }>>([])
  const [manualOutput, setManualOutput] = useState('点击下方按钮可手动触发震动、剪贴板、GC、系统评分或系统设置。')
  const [runNonce, setRunNonce] = useState(0)

  const [aiStreaming, setAiStreaming] = useState(false)
  const [aiStreamText, setAiStreamText] = useState(
    '点击「体验 AI 流式输出」，演示 LynxReadableStream + LynxTextDecoder({ stream: true }) / SSE 逐词流式渲染。',
  )
  const [aiStreamMeta, setAiStreamMeta] = useState(
    sseEndpoint
      ? `模式：Live SSE (${sseEndpoint})`
      : streamEndpoint
        ? `模式：Live streamFetch (${streamEndpoint})`
        : '模式：离线 LynxReadableStream 分块流（断字 UTF-8 实时解码）',
  )
  const cancelAiStreamRef = useRef<(() => void) | null>(null)

  const runBackgroundCryptoAndClone = (seedWords: number[]) => {
    try {
      if (seedWords.length > 0) {
        seedRandomPool(seedWords)
      }
      installCrypto()
      const buf = new Uint8Array(32)
      getRandomValues(buf)
      const nonZero = buf.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0)
      const uuid = randomUUID()
      const globalCrypto = (globalThis as unknown as {
        crypto?: {
          getRandomValues?: <T extends ArrayBufferView>(array: T) => T
          randomUUID?: () => string
        }
      }).crypto
      const globalUuid = globalCrypto?.randomUUID?.() ?? ''
      const uuidOk = UUID_V4_RE.test(uuid) && UUID_V4_RE.test(globalUuid) && uuid !== globalUuid

      // Verify structuredClonePolyfill on nested object, Date, TypedArray, Map, Set, circular ref.
      const source: Record<string, unknown> = {
        tag: 'lynx-clone',
        when: new Date('2026-01-02T03:04:05.000Z'),
        bytes: new Uint8Array([7, 13, 255]),
        map: new Map([['k', 42]]),
        set: new Set(['a', 'b']),
      }
      source.self = source
      const cloned = structuredClonePolyfill(source)
      const cloneOk =
        cloned !== source &&
        cloned.self === cloned &&
        cloned.tag === 'lynx-clone' &&
        cloned.when instanceof Date &&
        cloned.when.getTime() === (source.when as Date).getTime() &&
        cloned.bytes instanceof Uint8Array &&
        cloned.bytes !== source.bytes &&
        cloned.bytes[2] === 255 &&
        cloned.map instanceof Map &&
        cloned.map.get('k') === 42 &&
        cloned.set instanceof Set &&
        cloned.set.has('b')

      const ok = nonZero > 0 && uuidOk && cloneOk
      setBgCryptoCheck({
        status: ok ? 'pass' : 'fail',
        summary: ok ? 'BG Crypto & Clone: PASS' : 'BG Crypto & Clone: FAIL',
        detail: `uuid=${uuid} (nonZero=${nonZero}/32, clone=${cloneOk ? 'ok' : 'bad'})`,
      })
    } catch (error) {
      setBgCryptoCheck({
        status: 'fail',
        summary: 'BG Crypto & Clone: FAIL',
        detail: String(error),
      })
    }
  }

  useEffect(() => {
    let cancelled = false

    mainThreadCryptoListener = (payload: MainThreadCryptoPayload) => {
      if (cancelled) return
      setMtCryptoCheck({
        status: payload.ok ? 'pass' : 'fail',
        summary: payload.summary,
        detail: payload.detail,
      })
      runBackgroundCryptoAndClone(payload.seedWords)
    }

    // 1. Trigger Main Thread crypto self-test + entropy seeding to background thread.
    void runOnMainThread(runMainThreadCryptoCheck)()

    // 2. Module registry (37 base + AngularLynxHttpStream = 38) & LynxCapacitorModule summary.
    const baseProbes: ModuleProbeItem[] = probeRegisteredModules()
    const httpStreamAvailable = hasNativeModule('AngularLynxHttpStream')
    const hasHttpStreamInBase = baseProbes.some((p) => p.name === 'AngularLynxHttpStream')
    const moduleProbes: ModuleProbeItem[] = hasHttpStreamInBase
      ? baseProbes
      : [
          ...baseProbes.slice(0, 3),
          {
            name: 'AngularLynxHttpStream',
            category: 'Web Standards & Host',
            available: httpStreamAvailable,
          },
          ...baseProbes.slice(3),
        ]
    setProbes(moduleProbes)
    setCapSummary(getLynxCapacitorCapabilitySummary())

    // 3. WebSocket runtime + optional live echo.
    void (async () => {
      installWebSocket()
      const wsModProbe = moduleProbes.find((p) => p.name === 'AngularLynxWebSocket')
      let invalidUrlRejected = false
      try {
        // Invalid scheme MUST throw SyntaxError per WHATWG WebSocket spec.
        new LynxWebSocket('ftp://invalid-scheme.example')
      } catch {
        invalidUrlRejected = true
      }
      const constantsOk =
        LynxWebSocket.CONNECTING === 0 &&
        LynxWebSocket.OPEN === 1 &&
        LynxWebSocket.CLOSING === 2 &&
        LynxWebSocket.CLOSED === 3

      if (!wsModProbe?.available || !invalidUrlRejected || !constantsOk) {
        if (!cancelled) {
          setWsCheck({
            status: 'fail',
            summary: 'WS Runtime: FAIL',
            detail: `module=${Boolean(wsModProbe?.available)} invalidRejected=${invalidUrlRejected} constants=${constantsOk}`,
          })
        }
        return
      }

      if (wsUrl) {
        const echoRes = await runWebSocketEcho(wsUrl)
        if (!cancelled) setWsCheck(echoRes)
      } else if (!cancelled) {
        setWsCheck({
          status: 'pass',
          summary: 'WS Runtime: PASS (module+state)',
          detail: 'AngularLynxWebSocket registered, WHATWG state/URL checks OK (pass ?wsUrl=... for live echo)',
        })
      }
    })()

    // 4. Optional fetch cookie persistence check.
    if (cookieUrl) {
      void runCookiePersistence(cookieUrl).then((res) => {
        if (!cancelled) setCookieCheck(res)
      })
    }

    // 5. Storage & Host Governance live roundtrips.
    void (async () => {
      const token = `v-${Date.now()}`
      const runStorageTest = async (
        label: string,
        bridge: typeof secureStorage,
        key: string,
      ): Promise<CheckItem> => {
        const setRes = await bridge.setItem(key, token)
        if (setRes.error) {
          return {
            status: 'fail',
            summary: `${label}: FAIL`,
            detail: `setItem error=${setRes.error} ${setRes.message ?? ''}`,
          }
        }
        const get1 = await bridge.getItem(key)
        if (get1.error || get1.value !== token) {
          return {
            status: 'fail',
            summary: `${label}: FAIL`,
            detail: `getItem mismatch: expected=${token}, got=${String(get1.value)} err=${get1.error ?? 'none'}`,
          }
        }
        const rem = await bridge.removeItem(key)
        if (rem.error) {
          return {
            status: 'fail',
            summary: `${label}: FAIL`,
            detail: `removeItem error=${rem.error} ${rem.message ?? ''}`,
          }
        }
        const get2 = await bridge.getItem(key)
        const ok = !get2.error && get2.value === null
        return {
          status: ok ? 'pass' : 'fail',
          summary: ok ? `${label}: PASS` : `${label}: FAIL`,
          detail: ok
            ? `roundtrip OK (${token} -> match -> null)`
            : `after remove expected null, got=${String(get2.value)} err=${get2.error ?? 'none'}`,
        }
      }

      const [sec, loc, ses] = await Promise.all([
        runStorageTest('SecureStorage', secureStorage, '__lynx_accept_secure__'),
        runStorageTest('LocalStorage', localStorageBridge, '__lynx_accept_local__'),
        runStorageTest('SessionStorage', sessionStorageBridge, '__lynx_accept_session__'),
      ])

      const gcOk = angularShell.collectGarbage()
      const drawnOk = angularShell.reportFullyDrawn()
      const shellOk = gcOk && drawnOk

      if (!cancelled) {
        setSecureStorageCheck(sec)
        setLocalStorageCheck(loc)
        setSessionStorageCheck(ses)
        setShellCheck({
          status: shellOk ? 'pass' : 'fail',
          summary: shellOk ? 'Host Shell GC & Drawn: PASS' : 'Host Shell GC & Drawn: FAIL',
          detail: `collectGarbage=${gcOk}, reportFullyDrawn=${drawnOk}`,
        })
      }
    })()

    // 6. Safe non-prompting availability checks (zero modal permission dialogs!).
    void (async () => {
      const [net, bio, mot, ped, ble, nfcRes, trk, clip] = await Promise.all([
        networkStatus.status(),
        biometrics.availability(),
        motion.availability(),
        pedometer.availability(),
        bluetooth.state(),
        nfc.state(),
        tracking.status(),
        clipboard.hasText(),
      ])
      if (cancelled) return
      setSafeStatuses([
        { label: 'Network.status', value: compactJSON(net) },
        { label: 'Biometrics.availability', value: compactJSON(bio) },
        { label: 'Motion.availability', value: compactJSON(mot) },
        { label: 'Pedometer.availability', value: compactJSON(ped) },
        { label: 'Bluetooth.state', value: compactJSON(ble) },
        { label: 'Nfc.state', value: compactJSON(nfcRes) },
        { label: 'Tracking.status', value: compactJSON(trk) },
        { label: 'Clipboard.hasText', value: compactJSON(clip) },
      ])
    })()

    // 7. Step 2 Streaming Network Standards self-tests (#9 TextCodec, #10 ReadableStream/streamFetch, #11 EventSource).
    setTextCodecCheck(runTextCodecCheck())
    void runReadableStreamAndFetchCheck(streamEndpoint, httpStreamAvailable).then((res) => {
      if (!cancelled) setStreamFetchCheck(res)
    })
    void runEventSourceCheck(sseEndpoint).then((res) => {
      if (!cancelled) setSseCheck(res)
    })

    return () => {
      cancelled = true
      mainThreadCryptoListener = null
    }
  }, [runNonce, wsUrl, cookieUrl, streamEndpoint, sseEndpoint])

  useEffect(() => {
    return () => {
      cancelAiStreamRef.current?.()
      cancelAiStreamRef.current = null
    }
  }, [])

  const registeredCount = probes.filter((p) => p.available).length
  const totalCount = probes.length
  const coreChecks = [
    mtCryptoCheck,
    bgCryptoCheck,
    wsCheck,
    cookieCheck,
    secureStorageCheck,
    localStorageCheck,
    sessionStorageCheck,
    shellCheck,
    textCodecCheck,
    streamFetchCheck,
    sseCheck,
  ]
  const passedCount = coreChecks.filter((c) => c.status === 'pass').length
  const failedCount = coreChecks.filter((c) => c.status === 'fail').length

  const categories: CapabilityCategory[] = [
    'Web Standards & Host',
    'Storage',
    'Hardware',
    'Device',
    'Media',
    'Sharing & Links',
    'Accounts',
  ]

  const handleHaptics = () => {
    'background only'
    void (async () => {
      const r1 = await haptics.impact('medium')
      const r2 = await haptics.notification('success')
      setManualOutput(`Haptics impact=${compactJSON(r1)} notification=${compactJSON(r2)}`)
    })()
  }

  const handleClipboard = () => {
    'background only'
    void (async () => {
      const sample = `lynx-cap-${Date.now()}`
      const w = await clipboard.setText(sample)
      const r = await clipboard.getText()
      setManualOutput(`Clipboard write=${compactJSON(w)} read=${compactJSON(r)}`)
    })()
  }

  const handleGC = () => {
    'background only'
    const ok = angularShell.collectGarbage()
    setManualOutput(`AngularLynxShell.collectGarbage() -> ${ok ? 'invoked (trimMemory)' : 'unavailable'}`)
  }

  const handleStoreReview = () => {
    'background only'
    void storeReview.request().then((res) => {
      setManualOutput(`StoreReview.request() -> ${compactJSON(res)}`)
    })
  }

  const handleOpenSettings = () => {
    'background only'
    void linking.openAppSettings().then((res) => {
      setManualOutput(`Linking.openAppSettings() -> ${compactJSON(res)}`)
    })
  }

  const handleRerun = () => {
    'background only'
    setRunNonce((n) => n + 1)
    setManualOutput('已重新触发全部非侵入式自动验收。')
  }

  const stopAiStream = () => {
    'background only'
    cancelAiStreamRef.current?.()
    cancelAiStreamRef.current = null
    setAiStreaming(false)
  }

  const startOfflineReadableStreamDemo = (reasonPrefix = '') => {
    const startedAt = Date.now()
    const demoScript =
      '你好！这是 Lynx 原生流式打字机演示 🚀\n' +
      '当前数据经由 LynxReadableStream 按 3 字节切片推送，刻意切开多字节中文与 Emoji，' +
      '再通过 LynxTextDecoder("utf-8").decode(chunk, { stream: true }) 无乱码实时增量渲染。\n' +
      'Streaming Ready · 100% Native Web Standards!'
    const encoder = new LynxTextEncoder()
    const allBytes = encoder.encode(demoScript)
    const sliceSize = 3
    let active = true
    let timerId: ReturnType<typeof setTimeout> | null = null

    const stream = new LynxReadableStream<Uint8Array>({
      start(controller) {
        let offset = 0
        const pushNext = () => {
          if (!active) return
          if (offset >= allBytes.length) {
            controller.close()
            return
          }
          const nextEnd = Math.min(offset + sliceSize, allBytes.length)
          controller.enqueue(allBytes.subarray(offset, nextEnd))
          offset = nextEnd
          timerId = setTimeout(pushNext, 35)
        }
        pushNext()
      },
      cancel() {
        active = false
        if (timerId !== null) {
          clearTimeout(timerId)
          timerId = null
        }
      },
    })

    const reader = stream.getReader()
    cancelAiStreamRef.current = () => {
      active = false
      if (timerId !== null) {
        clearTimeout(timerId)
        timerId = null
      }
      void reader.cancel('user_stopped')
    }

    setAiStreaming(true)
    setAiStreamText('')
    setAiStreamMeta(`${reasonPrefix}Offline LynxReadableStream · 0 chunks / 0B`)

    void (async () => {
      const decoder = new LynxTextDecoder('utf-8')
      let text = ''
      let chunks = 0
      let bytesRead = 0
      try {
        while (active) {
          const { done, value } = await reader.read()
          if (done || !active) break
          if (value && value.length > 0) {
            chunks += 1
            bytesRead += value.length
            text += decoder.decode(value, { stream: true })
            setAiStreamText(text)
            setAiStreamMeta(
              `${reasonPrefix}Offline LynxReadableStream · ${chunks} chunks · ${bytesRead}/${allBytes.length}B`,
            )
          }
        }
        if (active) {
          text += decoder.decode()
          setAiStreamText(text)
          setAiStreamMeta(
            `${reasonPrefix}完成 · ${chunks} chunks · ${bytesRead}B · ${Date.now() - startedAt}ms`,
          )
        }
      } catch (error) {
        if (active) {
          setAiStreamMeta(`流式中断：${String(error)}`)
        }
      } finally {
        if (active) {
          setAiStreaming(false)
          cancelAiStreamRef.current = null
        }
      }
    })()
  }

  const handleStartAiStream = () => {
    'background only'
    stopAiStream()

    if (sseEndpoint) {
      const startedAt = Date.now()
      let active = true
      let eventCount = 0
      let text = ''
      let es: LynxEventSource
      try {
        es = new LynxEventSource(sseEndpoint)
      } catch {
        startOfflineReadableStreamDemo('[Live SSE 不可用，已回退] ')
        return
      }
      setAiStreaming(true)
      setAiStreamText('')
      setAiStreamMeta(`Live SSE (${sseEndpoint}) · 连接中…`)

      cancelAiStreamRef.current = () => {
        active = false
        try {
          es.close()
        } catch {
          // Ignore close errors.
        }
      }

      const appendToken = (event: { data?: unknown }) => {
        if (!active) return
        const piece = typeof event?.data === 'string' ? event.data : String(event?.data ?? '')
        eventCount += 1
        text += piece
        setAiStreamText(text)
        setAiStreamMeta(`Live SSE · ${eventCount} events · ${Date.now() - startedAt}ms`)
      }

      es.addEventListener('token', appendToken)
      es.onmessage = appendToken
      es.addEventListener('done', () => {
        if (!active) return
        active = false
        es.close()
        setAiStreaming(false)
        cancelAiStreamRef.current = null
        setAiStreamMeta(`Live SSE 完成 · ${eventCount} events · ${Date.now() - startedAt}ms`)
      })
      es.onerror = () => {
        if (!active) return
        if (eventCount === 0) {
          active = false
          es.close()
          cancelAiStreamRef.current = null
          startOfflineReadableStreamDemo('[Live SSE 不可达，已回退] ')
        } else if (es.readyState === LynxEventSource.CLOSED) {
          active = false
          setAiStreaming(false)
          cancelAiStreamRef.current = null
        }
      }
      return
    }

    if (streamEndpoint) {
      const startedAt = Date.now()
      let active = true
      setAiStreaming(true)
      setAiStreamText('')
      setAiStreamMeta(`Live streamFetch (${streamEndpoint}) · 请求中…`)

      void (async () => {
        try {
          const response = await streamFetch(streamEndpoint)
          if (!active) return
          const reader = response.body.getReader()
          cancelAiStreamRef.current = () => {
            active = false
            void reader.cancel('user_stopped')
          }
          const decoder = new LynxTextDecoder('utf-8')
          let text = ''
          let chunks = 0
          let bytesRead = 0
          while (active) {
            const { done, value } = await reader.read()
            if (done || !active) break
            if (value && value.length > 0) {
              chunks += 1
              bytesRead += value.length
              text += decoder.decode(value, { stream: true })
              setAiStreamText(text)
              setAiStreamMeta(
                `Live streamFetch · ${chunks} chunks · ${bytesRead}B · ${Date.now() - startedAt}ms`,
              )
            }
          }
          if (active) {
            text += decoder.decode()
            setAiStreamText(text)
            setAiStreamMeta(
              `Live streamFetch 完成 · ${chunks} chunks · ${bytesRead}B · ${Date.now() - startedAt}ms`,
            )
            setAiStreaming(false)
            cancelAiStreamRef.current = null
          }
        } catch {
          if (active) {
            startOfflineReadableStreamDemo('[Live streamFetch 不可达，已回退] ')
          }
        }
      })()
      return
    }

    startOfflineReadableStreamDemo()
  }

  return (
    <scroll-view className="wn-scroll" scroll-orientation="vertical">
      <view
        className="wn-container"
        style={{
          paddingTop: `${topInset + 14}px`,
          paddingBottom: `${insets.bottom + 24}px`,
        }}
      >
        <view className="wn-header">
          <text className="wn-title" flatten={false}>
            Web 标准 &amp; 30+ 原生能力验收
          </text>
          <text className="wn-subtitle" flatten={false}>
            OS: {String(rawProps.os ?? rawProps.platform ?? 'unknown')} · Modules: {registeredCount}/{totalCount} Registered · Core PASS: {passedCount} / FAIL: {failedCount}
          </text>
        </view>

        <view className="wn-summary-strip">
          <view className="wn-summary-chip">
            <text className="wn-summary-label">Registered</text>
            <text className="wn-summary-value" flatten={false}>
              {registeredCount}/{totalCount} Registered
            </text>
          </view>
          <view className="wn-summary-chip">
            <text className="wn-summary-label">Self-Tests</text>
            <text className="wn-summary-value" flatten={false}>
              {passedCount} PASS / {failedCount} FAIL
            </text>
          </view>
          <view className="wn-summary-chip">
            <text className="wn-summary-label">Capacitor Catalog</text>
            <text className="wn-summary-value" flatten={false}>
              {capSummary.totalDomains}d / {capSummary.totalMethods}m
            </text>
          </view>
        </view>

        {/* Core Auto Self-Tests */}
        <view className="wn-card">
          <text className="wn-card-title" flatten={false}>
            1. 自动自检（无权限弹窗）
          </text>
          {coreChecks.map((item) => (
            <view key={item.summary} className="wn-check-row">
              <view className="wn-check-main">
                <text className="wn-check-name" flatten={false}>
                  {item.summary}
                </text>
                <text className="wn-check-detail" flatten={false}>
                  {item.detail}
                </text>
              </view>
              <view className={badgeClass(item.status)}>
                <text className={badgeTextClass(item.status)} flatten={false}>
                  {badgeLabel(item.status)}
                </text>
              </view>
            </view>
          ))}
        </view>

        {/* AI Streaming Typewriter Demo */}
        <view className="wn-card">
          <view className="wn-card-header-row">
            <text className="wn-card-title" flatten={false}>
              2. AI 流式打字机演示（ReadableStream / SSE）
            </text>
            <view className={badgeClass(aiStreaming ? 'running' : 'ready')}>
              <text className={badgeTextClass(aiStreaming ? 'running' : 'ready')} flatten={false}>
                {aiStreaming ? 'STREAM' : (sseEndpoint ? 'LIVE SSE' : streamEndpoint ? 'LIVE HTTP' : 'OFFLINE')}
              </text>
            </view>
          </view>
          <view className="wn-actions-grid">
            <view className="wn-action-btn wn-action-btn--accent" bindtap={handleStartAiStream}>
              <text className="wn-action-btn-text">体验 AI 流式输出</text>
            </view>
            {aiStreaming ? (
              <view className="wn-action-btn wn-action-btn--secondary" bindtap={stopAiStream}>
                <text className="wn-action-btn-text">停止输出</text>
              </view>
            ) : null}
          </view>
          <view className="wn-stream-box">
            <text className="wn-stream-text" flatten={false}>
              {aiStreamText}{aiStreaming ? ' ▍' : ''}
            </text>
            <text className="wn-stream-meta" flatten={false}>
              {aiStreamMeta}
            </text>
          </view>
        </view>

        {/* Interactive Manual Actions */}
        <view className="wn-card">
          <text className="wn-card-title" flatten={false}>
            3. 交互式手动验证
          </text>
          <view className="wn-actions-grid">
            <view className="wn-action-btn" bindtap={handleHaptics}>
              <text className="wn-action-btn-text">触发 Haptics 震动</text>
            </view>
            <view className="wn-action-btn" bindtap={handleClipboard}>
              <text className="wn-action-btn-text">写入并读取剪贴板</text>
            </view>
            <view className="wn-action-btn" bindtap={handleGC}>
              <text className="wn-action-btn-text">触发 GC (trimMemory)</text>
            </view>
            <view className="wn-action-btn" bindtap={handleStoreReview}>
              <text className="wn-action-btn-text">测试系统评分弹窗</text>
            </view>
            <view className="wn-action-btn wn-action-btn--secondary" bindtap={handleOpenSettings}>
              <text className="wn-action-btn-text">打开系统设置</text>
            </view>
            <view className="wn-action-btn wn-action-btn--secondary" bindtap={handleRerun}>
              <text className="wn-action-btn-text">重新运行全部自检</text>
            </view>
          </view>
          <view className="wn-action-log">
            <text className="wn-action-log-text" flatten={false}>
              {manualOutput}
            </text>
          </view>
        </view>

        {/* Safe Non-Prompting Status Dashboard */}
        <view className="wn-card">
          <text className="wn-card-title" flatten={false}>
            4. 非侵入式设备状态探针 &amp; LynxCapacitorModule
          </text>
          <view className="wn-check-row">
            <view className="wn-check-main">
              <text className="wn-check-name" flatten={false}>
                LynxCapacitorModule ({capSummary.platform})
              </text>
              <text className="wn-check-detail" flatten={false}>
                {capSummary.available
                  ? `${capSummary.totalDomains} domains / ${capSummary.totalMethods} methods · native=${capSummary.nativeCount} partial=${capSummary.partialCount} unsupported=${capSummary.unsupportedCount} · Biometrics=${capSummary.biometricsState}`
                  : capSummary.error ?? 'unavailable'}
              </text>
            </view>
            <view className={badgeClass(capSummary.available && capSummary.totalDomains === 40 ? 'pass' : 'fail')}>
              <text
                className={badgeTextClass(capSummary.available && capSummary.totalDomains === 40 ? 'pass' : 'fail')}
                flatten={false}
              >
                {capSummary.available && capSummary.totalDomains === 40 ? '40/146' : 'MISS'}
              </text>
            </view>
          </view>
          {safeStatuses.map((entry) => (
            <view key={entry.label} className="wn-check-row">
              <view className="wn-check-main">
                <text className="wn-check-name" flatten={false}>
                  {entry.label}
                </text>
                <text className="wn-check-detail" flatten={false}>
                  {entry.value}
                </text>
              </view>
            </view>
          ))}
        </view>

        {/* 38 AngularLynx* Native Modules Registry */}
        <view className="wn-card">
          <text className="wn-card-title" flatten={false}>
            5. AngularLynx* 原生模块注册表 ({registeredCount}/{totalCount} Registered)
          </text>
          {categories.map((category) => {
            const items = probes.filter((p) => p.category === category)
            const okInCategory = items.filter((p) => p.available).length
            return (
              <view key={category}>
                <text className="wn-group-label" flatten={false}>
                  {category} ({okInCategory}/{items.length})
                </text>
                <view className="wn-probe-grid">
                  {items.map((item) => (
                    <view
                      key={item.name}
                      className={`wn-probe-pill ${item.available ? 'wn-probe-pill--ok' : 'wn-probe-pill--miss'}`}
                    >
                      <text
                        className={`wn-probe-pill-text ${item.available ? 'wn-probe-pill-text--ok' : 'wn-probe-pill-text--miss'}`}
                        flatten={false}
                      >
                        {item.available ? '✓ ' : '✗ '}
                        {item.name.replace(/^AngularLynx/, '')}
                      </text>
                    </view>
                  ))}
                </view>
              </view>
            )
          })}
        </view>
      </view>
    </scroll-view>
  )
}
