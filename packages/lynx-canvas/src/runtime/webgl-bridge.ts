/**
 * The native side of `<canvas>`'s WebGL2 context: the `AngularLynxWebGL`
 * module that the iOS and Android shells register (`AngularLynxWebGL.m`,
 * `WebGLModule.kt`), which runs the calls on OpenGL ES 3.0.
 *
 * Angular runs on Lynx's main thread, and WebGL is synchronous: a program's
 * link status, a uniform's location and the like are return values. Lynx's
 * background-thread `NativeModules` can't answer those, and the relay to them
 * (background-call.ts) is asynchronous. So the shells turn on Lynx's
 * main-thread modules (`enableMTSModule`), which main-thread code calls as
 * `lynx.module(name).invoke(method, ...args)`, synchronously, on the UI
 * thread, where GL runs.
 *
 * A call costs a few microseconds on Android and about 80 on iOS, where Lynx
 * logs every module call at INFO (about 2 in the shells' release builds,
 * which log only Lynx's warnings and errors; `ng serve --platform`'s
 * development build keeps INFO). So the context doesn't make one per GL
 * call: it records the calls into an array of commands and sends them in one
 * `run`, once a frame or when a call needs an answer (see
 * LynxWebGL2RenderingContext).
 *
 * What crosses the bridge, as measured on Lynx 4.1: numbers, strings, arrays
 * and plain objects. An `ArrayBuffer` or typed array arrives as an empty map,
 * a returned `NSData` crashes the main thread's PrimJS, and a string ends at
 * its first NUL. So bytes (buffer data, pixels, image files) cross as arrays
 * of 32-bit words, which `Array.from(new Uint32Array(buffer))` builds at C
 * speed and the native side reads back into memory (see toWords()).
 */

/** The module's name in both shells. */
export const WEBGL_MODULE_NAME = 'AngularLynxWebGL';

export { fromWords, numbersFrom, toWords } from './network-helpers.js';

/** What `create` returns: the drawing buffer the shell made, or why not. */
export type WebGLCreateResult = {
  /** The GL context was made: OpenGL ES 3.0 is available. */
  ok: boolean;
  /** Why it wasn't, when `ok` is false. */
  error?: string;
};

/** What `decodeImage` and the methods that copy an image return. */
export type DecodedImage = {
  width: number;
  height: number;
  /** Set instead of the size when the bytes aren't an image the OS decodes. */
  error?: string;
  /**
   * The crop rectangle was applied. A shell from before cropping leaves it
   * out, having ignored the rectangle.
   */
  cropped?: boolean;
};

/**
 * createImageBitmap()'s options, as `decodeImage` and the methods that copy
 * an image send them: a resize of 0 keeps the source's size, and a crop
 * width of 0 keeps all of it. The crop rectangle is in the source's pixels,
 * rows top to bottom, its sizes positive; what it covers outside the source
 * is transparent black. The shell crops first, then resizes, flips and
 * premultiplies.
 */
export type ImageCopyOptions = {
  imageOrientation: string;
  premultiplyAlpha: string;
  resizeWidth: number;
  resizeHeight: number;
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
};

/**
 * What `imageFromCanvas` sends the shell: createImageBitmap()'s options, the
 * canvas's size, for the transparent image of a canvas with no context, and
 * whether the canvas's bitmap is cleared after it's read, as
 * `OffscreenCanvas.transferToImageBitmap()` leaves it.
 */
export type CanvasImageOptions = ImageCopyOptions & {
  width: number;
  height: number;
  transfer: boolean;
};

/** What `imageFromPixels` sends the shell: the options, and the pixels' size. */
export type PixelsImageOptions = ImageCopyOptions & {
  width: number;
  height: number;
};

/** What `encodeImage` sends the shell. */
export type EncodeImageOptions = {
  /** `image/jpeg` or `image/png`. */
  type: string;
  /** The JPEG quality, from 0 to 1. */
  quality: number;
  /** Whether the drawing buffer's colors are premultiplied by alpha. */
  premultipliedAlpha: boolean;
};

