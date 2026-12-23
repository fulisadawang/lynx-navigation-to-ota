# Canvas 2D / WebGL2 / BitmapRenderer Attribution

The Objective-C Canvas/WebGL2/BitmapRenderer native bridge files in this
directory are aligned 1:1 with the upstream AngularLynx iOS shell templates
(`packages/native/templates/ios/App/AngularLynx*.{h,m}`) at commit
`74227692ca8004a71aabbb76490eb0f9362acff5` (MIT licensed):

| Local File | Upstream File |
| --- | --- |
| `LynxCanvas.h` | `AngularLynxWebGL.h` |
| `LynxCanvas2DModule.m` | `AngularLynxWebGL.m` |
| `LynxWebGLOps.h` | `AngularLynxWebGLOps.h` |
| `LynxWebGLContext.m` | `AngularLynxWebGLContext.m` |
| `LynxCanvas2DOps.h` | `AngularLynxCanvas2DOps.h` |
| `LynxCanvas2DContext.m` | `AngularLynxCanvas2DContext.m` |
| `LynxBitmapRendererContext.m` | `AngularLynxBitmapRendererContext.m` |

## Minimal Local Adaptations

1. **Class/symbol prefix**: Mechanical `AngularLynx` -> `Lynx` replacement for
   Objective-C classes and C helpers (`LynxCanvas`, `LynxWebGLModule`,
   `LynxCanvasView`, `LynxCanvasTarget`, `LynxDecodedImage`,
   `LynxCanvasContext`, `LynxWebGLContext`, `LynxCanvas2DContext`,
   `LynxBitmapRendererContext`, `LynxCanvasRegistry`, `LynxBytesFromWords`,
   `LynxEncodeImage`). The JS-facing module name remains `AngularLynxWebGL` and
   the `<canvas>` UI registration name remains `canvas`.
2. **File names**: Existing filenames (`LynxCanvas.h` and
   `LynxCanvas2DModule.m`) are preserved so the CocoaPods target project does
   not require pod re-installation; internal `#import` lines reference
   `"LynxCanvas.h"`.
3. **Lynx 4.3 lifecycle safety**: `LynxWebGLModule` conforms to
   `LynxContextModule` and exposes `+destroyForContext:` invoked by
   `LynxNativeRuntime.destroyView:`, and `LynxCanvasView` checks
   `context.hasLynxViewDestroyed` before dispatching to `runOnTasmThread:`.
4. **Compiler compatibility**: Explicit `(CGBitmapInfo)` casts on
   `CGBitmapContextCreate` flags in `LynxCanvas2DModule.m` for strict Clang
   warning compatibility.
5. **No `AngularLynxVideo` bridge**: `AngularLynxVideo.{h,m}` is not bundled in
   `LynxShellKit`; `videoSize:` returns `{width: 0, height: 0}`.
6. **ANGLE Metal backend & iOS Simulator shadow compare**: WebGL2 runs through
   the prebuilt ANGLE Metal backend in `ios/Frameworks/libEGL.xcframework` and
   `ios/Frameworks/libGLESv2.xcframework` (Apache License 2.0, headers in
   `ios/Frameworks/ANGLE/include`, linked via `LynxShellKit.podspec` and
   `LynxShellKitE2ECore.podspec`). Under `#if TARGET_OS_SIMULATOR`,
   `LynxWebGLContext.m`'s `metalDisplay()` enables ANGLE's
   `allowRuntimeSamplerCompareMode` feature via
   `EGL_FEATURE_OVERRIDES_ENABLED_ANGLE` so WebGL2 `sampler2DShadow` hardware
   depth comparison (used by Three.js 0.188 `PCFShadowMap`) works on iOS
   Simulator GPUs that only report `MTLGPUFamilyApple2` (physical devices are
   unchanged).
7. **ANGLE `libGLESv2` symbol isolation (`LynxAngleGLES3.h`)**: Host apps that
   also link Apple's `OpenGLES.framework` (such as `AMap3DMap` via `LynxMapKit`)
   place `-framework OpenGLES` ahead of `-framework libGLESv2` in CocoaPods
   `OTHER_LDFLAGS`. Because `LynxShellKit` is a static framework, Mach-O
   two-level namespace would otherwise bind `LynxWebGLContext.o`'s `gl*` calls
   to Apple's `OpenGLES.framework` (without an `EAGLContext`) while `egl*` binds
   to ANGLE, breaking shader linking and drawing. `LynxAngleGLES3.h` resolves
   all 210 `gl*` entry points directly from ANGLE's `libGLESv2.framework` via
   `dlopen`/`dlsym` once in `metalDisplay()`, leaving `LynxWebGLContext.o` with
   zero external `_gl*` undefined symbols and keeping `AMap3DMap`'s Apple
   OpenGLES usage completely isolated.
