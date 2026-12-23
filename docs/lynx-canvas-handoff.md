# Lynx Canvas / WebGL2 / Three.js 交接文档

## 文档用途

这份文档记录本仓库 Canvas / WebGL2 / Three.js 能力与 AngularLynx 上游（commit `74227692ca8004a71aabbb76490eb0f9362acff5`）1:1 对齐后的实现现状、验证命令、真实像素验收证据、尚未完成项与明确阻断原因。只写已验证事实，不把文案当像素证据。

完整逐文件对照、适配清单与测试移植明细见 [lynx-canvas-angularlynx-parity.md](file:///Users/nieyutan/Documents/hbc-git/codex/lynx-navigation-to-ota/docs/lynx-canvas-angularlynx-parity.md)。

## 当前工作区

- 工作目录：`/Users/nieyutan/Documents/hbc-git/codex/lynx-navigation-to-ota`
- 当前分支：`codex/lynx-p0-dev-contracts`
- 基线提交：`47d22d6 Codex 提交：集中维护 Playground Route 与 Bundle Catalog`
- 提交状态：**未 Commit、未 Push、未 Merge**；工作区保留所有既有 OTA / Bridge 改动
- 范围说明与可视化路径区分：
  - HarmonyOS Canvas 不在范围内
  - **Canvas 2D 图表 vs SVG 矢量图表明确区分**：`canvas-2d` 中的渐变柱状图/趋势线基于主线程 Canvas 2D 像素画布绘制（属于 Canvas 能力）；同时本仓库已在 Step 3 独立移植了上游 AngularLynx `packages/ui` 的 **SVG 矢量图表库**（`playground/src/components/charts/`，基于 `@tanstack/charts` + `d3-shape` + ServalSVG `<svg content>` + 原生定位 `<text>`，提供 `LineChart`、`BarChart`、`AreaChart`、`ScatterChart`、`CandlestickChart`、`PieChart`，独立展示页 `svg-charts.lynx.bundle`），该图表库**不属于 Canvas 像素渲染管线**，与 Canvas 2D/WebGL2 互补共存。
  - **Video-to-Canvas 帧桥已补齐并完成双端像素验证**：Step 1 已完成 Android `VideoUI` / `VideoFrameTarget`（含 API < 29 `OMX.google.*` 软解轨道旋转补偿）与 iOS `LynxVideo` / `LynxVideoFrames` 移植，并在 `canvas-e2e` 接入可见/隐藏 `<video>` 至 Canvas 2D (`drawImage`) 与 WebGL2 (`texImage2D`) 帧读回，Android Emulator 与 iOS Simulator 均已实测输出 `Video: 32x64 red,blue / red,blue`。

> [!NOTE]
> **已作废并移除的旧实现**：旧版 `playground/src/pages/canvas-demo/`、手写命令流 Line/Bar Chart smoke、`probeWebGL2`、Android `SurfaceView` + `presentSoftware`、`CanvasModule.kt`、非上游 `run2D`/`runWebGL` UI 方法、旧 `LynxCanvas2DContext` facade 及未跟踪旧产物 `canvas-demo.lynx.bundle` 均已移除，全部替换为 AngularLynx 1:1 方案。

---

## 当前实现地图

### Playground Canvas Runtime

目录：`playground/src/native-elements/canvas/`

- `index.ts`：统一导出上游风格 API（`ɵenableCanvas`、`ɵenableCanvas2D`、`ɵenableWebGL2`、`ɵenableCanvasGlobals`、`ɵenableResizeObserver`、`ensureCanvasRuntime`）及 ReactLynx 包装入口（`wrapCanvas`、`notifyLayout`、`releaseCanvas`、`wrapVideo`）。
- `runtime/`：与上游 `packages/runtime/src/lib/canvas/` 1:1 对齐，含 `canvas-element.ts`、`canvas-surface.ts`、`canvas-2d-context.ts`、`webgl2-context.ts`、`webgl-bridge.ts`、`bitmap-renderer-context.ts`、`detached-canvas.ts`、`image.ts`、`image-data.ts`、`path.ts`、`css-color.ts`、`css-filter.ts`、`css-font.ts`、`dom-globals.ts`、`enable-*.ts`、`web-instanceof.ts`、`web-image-sources.ts`、`video-element.ts`，以及 ReactLynx 最小适配层 `react-lynx-element.ts`、`network-helpers.ts`。
- `testing/`：移植上游全部 5 个 `fake-*.ts` 测试替身。
- `three-main-thread.ts`：`three-runtime` external section 入口，导出 `startElementCanvasScene`、`startCanvas2DPage`、`runCanvasE2E`、`startSolarSystemScene`。

### Playground 页面与 External Bundle

- `playground/rslib.three.config.ts`：构建 `three-runtime.lynx.bundle`（`LAYERS.MAIN_THREAD`，1018.5 kB），通过 `lynx.fetchBundle(url, {}).wait(5)` + `lynx.loadScript('three-runtime', { bundleName: response.url })` 加载。
- 新增 4 个 1:1 移植页面（`playground/src/lib/routes.ts` & `playground/src/pages/main/App.tsx` 已同步）：
  - `canvas-element`（`canvas-element.lynx.bundle`，119K）：上游 `examples/element-canvas`（Three.js 光照软阴影 TorusKnot，触摸拖拽旋转）
  - `canvas-2d`（`canvas-2d.lynx.bundle`，124K）：上游 `examples/element-canvas-2d`（渐变圆角柱状图 + 粉色趋势线 + 签名板 + Save PNG `<image>` 预览 + 2D 离屏纹理旋转立方体 + 像素探针）
  - `canvas-e2e`（`canvas-e2e.lynx.bundle`，118K）：上游 `packages/e2e/fixtures/canvas.ts`（WebGL2 / 2D / Filter / Shadow Composite / ImageBitmap / Crop / BitmapRenderer / Clock / instanceof，现已补齐可见 + 隐藏 `<video>` `assets://bundles/video.mp4` 至 Canvas 2D & WebGL2 帧读回验收）
  - `canvas-solar-system`（`canvas-solar-system.lynx.bundle`，400K）：上游 `examples/solar-system`（3D 太阳系仪全场景 + NASA 行星贴图 + DateDial + NamePlates + SpecPlate）
- 新增非 Canvas 的 SVG 矢量图表展示页（与 Canvas 2D 图表独立区分）：
  - `svg-charts`（`svg-charts.lynx.bundle`）：基于 `@tanstack/charts` + `d3-shape` + ServalSVG 序列化器的 ReactLynx 矢量图表库（`LineChart`、`BarChart`、`AreaChart`、`ScatterChart`、`CandlestickChart`、`PieChart`）与 Liquid Glass / XElement 原生增强展示页

### Android Shell

目录：`android/lynx-shell/src/main/java/com/example/lynxshell/canvas/`

- 11 个基础 Canvas Kotlin 文件与上游 `dev/angularlynx/shell/` 1:1 对齐（10 个文件仅改 package 名；`WebGLModule.kt` 保持 JS 模块名 `AngularLynxWebGL`）；Step 1 新增 `VideoUI.kt`、`VideoFrameTarget.kt`、`VideoUIPropsSetter.kt` 并升级 `WebGLModule.kt` `videoSize(videoId)` 返回真实视频尺寸，支持 `assets://...` → `asset:///...` 离线 Media3 ExoPlayer 播放，由 `XElementRuntime.kt` 覆盖注册 `"video"`。
- `CanvasUI.kt` 恢复上游 `TextureView` 实现（支持 `overflow: hidden` 圆角裁剪与 `setOpaque`）。
- `CanvasUIPropsSetter.kt` / `CanvasUIPropsAndMethods.kt` / `VideoUIPropsSetter.kt` 保留 Lynx 4.3 必需的反射辅助，继承/委托给 `LynxUI$$`（并在 `consumer-rules.pro` 保留 `-keep`）。
- `runtime/CanvasRuntime.kt` 注册 `WebGLModule` + `CanvasUI.behavior()` 并开启 `setEnableMTSModule(true)`。
- `resource/ShellEmbeddedFetchers.kt` 保持不变，继续提供 `TEMPLATE` 和 `DYNAMIC_COMPONENT` Provider（防止 `No available provider or fetcher`）。

### iOS Shell

目录：`ios/LynxShellKit/Canvas/`（ANGLE xcframework 位于 `ios/Frameworks/`，revision `a9d273575638975f4f31aff9523c5194f36ecb61`）

- 7 个基础 Canvas 文件与上游 `AngularLynx*.{h,m}` 1:1 对齐（`AngularLynx` -> `Lynx` 前缀，保持 JS 模块名 `AngularLynxWebGL` 与 UI 名 `canvas`）；Step 1 新增 `LynxVideo.{h,m}`（`LynxVideo : LynxUIVideo`、`LynxVideoFrames <LynxCanvasContext>`，支持 `assets://...` 解析至 `NSBundle.mainBundle.resourceURL`），并升级 `LynxCanvas2DModule.m` `videoSize:` 返回真实视频帧尺寸。
- 保留多 `LynxView` 生命周期适配（`LynxContextModule` + `+destroyForContext:` + `hasLynxViewDestroyed` 守卫）与 `CGBitmapInfo` 强转。
- `LynxWebGLContext.m` + `LynxAngleGLES3.h`：通过 `dlopen`/`dlsym` 直接加载 ANGLE `libGLESv2.framework` 的全部 210 个 `gl*` 符号（`LynxWebGLContext.o` 含 0 个外部 `_gl*` 符号），彻底解决主包 `LynxShell.app` 集成高德地图 `OpenGLES.framework` 时的符号劫持冲突（`WebGL: link failed`）；同时仅在 `#if TARGET_OS_SIMULATOR` 下启用 `"allowRuntimeSamplerCompareMode"` 修复 iOS 18.1 Simulator 硬件深度阴影问题，真机路径 0 影响。
- `Native/LynxNativeRuntime.m` 保留 `enableMTSModule = YES`、Provider Registry 与 `ShellTemplateProvider`，更新 5 行 Canvas 类名引用。

---

## 证据分级汇总

### 1. 已实现

- 完整 AngularLynx 1:1 Canvas 2D / WebGL2 / BitmapRenderer / OffscreenCanvas / ImageBitmap / ImageData / Path2D / CSS Filter / Font / `toDataURL` / `toBlob` / `convertToBlob` JS runtime 与 ReactLynx 适配层。
- Android `TextureView` + EGL14/GLES30 + `android.graphics.Canvas` 原生实现与 Lynx 4.3 接线。
- iOS `CAMetalLayer` / ANGLE EGL / GLES3 + Core Graphics 原生实现与多 `LynxView` 生命周期接线。
- **Video-to-Canvas 视频帧桥（Step 1 新增）**：Android `VideoUI` / `VideoFrameTarget` / `VideoUIPropsSetter` + `WebGLModule.videoSize`、iOS `LynxVideo` / `LynxVideoFrames` + `LynxCanvas2DModule.videoSize:`、Playground `wrapVideo` + `playground/public/video.mp4` + `canvas-e2e` 可见/隐藏双 `<video>` 2D & WebGL2 帧读回用例（Wave 2 `verifier-v2` 已完成编译与双端实测 `Video: 32x64 red,blue / red,blue`）。
- Three.js external section（`three-runtime.lynx.bundle`）与 4 个上游 1:1 示例/验收页面（`canvas-element`、`canvas-2d`、`canvas-e2e`、`canvas-solar-system`）。
- **独立 SVG 矢量图表库（Step 3 新增，非 Canvas 像素渲染）**：移植自 AngularLynx `@tanstack/charts` + `d3-shape` + ServalSVG 序列化器的 6 类 ReactLynx 矢量图表组件（`LineChart`、`BarChart`、`AreaChart`、`ScatterChart`、`CandlestickChart`、`PieChart`）与 `svg-charts` 展示页（含 PrimJS ES2022 `primjs-compat.ts` 兼容层，与 `canvas-2d` 的像素画布图表互补，Wave 2 `verifier-v2` 已完成编译与双端实测）。
- OTA Canvas capability version gate（既有实现保持完整）。

### 2. 已静态验证

> **增量验证完成（Wave 2 `verifier-v2`）**：在保留下方 Canvas 基线验证的基础上，Step 1 Video-to-Canvas（`VideoUI`/`LynxVideo`/`canvas-e2e`）、Step 2 流式网络标准与 Step 3 SVG 矢量图表（`components/charts` + `svg-charts`）均已完成全量构建与单测验证（`pnpm --dir playground verify` -> 0 errors；`vitest run` -> **28/28** 文件、**529/529** tests PASS；Android `:lynx-shell:testDebugUnitTest` 23 suites / 162 tests PASS、`:lynx-capacitor:testDebugUnitTest` 6 suites / 41 tests PASS、`:app:assembleDebug` `BUILD SUCCESSFUL`；iOS `swift test --no-parallel` 108 tests in 13 suites PASS、`LynxShell` & `LynxShellE2EHost` 双 Target `** BUILD SUCCEEDED **`；`static_check_android_ios.py` `108 PASS, 0 WARN, 5 FAIL`）。

以下基线命令均已于 Canvas 1:1 交付产物上真实执行并通过：

```bash
pnpm --dir playground verify
# -> exit code 0 (tsc --noEmit, 0 errors)

pnpm --dir playground test:canvas
# -> Test Files  20 passed (20)
# -> Tests       482 passed (482) (Duration ~931ms)

pnpm --dir playground build
git restore android/app/src/main/assets/bundles ios/LynxShellSample/Resources/Bundles
git diff --check
# -> exit code 0
# 产物 SHA-1（dist / Android assets / APK / iOS 四端一致）：
#   canvas-2d.lynx.bundle           550d574a6f54 (124K)
#   canvas-e2e.lynx.bundle          44a1593a20fc (118K)
#   canvas-element.lynx.bundle      8292fb6b4f91 (119K)
#   canvas-solar-system.lynx.bundle 7d1de5569df2 (400K)
#   three-runtime.lynx.bundle       25aef639d9a7 (1018.5 kB)

cd android && gradle :app:assembleDebug :lynx-shell:testDebugUnitTest --no-daemon --no-parallel
# -> BUILD SUCCESSFUL (22 suites / 158 tests / 0 failures / 0 errors / 3 skipped；含新增 CanvasContractTest 4/4 passed)

cd ios/OtaIOSSDK && swift test --no-parallel
# -> Test run with 108 tests in 13 suites passed after 4.495 seconds.

xcodebuild -workspace ios/LynxShell.xcworkspace -scheme LynxShellE2EHost \
  -sdk iphonesimulator -destination 'id=F2C9901B-4A82-4A5F-AB89-C0C4A0311C5C' \
  IPHONEOS_DEPLOYMENT_TARGET=15.0 build
# -> ** BUILD SUCCEEDED **

python3 scripts/static_check_android_ios.py
# -> 结果: 108 PASS, 0 WARN, 5 FAIL
# 注：已在临时 worktree 检出 HEAD 47d22d6 对比验证，同样的 5 个 FAIL（Bridge / NativeModules / Android 共享元素几何）在基线即存在，0 新增 FAIL。
```

### 3. 已 Android Runtime 验证（直接像素与读回证据）

运行环境：AVD `codex_readiness_api26`（API 26，arm64，`-gpu swiftshader_indirect -accel off`，默认 48MB Java Heap），`TextureView` + EGL 正常无崩溃，通过显式 Activity `am start -n com.hugboga.custom/com.example.lynxshell.container.LynxShellActivity -d "hybrid://lynxview_page?url=assets://bundles/<page>.lynx.bundle"` 启动。

- **`canvas-e2e`**：页面显示 `WebGL: 0,0,255,255`、`Bitmap: ok`、`Clock: sub-ms`、`2D: 0,128,0,255 filter ok; Video: unsupported`，可见两块 `#ff0000` bitmaprenderer 红方块。
- **`canvas-2d`**：图表区 `unique=2192`（靛蓝柱 `#4338ca` 61,104 px、`#818cf8` 5,718 px、粉色趋势线 `#ec4899` 5,012 px）；触摸滑动签名两笔 -> 点击 Save -> 显示 `Saved as PNG` 缩略图；立方体卡背景 `#1f2233`（365k px）+ 2D 纹理色 `unique=10,728`；像素探针 `Pixel (255, 0, 0, 255); "Lynx" is 55px wide at 28px.`；四角 `#fafafa`、内侧 `#1f2233`，确认 `TextureView` 在 `overflow: hidden` 下圆角裁剪生效。
- **`canvas-element`**：背景 `#1f2233`、靛蓝 TorusKnot（41,654 px）、受光地面 `#40486c` + 软阴影 `#23283e`，1 秒连拍帧差 `106,044 px`（动画运行），圆角裁剪生效。
- **`canvas-solar-system`**：3D 太阳系仪全景完整渲染且 **0 OOM**（舞台区 `unique=45,743`，2 秒连拍 `diff pixels(>16)=2,651`），DateDial 黄铜刻度弧正常显示（`SVGImageView not displayed` 0 次）；点击 `EARTH` 铭牌飞入地球特写（蓝海/云层/澳大利亚/晨昏线/大气辉光）并显示银质 `SpecPlate` 与 `< ORRERY` 返回键。
- **负向日志**：logcat 中 `No available provider|FATAL|ANR |context lost|TypeError|ReferenceError|USER_RUNTIME_ERROR|OutOfMemory` 全部 **0 命中**。
- **Wave 2 `verifier-v2` 增量已验证（`PASS`）**：
  - **`canvas-e2e` Video-to-Canvas**：离线加载 `assets://bundles/video.mp4`，实测显示 `WebGL: 0,0,255,255`、`Bitmap: ok`、`Clock: sub-ms`、`2D: 0,128,0,255 filter ok; Video: 32x64 red,blue / red,blue`（截图：`android_canvas_e2e_video.png`）。
  - **`svg-charts`（非 Canvas ServalSVG 矢量图表与 Material Glass）**：`servalsvg:0.0.2` 在 `arm64-v8a` 模拟器无 `UnsatisfiedLinkError`，Material Glass Hero、等宽水平 `GlassPillBar` 及多系列 `<linearGradient>` `AreaChart` + 原生 `<text>` 坐标轴完整清晰渲染（截图：`android_svg_charts_glass.png`）。

### 4. 已 iOS Runtime 验证（直接像素与读回证据）

运行环境：iPhone 16 Pro Simulator（UDID `F2C9901B-4A82-4A5F-AB89-C0C4A0311C5C`，iOS 18.1），主包 `LynxShell.app`（`com.huangbaoche.client.store`，含高德地图 `OpenGLES.framework`）与 `LynxShellE2EHost.app`（`com.huangbaoche.client.store.otae2e`）均已安装并实测通过。

- **`canvas-e2e`**：`WebGL: 0,0,255,255`、`Bitmap: ok`、`Clock: sub-ms`、`2D: 0,128,0,255 filter ok; Video: unsupported` + 双 `#ff0000` 红方块，与 Android 一致。
- **`canvas-2d`**：图表区 `unique=2036`（`#4338ca` 77,654 px、`#818cf8` 9,675 px、粉色 `#ec4899` 6,580 px）；`axe` 触摸签名 -> Save -> 显示 PNG 缩略图；立方体 `#1f2233`（450k px）+ 纹理 `unique=12,628`；探针 `Pixel (255, 0, 0, 255); "Lynx" is 56px wide at 28px.`；圆角裁剪生效。
- **`canvas-element`**：修复 Simulator `allowRuntimeSamplerCompareMode` 后，地面受光 `#40486c`–`#454c6f`、投影 `#23283e`–`#24283e`（与 Android 一致），靛蓝 TorusKnot 53,522 px，1 秒连拍帧差 `126,708 px`，圆角裁剪生效。
- **`canvas-solar-system`**：3D 太阳系仪全景完整渲染（舞台区 `unique=47,243`，1.5 秒连拍 `diff pixels(>16)=4,099`，`AngularLynxWebGL.run` 2,454 次、`decodeImage` 12 次）；点击 `EARTH` 铭牌飞入地球特写并展示 `SpecPlate` 与 `< ORRERY`。
- **负向日志**：按进程过滤日志中 `No available provider|FATAL|ANR|context lost|TypeError|ReferenceError|USER_RUNTIME_ERROR` 全部 **0 命中**。
- **Wave 2 `verifier-v2` 增量已验证（`PASS`）**：在 iPhone 17 Simulator（UDID `518A5340-CB22-408A-A192-942BF51C7303`，iOS 27.0，`LynxShellE2EHost.app` `arm64`）实测通过：
  - **`canvas-e2e` Video-to-Canvas**：离线加载 `assets://bundles/video.mp4`，实测显示 `WebGL: 0,0,255,255`、`Bitmap: ok`、`Clock: sub-ms`、`2D: 0,128,0,255 filter ok; Video: 32x64 red,blue / red,blue`（截图：`ios_canvas_e2e_video.png`）。
  - **`svg-charts`（非 Canvas ServalSVG 矢量图表与 iOS Liquid Glass）**：iOS 27 原生 Liquid Glass (`GLASS`) `<blur-view>` Hero 与形变胶囊 `GlassPillBar`、ServalSVG `AreaChart` + `LineChart` 与原生 `<text>` 坐标轴完整渲染且与顶部 `< Lynx` 导航栏零重叠（截图：`ios_svg_charts_glass.png`）。

### 5. 仅有 Indirect Evidence

- 无（所有核心 Canvas 2D、WebGL2、BitmapRenderer、OffscreenCanvas、Video-to-Canvas 可见/隐藏双视频帧读回、Three.js 动画与阴影、Solar System 场景以及独立 ServalSVG 矢量图表页均已取得双端直接像素读回与截图证据）。

### 6. 尚未完成

- **`HTMLCanvasElement.captureStream()`**：上游与本仓库均未实现，需要独立 native media stream 编码管线方案。
- **完整 Web Platform Test (WPT) 矩阵**：当前移植了上游 Vitest 单测（529 tests 全量通过，其中 Canvas 20 文件 483 tests）和 E2E 闭环页，未建立完整 WPT runner。
- **Android 真机回归**：本轮运行证据来自 API 26 SwiftShader `arm64-v8a` 模拟器，真机 GPU（Adreno/Mali）尚未实测。
- **iOS 真机回归**：运行证据来自 iOS Simulator（iOS 18.1 / iOS 27.0）；Simulator 阴影修复位于 `#if TARGET_OS_SIMULATOR` 内不影响真机路径，但真机尚未实测。

### 7. 明确阻断原因

- **`HTMLCanvasElement.captureStream()` / 完整 WPT**：需要单独的原生媒体流编码管线（如 MediaCodec / VTCompressionSession -> WebRTC/MediaStream）与浏览器级 WPT harness，超出当前范围。
- **注（已解除的历史阻断）**：此前 `canvas-e2e` 中 `Video: unsupported` 的阻断已通过 Step 1 移植 `VideoUI` / `LynxVideo` 及内置 `playground/public/video.mp4` 解除，并经 Wave 2 `verifier-v2` 双端实测 `Video: 32x64 red,blue / red,blue` 验证闭环。

---

## Verifier 关键验收截图路径

基线 Canvas 截图保存在 `/Users/nieyutan/.gemini/antigravity/brain/d7bba76d-3637-4d8b-9184-a7c4b685c949/`，Wave 2 `verifier-v2` 增量验收截图保存在 `/Users/nieyutan/.gemini/antigravity/brain/0185f9f9-7b0e-4d72-b27b-dec8d96b81a8/`（并已同步副本至 `/Users/nieyutan/.gemini/antigravity/brain/aad44c7d-e071-450e-a0f5-d46369624003/scratch/`）：

- Android `canvas-e2e`（含 Video-to-Canvas `32x64 red,blue / red,blue`）：`android_canvas_e2e_video.png`（基线：`android-e2e-final.png`）
- iOS `canvas-e2e`（含 Video-to-Canvas `32x64 red,blue / red,blue`）：`ios_canvas_e2e_video.png`（基线：`ios-e2e-final.png`）
- Android `web-native-capabilities`（含 Streaming / SSE `11 PASS / 0 FAIL`）：`android_web_streaming_e2e.png`
- iOS `web-native-capabilities`（含 Streaming / SSE `11 PASS / 0 FAIL`）：`ios_web_streaming_e2e.png`
- Android `svg-charts`（ServalSVG 矢量图表 + Material Glass）：`android_svg_charts_glass.png`
- iOS `svg-charts`（ServalSVG 矢量图表 + Liquid Glass）：`ios_svg_charts_glass.png`
- Android `canvas-2d`（含签名 Save PNG 与 2D 纹理立方体）：`android-canvas-2d-cube.png`
- iOS `canvas-2d`：`ios-canvas-2d-cube.png`
- Android `canvas-element`（受光地面与软阴影）：`android-canvas-element-1.png`
- iOS `canvas-element`（阴影修复后）：`ios-canvas-element-fix-1.png`
- Android `canvas-solar-system`（全景 + 地球特写）：`android-solar-final-1.png`、`android-solar-final-earth.png`
- iOS `canvas-solar-system`（全景 + 地球特写）：`ios-solar-final-1.png`、`ios-solar-final-earth.png`

## 下一位开发者注意事项

1. 保留 Android `ShellEmbeddedFetchers` 的 `TEMPLATE` + `DYNAMIC_COMPONENT` Provider，不要退回只配 `AbsTemplateProvider`。
2. 每次修改 Playground 并执行 `pnpm --dir playground build` 后，务必恢复既有已跟踪 Bundle：`git restore android/app/src/main/assets/bundles ios/LynxShellSample/Resources/Bundles && git diff --check`。
3. Android 启动深度链接请用显式 Activity：`adb shell am start -n com.hugboga.custom/com.example.lynxshell.container.LynxShellActivity -d "hybrid://lynxview_page?url=assets://bundles/<page>.lynx.bundle"`（隐式 Intent 可能弹 ResolverActivity）。
4. ReactLynx SWC worklet 编译器在 `'main thread'` 函数多个兄弟块中重复声明同名 `const` 时可能误捕获为外部自由变量，编写主线程 worklet 时避免在兄弟块重复声明同名局部 `const`。
5. 本地 Xcode SDK `iphonesimulator27.1` 构建需命令行附加 `IPHONEOS_DEPLOYMENT_TARGET=15.0`。
6. 不要把当前 5 个静态验收 FAIL 归因到 Canvas 改动，它们已在 `47d22d6` 基线上复现。