/**
 * What `encodeImage` returns: the drawing buffer as an image file, in base64
 * (a string is the one form a file can come back across the bridge in), or
 * why not.
 */
export type EncodedImage = {
  base64?: string;
  /** The file's MIME type. */
  type?: string;
  error?: string;
};

/**
 * The module's methods. `run` returns one result per query command in the
 * batch, in order; void commands return nothing.
 */
export type WebGLBridge = {
  create(
    contextId: number,
    canvasId: string,
    attributes: Record<string, unknown>,
  ): WebGLCreateResult;
  run(contextId: number, commands: unknown[]): unknown[];
  destroy(contextId: number): void;
  decodeImage(
    imageId: number,
    bytes: number[],
    options: ImageCopyOptions,
  ): DecodedImage;
  releaseImage(imageId: number): void;
  /**
   * Copies a canvas's pixels now (its 2D bitmap or its drawing buffer, read
   * by the canvas's id) into a new decoded image, as `decodeImage` makes one
   * of a file: what createImageBitmap() makes of a canvas. The pixels stay
   * in the shell.
   */
  imageFromCanvas(
    imageId: number,
    canvasId: string,
    options: CanvasImageOptions,
  ): DecodedImage;
  /**
   * Copies an image the shell keeps (an ImageBitmap's, or an `<img>`'s) into
   * a new one, with createImageBitmap()'s options: what it makes of an
   * ImageBitmap or a loaded Image. The pixels stay in the shell.
   */
  imageFromImage(
    imageId: number,
    sourceId: number,
    options: ImageCopyOptions,
  ): DecodedImage;
  /**
   * Keeps RGBA pixels the app has (an ImageData's: straight, rows top to
   * bottom), sent as words, as a new image, with createImageBitmap()'s
   * options.
   */
  imageFromPixels(
    imageId: number,
    bytes: number[],
    options: PixelsImageOptions,
  ): DecodedImage;
  /**
   * Reads the drawing buffer and encodes it as a PNG or JPEG file, for
   * `canvas.toBlob()` and `toDataURL()`. The shell encodes it, so the
   * pixels, 11 MB for a 2048 by 1365 photo, never cross the bridge.
   */
  encodeImage(contextId: number, options: EncodeImageOptions): EncodedImage;
};

type LynxModuleHandle = {
  invoke(method: string, ...args: unknown[]): unknown;
};

let override: WebGLBridge | null | undefined;
/** The bridge, once looked up: the host's modules don't change. */
let cached: WebGLBridge | null | undefined;

/**
 * Replaces the native bridge, for tests: a fake GL that records commands.
 * `undefined` restores the real one.
 */
export const setWebGLBridgeForTesting = (
  bridge: WebGLBridge | null | undefined,
): void => {
  override = bridge;
};

/**
 * The bridge, or null where there's no WebGL: a host without the module (Lynx
 * Explorer, an app built before this shell), the web preview (which draws in
 * the browser's own canvas), and tests.
 */
export const getWebGLBridge = (): WebGLBridge | null => {
  if (override !== undefined) return override;
  if (cached === undefined) cached = lookUpBridge();
  return cached;
};

