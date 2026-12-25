# ReactLynx 4.3 & PrimJS 4.3 Pitfalls Deep Dive

## 1. No Global `URL` or `URLSearchParams`

PrimJS 4.3 does **not** expose browser `window.URL` or `URLSearchParams` by default. Calling `new URL('https://example.com/a?x=1')` throws `ReferenceError: URL is not defined` on device.

### Safe Alternative
Use `parseHttpUrl` from `@aloka-lynx/web-standards` for HTTP(S) URLs, and pure string helpers for query encoding:

```ts
import { parseHttpUrl } from '@aloka-lynx/web-standards'

const parsed = parseHttpUrl('https://api.example.com:8443/v1/items?page=2#top')
// parsed => { protocol: 'https:', hostname: 'api.example.com', port: '8443', pathname: '/v1/items', search: '?page=2', href: '...' }

export function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const pairs: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) {
      pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    }
  }
  return pairs.length > 0 ? `?${pairs.join('&')}` : ''
}
```

---

## 2. Never Use Inline `style={{ flex: 1 }}`

In ReactLynx's native layout parser, inline numeric shorthand `style={{ flex: 1 }}` can fail shorthand expansion or collapse height/width to `0`.

### Safe Alternatives

```tsx
// Option A: Explicit inline flex longhand
<view style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}>
  {children}
</view>

// Option B: CSS stylesheet class (recommended for static layouts)
// App.css: .flex-fill { display: flex; flex-direction: column; flex: 1; }
<view className="flex-fill">{children}</view>
```

 Also remember:
- `<text>` cannot contain arbitrary `<view>` children (only nested `<text>` or `<image>` inline spans).
- Scrollable lists must use `<scroll-view scroll-orientation="vertical">` or `<list>`, never `overflow: scroll` on `<view>`.

---

## 3. Dual-Platform SafeArea & `topInset` Formula

`LynxShell` injects container-measured safe-area insets in `lynx.__globalProps.__lynxShellLayout.safeAreaInsets` and emits `lynxShellLayoutChanged` on rotation, split-screen, or foldable posture changes.

On **Android**, when the host container displays a native top navigation bar (`hasNativeNavBar === true`), the `LynxView` already starts below the status/navigation bar — adding `insets.top` again produces a double top gap. On **iOS** (edge-to-edge full-screen container) or immersive headerless pages (`hasNativeNavBar === false`), `insets.top` is required.

```tsx
import { useEffect, useState } from '@lynx-js/react'
import {
  getSafeAreaInsetsFromGlobalProps,
  onLayoutChanged,
  type SafeAreaInsets,
} from '@aloka-lynx/bridge'

export function usePageSafeInsets(hasNativeNavBar = false) {
  const [insets, setInsets] = useState<SafeAreaInsets>(() => getSafeAreaInsetsFromGlobalProps())

  useEffect(() => {
    return onLayoutChanged((snapshot) => {
      setInsets(snapshot.safeAreaInsets)
    })
  }, [])

  const gp = (globalThis as { lynx?: { __globalProps?: Record<string, unknown> } }).lynx?.__globalProps
  const isAndroid = String(gp?.os ?? gp?.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  return {
    topInset,
    bottomInset: insets.bottom,
    leftInset: insets.left,
    rightInset: insets.right,
  }
}
```

---

## 4. Lazy Closure Lookup for `lynx` and `NativeModules`

Never dereference `lynx` or `NativeModules` at module top-level evaluation time:
1. During Main Thread Script (MTS) pre-execution or Node/Vitest unit tests, `NativeModules` may be `undefined` or injected lazily.
2. Capturing `const mod = NativeModules.LynxShellModule` at module load breaks test mocking and cross-thread code sharing.

```ts
// WRONG — crashes in MTS or Vitest when NativeModules is not yet attached
const badShell = NativeModules.LynxShellModule

// RIGHT — resolve lazily inside function closures (or use @aloka-lynx/bridge)
function getShellModuleSafe() {
  const host = globalThis as unknown as {
    NativeModules?: Record<string, Record<string, (...args: unknown[]) => unknown>>
  }
  return host.NativeModules?.LynxShellModule
}
```

---

## 5. ES2021 / ES2022 Built-ins (`primjs-compat`) & Web Standards Gap-Fill

Third-party libraries (such as `@tanstack/charts`, UUID generators, SSE parsers, or crypto/JWT utilities) often assume ES2022 and WHATWG globals:
- **ES2022 methods**: `Object.hasOwn`, `Array.prototype.at`, `String.prototype.at`, `String.prototype.replaceAll` → patched automatically on `import '@aloka-lynx/ui'` (via `installPrimJsChartCompat()`).
- **Web Standards**: `crypto.getRandomValues`, `crypto.randomUUID`, `WebSocket`, `TextEncoder`, `TextDecoder`, `ReadableStream`, `EventSource`, `Blob`, `DOMException`, `atob`, `btoa`, `structuredClone` → patched by calling `installWebStandards()` from `@aloka-lynx/web-standards` at the top of your entry file (`src/index.tsx`):

```tsx
import { installWebStandards } from '@aloka-lynx/web-standards'
import { installPrimJsChartCompat } from '@aloka-lynx/ui'

installPrimJsChartCompat()
installWebStandards()
```
*(Note: `crypto.getRandomValues` uses native CSPRNG `AngularLynxCrypto` on both MTS and BTS — it never falls back to `Math.random()`.)*

---

## 6. Dual-Thread (`MTS` vs `BTS`) Rules

- **Main Thread (`'main thread'`)**: Required for synchronous 60/120fps touch gestures, `<Canvas>` 2D/WebGL2 drawing (`main-thread:bindlayoutchange`, `main-thread:bindtouchmove`), and direct `MainThread.Element` style mutations.
- **Background Thread (`'background only'`)**: Default home for React state (`useState`, `useEffect`), network I/O (`fetch`, `streamFetch`), and `NativeModules` calls.
- Functions annotated with `'main thread'` can only capture **JSON-serializable values** or `useMainThreadRef` handles from the component scope — never capture React `setState` setters directly inside a `'main thread'` function (use `runOnBackground(onUpdate)(payload)` instead).
