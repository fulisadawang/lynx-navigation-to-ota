# `@aloka-lynx/canvas`

Native-accelerated **Canvas 2D**, **WebGL2**, **`OffscreenCanvas`**, **Three.js** main-thread external bundle helper, and **Video-to-Canvas** runtime for **Aloka Lynx SDK (`peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

Backed synchronously on the main thread by `AngularLynxWebGL` (iOS ANGLE Metal / EGL / GLES3 and Android `SurfaceView` / EGL / GLES3).

## Installation

```bash
pnpm add @aloka-lynx/canvas
# Optional for 3D scenes:
pnpm add three
```

## Quick Usage

### 1. Canvas 2D / WebGL2 Surface

```tsx
import {
  Canvas,
  ensureCanvasRuntime,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
} from '@aloka-lynx/canvas'

export function CanvasDemo() {
  return (
    <Canvas
      id="main-canvas"
      style={{ width: '320px', height: '240px' }}
      bindlayoutchange={(e) => {
        ensureCanvasRuntime()
        notifyLayout('main-canvas', e.detail.width, e.detail.height)
      }}
    />
  )
}
```

### 2. Three.js External Main-Thread Bundle Helper

```ts
import { createThreeExternalBundleConfig } from '@aloka-lynx/canvas/three-external-bundle'

export default createThreeExternalBundleConfig({
  entry: './src/three-runtime.ts',
})
```

## Subpath Exports

- `@aloka-lynx/canvas` — `<Canvas>`, `ensureCanvasRuntime`, `wrapCanvas`, `wrapVideo`, `notifyLayout`, `releaseCanvas`, `OffscreenCanvas`
- `@aloka-lynx/canvas/three-external-bundle` — `createThreeExternalBundleConfig` for Rslib/Rspeedy Three.js external sections

## Native Host Requirements

- **Android**: Included in `com.aloka.lynx:lynx-shell-android:1.2.0` (uses system GLES3 / EGL).
- **iOS**: Enable the `WebGL` subspec (`pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core', 'WebGL']`) to bundle ANGLE Metal (`libEGL.xcframework` + `libGLESv2.xcframework`).

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