const lookUpBridge = (): WebGLBridge | null => {
  const lynxGlobal = (globalThis as { lynx?: { module?: unknown } }).lynx;
  if (typeof lynxGlobal?.module !== 'function') return null;
  let module: LynxModuleHandle | undefined;
  try {
    module = (lynxGlobal.module as (name: string) => LynxModuleHandle)(
      WEBGL_MODULE_NAME,
    );
  } catch {
    return null;
  }
  // Lynx returns undefined, or an object whose calls answer nothing, for a
  // module the host didn't register. `create` always answers when it's there.
  if (!module || typeof module.invoke !== 'function') return null;
  const handle = module;
  return {
    create: (contextId, canvasId, attributes) =>
      (handle.invoke('create', contextId, canvasId, attributes) as
        | WebGLCreateResult
        | undefined) ?? {
        ok: false,
        error: `${WEBGL_MODULE_NAME} isn't registered in this app's shell`,
      },
    run: (contextId, commands) =>
      (handle.invoke('run', contextId, commands) as unknown[] | undefined) ??
      [],
    destroy: (contextId) => void handle.invoke('destroy', contextId),
    decodeImage: (imageId, bytes, options) =>
      (handle.invoke('decodeImage', imageId, bytes, options) as
        | DecodedImage
        | undefined) ?? {
        width: 0,
        height: 0,
        error: `${WEBGL_MODULE_NAME} isn't registered in this app's shell`,
      },
    releaseImage: (imageId) => void handle.invoke('releaseImage', imageId),
    imageFromCanvas: (imageId, canvasId, options) =>
      copyImage(handle, 'imageFromCanvas', 'a canvas', [
        imageId,
        canvasId,
        options,
      ]),
    imageFromImage: (imageId, sourceId, options) =>
      copyImage(handle, 'imageFromImage', 'an ImageBitmap or an Image', [
        imageId,
        sourceId,
        options,
      ]),
    imageFromPixels: (imageId, bytes, options) =>
      copyImage(handle, 'imageFromPixels', 'an ImageData', [
        imageId,
        bytes,
        options,
      ]),
    encodeImage: (contextId, options) => {
      let encoded: EncodedImage | undefined;
      try {
        encoded = handle.invoke('encodeImage', contextId, options) as
          | EncodedImage
          | undefined;
      } catch {
        // A shell from before encodeImage, which Lynx may answer by throwing
        // or with nothing.
      }
      return (
        encoded ?? {
          error: `This app's shell can't encode a canvas: build it again with \`ng build --platform\``,
        }
      );
    },
  };
};

/**
 * One of the methods that copy an image into a new one, or why the shell
 * couldn't: one from before the method, which Lynx may answer by throwing or
 * with nothing.
 */
const copyImage = (
  handle: LynxModuleHandle,
  method: string,
  source: string,
  args: unknown[],
): DecodedImage => {
  let image: DecodedImage | undefined;
  try {
    image = handle.invoke(method, ...args) as DecodedImage | undefined;
  } catch {
    // Answered below, as nothing.
  }
  return (
    image ?? {
      width: 0,
      height: 0,
      error: `This app's shell can't make an ImageBitmap of ${source}: build it again with \`ng build --platform\``,
    }
  );
};

/**
 * The module's methods for `<canvas>`'s 2D context (see
 * canvas-2d-context.ts), which the shells draw with the platform's own 2D
 * graphics: Core Graphics on iOS, `android.graphics.Canvas` on Android.
 * `run2D` returns one result per query in the batch, as `run` does.
 */
export type Canvas2DBridge = {
  create2D(
    contextId: number,
    canvasId: string,
    attributes: Record<string, unknown>,
  ): WebGLCreateResult;
  run2D(contextId: number, commands: unknown[]): unknown[];
  destroy2D(contextId: number): void;
  /**
   * Frees a gradient or pattern, which every context in the LynxView shares,
   * whether or not the context that made it is still there.
   */
  release2D(objectId: number): void;
  /** The canvas's pixels as a PNG or JPEG file, as `encodeImage`. */
  encode2D(
    contextId: number,
    options: { type: string; quality: number },
  ): EncodedImage;
};

let override2D: Canvas2DBridge | null | undefined;
let cached2D: Canvas2DBridge | null | undefined;

/**
 * Replaces the native 2D bridge, for tests. `undefined` restores the real
 * one.
 */
export const setCanvas2DBridgeForTesting = (
  bridge: Canvas2DBridge | null | undefined,
): void => {
  override2D = bridge;
};

/**
 * The 2D bridge, or null where there's none: the same hosts as WebGL's
 * (see getWebGLBridge).
 */
export const getCanvas2DBridge = (): Canvas2DBridge | null => {
  if (override2D !== undefined) return override2D;
  if (cached2D === undefined) cached2D = lookUpCanvas2DBridge();
  return cached2D;
};

