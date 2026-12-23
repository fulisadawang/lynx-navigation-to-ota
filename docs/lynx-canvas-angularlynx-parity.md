# Lynx Canvas / WebGL2 与 AngularLynx 上游 1:1 对齐清单

## 上游基准

- 上游仓库：`https://github.com/Blotch-Smart-Frames/AngularLynx`
- 基准 Commit：`74227692ca8004a71aabbb76490eb0f9362acff5`
- 本仓库框架：ReactLynx（`@lynx-js/react@0.130.0`、`@lynx-js/types@4.4.2`、`three@^0.188.0`，上游示例为 `three@^0.187.0`）
- 对齐原则：逐文件与上游 1:1 对应，协议、opcode、行为、示例页面与 e2e 读回值一致；仅保留 ReactLynx / 多 `LynxView` 宿主 / Lynx 4.3 / iOS Simulator ANGLE 必需的适配，全部在下文逐条记录。

> [!NOTE]
> 上游 `packages/ui/src/lib/components/{chart,line-chart,bar-chart,area-chart,scatter-chart,candlestick-chart}` 基于 `@tanstack/charts` 生成 `<svg content>` 加原生 `<text>`，**不属于 Canvas 能力**，因此不在本次 Canvas 1:1 移植范围内。上游基于 Canvas 2D 绘制的图表在 `examples/element-canvas-2d` 中，已 1:1 移植至 `canvas-2d`。

---

## 一、JS Runtime 文件对照

上游目录：`packages/runtime/src/lib/canvas/`
本仓库目录：`playground/src/native-elements/canvas/`

