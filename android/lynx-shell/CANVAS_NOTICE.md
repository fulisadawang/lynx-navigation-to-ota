# AngularLynx Canvas / WebGL 适配说明

`canvas/` 目录中的 Canvas 2D、WebGL2/GLES、滤镜、BitmapRenderer、绘制命令、位图展示、
字体解析和二进制载荷桥接实现，与上游 AngularLynx 仓库 commit
`74227692ca8004a71aabbb76490eb0f9362acff5` 的
`packages/native/templates/android/app/src/main/java/dev/angularlynx/shell/`
逐文件 1:1 对齐：

- `CanvasUI.kt`（上游 `TextureView` + `SurfaceTextureListener` 实现）
- `WebGLModule.kt`（注册模块名 `AngularLynxWebGL`）
- `WebGLContext.kt`、`WebGLOps.kt`
- `Canvas2DContext.kt`、`Canvas2DOps.kt`、`CanvasFilter.kt`
- `BitmapRendererContext.kt`、`BitmapPresenter.kt`
- `ModuleBytes.kt`、`SystemFontFamilies.kt`

## 仅保留的必要适配

1. **包名与注册入口**：将上述 11 个文件的 package 改为 `com.example.lynxshell.canvas`，
   并通过 `CanvasRuntime.install(builder)` 统一开启 `setEnableMTSModule(true)`、
   注册 `WebGLModule`（`AngularLynxWebGL`）和 `CanvasUI.behavior()`（`canvas`）。
2. **Lynx 4.3 反射约定辅助类**：本模块不启用注解处理器，额外提供
   `CanvasUIPropsSetter.kt`（`CanvasUI$$PropsSetter`，继承 `LynxUI$$PropsSetter`，
   仅增加 `canvas-id` 属性并透传标准 `LynxUI` 属性）与
   `CanvasUIPropsAndMethods.kt`（`CanvasUI$$MethodInvoker`，委托给
   `LynxUI$$MethodInvoker` 以保留 `boundingClientRect` 等标准 UI 方法，不添加任何非上游自定义方法）。
3. **无 AngularLynx `VideoUI` 适配**：本 Shell 未引入上游 `VideoUI.kt`（视频组件由 Lynx
   XElement 提供），`WebGLModule.videoSize(videoId)` 保留上游方法签名并固定返回 `0x0`。

## 许可证与说明

上游源码（AngularLynx / `@blotch/angular-lynx-native`）以 MIT License 发布，
本目录继续遵循 MIT 许可分发。MIT 许可证全文见 <https://opensource.org/license/mit/>。

Android WebGL2 使用系统 EGL14/GLES30 OpenGL ES 3.0 路径，不携带 iOS ANGLE 二进制或其它
第三方图形库。`WebGLOps.kt` 和 `Canvas2DOps.kt` 是上游 runtime opcode 生成结果，命令编号
必须和页面侧 AngularLynx Canvas protocol 保持一致。
