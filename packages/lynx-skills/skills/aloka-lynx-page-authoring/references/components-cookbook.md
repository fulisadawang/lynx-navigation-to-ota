# Aloka Lynx Components Cookbook (`@aloka-lynx/ui` & `@aloka-lynx/canvas`)

## 1. `@aloka-lynx/ui` Pure-SVG Vector Charts

All 6 charts render pure vector `<svg>` elements (`XElement/SVG`) with dark/light theme tokens (`createChartTheme`) and zero WebView overhead:

| Component | Key Data / Series Props | Typical Use Case |
| :--- | :--- | :--- |
| `LineChart` | `series: LineSeries[]` (`{ id, label, color?, data: { x, y }[] }`) | Multi-metric latency, trend comparison |
| `AreaChart` | `series: AreaSeries[]` (`{ id, label, color?, fillOpacity?, data: { x, y }[] }`) | Revenue, traffic volume curves |
| `BarChart` | `series: BarSeries[]`, `mode?: 'grouped' \| 'stacked'` | Category breakdown, period comparison |
| `CandlestickChart` | `data: CandlestickDatum[]` (`{ x, open, high, low, close }`) | Financial OHLC / K-line charts |
| `ScatterChart` | `series: ScatterSeries[]` (`{ id, data: { x, y, r? }[] }`) | Correlation & outlier distribution |
| `PieChart` | `data: PieDatum[]` (`{ id, label, value, color? }`), `innerRadiusRatio?` | Pie & donut share charts |

```tsx
import { BarChart, CandlestickChart, createChartTheme, PieChart } from '@aloka-lynx/ui'

const darkTheme = createChartTheme('dark')

export function FinanceCharts() {
  return (
    <view style={{ flexDirection: 'column' }}>
      <CandlestickChart
        width={340}
        height={200}
        theme={darkTheme}
        data={[
          { x: 1, open: 102, high: 110, low: 99, close: 108 },
          { x: 2, open: 108, high: 115, low: 104, close: 105 },
        ]}
      />
      <BarChart
        width={340}
        height={180}
        mode="grouped"
        series={[
          { id: 'ios', label: 'iOS', data: [{ x: 'Q1', y: 42 }, { x: 'Q2', y: 58 }] },
          { id: 'android', label: 'Android', data: [{ x: 'Q1', y: 39 }, { x: 'Q2', y: 51 }] },
        ]}
      />
      <PieChart
        width={220}
        height={220}
        innerRadiusRatio={0.58}
        data={[
          { id: 'direct', label: 'OTA CAS', value: 72 },
          { id: 'embedded', label: 'Embedded', value: 28 },
        ]}
      />
    </view>
  )
}
```

---

## 2. `@aloka-lynx/ui` Adaptive Liquid Glass Surfaces

`@aloka-lynx/ui` detects iOS version / platform capabilities (`readLynxPlatformSnapshot`, `resolveGlassDesign`) and renders native blur / translucent specular borders with graceful fallback:

- `GlassContainer`: Groups multiple glass surfaces in a shared visual backdrop context.
- `GlassSurface` / `GlassCard`: Adaptive frosted card (`variant?: 'regular' | 'clear' | 'prominent'`, `cornerRadius?: number`).
- `GlassPillBar`: Segmented floating pill navigation bar (`items: GlassPillItem[]`, `activeId: string`, `onSelect: (id: string) => void`).
- `concentricRadius(outerRadius, padding)`: Computes `Math.max(0, outerRadius - padding)` so inner cards align concentrically with outer glass corners.

---

## 3. `@aloka-lynx/canvas`: Main-Thread Canvas 2D & WebGL2

`<Canvas>` renders through the synchronous `AngularLynxWebGL` MTS module. Handle layout initialization on the **main thread** via `main-thread:bindlayoutchange`:

### A. High-DPI Canvas 2D

```tsx
import { Canvas, ensureCanvasRuntime, notifyLayout, releaseCanvas, wrapCanvas } from '@aloka-lynx/canvas'
import { useEffect } from '@lynx-js/react'

ensureCanvasRuntime()

export function SparkRingCanvas() {
  useEffect(() => {
    return () => {
      releaseCanvas('ring-2d')
    }
  }, [])

  function handleLayout(event: unknown) {
    'main thread'
    notifyLayout('ring-2d', event)
    const canvas = wrapCanvas('ring-2d')
    const ctx = canvas?.getContext('2d')
    if (!ctx || !canvas) return

    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = '#38BDF8'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.35, 0, Math.PI * 1.65)
    ctx.stroke()
  }

  return (
    <Canvas
      canvasId="ring-2d"
      style={{ width: '200px', height: '200px' }}
      main-thread:bindlayoutchange={handleLayout}
    />
  )
}
```

### B. WebGL2 Shader / 3D Rendering

> **iOS Note**: WebGL2 requires `pod 'LynxShellKit', '1.2.0', :subspecs => ['Core', 'WebGL']` (or `ALOKA_LYNX_ENABLE_WEBGL=1` in SwiftPM) to link ANGLE Metal (`libEGL` + `libGLESv2`). Android supports WebGL2 in `lynx-shell-android` with zero extra dependencies.

```tsx
function handleWebGLLayout(event: unknown) {
  'main thread'
  notifyLayout('scene-gl2', event)
  const canvas = wrapCanvas('scene-gl2')
  const gl = canvas?.getContext('webgl2')
  if (!gl) return

  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  gl.clearColor(0.05, 0.09, 0.16, 1.0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
}
```

### C. Three.js Main-Thread External Bundle (`createThreeExternalBundleConfig`)

Keep Three.js out of the background React bundle by compiling a dedicated main-thread external bundle (`rslib.three.config.ts`):

```ts
import { defineExternalBundleRslibConfig } from '@lynx-js/lynx-bundle-rslib-config'
import { LAYERS, pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'
import { createThreeExternalBundleConfig } from '@aloka-lynx/canvas'

const cfg = createThreeExternalBundleConfig({
  id: 'three-runtime',
  entryPath: './src/three-scene.main-thread.ts',
  engineVersion: '4.3.0',
  mainThreadLayer: LAYERS.MAIN_THREAD,
})

export default defineExternalBundleRslibConfig({
  id: cfg.id,
  source: cfg.source,
  plugins: [pluginReactLynx({ engineVersion: cfg.engineVersion })],
})
```

### D. Video-to-Canvas Frame Composition (`wrapVideo`)

Use `wrapVideo(videoId)` on the main thread to draw live `<x-video>` frames into a 2D context or upload them into a WebGL2 texture:

```tsx
import { Canvas, wrapCanvas, wrapVideo } from '@aloka-lynx/canvas'

function pumpVideoFrame() {
  'main thread'
  const canvas = wrapCanvas('video-fx-canvas')
  const video = wrapVideo('hero-video')
  const ctx = canvas?.getContext('2d')
  if (ctx && canvas && video) {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  }
}
```