| 上游文件 | 本仓库文件 | 状态 | 说明 / 适配原因 |
|---|---|---|---|
| `canvas-2d-attributes.ts` | `runtime/canvas-2d-attributes.ts` | 一致 | 0 差异 |
| `canvas-2d-ops.ts` | `runtime/canvas-2d-ops.ts` | 一致 | 0 差异 |
| `canvas-source.ts` | `runtime/canvas-source.ts` | 一致 | 0 差异 |
| `css-color.ts` | `runtime/css-color.ts` | 一致 | 0 差异 |
| `css-font.ts` | `runtime/css-font.ts` | 一致 | 0 差异 |
| `image-data.ts` | `runtime/image-data.ts` | 一致 | 0 差异 |
| `native-image.ts` | `runtime/native-image.ts` | 一致 | 0 差异 |
| `pending-batches.ts` | `runtime/pending-batches.ts` | 一致 | 0 差异 |
| `web-image-sources.ts` | `runtime/web-image-sources.ts` | 一致 | 0 差异 |
| `webgl-constants.ts` | `runtime/webgl-constants.ts` | 一致 | 0 差异 |
| `webgl-ops.ts` | `runtime/webgl-ops.ts` | 一致 | 0 差异 |
| `webgl2-brand.ts` | `runtime/webgl2-brand.ts` | 一致 | 0 差异 |
| `bitmap-renderer-context.ts` | `runtime/bitmap-renderer-context.ts` | 一致（仅扩展名） | 仅 ESM 相对路径补充 `.js` 扩展名 |
| `css-filter.ts` | `runtime/css-filter.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `detached-canvas.ts` | `runtime/detached-canvas.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名（已移除旧非上游 `surface?` / `fromSurface`） |
| `enable-canvas-globals.ts` | `runtime/enable-canvas-globals.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `path.ts` | `runtime/path.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `web-instanceof.ts` | `runtime/web-instanceof.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `webgl-objects.ts` | `runtime/webgl-objects.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `webgl2-context.ts` | `runtime/webgl2-context.ts` | 一致（仅扩展名） | 仅 `.js` 扩展名 |
| `canvas-2d-context.ts` | `runtime/canvas-2d-context.ts` | 适配 | `../network/*` 映射至 `./network-helpers.js` + `.js` 扩展名 |
| `canvas-surface.ts` | `runtime/canvas-surface.ts` | 适配 | `../network/*` 映射至 `./network-helpers.js` + `.js` 扩展名（已移除旧 `canvasId?` 参数） |
| `image.ts` | `runtime/image.ts` | 适配 | `../network/*` 映射至 `./network-helpers.js` + `.js` 扩展名 |
| `webgl-bridge.ts` | `runtime/webgl-bridge.ts` | 适配 | `../network/*` 映射至 `./network-helpers.js` + `.js` 扩展名（已移除旧 `lookupLynxModule` hack，严格同步调用 `lynx.module('AngularLynxWebGL').invoke(...)`） |
| `enable-canvas-2d.ts` | `runtime/enable-canvas-2d.ts` | 适配 | 编译期 `__WEB__` 改为安全 `isWeb()`（ReactLynx 未定义 `__WEB__`，同时兼容测试 stub） |
| `enable-webgl2.ts` | `runtime/enable-webgl2.ts` | 适配 | 同上，`__WEB__` -> `isWeb()` |
| `video-element.ts` | `runtime/video-element.ts` | 适配 | 继承 `./react-lynx-element.js` + `isWeb()` |
| `canvas-element.ts` | `runtime/canvas-element.ts` | 适配 | 继承 `./react-lynx-element.js` + `isWeb()` + 构造时读取节点已有 `width`/`height` 属性初始化 `CanvasSurface`（ReactLynx JSX 属性在 `wrapCanvas` 前已写入原生节点） |
| `dom-globals.ts` | `runtime/dom-globals.ts` | 适配 | 移除 Angular `writePendingClasses`/`text-flow` 依赖（内联 `ANIMATION_TIMING_PROPERTIES`）；补充 ReactLynx PrimJS 主线程兜底：`requestAnimationFrame`/`cancelAnimationFrame`（优先原生与 `lynx.requestAnimationFrame`，兜底 `setTimeout(16)`）、`queueMicrotask`、`atob`/`btoa` |
| `enable-canvas.ts` | `runtime/enable-canvas.ts` | 适配 | 将 Angular `setCanvasElementFactory`/`setShellCanvasCheck` 替换为 ReactLynx 入口 `wrapCanvas`、`wrapVideo`、`notifyLayout`、`releaseCanvas`，通过 `globalThis[Symbol.for('lynx-canvas.registry')]` 在页面 bundle 与 `three-runtime` external bundle 间共享同一实例 |
| （上游 `lynx-element/` + `layout.ts`） | `runtime/react-lynx-element.ts` | 新增适配层 | 映射 `setAttribute`/`setStyle`/`removeStyle` 到 `MainThread.Element`；由 `notifyLayout`（`main-thread:bindlayoutchange`）与 `invoke('boundingClientRect')` 驱动 `getBoundingClientRect`/`clientWidth`/`clientHeight`/`ResizeObserver`；`setPointerCapture`/`releasePointerCapture` 为显式 no-op（ReactLynx 用 `consume-slide-event` 阻止滚动穿透） |
| （上游 `packages/runtime/src/lib/network/*` + `url/percent-encoding.ts`） | `runtime/network-helpers.ts` | 新增适配层 | 移植 Canvas 所需的最小子集（`toWords`/`fromWords`/`base64ToBytes`/`decodeDataURL`/`Blob`/`DOMException`/`blobForURL`/`isHeldBlob`/`relayBytes`），解决 PrimJS 缺少 `atob`/`btoa`/`Blob` 与 iOS 数组读回问题 |
| （包入口） | `index.ts` | 新增入口 | 移除旧自写 `LynxCanvasElement` 和 `LynxCanvas2DContext` facade，统一导出上游风格 API 与 `wrapCanvas`/`notifyLayout`/`releaseCanvas`/`ensureCanvasRuntime` |

---

## 二、Android Native 文件对照

