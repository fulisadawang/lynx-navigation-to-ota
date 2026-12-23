import {
  runOnBackground,
  runOnMainThread,
  useEffect,
  useMainThreadRef,
  useState,
} from '@lynx-js/react'
import type { MainThread } from '@lynx-js/types'
import type { LayoutRect } from '../../native-elements/canvas/index.js'
import type { Canvas2DPageController } from '../../native-elements/canvas/three-main-thread.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

const THREE_BUNDLE_URL = 'assets://bundles/three-runtime.lynx.bundle'

type ThreeRuntimeModule = {
  startCanvas2DPage?: (
    elements: {
      chart: MainThread.Element
      signature: MainThread.Element
      scene: MainThread.Element
    },
    options: {
      initialLayouts?: {
        chart?: LayoutRect | null
        signature?: LayoutRect | null
        scene?: LayoutRect | null
      }
      onStatus: (text: string) => void
    },
  ) => Canvas2DPageController
  default?: {
    startCanvas2DPage?: (
      elements: {
        chart: MainThread.Element
        signature: MainThread.Element
        scene: MainThread.Element
      },
      options: {
        initialLayouts?: {
          chart?: LayoutRect | null
          signature?: LayoutRect | null
          scene?: LayoutRect | null
        }
        onStatus: (text: string) => void
      },
    ) => Canvas2DPageController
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

function initCanvas2DOnMainThread(
  chartRef: { current: MainThread.Element | null },
  signatureRef: { current: MainThread.Element | null },
  sceneRef: { current: MainThread.Element | null },
  controllerRef: { current: Canvas2DPageController | null },
  chartLayoutRef: { current: LayoutRect | null },
  signatureLayoutRef: { current: LayoutRect | null },
  sceneLayoutRef: { current: LayoutRect | null },
) {
  'main thread'
  const chart = chartRef.current
  const signature = signatureRef.current
  const scene = sceneRef.current
  if (!chart || !signature || !scene) {
    runOnBackground(emitStatusToBackground)('Canvas elements unavailable.')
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

  const start = loaded?.startCanvas2DPage ?? loaded?.default?.startCanvas2DPage
  if (typeof start !== 'function') {
    runOnBackground(emitStatusToBackground)('startCanvas2DPage export unavailable.')
    return
  }

  const onStatus = (text: string) => {
    'main thread'
    runOnBackground(emitStatusToBackground)(text)
  }

  try {
    controllerRef.current?.dispose()
    controllerRef.current = start(
      { chart, signature, scene },
      {
        initialLayouts: {
          chart: chartLayoutRef.current,
          signature: signatureLayoutRef.current,
          scene: sceneLayoutRef.current,
        },
        onStatus,
      },
    )
  } catch (error) {
    runOnBackground(emitStatusToBackground)(`Canvas 2D error: ${String(error)}`)
  }
}

function clearSignatureOnMainThread(
  controllerRef: { current: Canvas2DPageController | null },
) {
  'main thread'
  controllerRef.current?.clearSignature()
}

function saveSignatureOnMainThread(
  controllerRef: { current: Canvas2DPageController | null },
): string | null {
  'main thread'
  return controllerRef.current?.saveSignature() ?? null
}

function disposeCanvas2DOnMainThread(
  controllerRef: { current: Canvas2DPageController | null },
) {
  'main thread'
  controllerRef.current?.dispose()
  controllerRef.current = null
}

export function App() {
  const [status, setStatus] = useState('Starting…')
  const [saved, setSaved] = useState<string | null>(null)

  const chartRef = useMainThreadRef<MainThread.Element>(null)
  const signatureRef = useMainThreadRef<MainThread.Element>(null)
  const sceneRef = useMainThreadRef<MainThread.Element>(null)
  const controllerRef = useMainThreadRef<Canvas2DPageController | null>(null)
  const chartLayoutRef = useMainThreadRef<LayoutRect | null>(null)
  const signatureLayoutRef = useMainThreadRef<LayoutRect | null>(null)
  const sceneLayoutRef = useMainThreadRef<LayoutRect | null>(null)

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
    void runOnMainThread(initCanvas2DOnMainThread)(
      chartRef,
      signatureRef,
      sceneRef,
      controllerRef,
      chartLayoutRef,
      signatureLayoutRef,
      sceneLayoutRef,
    )
    return () => {
      statusListener = null
      void runOnMainThread(disposeCanvas2DOnMainThread)(controllerRef)
    }
  }, [])

  function handleChartLayout(event: MainThread.LayoutChangeEvent) {
    'main thread'
    const rect = extractLayoutRect(event)
    if (rect) chartLayoutRef.current = rect
    controllerRef.current?.notifyChartLayout(event)
  }

  function handleSignatureLayout(event: MainThread.LayoutChangeEvent) {
    'main thread'
    const rect = extractLayoutRect(event)
    if (rect) signatureLayoutRef.current = rect
    controllerRef.current?.notifySignatureLayout(event)
  }

  function handleSceneLayout(event: MainThread.LayoutChangeEvent) {
    'main thread'
    const rect = extractLayoutRect(event)
    if (rect) sceneLayoutRef.current = rect
    controllerRef.current?.notifySceneLayout(event)
  }

  function handleStrokeStart(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    controllerRef.current?.startStroke(touch.x, touch.y)
  }

  function handleStrokeMove(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    controllerRef.current?.continueStroke(touch.x, touch.y)
  }

  function handleStrokeEnd() {
    'main thread'
    controllerRef.current?.endStroke()
  }

  const handleClear = () => {
    'background only'
    void runOnMainThread(clearSignatureOnMainThread)(controllerRef)
    setSaved(null)
  }

  const handleSave = () => {
    'background only'
    void runOnMainThread(saveSignatureOnMainThread)(controllerRef).then((image) => {
      if (typeof image === 'string' && image.length > 0) {
        setSaved(image)
      }
    })
  }

  return (
    <scroll-view className="canvas2d-scroll" scroll-orientation="vertical">
      <view
        className="canvas2d-container"
        style={{
          paddingTop: `${topInset + 24}px`,
          paddingBottom: `${insets.bottom + 24}px`,
        }}
      >
        <text className="canvas2d-title">Canvas 2D</text>
        <text className="canvas2d-subtitle">
          getContext('2d'): paths, gradients, text and images.
        </text>

        <text className="canvas2d-section-title">Chart</text>
        <view className="canvas2d-card canvas2d-card--chart">
          <canvas
            main-thread:ref={chartRef}
            className="canvas2d-chart"
            accessibility-label="Monthly sales chart"
            main-thread:bindlayoutchange={handleChartLayout}
          />
        </view>

        <view className="canvas2d-signature-header">
          <text className="canvas2d-signature-title">Signature</text>
          <view className="canvas2d-actions">
            <text
              className="canvas2d-action canvas2d-action--clear"
              accessibility-element
              accessibility-traits="button"
              accessibility-label="Clear signature"
              bindtap={handleClear}
            >
              Clear
            </text>
            <text
              className="canvas2d-action"
              accessibility-element
              accessibility-traits="button"
              accessibility-label="Save signature"
              bindtap={handleSave}
            >
              Save
            </text>
          </view>
        </view>
        <view className="canvas2d-card canvas2d-card--signature">
          <canvas
            main-thread:ref={signatureRef}
            className="canvas2d-signature"
            accessibility-label="Signature pad"
            consume-slide-event={[[-180, 180]]}
            main-thread:bindlayoutchange={handleSignatureLayout}
            main-thread:bindtouchstart={handleStrokeStart}
            main-thread:bindtouchmove={handleStrokeMove}
            main-thread:bindtouchend={handleStrokeEnd}
            main-thread:bindtouchcancel={handleStrokeEnd}
          />
        </view>

        {saved ? (
          <view className="canvas2d-saved-row">
            <text className="canvas2d-saved-label">Saved as PNG:</text>
            <image
              className="canvas2d-saved-image"
              src={saved}
              accessibility-label="Saved signature"
            />
          </view>
        ) : (
          <text className="canvas2d-hint">Sign above, then Save.</text>
        )}

        <text className="canvas2d-section-title">A 2D canvas as a texture</text>
        <view className="canvas2d-card canvas2d-card--scene">
          <canvas
            main-thread:ref={sceneRef}
            className="canvas2d-scene"
            accessibility-label="A cube with a label"
            main-thread:bindlayoutchange={handleSceneLayout}
          />
        </view>
        <text className="canvas2d-status">{status}</text>
      </view>
    </scroll-view>
  )
}
