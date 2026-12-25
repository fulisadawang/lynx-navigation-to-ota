---
name: aloka-lynx-page-authoring
description: >-
  Guides authoring ReactLynx 4.3 pages, PrimJS-safe TypeScript logic, native
  streaming Markdown, SVG vector charts, Liquid Glass surfaces, and 2D/WebGL2/Three.js
  Canvas scenes with @aloka-lynx/* packages. Use when building or debugging
  ReactLynx UI components, fixing PrimJS runtime crashes, implementing SSE AI
  chat with <markdown>, rendering @aloka-lynx/ui charts or Glass UI, or using
  @aloka-lynx/canvas for Canvas 2D, WebGL2, Three.js, and Video-to-Canvas.
---

# Aloka Lynx Page Authoring (`v1.2.0` · ReactLynx 4.3 & PrimJS 4.3)

ReactLynx pages run on **Lynx 4.3 + PrimJS (QuickJS-based) dual-thread runtime** (Main Thread Script `MTS` + Background Thread Script `BTS`), NOT a Chromium/WebKit DOM browser. Follow every rule below to prevent white screens, silent layout collapse, or PrimJS runtime exceptions.

---

## 1. PrimJS & ReactLynx Mandatory Pitfall Checklist

| # | Pitfall | Forbidden Pattern (Breaks on PrimJS / Lynx) | Required Aloka Lynx Pattern |
| :- | :--- | :--- | :--- |
| 1 | **No Browser `URL` Constructor** | `new URL(str)` / `new URLSearchParams(q)` (`ReferenceError: URL is not defined`) | Use `parseHttpUrl(str)` from `@aloka-lynx/web-standards` or pure string/regex helpers. |
| 2 | **No Inline `flex: 1` Shorthand** | `<view style={{ flex: 1 }}>` (unitless inline flex shorthand collapses or miscalculates in ReactLynx) | Use explicit longhand `style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}` or put `flex: 1;` inside a `.css` stylesheet class. |
| 3 | **Dual-Platform `topInset` Formula** | Blindly applying `paddingTop: insets.top` on Android inside native nav bars (causes double top gap) | Read `const insets = getSafeAreaInsetsFromGlobalProps()` from `@aloka-lynx/bridge` and compute `const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top`. |
| 4 | **Lazy Closure Lookup for Globals** | Top-level `const shell = NativeModules.LynxShellModule` at module load time | Resolve `(globalThis as { lynx?: ... }).lynx` and `(globalThis as { NativeModules?: ... }).NativeModules` lazily inside functions, or call `@aloka-lynx/bridge` / `@aloka-lynx/capabilities` helpers. |
| 5 | **ES2022 Built-in Gap (`primjs-compat`)** | Calling `Object.hasOwn`, `arr.at(-1)`, or `str.replaceAll(...)` before polyfill on older QuickJS builds | Import `@aloka-lynx/ui` (auto-runs `installPrimJsChartCompat()`) or call `installPrimJsChartCompat()` + `installWebStandards()` at entry startup. |
| 6 | **Intrinsic Lynx Elements & Dual-Thread Directives** | Using HTML `<div>`/`<span>`/`<button>` or passing non-serializable objects across MTS/BTS | Use `<view>`, `<text>`, `<scroll-view>`, `<image>`, `<input>`, `<svg>`, `<markdown>`, `<Canvas>`. Mark MTS handlers `'main thread'` and BTS handlers `'background only'`. |

See [references/primjs-pitfalls.md](./references/primjs-pitfalls.md) for complete safe-area hooks, URL parsing snippets, and dual-thread rules.

---

## 2. Native `<markdown>` Typewriter + SSE Streaming Chat

Lynx 4.3 ships a C++/native `<markdown>` XElement (`XElement/Markdown`) supporting smooth character-level typewriter streaming without JS layout thrashing. Pair it with `streamFetch` or `LynxEventSource` from `@aloka-lynx/web-standards`:

```tsx
import { useCallback, useEffect, useState } from '@lynx-js/react'
import { installWebStandards, LynxTextDecoder, streamFetch } from '@aloka-lynx/web-standards'

installWebStandards()

export function AiStreamCard({ prompt }: { prompt: string }) {
  const [markdown, setMarkdown] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    const decoder = new LynxTextDecoder()
    ;(async () => {
      const res = await streamFetch('https://api.example.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ stream: true, prompt }),
      })
      const reader = res.body.getReader()
      while (!cancelled) {
        const { value, done: eof } = await reader.read()
        if (eof) break
        const chunk = decoder.decode(value, { stream: true })
        setMarkdown((prev) => prev + extractSseDelta(chunk))
      }
      if (!cancelled) setDone(true)
    })()
    return () => {
      cancelled = true
    }
  }, [prompt])

  const controlTypewriter = useCallback((method: 'pauseAnimation' | 'resumeAnimation') => {
    'background only'
    ;(globalThis as { lynx?: typeof lynx }).lynx
      ?.createSelectorQuery()
      .select('#ai-stream-markdown')
      .invoke({ method, params: {} })
      .exec()
  }, [])

  return (
    <view style={{ flexDirection: 'column' }}>
      <markdown
        id="ai-stream-markdown"
        content={markdown}
        animation-type="typewriter"
        animation-velocity={120}
        typewriter-dynamic-height={true}
        content-complete={done}
        text-selection={true}
      />
      <view style={{ flexDirection: 'row', marginTop: '12px' }}>
        <view bindtap={() => controlTypewriter('pauseAnimation')}><text>Pause</text></view>
        <view bindtap={() => controlTypewriter('resumeAnimation')}><text>Resume</text></view>
      </view>
    </view>
  )
}

function extractSseDelta(raw: string): string {
  return raw
    .split('\n')
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => {
      try {
        return JSON.parse(line.slice(6))?.choices?.[0]?.delta?.content ?? ''
      } catch {
        return ''
      }
    })
    .join('')
}
```

Key `<markdown>` attributes & UIMethods:
- `animation-type`: `"typewriter"` | `"none"`
- `animation-velocity`: characters per second (`cps`), recommended `120`
- `typewriter-dynamic-height={true}`: smoothly grows container height per line without jumpiness
- `content-complete={done}`: flushes remaining buffer when SSE stream ends
- UIMethods via `createSelectorQuery().select('#id').invoke({ method })`: `pauseAnimation` / `resumeAnimation`

---

## 3. `@aloka-lynx/ui`: 6 Vector SVG Charts & Adaptive Liquid Glass

`@aloka-lynx/ui` automatically installs `primjs-compat` (`Object.hasOwn`, `Array/String.prototype.at`, `String.prototype.replaceAll`) and renders crisp native `<svg>` charts plus adaptive iOS/Android Glass surfaces:

- **6 Pure-SVG Vector Charts**: `AreaChart`, `LineChart`, `BarChart`, `CandlestickChart`, `ScatterChart`, `PieChart` (backed by `ChartSurface`, `createChartTheme`, `zoomWindow`/`panWindow`, and native `getLynxTextMeasurer`).
- **Adaptive Liquid Glass UI**: `GlassSurface` (alias of `GlassCard`), `GlassContainer`, `GlassPillBar`, and `concentricRadius(outerRadius, padding)` for optically concentric nested corners.

```tsx
import { AreaChart, concentricRadius, GlassPillBar, GlassSurface } from '@aloka-lynx/ui'

export function MetricsPanel() {
  const innerRadius = concentricRadius(24, 16) // 8px concentric inner radius
  return (
    <GlassSurface variant="regular" cornerRadius={24} style={{ padding: '16px' }}>
      <view style={{ borderRadius: `${innerRadius}px`, overflow: 'hidden' }}>
        <AreaChart
          width={320}
          height={180}
          series={[{ id: 'qps', label: 'QPS', data: [{ x: 1, y: 120 }, { x: 2, y: 195 }, { x: 3, y: 240 }] }]}
        />
      </view>
      <GlassPillBar
        activeId="1d"
        items={[{ id: '1d', label: '24H' }, { id: '7d', label: '7D' }]}
        onSelect={(id) => console.log('range', id)}
      />
    </GlassSurface>
  )
}
```

---

## 4. `@aloka-lynx/canvas`: Canvas 2D, WebGL2, Three.js & Video-to-Canvas

`@aloka-lynx/canvas` drives the synchronous main-thread `AngularLynxWebGL` MTS module:
- **Canvas 2D**: Always available in `LynxShellKit/Core` and `lynx-shell-android` (`wrapCanvas(ref).getContext('2d')`, `LynxPath2D`, `OffscreenCanvas`, `createImageBitmap`).
- **WebGL2 & Three.js**: Enabled out of the box on Android; on iOS requires `LynxShellKit/WebGL` subspec (`ANGLE Metal`). Build main-thread Three.js external bundles via `createThreeExternalBundleConfig({ entryPath: './src/three-scene.main-thread.ts' })`.
- **Video-to-Canvas**: Bind `<x-video>` / video element via `wrapVideo(videoNode)` and pass directly to `ctx.drawImage(video, ...)` or `gl.texImage2D(..., video)` on the main thread (`'main thread'`).

For complete recipes covering Canvas 2D, WebGL2, Three.js `rslib.three.config.ts`, Video-to-Canvas, all 6 charts, and Glass UI props, read [references/components-cookbook.md](./references/components-cookbook.md).