const lookUpCanvas2DBridge = (): Canvas2DBridge | null => {
  const lynxGlobal = (globalThis as { lynx?: { module?: unknown } }).lynx;
  if (typeof lynxGlobal?.module !== 'function') return null;
  let module: LynxModuleHandle | undefined;
  try {
    module = (lynxGlobal.module as (name: string) => LynxModuleHandle)(
      WEBGL_MODULE_NAME,
    );
  } catch {
    return null;
  }
  if (!module || typeof module.invoke !== 'function') return null;
  const handle = module;
  /**
   * A shell from before the 2D context answers its methods with nothing, or
   * throws: either way the canvas has no 2D context there.
   */
  const invoke = (method: string, ...args: unknown[]): unknown => {
    try {
      return handle.invoke(method, ...args);
    } catch {
      return undefined;
    }
  };
  return {
    create2D: (contextId, canvasId, attributes) =>
      (invoke('create2D', contextId, canvasId, attributes) as
        | WebGLCreateResult
        | undefined) ?? {
        ok: false,
        error: `This app's shell has no 2D canvas: build it again with \`ng build --platform\``,
      },
    run2D: (contextId, commands) =>
      (invoke('run2D', contextId, commands) as unknown[] | undefined) ?? [],
    destroy2D: (contextId) => void invoke('destroy2D', contextId),
    release2D: (objectId) => void invoke('release2D', objectId),
    encode2D: (contextId, options) =>
      (invoke('encode2D', contextId, options) as EncodedImage | undefined) ?? {
        error: `This app's shell can't encode a canvas: build it again with \`ng build --platform\``,
      },
  };
};

/** A `<video>`'s latest frame's size: 0 by 0 before it has one. */
export type VideoFrameSize = { width: number; height: number };

const NO_FRAME: VideoFrameSize = { width: 0, height: 0 };

let overrideVideo: ((videoId: string) => VideoFrameSize) | null | undefined;
let cachedVideoModule: LynxModuleHandle | null | undefined;

/**
 * Replaces the shell's answer to `videoSize`, for tests. `undefined`
 * restores the real one.
 */
export const setVideoFrameSizeForTesting = (
  answer: ((videoId: string) => VideoFrameSize) | null | undefined,
): void => {
  overrideVideo = answer;
};

/**
 * The size of the frame the shell's `<video>` with this id shows, which it
 * keeps for the canvas contexts to read (see video-element.ts). 0 by 0
 * before the first frame, and on a host without the module, or with a shell
 * from before `<video>` could be read, where a canvas draws nothing from it.
 */
export const getVideoFrameSize = (videoId: string): VideoFrameSize => {
  if (overrideVideo !== undefined) {
    return overrideVideo ? overrideVideo(videoId) : NO_FRAME;
  }
  if (cachedVideoModule === undefined) cachedVideoModule = lookUpModule();
  if (!cachedVideoModule) return NO_FRAME;
  let size: Partial<VideoFrameSize> | undefined;
  try {
    size = cachedVideoModule.invoke('videoSize', videoId) as
      | Partial<VideoFrameSize>
      | undefined;
  } catch {
    // A shell from before videoSize, which Lynx may answer by throwing.
  }
  const width = Number(size?.width) || 0;
  const height = Number(size?.height) || 0;
  return width > 0 && height > 0 ? { width, height } : NO_FRAME;
};

const lookUpModule = (): LynxModuleHandle | null => {
  const lynxGlobal = (globalThis as { lynx?: { module?: unknown } }).lynx;
  if (typeof lynxGlobal?.module !== 'function') return null;
  try {
    const module = (lynxGlobal.module as (name: string) => LynxModuleHandle)(
      WEBGL_MODULE_NAME,
    );
    return module && typeof module.invoke === 'function' ? module : null;
  } catch {
    return null;
  }
};

/**
 * The module's methods for a canvas's `bitmaprenderer` context (see
 * bitmap-renderer-context.ts): ImageBitmapRenderingContext, which shows an
 * ImageBitmap in the canvas. The shell keeps a bitmap's pixels by image id
 * (`decodeImage`, `imageFromCanvas`), so the context is handed the id and
 * shows those pixels, as a 2D context shows its bitmap.
 */