上游目录：`packages/native/templates/android/app/src/main/java/dev/angularlynx/shell/`
本仓库目录：`android/lynx-shell/src/main/java/com/example/lynxshell/canvas/`

| 上游文件 | 本仓库文件 | 状态 | 说明 / 适配原因 |
|---|---|---|---|
| `BitmapPresenter.kt` | `canvas/BitmapPresenter.kt` | 一致（仅改包名） | 恢复上游 `TextureView`/`SurfaceTexture` 呈现，已删除非上游 `presentSoftware` |
| `BitmapRendererContext.kt` | `canvas/BitmapRendererContext.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `Canvas2DContext.kt` | `canvas/Canvas2DContext.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `Canvas2DOps.kt` | `canvas/Canvas2DOps.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `CanvasFilter.kt` | `canvas/CanvasFilter.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `CanvasUI.kt` | `canvas/CanvasUI.kt` | 一致（仅改包名） | 恢复上游 `TextureView` + `isOpaque = false` + `SurfaceTextureListener` + `setOpaque`，已删除非上游 `SurfaceView` 与 `run2D`/`runWebGL` |
| `ModuleBytes.kt` | `canvas/ModuleBytes.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `SystemFontFamilies.kt` | `canvas/SystemFontFamilies.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `WebGLContext.kt` | `canvas/WebGLContext.kt` | 一致（仅改包名） | 恢复上游 `TextureView`/`SurfaceTexture` EGL 窗口绑定，已删除非上游 `bitmapPresenter` fallback |
| `WebGLOps.kt` | `canvas/WebGLOps.kt` | 一致（仅改包名） | 仅 `package` 行差异 |
| `WebGLModule.kt` | `canvas/WebGLModule.kt` | 适配 | 由原 `CanvasModule.kt` 更名并对齐上游，保持 JS 模块名 `AngularLynxWebGL`，移除非上游 `CanvasRegistry.ensure2D/ensureWebGL/run2D/runWebGL`；因本仓库未移植 `VideoUI.kt`，`videoSize(videoId)` 固定返回 `0x0` |
| （APT 生成） | `canvas/CanvasUIPropsSetter.kt` | 新增适配 | Lynx 4.3 无 APT 注解处理器，手动实现 `CanvasUI$$PropsSetter` 继承 `LynxUI$$PropsSetter`，仅处理 `canvas-id` 并透传标准样式/布局属性 |
| （APT 生成） | `canvas/CanvasUIPropsAndMethods.kt` | 新增适配 | 手动实现 `CanvasUI$$MethodInvoker` 委托给 `LynxUI$$MethodInvoker`（保留 `boundingClientRect`，已删除非上游 `run2D`/`runWebGL`） |
| `MainActivity.kt`（注册段） | `runtime/CanvasRuntime.kt` | 适配 | 接入本仓库 Builder 注册 `WebGLModule`、`CanvasUI.behavior()` 并开启 `setEnableMTSModule(true)` |
| `VideoUI.kt` / `VideoFrames` | 未移植 | 未移植 | 不在 Canvas 范围内；导致 `canvas-e2e` 的 Video 行为 `Video: unsupported` |

---

## 三、iOS Native 文件对照

上游目录：`packages/native/templates/ios/App/`
本仓库目录：`ios/LynxShellKit/Canvas/`（ANGLE 二进制位于 `ios/Frameworks/`，revision `a9d273575638975f4f31aff9523c5194f36ecb61` 与上游 `build-angle-ios-frameworks.sh` 一致）

