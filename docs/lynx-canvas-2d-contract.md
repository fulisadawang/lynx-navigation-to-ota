# Lynx Shell Canvas 2D / WebGL2 契约

> [!NOTE]
> 本文档已于 2026-12-23 更新为 AngularLynx 上游（commit `74227692ca8004a71aabbb76490eb0f9362acff5`）1:1 对齐后的现行契约。旧版 `new LynxCanvasElement('paint', ...)`、`LynxCanvas2DContext.create()`、Android `SurfaceView`、`run2D`/`runWebGL` UI 方法及 `canvas-demo.lynx.bundle` 均已作废并移除。详细文件对照见 [lynx-canvas-angularlynx-parity.md](file:///Users/nieyutan/Documents/hbc-git/codex/lynx-navigation-to-ota/docs/lynx-canvas-angularlynx-parity.md)，双端像素验收证据见 [lynx-canvas-handoff.md](file:///Users/nieyutan/Documents/hbc-git/codex/lynx-navigation-to-ota/docs/lynx-canvas-handoff.md)。

页面侧 Canvas API 在 `playground/src/native-elements/canvas` 中按 AngularLynx 上游 1:1 实现，原生端只提供同步的 `AngularLynxWebGL` MTS Module 与 `<canvas>` 原生 UI（Android `CanvasUI` / iOS `LynxCanvas`）。页面侧不引入 Angular Runtime，也不通过普通 `NativeModules` 或 `MainThread.Element.invoke()` 传递绘制与同步 GL 查询。所有 `getContext()`、绘制命令和同步 WebGL 查询都必须在 Lynx main-thread callback 中执行。

## 能力和错误边界

- `getContext('2d')` 返回标准 `CanvasRenderingContext2D` 兼容 API，包含状态属性、变换、路径、`Path2D`、渐变、图案、文本、图像、`ImageData`、CSS `filter`、查询方法和 `toDataURL`/`toBlob` 编码。
- `getContext('webgl2')` 返回 WebGL2 命令桥，Android 端运行系统 EGL14/GLES30，iOS 端运行 ANGLE EGL/GLES3（Metal 后端）。bridge 不可用时返回 `null` 并触发 `webglcontextcreationerror`，`'webgl'`（WebGL 1）返回 `null`。
- `getContext('bitmaprenderer')` 使用 `transferFromImageBitmap` 将 native image id 交给宿主展示。
- `OffscreenCanvas`、`ImageData`、`ImageBitmap`、`Image`、`createImageBitmap` 和 `ImageBitmapRenderingContext` 由页面 runtime 提供。像素和图片文件通过 little-endian 32-bit words 传输，native image id 保留在宿主内存。
- 桥接模块名保持 `AngularLynxWebGL`，方法名与上游 `WebGLModule.kt` / `AngularLynxWebGL.m` 保持一致（`create`/`run`/`destroy`、`create2D`/`run2D`/`destroy2D`、图片辅助、编码和 bitmaprenderer 方法；`videoSize` 当前因无 VideoUI 固定返回 `0x0`）。

## 可见 Canvas 配对（ReactLynx 现行方式）

页面无需手写 `canvas-id`：`wrapCanvas(element)` 构造 `LynxCanvasElement` 时自动设置 `canvas-id` 并通过 `globalThis[Symbol.for('lynx-canvas.registry')]` 在页面 bundle 与 `three-runtime` external bundle 间共享同一实例；布局尺寸通过 `main-thread:bindlayoutchange` 调用 `notifyLayout(...)` 同步给 `ResizeObserver` / `getBoundingClientRect()`。

```ts
import { ensureCanvasRuntime, notifyLayout, releaseCanvas, wrapCanvas } from './native-elements/canvas/index.js'

// 在 'main thread' 回调中：
ensureCanvasRuntime()
const canvas = wrapCanvas(mainThreadCanvasElement)
notifyLayout(canvas, layoutEvent)
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null
ctx?.fillRect(0, 0, 100, 100)
// 卸载时：
releaseCanvas(canvas)
```

## WebGL2、Three.js 与合成层

- Three.js external section 通过 `playground/rslib.three.config.ts` 生成独立 `three-runtime.lynx.bundle`。页面在主线程先 `lynx.fetchBundle('assets://bundles/three-runtime.lynx.bundle', {}).wait(5)` 再 `lynx.loadScript('three-runtime', { bundleName: response.url })`，入口函数接收 `MainThread.Element` 并通过 `wrapCanvas` + `THREE.WebGLRenderer` 渲染。
- Android 端使用上游 `TextureView`（`CanvasUI.kt`），已与 `overflow: hidden` 圆角卡片合成并通过 API 26 SwiftShader 实测验证；iOS 端使用 `LynxCanvas`（`CAMetalLayer` + ANGLE），同样通过圆角裁剪与阴影实测验证。
- Canvas OTA 发布支持独立的 `canvasCapabilityVersionRange` 能力门禁（契约版本 `4.3.0` 起），Android 和 iOS 宿主默认上报 `canvasCapabilityVersion=4.3.0`。

## 验证摘要

- `pnpm --dir playground verify`：通过（0 errors）。
- `pnpm --dir playground test:canvas`：20 个测试文件 / 482 条用例全通过。
- `pnpm --dir playground build`：生成并同步 `canvas-element`、`canvas-2d`、`canvas-e2e`、`canvas-solar-system` 与 `three-runtime` 5 个 Bundle。
- `gradle :app:assembleDebug :lynx-shell:testDebugUnitTest --no-daemon --no-parallel`：通过（158 tests / 0 failures）。
- `cd ios/OtaIOSSDK && swift test --no-parallel`：通过（108 tests / 13 suites）。
- `xcodebuild -scheme LynxShellE2EHost ... IPHONEOS_DEPLOYMENT_TARGET=15.0 build`：通过。
- Android Emulator (`codex_readiness_api26`) 与 iOS Simulator (`F2C9901B-4A82-4A5F-AB89-C0C4A0311C5C`) 均已通过全部 4 个页面的像素与读回验收。
- `python3 scripts/static_check_android_ios.py`：108 PASS / 0 WARN / 5 FAIL（与 `47d22d6` 基线完全一致，0 新增 FAIL）。

## 生命周期

- `canvas-id` 将 JS `CanvasSurface` 与原生 `CanvasUI` / `LynxCanvas` 配对。
- context id 只在当前 `LynxView` 生命周期内有效；iOS 在页面销毁时通过 `[LynxWebGLModule destroyForContext:]` 及时释放 2D、WebGL2、bitmaprenderer 与图像资源。
- OffscreenCanvas `transferToImageBitmap()` 会让宿主清空原 canvas；`transferFromImageBitmap()` 会 detach `ImageBitmap`，重复使用会抛 `InvalidStateError`。
