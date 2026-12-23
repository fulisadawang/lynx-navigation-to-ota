import {
  runOnBackground,
  runOnMainThread,
  useEffect,
  useMainThreadRef,
  useState,
} from '@lynx-js/react'
import type { MainThread } from '@lynx-js/types'
import type { LayoutRect } from '../../native-elements/canvas/index.js'
import type { ElementCanvasController } from '../../native-elements/canvas/three-main-thread.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

const THREE_BUNDLE_URL = 'assets://bundles/three-runtime.lynx.bundle'

type ThreeRuntimeModule = {
  startElementCanvasScene?: (
    canvasElement: MainThread.Element,
    options: {
      initialLayout?: LayoutRect | null
      onStatus: (text: string) => void
    },
  ) => ElementCanvasController
  default?: {
    startElementCanvasScene?: (
      canvasElement: MainThread.Element,
      options: {
        initialLayout?: LayoutRect | null
        onStatus: (text: string) => void
      },
    ) => ElementCanvasController
  }
}

let statusListener: ((value: string) => void) | null = null

function emitStatusToBackground(value: string) {
  'background only'
  statusListener?.(value)
}

function extractLayoutRect(event: MainThread.LayoutChangeEvent): LayoutRect | null {
  'main thread'
  const raw = event as unknown as {
    detail?: Partial<LayoutRect>
    params?: Partial<LayoutRect>
  }
  const detail = raw.detail ?? raw.params
  if (!detail) return null
  const width = Number(detail.width ?? 0)
  const height = Number(detail.height ?? 0)
  if (!width || !height) return null
  const left = Number(detail.left ?? 0)
  const top = Number(detail.top ?? 0)
  return {
    left,
    top,
    width,
    height,
  }
}

function initElementCanvasOnMainThread(
  canvasRef: { current: MainThread.Element | null },
  controllerRef: { current: ElementCanvasController | null },
  pendingLayoutRef: { current: LayoutRect | null },
) {
  'main thread'
  const canvas = canvasRef.current
  if (!canvas) {
    runOnBackground(emitStatusToBackground)('Canvas element unavailable.')
    return
  }

  let loaded: ThreeRuntimeModule | undefined
  try {
    const response = lynx.fetchBundle(THREE_BUNDLE_URL, {}).wait(5)
    if (!response || response.code !== 0) {
      runOnBackground(emitStatusToBackground)(
        `Failed to fetch three-runtime bundle (code=${response?.code ?? 'unknown'}).`,
      )
      return
    }
    loaded = lynx.loadScript<ThreeRuntimeModule>('three-runtime', {
      bundleName: response.url,
    })
  } catch (error) {
    runOnBackground(emitStatusToBackground)(
      `Failed to load three-runtime: ${String(error)}`,
    )
    return
  }

  const start = loaded?.startElementCanvasScene ?? loaded?.default?.startElementCanvasScene
  if (typeof start !== 'function') {
    runOnBackground(emitStatusToBackground)('startElementCanvasScene export unavailable.')
    return
  }

  const onStatus = (text: string) => {
    'main thread'
    runOnBackground(emitStatusToBackground)(text)
  }

  try {
    controllerRef.current?.dispose()
    controllerRef.current = start(canvas, {
      initialLayout: pendingLayoutRef.current,
      onStatus,
    })
  } catch (error) {
    runOnBackground(emitStatusToBackground)(`WebGL error: ${String(error)}`)
  }
}

function disposeElementCanvasOnMainThread(
  controllerRef: { current: ElementCanvasController | null },
) {
  'main thread'
  controllerRef.current?.dispose()
  controllerRef.current = null
}

export function App() {
  const [status, setStatus] = useState('Starting WebGL…')
  const sceneRef = useMainThreadRef<MainThread.Element>(null)
  const controllerRef = useMainThreadRef<ElementCanvasController | null>(null)
  const pendingLayoutRef = useMainThreadRef<LayoutRect | null>(null)

  const rawProps = (lynx.__globalProps || {}) as unknown as Record<string, unknown>
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0'
  const isAndroid = String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  useEffect(() => {
    statusListener = setStatus
    void runOnMainThread(initElementCanvasOnMainThread)(
      sceneRef,
      controllerRef,
      pendingLayoutRef,
    )
    return () => {
      statusListener = null
      void runOnMainThread(disposeElementCanvasOnMainThread)(controllerRef)
    }
  }, [])

  function handleLayoutChange(event: MainThread.LayoutChangeEvent) {
    'main thread'
    const rect = extractLayoutRect(event)
    if (rect) {
      pendingLayoutRef.current = rect
    }
    controllerRef.current?.notifyLayout(event)
  }

  function handleTouchStart(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    controllerRef.current?.grab(touch.x)
  }

  function handleTouchMove(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    controllerRef.current?.drag(touch.x)
  }

  function handleTouchEnd() {
    'main thread'
    controllerRef.current?.release()
  }

  return (
    <scroll-view className="canvas-element-scroll" scroll-orientation="vertical">
      <view
        className="canvas-element-container"
        style={{
          paddingTop: `${topInset + 24}px`,
          paddingBottom: `${insets.bottom + 24}px`,
        }}
      >
        <text className="canvas-element-title">Canvas Element</text>
        <text className="canvas-element-subtitle">
          A three.js scene drawn with WebGL2. Drag it to spin it.
        </text>

        <view className="canvas-element-card">
          <canvas
            main-thread:ref={sceneRef}
            className="canvas-element-canvas"
            accessibility-label="A spinning knot"
            consume-slide-event={[[-45, 45], [135, 180], [-180, -135]]}
            main-thread:bindlayoutchange={handleLayoutChange}
            main-thread:bindtouchstart={handleTouchStart}
            main-thread:bindtouchmove={handleTouchMove}
            main-thread:bindtouchend={handleTouchEnd}
            main-thread:bindtouchcancel={handleTouchEnd}
          />
          <view className="canvas-element-footer">
            <text className="canvas-element-status">{status}</text>
          </view>
        </view>
      </view>
    </scroll-view>
  )
}