| 上游文件 | 本仓库文件 | 状态 | 说明 / 适配原因 |
|---|---|---|---|
| `AngularLynxCanvas2DOps.h` | `Canvas/LynxCanvas2DOps.h` | 仅改名 | 仅 `AngularLynx` -> `Lynx` 机械前缀替换，0 逻辑差异 |
| `AngularLynxWebGLOps.h` | `Canvas/LynxWebGLOps.h` | 仅改名 | 同上，0 逻辑差异 |
| `AngularLynxCanvas2DContext.m` | `Canvas/LynxCanvas2DContext.m` | 仅改名 | 仅前缀替换与 `#import "LynxCanvas.h"`，0 逻辑差异 |
| `AngularLynxBitmapRendererContext.m` | `Canvas/LynxBitmapRendererContext.m` | 仅改名 | 仅前缀替换与 `#import "LynxCanvas.h"`，0 逻辑差异 |
| `AngularLynxWebGLContext.m` | `Canvas/LynxWebGLContext.m` | 适配 | 除前缀替换与 `#import "LynxCanvas.h"` 外，新增 2 项必要适配：<br>1. `#import "LynxAngleGLES3.h"` 并在 `metalDisplay()` 调用 `LynxLoadAngleGL()`，通过 `dlopen`/`dlsym` 直接绑定 ANGLE `libGLESv2.framework` 的全部 210 个 `gl*` 符号（使 `LynxWebGLContext.o` 含 0 个外部 `_gl*` 符号），彻底避免宿主集成 `AMap3DMap` 等链接系统 `OpenGLES.framework` 的模块时发生 Mach-O 符号劫持（`WebGL: link failed`）；<br>2. 在 `#if TARGET_OS_SIMULATOR` 分支追加 `EGL_FEATURE_OVERRIDES_ENABLED_ANGLE = {"allowRuntimeSamplerCompareMode", NULL}`（见下方根因说明）；真机 `#else` 分支与上游完全一致 |
| （新增隔离头） | `Canvas/LynxAngleGLES3.h` | 新增适配 | 封装 210 个 GLES3 函数指针表与 `dlopen`/`dlsym` 加载逻辑，实现 ANGLE `libGLESv2` 与高德地图系统 `OpenGLES` 在同一 App 内零冲突共存 |
| `AngularLynxWebGL.h` | `Canvas/LynxCanvas.h` | 适配 | 保留原文件名避免无谓修改 `project.pbxproj`；协议由 `<LynxModule>` 改为 `<LynxContextModule>` 并新增 `+destroyForContext:`（多 `LynxView` 生命周期清理）；已移除非上游 `ensure*`/`run*` 扩展 |
| `AngularLynxWebGL.m` | `Canvas/LynxCanvas2DModule.m` | 适配 | 保留原文件名；保持 JS 模块名 `AngularLynxWebGL` 与 UI 名 `canvas`；移除非上游 `run2D`/`runWebGL` UI 方法和 `fallbackContexts`；新增弱表、`initWithLynxContext:`、`destroy`、`hasLynxViewDestroyed` 守卫（多页面多 `LynxView` 安全释放）；`CGBitmapInfo` 强转（Xcode 编译兼容）；因未移植 `AngularLynxVideo`，`videoSize:` 固定返回 `0x0` |
| `AppDelegate` / `ViewController`（注册段） | `Native/LynxNativeRuntime.m` | 适配 | 注册 `LynxWebGLModule`、`LynxCanvas`，销毁时调用 `destroyForContext:`；保留既有 `enableMTSModule = YES` 与 Provider Registry |
| `AngularLynxVideo*` | 未移植 | 未移植 | 不在 Canvas 范围内 |

### iOS 18.1 Simulator 阴影适配根因说明

