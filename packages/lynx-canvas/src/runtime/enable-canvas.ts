import { LynxImageBitmapRenderingContext } from './bitmap-renderer-context.js';
import { LynxCanvasElement } from './canvas-element.js';
import { LynxDetachedCanvas, LynxOffscreenCanvas } from './detached-canvas.js';
import { createImageBitmap, LynxImageBitmap, LynxImageElement } from './image.js';
import { LynxImageData } from './image-data.js';
import {
  type LayoutChangeInput,
  type MainThreadElementLike,
} from './react-lynx-element.js';
import { LynxVideoElement } from './video-element.js';
import { wrapRealmImageMethods } from './web-image-sources.js';

const isWeb = (): boolean => Boolean((globalThis as { __WEB__?: unknown }).__WEB__);

type CanvasRegistry = {
  canvases: WeakMap<object, LynxCanvasElement>;
  canvasesById: Map<string, LynxCanvasElement>;
  videos: WeakMap<object, LynxVideoElement>;
  videosById: Map<string, LynxVideoElement>;
};

const REGISTRY_KEY = Symbol.for('lynx-canvas.registry');

/**
 * Shared across page bundles and external bundles (`three-runtime`) on the
 * same main-thread realm so `notifyLayout` in the page and `wrapCanvas` in an
 * external section always resolve the exact same `LynxCanvasElement` instance.
 */
const registry = (): CanvasRegistry => {
  const host = globalThis as unknown as Record<symbol, CanvasRegistry | undefined>;
  let current = host[REGISTRY_KEY];
  if (!current) {
    current = {
      canvases: new WeakMap(),
      canvasesById: new Map(),
      videos: new WeakMap(),
      videosById: new Map(),
    };
    host[REGISTRY_KEY] = current;
  }
  return current;
};

/**
 * Puts the canvas's classes on the target where it has none of its own:
 * `OffscreenCanvas`, `ImageData`, `Image` and `HTMLImageElement`,
 * `ImageBitmap`, `ImageBitmapRenderingContext` and `createImageBitmap()`, and
 * `document.createElement('canvas')` and `document.createElement('img')` (with
 * `createElementNS()`, as three.js's ImageLoader calls it).
 */
export const installCanvasClasses = (target: Record<string, any>): void => {
  const install = (name: string, value: unknown): void => {
    if (typeof target[name] === 'undefined') target[name] = value;
  };
  install('OffscreenCanvas', LynxOffscreenCanvas);
  install('ImageData', LynxImageData);
  install('Image', LynxImageElement);
  install('HTMLImageElement', LynxImageElement);
  install('ImageBitmap', LynxImageBitmap);
  install('ImageBitmapRenderingContext', LynxImageBitmapRenderingContext);
  install('createImageBitmap', createImageBitmap);
  if (isWeb()) wrapRealmImageMethods(target);

  const document = target['document'] as
    | { createElement?: unknown; createElementNS?: unknown }
    | undefined;
  if (document && typeof document.createElement !== 'function') {
    document.createElement = createDetachedElement;
    document.createElementNS = (_namespace: string, name: string) =>
      createDetachedElement(name);
  }
};

/**
 * `document.createElement()` on Lynx's main thread: images and canvases,
 * which web code makes to draw on without showing them.
 */
const createDetachedElement = (
  name: string,
): LynxImageElement | LynxDetachedCanvas => {
  const tag = name.toLowerCase();
  if (tag === 'img') return new LynxImageElement();
  if (tag === 'canvas') return new LynxDetachedCanvas();
  throw new Error(
    `document.createElement('${name}') is not available on Lynx: elements come from templates.`,
  );
};

/**
 * Wraps a ReactLynx `MainThread.Element` into a `LynxCanvasElement`.
 *
 * Returns the same `LynxCanvasElement` instance for the same element (via a
 * `WeakMap`) and also resolves across distinct `MainThread.Element` wrappers
 * pointing at the same native `<canvas>` (e.g. `ref.current` vs
 * `event.currentTarget`) by matching the `canvas-id` attribute automatically
 * set during construction.
 */
export const wrapCanvas = (
  element: MainThreadElementLike,
): LynxCanvasElement => {
  const reg = registry();
  const existing = reg.canvases.get(element);
  if (existing) return existing;

  const existingId =
    typeof element.getAttribute === 'function'
      ? element.getAttribute('canvas-id')
      : undefined;
  if (typeof existingId === 'string' && existingId) {
    const byId = reg.canvasesById.get(existingId);
    if (byId) {
      reg.canvases.set(element, byId);
      return byId;
    }
  }

  const canvas = new LynxCanvasElement(element);
  reg.canvases.set(element, canvas);
  reg.canvasesById.set(canvas.canvasId, canvas);
  return canvas;
};

/**
 * Wraps a ReactLynx `MainThread.Element` for `<video>` into a `LynxVideoElement`.
 */
export const wrapVideo = (
  element: MainThreadElementLike,
): LynxVideoElement => {
  const reg = registry();
  const existing = reg.videos.get(element);
  if (existing) return existing;

  const existingId =
    typeof element.getAttribute === 'function'
      ? element.getAttribute('video-id')
      : undefined;
  if (typeof existingId === 'string' && existingId) {
    const byId = reg.videosById.get(existingId);
    if (byId) {
      reg.videos.set(element, byId);
      return byId;
    }
  }

  const video = new LynxVideoElement(element);
  reg.videos.set(element, video);
  reg.videosById.set(video.videoId, video);
  return video;
};

/**
 * Feeds layout geometry (from ReactLynx `main-thread:bindlayoutchange` or a
 * plain rect) to a `<canvas>` so `getBoundingClientRect()`, `clientWidth`,
 * `clientHeight`, and `ResizeObserver` stay up to date.
 */
export const notifyLayout = (
  target: MainThreadElementLike | LynxCanvasElement,
  eventOrRect: LayoutChangeInput,
): void => {
  const canvas =
    target instanceof LynxCanvasElement ? target : wrapCanvas(target);
  canvas.notifyLayout(eventOrRect);
};

/**
 * Releases the native canvas context and unregisters the element wrapper.
 */
export const releaseCanvas = (
  target: MainThreadElementLike | LynxCanvasElement,
): void => {
  const reg = registry();
  const canvas =
    target instanceof LynxCanvasElement
      ? target
      : reg.canvases.get(target) ??
        (() => {
          const id =
            typeof target.getAttribute === 'function'
              ? target.getAttribute('canvas-id')
              : undefined;
          return typeof id === 'string' ? reg.canvasesById.get(id) : undefined;
        })();
  if (!canvas) return;
  canvas.releaseContext();
  reg.canvasesById.delete(canvas.canvasId);
  reg.canvases.delete(canvas.element);
  if (!(target instanceof LynxCanvasElement)) {
    reg.canvases.delete(target);
  }
};

/**
 * Gives the app the canvas classes as globals on `globalThis` (ensuring a
 * minimal `document` exists on ReactLynx main thread so
 * `document.createElement('canvas' | 'img')` works).
 */
export const ɵenableCanvas = (): void => {
  const target = globalThis as unknown as Record<string, any>;
  if (typeof target['document'] === 'undefined') {
    target['document'] = {};
  }
  installCanvasClasses(target);
};