export type BitmapRendererBridge = {
  /**
   * Makes the context, showing a blank canvas of `width` by `height`.
   * `attributes` holds `alpha`, `width` and `height`.
   */
  createBitmapRenderer(
    contextId: number,
    canvasId: string,
    attributes: Record<string, unknown>,
  ): WebGLCreateResult;
  /**
   * Shows the decoded image `imageId` in the canvas, which the context then
   * owns: the shell drops it from its images, as transferFromImageBitmap()
   * detaches the bitmap, whether or not the context is still there. An
   * `imageId` of 0 shows a blank canvas of `width` by `height` instead:
   * transparent black, or opaque black without alpha.
   */
  transferToBitmapRenderer(
    contextId: number,
    imageId: number,
    width: number,
    height: number,
  ): WebGLCreateResult;
  destroyBitmapRenderer(contextId: number): void;
  /** What the canvas shows as a PNG or JPEG file, as `encode2D`. */
  encodeBitmapRenderer(
    contextId: number,
    options: { type: string; quality: number },
  ): EncodedImage;
};

let overrideBitmapRenderer: BitmapRendererBridge | null | undefined;
let cachedBitmapRenderer: BitmapRendererBridge | null | undefined;

/**
 * Replaces the native bitmaprenderer bridge, for tests. `undefined` restores
 * the real one.
 */
export const setBitmapRendererBridgeForTesting = (
  bridge: BitmapRendererBridge | null | undefined,
): void => {
  overrideBitmapRenderer = bridge;
};

/**
 * The bitmaprenderer bridge, or null where there's none: the same hosts as
 * WebGL's (see getWebGLBridge).
 */
export const getBitmapRendererBridge = (): BitmapRendererBridge | null => {
  if (overrideBitmapRenderer !== undefined) return overrideBitmapRenderer;
  if (cachedBitmapRenderer === undefined) {
    cachedBitmapRenderer = lookUpBitmapRendererBridge();
  }
  return cachedBitmapRenderer;
};

const lookUpBitmapRendererBridge = (): BitmapRendererBridge | null => {
  const handle = lookUpModule();
  if (!handle) return null;
  /**
   * A shell from before the bitmaprenderer context answers its methods with
   * nothing, or throws: either way the canvas has no such context there.
   */
  const invoke = (method: string, ...args: unknown[]): unknown => {
    try {
      return handle.invoke(method, ...args);
    } catch {
      return undefined;
    }
  };
  const rebuild =
    "This app's shell has no bitmaprenderer canvas: build it again with `ng build --platform`";
  return {
    createBitmapRenderer: (contextId, canvasId, attributes) =>
      (invoke('createBitmapRenderer', contextId, canvasId, attributes) as
        | WebGLCreateResult
        | undefined) ?? { ok: false, error: rebuild },
    transferToBitmapRenderer: (contextId, imageId, width, height) =>
      (invoke('transferToBitmapRenderer', contextId, imageId, width, height) as
        | WebGLCreateResult
        | undefined) ?? { ok: false, error: rebuild },
    destroyBitmapRenderer: (contextId) =>
      void invoke('destroyBitmapRenderer', contextId),
    encodeBitmapRenderer: (contextId, options) =>
      (invoke('encodeBitmapRenderer', contextId, options) as
        | EncodedImage
        | undefined) ?? { error: rebuild },
  };
};

/** The bytes a typed array or buffer views, as a Uint8Array over them. */
export const bytesOf = (
  data: ArrayBufferView | ArrayBuffer,
  elementOffset = 0,
  elementLength?: number,
): Uint8Array => {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(
      data,
      elementOffset,
      elementLength ?? data.byteLength - elementOffset,
    );
  }
  const elementSize =
    (data as unknown as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1;
  const count = elementLength ?? data.byteLength / elementSize - elementOffset;
  return new Uint8Array(
    data.buffer,
    data.byteOffset + elementOffset * elementSize,
    count * elementSize,
  );
};