- `playground/package.json` 使用 `three@0.188.0`（上游示例为 `^0.187.0`）。Three.js 0.188 移除了旧软件 `PCFSoftShadowMap` 实现，统一改用硬件 `DepthTexture`（`GL_DEPTH_COMPONENT24` + `glTexStorage2D`）+ `GL_TEXTURE_COMPARE_MODE = GL_COMPARE_REF_TO_TEXTURE` + GLSL `sampler2DShadow`。
- iOS 18.1 Simulator 的 `MTLDevice`（`Apple iOS simulator GPU`）仅上报 `Apple2=1, Apple3=0`，导致 ANGLE Metal 默认关闭 `allowRuntimeSamplerCompareMode`（真机 A9+/iOS 14+ 均为 `Apple3+`，默认开启）。关闭后 ANGLE 仍将 `texture(sampler2DShadow, vec3)` 译为 `metal::depth2d::sample_compare`，却未设置 `MTLSamplerDescriptor.compareFunction`（保持默认 `MTLCompareFunctionNever`），使深度比较恒返回 `0.0`、`glGetError()` 为 `0x0`，造成地面全部被判为阴影。
- 解决方案：在 `LynxWebGLContext.m` 的 `metalDisplay()` 中仅于 `#if TARGET_OS_SIMULATOR` 下通过 `EGL_FEATURE_OVERRIDES_ENABLED_ANGLE` 启用 `"allowRuntimeSamplerCompareMode"`（约 6 行代码），真机路径零影响，不修改 ANGLE 二进制。
- 构建参数说明：本机 Xcode SDK `iphonesimulator27.1` 要求最低部署目标 `15.0`，`xcodebuild` 通过命令行参数 `IPHONEOS_DEPLOYMENT_TARGET=15.0` 覆写，未修改任何 Xcode 工程文件。

---

## 四、页面与示例对照

| 上游页面 | 本仓库页面 | Bundle 名 | 状态 | 说明 / 适配原因 |
|---|---|---|---|---|
| `examples/element-canvas/src/app/app.ts` | `playground/src/pages/canvas-element/` | `canvas-element.lynx.bundle` | 适配（1:1 场景） | Three.js 场景放进 `three-runtime` external section，通过 `wrapCanvas` 接入；触摸拖拽用 `main-thread:bindtouchstart/move/end/cancel`；圆角卡片 `overflow: hidden` 与文案 1:1 照搬 |
| `examples/element-canvas-2d/src/app/app.ts` | `playground/src/pages/canvas-2d/` | `canvas-2d.lynx.bundle` | 适配（1:1 场景） | 渐变圆角柱状图 + 粉色趋势线 + `consume-slide-event` 签名板 + Clear/Save `toDataURL('image/png')` `<image>` 预览 + 2D 离屏纹理 Three.js 旋转立方体 + 像素探针文案 |
| `packages/e2e/fixtures/canvas.ts` + `native/canvas.yaml` | `playground/src/pages/canvas-e2e/` | `canvas-e2e.lynx.bundle` | 适配（Video 项阻断） | 完整移植 WebGL2 / 2D / Filter / Shadow Composite / ImageBitmap / Crop / BitmapRenderer / Clock / instanceof 检查；因无 `VideoFrames` 桥，Video 行输出 `Video: unsupported` |
| `examples/solar-system/` | `playground/src/pages/canvas-solar-system/` | `canvas-solar-system.lynx.bundle` | 适配（资源优化，零删减场景元素） | 完整保留 9 天体+月球、土星环、大气辉光、星空银河、黄铜立柱/悬臂/刻度环、红木机箱、DateDial、NamePlates、SpecPlate 与交互。适配项如下：<br>1. 贴图加载改用 `new Image()` + `new THREE.Texture()` + `?inline` data URL（规避 PrimJS 无 `fetch`/`AngularLynxAssets`）；<br>2. 6 张行星 JPEG 由 `2048×1024`（1.82MB / 解码 48MB）缩放为 `1024×512` q=84（666KB / 解码 12MB）并串行分帧解码（每张间隔 16ms）；<br>3. 球体改为场景级共享几何体（`48×32` / `24×16`）并适度精简光环/轨道/黄铜段数与 `engravingTexture`（`720×16`），解决 Android API 26 默认 48MB Java Heap 下 `JavaOnlyArray.pushLong` OOM（不改 `AndroidManifest.xml`）；<br>4. `DateDial` SVG 由 `672×672` 全圆改为仅绘制顶部可见弧 `width×58px`，规避 Android API 26 `SVGImageView` 软件图层 8.29MB 上限告警；<br>5. 全屏沉浸模式下在全景左上角提供同款拉丝黄铜 `< BACK` 按钮返回宿主；<br>6. 避开 ReactLynx SWC worklet 编译器兄弟块重复局部变量捕获 bug。 |
| （无） | 原 `playground/src/pages/canvas-demo/` | `canvas-demo.lynx.bundle` | 已删除 | 移除旧手写命令流页面、路由及两端未跟踪旧 Bundle |
| `packages/ui/src/lib/components/*chart*` | 未移植 | — | 不在范围内 | 上游为 SVG + `@tanstack/charts`，非 Canvas |

