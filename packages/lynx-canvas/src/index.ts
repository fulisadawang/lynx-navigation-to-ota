/**
 * @aloka/lynx-canvas
 *
 * ReactLynx Canvas runtime backed by the synchronous `AngularLynxWebGL` MTS module:
 * `<Canvas>`, Canvas 2D, WebGL2, `OffscreenCanvas`, and `createThreeExternalBundleConfig()`.
 */

import { Canvas, type CanvasElementProps, type CanvasProps } from './Canvas.js'
import { LynxImageBitmapRenderingContext } from './runtime/bitmap-renderer-context.js'
import {
  LynxCanvasGradient,
  LynxCanvasPattern,
  LynxCanvasRenderingContext2D,
  LynxDOMMatrix,
  LynxTextMetrics,
} from './runtime/canvas-2d-context.js'
import { LynxCanvasElement } from './runtime/canvas-element.js'
import { CanvasSurface } from './runtime/canvas-surface.js'
import {
  LynxDetachedCanvas,
  LynxOffscreenCanvas,
} from './runtime/detached-canvas.js'
import {
  installCanvasGlobals,
  installCanvasInstanceClasses,
  installResizeObserver,
  LynxWebGL2RenderingContextGlobal,
} from './runtime/dom-globals.js'
import {
  installCanvasClasses,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
  wrapVideo,
  ɵenableCanvas,
} from './runtime/enable-canvas.js'
import { install2DGlobals, ɵenableCanvas2D } from './runtime/enable-canvas-2d.js'
import {
  ɵenableCanvasGlobals,
  ɵenableResizeObserver,
} from './runtime/enable-canvas-globals.js'
import { ɵenableWebGL2 } from './runtime/enable-webgl2.js'
import {
  createImageBitmap,
  imageBitmapOfCanvas,
  LynxImageBitmap,
  LynxImageElement,
} from './runtime/image.js'
import { LynxImageData } from './runtime/image-data.js'
import {
  createObjectURL,
  installObjectURLs,
  LynxBlob,
  revokeObjectURL,
} from './runtime/network-helpers.js'
import { LynxPath2D } from './runtime/path.js'
import {
  ReactLynxElement,
  toDOMRect,
  type LayoutChangeInput,
  type LayoutRect,
  type LynxDOMRect,
  type MainThreadElementLike,
} from './runtime/react-lynx-element.js'
import { LynxVideoElement } from './runtime/video-element.js'
import {
  getCanvas2DBridge,
  getWebGLBridge,
  setCanvas2DBridgeForTesting,
  setWebGLBridgeForTesting,
  WEBGL_MODULE_NAME,
} from './runtime/webgl-bridge.js'
import { LynxWebGL2RenderingContext } from './runtime/webgl2-context.js'
import {
  createThreeExternalBundleConfig,
  type ThreeExternalBundleConfig,
  type ThreeExternalBundleConfigOptions,
} from './three-external-bundle.js'

/** Standard alias for `LynxOffscreenCanvas`. */
export const OffscreenCanvas = LynxOffscreenCanvas

export {
  Canvas,
  CanvasSurface,
  createImageBitmap,
  createObjectURL,
  createThreeExternalBundleConfig,
  getCanvas2DBridge,
  getWebGLBridge,
  imageBitmapOfCanvas,
  install2DGlobals,
  installCanvasClasses,
  installCanvasGlobals,
  installCanvasInstanceClasses,
  installResizeObserver,
  LynxBlob,
  LynxCanvasElement,
  LynxCanvasGradient,
  LynxCanvasPattern,
  LynxCanvasRenderingContext2D,
  LynxDetachedCanvas,
  LynxDOMMatrix,
  LynxImageBitmap,
  LynxImageBitmapRenderingContext,
  LynxImageData,
  LynxImageElement,
  LynxOffscreenCanvas,
  LynxPath2D,
  LynxTextMetrics,
  LynxVideoElement,
  LynxWebGL2RenderingContext,
  LynxWebGL2RenderingContextGlobal,
  notifyLayout,
  ReactLynxElement,
  releaseCanvas,
  revokeObjectURL,
  setCanvas2DBridgeForTesting,
  setWebGLBridgeForTesting,
  toDOMRect,
  WEBGL_MODULE_NAME,
  wrapCanvas,
  wrapVideo,
  ɵenableCanvas,
  ɵenableCanvas2D,
  ɵenableCanvasGlobals,
  ɵenableResizeObserver,
  ɵenableWebGL2,
}

export type {
  CanvasElementProps,
  CanvasProps,
  LayoutChangeInput,
  LayoutRect,
  LynxDOMRect,
  MainThreadElementLike,
  ThreeExternalBundleConfig,
  ThreeExternalBundleConfigOptions,
}

export const CANVAS_MODULE_NAME = WEBGL_MODULE_NAME

export function isCanvas2DAvailable(): boolean {
  return getWebGLBridge() !== null
}

export function ensureCanvasRuntime(
  target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): void {
  const host = target as Record<string, any>
  installCanvasGlobals(host)
  if (typeof host['Blob'] === 'undefined') {
    host['Blob'] = LynxBlob
  }
  installObjectURLs(host)
  if (typeof host['document'] === 'undefined') {
    host['document'] = {}
  }
  if (host === (globalThis as unknown as Record<string, any>)) {
    ɵenableCanvasGlobals()
    ɵenableResizeObserver()
    ɵenableCanvas()
    ɵenableCanvas2D()
    ɵenableWebGL2()
  } else {
    installCanvasInstanceClasses(host)
    installResizeObserver(host)
    installCanvasClasses(host)
    install2DGlobals(host)
  }
}

export const installCanvasRuntime = ensureCanvasRuntime

ensureCanvasRuntime()
