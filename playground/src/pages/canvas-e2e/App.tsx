import {
  runOnBackground,
  runOnMainThread,
  useEffect,
  useMainThreadRef,
  useState,
} from '@lynx-js/react'
import type {
  BaseEvent,
  MainThread,
  VideoErrorEventDetail,
} from '@lynx-js/types'
import type {
  CanvasE2ECallbacks,
  CanvasE2EController,
  VideoCheck,
} from '../../native-elements/canvas/three-main-thread.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

const THREE_BUNDLE_URL = 'assets://bundles/three-runtime.lynx.bundle'
const DEFAULT_VIDEO_URL = 'assets://bundles/video.mp4'

type PendingVideoEvent =
  | { kind: 'firstframe' }
  | { kind: 'error'; detail?: string }

type PendingVideoMap = Partial<Record<VideoCheck, PendingVideoEvent>>

type ThreeRuntimeModule = {
  runCanvasE2E?: (
    elements: {
      canvas: MainThread.Element
      shown: MainThread.Element
      video?: MainThread.Element | null
      hiddenVideo?: MainThread.Element | null
    },
    callbacks: CanvasE2ECallbacks,
  ) => CanvasE2EController
  default?: {
    runCanvasE2E?: (
      elements: {
        canvas: MainThread.Element
        shown: MainThread.Element
        video?: MainThread.Element | null
        hiddenVideo?: MainThread.Element | null
      },
      callbacks: CanvasE2ECallbacks,
    ) => CanvasE2EController
  }
}

let webglListener: ((value: string) => void) | null = null
let twoDListener: ((value: string) => void) | null = null
let bitmapListener: ((value: string) => void) | null = null
let clockListener: ((value: string) => void) | null = null
let videoListener: ((value: string) => void) | null = null

function emitWebGLToBackground(value: string) {
  'background only'
  webglListener?.(value)
}

function emit2DToBackground(value: string) {
  'background only'
  twoDListener?.(value)
}

function emitBitmapToBackground(value: string) {
  'background only'
  bitmapListener?.(value)
}

function emitClockToBackground(value: string) {
  'background only'
  clockListener?.(value)
}

function emitVideoToBackground(value: string) {
  'background only'
  videoListener?.(value)
}

function startCanvasE2EOnMainThread(
  canvasRef: { current: MainThread.Element | null },
  shownRef: { current: MainThread.Element | null },
  videoRef: { current: MainThread.Element | null },
  hiddenVideoRef: { current: MainThread.Element | null },
  controllerRef: { current: CanvasE2EController | null },
  pendingVideoRef: { current: PendingVideoMap },
) {
  'main thread'
  const canvas = canvasRef.current
  const shown = shownRef.current
  if (!canvas || !shown) {
    runOnBackground(emitWebGLToBackground)('error canvas ref unavailable')
    return
  }

  let loaded: ThreeRuntimeModule | undefined
  try {
    const response = lynx.fetchBundle(THREE_BUNDLE_URL, {}).wait(5)
    if (!response || response.code !== 0) {
      runOnBackground(emitWebGLToBackground)(
        `error fetch three-runtime code=${response?.code ?? 'unknown'}`,
      )
      return
    }
    loaded = lynx.loadScript<ThreeRuntimeModule>('three-runtime', {
      bundleName: response.url,
    })
  } catch (error) {
    runOnBackground(emitWebGLToBackground)(`error load three-runtime ${String(error)}`)
    return
  }

  const runE2E = loaded?.runCanvasE2E ?? loaded?.default?.runCanvasE2E
  if (typeof runE2E !== 'function') {
    runOnBackground(emitWebGLToBackground)('error runCanvasE2E export unavailable')
    return
  }

  const onWebGL = (value: string) => {
    'main thread'
    runOnBackground(emitWebGLToBackground)(value)
  }
  const on2D = (value: string) => {
    'main thread'
    runOnBackground(emit2DToBackground)(value)
  }
  const onBitmap = (value: string) => {
    'main thread'
    runOnBackground(emitBitmapToBackground)(value)
  }
  const onClock = (value: string) => {
    'main thread'
    runOnBackground(emitClockToBackground)(value)
  }
  const onVideo = (value: string) => {
    'main thread'
    runOnBackground(emitVideoToBackground)(value)
  }

  try {
    controllerRef.current?.dispose()
    const controller = runE2E(
      {
        canvas,
        shown,
        video: videoRef.current,
        hiddenVideo: hiddenVideoRef.current,
      },
      { onWebGL, on2D, onBitmap, onClock, onVideo },
    )
    controllerRef.current = controller

    const pending = pendingVideoRef.current
    for (const check of ['shown', 'hidden'] as const) {
      const event = pending[check]
      if (!event) continue
      delete pending[check]
      if (event.kind === 'firstframe') {
        controller.onVideoFirstFrame(check)
      } else {
        controller.onVideoError(check, event.detail)
      }
    }
  } catch (error) {
    runOnBackground(emitWebGLToBackground)(`error ${String(error)}`)
  }
}

function disposeCanvasE2EOnMainThread(
  controllerRef: { current: CanvasE2EController | null },
) {
  'main thread'
  controllerRef.current?.dispose()
  controllerRef.current = null
}

let nextPageVideoInstance = 1

