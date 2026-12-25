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
| 7 | **Android Keyboard Double-Shift & Forbidden Imports** | Combining `KeyboardAwareRoot` with `?keyboardBehavior=resize` (2x shift on Android fullscreen pages); importing `@angularlynx/*` or `@blotch/*`; installing Tailwind v4 | Keep default `system` or `keyboardBehavior=nothing` on `KeyboardAwareRoot` pages (use `?keyboardBehavior=resize` only on plain pages). Import only `@aloka-lynx/*` and `@lynx-js/lynx-ui` with `tailwindcss@^3.4.17`. |

See [references/primjs-pitfalls.md](./references/primjs-pitfalls.md) for complete safe-area hooks, URL parsing snippets, and dual-thread rules.

---

## 2. Two-Layer UI Architecture, Runtime Hooks & Testing

- **Layer 1 — Standard UI Primitives (`@lynx-js/lynx-ui`)**: Use official `@lynx-js/lynx-ui` (`Button`, `Input`, `TextArea`, `Dialog`, `Sheet`, `Popover`, `Tooltip`, `Toast`, `Switch`, `Checkbox`, `RadioGroup`, `Slider`, `TabGroup`, `FormRoot`, `FeedList`, `ScrollCoordinator`, `Swiper`, `ViewPager`, `KeyboardAwareRoot`) paired with `@lynx-js/luna-styles` + Tailwind v3 (`tailwindcss@^3.4.17`, `@lynx-js/tailwind-preset`, `@lynx-js/luna-tailwind` — **never Tailwind v4**). Because `@lynx-js/lynx-ui` is 100% headless (0 component CSS), style primitives in local `web/src/components/ui/` wrappers, enable `enableNewGesture: true` in `web/lynx.config.ts`, include `@types/react`, and consult official `@lynx-js/skill-lynx-ui`.
- **Layer 2 — Aloka Value-Add UI (`@aloka-lynx/ui`)**: 6 pure-SVG Charts (`AreaChart`, `LineChart`, `BarChart`, `CandlestickChart`, `ScatterChart`, `PieChart`), adaptive Liquid Glass (`GlassSurface`/`GlassCard`, `GlassContainer`, `GlassPillBar`, `GlassDock`, `GlassNavBar`, `concentricRadius`), `<LunaThemeProvider>` (`useLunaTheme`, maps host dark/light to `.luna-light`/`.luna-dark`), and `<StickToEnd>` (auto-scroll container for streaming `<markdown>` AI chat).
- **7 Thin Runtime Hooks (`@aloka-lynx/bridge/react`)**: Root `@aloka-lynx/bridge` stays 100% React-free; import ReactLynx hooks from `@aloka-lynx/bridge/react`: `useTheme`, `useLocale`, `useViewport`, `useSafeArea`, `loadFont`, `prefetchResources` (+ `cancelResourcePrefetch`), and `accessibility.announce` (backed by 1.2.0 `ScreenReader.speak`). Use `@lynx-js/react-use` and `@lynx-js/gesture-runtime` for general exposure/debounce/gesture hooks.
- **Unit Testing (`@aloka-lynx/testing`)**: Pin **`vitest@^3.2.7`** + `jsdom` (Vitest v4+ breaks `@lynx-js/react/testing-library`). Configure `web/vitest.config.ts` with `createAlokaVitestConfig()` from `@aloka-lynx/testing/vitest` and call `installAlokaTestHost()` / `resetAlokaTestHost()` from `@aloka-lynx/testing` for stateful `LynxShellModule`, 40-domain Capacitor, and 7 device fake suites (`accounts`, `connectivity`, `device`, `media`, `people`, `sensors`, `sharing`) covering all 38 `AngularLynx*` modules.

---

## 3. Native `<markdown>` Typewriter + SSE Streaming Chat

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

## 4. `@aloka-lynx/ui`: Charts, Liquid Glass, `LunaThemeProvider` & `StickToEnd`

`@aloka-lynx/ui` automatically installs `primjs-compat` (`Object.hasOwn`, `Array/String.prototype.at`, `String.prototype.replaceAll`) and renders crisp native `<svg>` charts, adaptive Liquid Glass (`GlassSurface`/`GlassCard`, `GlassContainer`, `GlassPillBar`, `GlassDock`, `GlassNavBar`), `<LunaThemeProvider>`, and `<StickToEnd>`:

```tsx
import { AreaChart, concentricRadius, GlassDock, GlassNavBar, GlassSurface, LunaThemeProvider } from '@aloka-lynx/ui'

export function MetricsPanel() {
  const innerRadius = concentricRadius(24, 16)
  return (
    <LunaThemeProvider palette="luna">
      <GlassNavBar title="Metrics" />
      <GlassSurface variant="regular" borderRadius={24} padding={16}>
        <view style={{ borderRadius: `${innerRadius}px`, overflow: 'hidden' }}>
          <AreaChart width={320} height={180} series={[{ id: 'qps', name: 'QPS', data: [{ x: 1, y: 120 }, { x: 2, y: 240 }] }]} />
        </view>
      </GlassSurface>
      <GlassDock activeId="1d" items={[{ id: '1d', label: '24H' }, { id: '7d', label: '7D' }]} onSelect={() => {}} />
    </LunaThemeProvider>
  )
}
```

---

## 5. `@aloka-lynx/canvas`: Canvas 2D, WebGL2, Three.js & Video-to-Canvas

`@aloka-lynx/canvas` drives the synchronous main-thread `AngularLynxWebGL` MTS module:
- **Canvas 2D**: Always available in `LynxShellKit/Core` and `lynx-shell-android` (`wrapCanvas(ref).getContext('2d')`, `LynxPath2D`, `OffscreenCanvas`, `createImageBitmap`).
- **WebGL2 & Three.js**: Enabled out of the box on Android; on iOS requires `LynxShellKit/WebGL` subspec (`ANGLE Metal`). Build main-thread Three.js external bundles via `createThreeExternalBundleConfig({ entryPath: './src/three-scene.main-thread.ts' })`.
- **Video-to-Canvas**: Bind `<x-video>` / video element via `wrapVideo(videoNode)` and pass directly to `ctx.drawImage(video, ...)` or `gl.texImage2D(..., video)` on the main thread (`'main thread'`).

For complete recipes covering Canvas 2D, WebGL2, Three.js `rslib.three.config.ts`, Video-to-Canvas, all 6 charts, and Glass UI props, read [references/components-cookbook.md](./references/components-cookbook.md).