---

## 五、测试移植对照

运行命令：`pnpm --dir playground test:canvas`（`vitest run src/native-elements/canvas`）
结果：**20/20 测试文件通过，482/482 条用例通过**（约 0.8–1.0s）。

| 测试文件 | 上游用例移植状态 | 说明 |
|---|---|---|
| `runtime/bitmap-renderer-context.test.ts` (21) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/canvas-2d-context.test.ts` (34) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/canvas-element.test.ts` (31) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/css-color.test.ts` (7) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/css-filter.test.ts` (12) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/css-font.test.ts` (11) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/detached-canvas.test.ts` (15) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/dom-globals.test.ts` (18) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/enable-canvas-2d.test.ts` (6) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/enable-webgl2.test.ts` (5) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/image.test.ts` (35) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/native-image.test.ts` (2) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/path.test.ts` (24) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/video-element.test.ts` (6) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/web-image-sources.test.ts` (6) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/web-instanceof.test.ts` (8) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/webgl-bridge.test.ts` (18) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/webgl2-context.test.ts` (209) | 100% 保留 | 0 删除 / 0 跳过 |
| `runtime/enable-canvas.test.ts` (11) | 改写 2 条 Angular 用例 -> 3 条 ReactLynx 用例 | 仅依赖 Angular `canvasElementFor` / `createCanvasElement` + `setShellCanvasCheck` 的 2 条（占 2/479 ≈ 0.4%）改写为 `wrapCanvas` / `notifyLayout` / `releaseCanvas`；其余 8 条 `installCanvasClasses` & `ɵenableCanvas` 完整保留 |
| `index.test.ts` (3) | 新增 | 验证 ReactLynx 入口导出与 `wrapCanvas` 注册表行为 |
| `testing/fake-*.ts` (5 文件) | 100% 移植 | `fake-webgl-bridge.ts`、`fake-canvas-2d-bridge.ts`、`fake-bitmap-renderer-bridge.ts`、`fake-native-global.ts`、`fake-webgl.ts` |

Android 侧新增 `android/lynx-shell/src/test/kotlin/com/example/lynxshell/canvas/CanvasContractTest.kt`（4 条契约测试，全过）。

---

## 六、E2E 验收行对照（`canvas-e2e` vs 上游 `packages/e2e/native/canvas.yaml`）

| 上游期望行 | Android 实测 | iOS 实测 | 状态 |
|---|---|---|---|
| `WebGL: 0,0,255,255` | `WebGL: 0,0,255,255` | `WebGL: 0,0,255,255` | ✅ 一致 |
| `2D: 0,128,0,255 filter ok;...` | `2D: 0,128,0,255 filter ok; Video: unsupported` | `2D: 0,128,0,255 filter ok; Video: unsupported` | ✅ 2D & filter 一致 |
| `Bitmap: ok` + 红色方块 | `Bitmap: ok` + 2 个 `#ff0000` 方块 | `Bitmap: ok` + 2 个 `#ff0000` 方块 | ✅ 一致 |
| `Clock: sub-ms` | `Clock: sub-ms` | `Clock: sub-ms` | ✅ 一致 |
| `...; Video: 32x64 red,blue / red,blue` | `Video: unsupported` | `Video: unsupported` | ⚠️ 阻断（无 `VideoUI` / `VideoFrames` 桥） |