export function App() {
  const [result, setResult] = useState('…')
  const [result2D, setResult2D] = useState('…')
  const [resultBitmap, setResultBitmap] = useState('…')
  const [clock, setClock] = useState('…')
  const [resultVideo, setResultVideo] = useState('…')

  const [videoIds] = useState(() => {
    const token = `${Math.floor(Math.random() * 0x7fffffff).toString(36)}-${nextPageVideoInstance++}`
    return {
      shown: `v-e2e-shown-${token}`,
      hidden: `v-e2e-hidden-${token}`,
    }
  })

  const canvasRef = useMainThreadRef<MainThread.Element>(null)
  const shownRef = useMainThreadRef<MainThread.Element>(null)
  const videoRef = useMainThreadRef<MainThread.Element>(null)
  const hiddenVideoRef = useMainThreadRef<MainThread.Element>(null)
  const controllerRef = useMainThreadRef<CanvasE2EController | null>(null)
  const pendingVideoRef = useMainThreadRef<PendingVideoMap>({})

  const rawProps = (lynx.__globalProps || {}) as unknown as Record<string, unknown>
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const videoSrc = String(queryItems.videoUrl || DEFAULT_VIDEO_URL)
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0'
  const isAndroid = String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  const handleShownFirstFrame = () => {
    'main thread'
    if (controllerRef.current) {
      controllerRef.current.onVideoFirstFrame('shown')
    } else {
      pendingVideoRef.current.shown = { kind: 'firstframe' }
    }
  }

  const handleHiddenFirstFrame = () => {
    'main thread'
    if (controllerRef.current) {
      controllerRef.current.onVideoFirstFrame('hidden')
    } else {
      pendingVideoRef.current.hidden = { kind: 'firstframe' }
    }
  }

  const handleShownError = (
    e: BaseEvent<'binderror', VideoErrorEventDetail>,
  ) => {
    'main thread'
    const detail = e?.detail?.errorMsg
      ? String(e.detail.errorMsg)
      : e?.detail?.errorCode !== undefined
        ? `code=${e.detail.errorCode}`
        : undefined
    if (controllerRef.current) {
      controllerRef.current.onVideoError('shown', detail)
    } else {
      pendingVideoRef.current.shown = { kind: 'error', detail }
    }
  }

  const handleHiddenError = (
    e: BaseEvent<'binderror', VideoErrorEventDetail>,
  ) => {
    'main thread'
    const detail = e?.detail?.errorMsg
      ? String(e.detail.errorMsg)
      : e?.detail?.errorCode !== undefined
        ? `code=${e.detail.errorCode}`
        : undefined
    if (controllerRef.current) {
      controllerRef.current.onVideoError('hidden', detail)
    } else {
      pendingVideoRef.current.hidden = { kind: 'error', detail }
    }
  }

  useEffect(() => {
    webglListener = setResult
    twoDListener = setResult2D
    bitmapListener = setResultBitmap
    clockListener = setClock
    videoListener = setResultVideo

    void runOnMainThread(startCanvasE2EOnMainThread)(
      canvasRef,
      shownRef,
      videoRef,
      hiddenVideoRef,
      controllerRef,
      pendingVideoRef,
    )

    return () => {
      webglListener = null
      twoDListener = null
      bitmapListener = null
      clockListener = null
      videoListener = null
      void runOnMainThread(disposeCanvasE2EOnMainThread)(controllerRef)
    }
  }, [])

  return (
    <scroll-view className="canvas-e2e-scroll" scroll-orientation="vertical">
      <view
        className="canvas-e2e-container"
        style={{
          paddingTop: `${topInset + 16}px`,
          paddingBottom: `${insets.bottom + 16}px`,
        }}
      >
        <view className="canvas-e2e-row">
          <canvas
            main-thread:ref={canvasRef}
            width={2}
            height={2}
            className="canvas-e2e-surface"
          />
          <video
            main-thread:ref={videoRef}
            video-id={videoIds.shown}
            src={videoSrc}
            muted={true}
            className="canvas-e2e-video"
            main-thread:bindfirstframe={handleShownFirstFrame}
            main-thread:binderror={handleShownError}
          />
          <video
            main-thread:ref={hiddenVideoRef}
            video-id={videoIds.hidden}
            src={videoSrc}
            muted={true}
            className="canvas-e2e-video-hidden"
            main-thread:bindfirstframe={handleHiddenFirstFrame}
            main-thread:binderror={handleHiddenError}
          />
          <canvas
            main-thread:ref={shownRef}
            width={2}
            height={2}
            className="canvas-e2e-surface canvas-e2e-surface--shown"
          />
          <view className="canvas-e2e-summary">
            <text className="canvas-e2e-text" flatten={false}>
              WebGL: {result}
            </text>
            <text className="canvas-e2e-text" flatten={false}>
              Bitmap: {resultBitmap}
            </text>
          </view>
        </view>
        <view className="canvas-e2e-clock-row">
          <text className="canvas-e2e-text" flatten={false}>
            Clock: {clock}
          </text>
        </view>
        <text className="canvas-e2e-text canvas-e2e-line-2d" flatten={false}>
          2D: {result2D}; Video: {resultVideo}
        </text>
      </view>
    </scroll-view>
  )
}
