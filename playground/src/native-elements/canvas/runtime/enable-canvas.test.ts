import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeWebGLBridge } from '../testing/fake-webgl-bridge.js';
import type { MainThreadElementLike } from './react-lynx-element.js';
import { LynxImageBitmapRenderingContext } from './bitmap-renderer-context.js';
import { LynxCanvasElement } from './canvas-element.js';
import { LynxDetachedCanvas, LynxOffscreenCanvas } from './detached-canvas.js';
import {
  installCanvasClasses,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
  ɵenableCanvas,
} from './enable-canvas.js';
import { ɵenableCanvas2D } from './enable-canvas-2d.js';
import { ɵenableWebGL2 } from './enable-webgl2.js';
import { createImageBitmap, LynxImageBitmap, LynxImageElement } from './image.js';
import { LynxImageData } from './image-data.js';
import { setWebGLBridgeForTesting } from './webgl-bridge.js';

const NAMES = [
  'OffscreenCanvas',
  'ImageData',
  'Image',
  'HTMLImageElement',
  'ImageBitmap',
  'ImageBitmapRenderingContext',
  'createImageBitmap',
  'document',
];

const fakeMainThreadElement = (
  initialAttrs: Record<string, unknown> = {},
): MainThreadElementLike & {
  attrs: Map<string, unknown>;
  styles: Map<string, string>;
  setAttribute: ReturnType<typeof vi.fn>;
  getAttribute: ReturnType<typeof vi.fn>;
  setStyleProperty: ReturnType<typeof vi.fn>;
  invoke: ReturnType<typeof vi.fn>;
} => {
  const attrs = new Map<string, unknown>(Object.entries(initialAttrs));
  const styles = new Map<string, string>();
  return {
    attrs,
    styles,
    setAttribute: vi.fn((name: string, value: unknown) => {
      attrs.set(name, value);
    }),
    getAttribute: vi.fn((name: string) => attrs.get(name)),
    setStyleProperty: vi.fn((name: string, value: string) => {
      styles.set(name, value);
    }),
    invoke: vi.fn(async () => null),
  };
};

afterEach(() => {
  setWebGLBridgeForTesting(undefined);
  for (const name of NAMES) {
    delete (globalThis as Record<string, unknown>)[name];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('installCanvasClasses', () => {
  it('installs the classes that make a canvas or an image, where they’re missing', () => {
    const target: Record<string, any> = { document: {} };
    installCanvasClasses(target);
    expect(target['OffscreenCanvas']).toBe(LynxOffscreenCanvas);
    expect(target['ImageData']).toBe(LynxImageData);
    expect(target['Image']).toBe(LynxImageElement);
    expect(target['HTMLImageElement']).toBe(LynxImageElement);
    expect(target['ImageBitmap']).toBe(LynxImageBitmap);
    expect(target['createImageBitmap']).toBe(createImageBitmap);
    expect(target['ImageBitmapRenderingContext']).toBe(
      LynxImageBitmapRenderingContext,
    );
    expect(target['document'].createElement('IMG')).toBeInstanceOf(
      LynxImageElement,
    );
    expect(
      target['document'].createElementNS('http://www.w3.org/1999/xhtml', 'img'),
    ).toBeInstanceOf(LynxImageElement);
    expect(target['document'].createElement('Canvas')).toBeInstanceOf(
      LynxDetachedCanvas,
    );
    expect(() => target['document'].createElement('div')).toThrow(
      /elements come from templates/,
    );
  });

  it('keeps what the runtime has (the web preview)', () => {
    class Image {}
    class OffscreenCanvas {}
    const createElement = () => 'div';
    const target: Record<string, any> = {
      Image,
      OffscreenCanvas,
      document: { createElement },
    };
    installCanvasClasses(target);
    expect(target['Image']).toBe(Image);
    expect(target['OffscreenCanvas']).toBe(OffscreenCanvas);
    expect(target['document'].createElement).toBe(createElement);
  });

  it('leaves a target without a document one', () => {
    const target: Record<string, any> = {};
    installCanvasClasses(target);
    expect(target['document']).toBeUndefined();
  });

  it('makes the web preview’s canvas APIs take a template’s <video> or <canvas> as an image', () => {
    vi.stubGlobal('__WEB__', true);
    const drawImage = vi.fn();
    class CanvasRenderingContext2D {}
    Object.assign(CanvasRenderingContext2D.prototype, { drawImage });
    installCanvasClasses({ CanvasRenderingContext2D });
    // A template's element, holding its DOM element.
    const video = { element: { node: true }, observeLayout: () => () => {} };
    const context = new CanvasRenderingContext2D() as {
      drawImage(...args: unknown[]): void;
    };
    context.drawImage(video, 0, 0);
    expect(drawImage).toHaveBeenCalledWith(video.element, 0, 0);
  });

  it('leaves the canvas APIs alone on Lynx, whose own take one already', () => {
    const drawImage = vi.fn();
    class CanvasRenderingContext2D {}
    Object.assign(CanvasRenderingContext2D.prototype, { drawImage });
    installCanvasClasses({ CanvasRenderingContext2D });
    expect(
      (CanvasRenderingContext2D.prototype as { drawImage: unknown }).drawImage,
    ).toBe(drawImage);
  });
});

describe('ɵenableCanvas and wrapCanvas (ReactLynx adapter)', () => {
  it('wraps a MainThread.Element once via WeakMap and sets canvas-id automatically', () => {
    const el = fakeMainThreadElement({ width: 64, height: 32 });
    const canvas = wrapCanvas(el);
    expect(canvas).toBeInstanceOf(LynxCanvasElement);
    expect(canvas.tagName).toBe('canvas');
    expect([canvas.width, canvas.height]).toEqual([64, 32]);
    expect(el.setAttribute).toHaveBeenCalledWith('canvas-id', canvas.canvasId);
    // Same MainThread.Element returns the exact same wrapper.
    expect(wrapCanvas(el)).toBe(canvas);
    // A second MainThread.Element wrapper pointing at the same native canvas
    // (same canvas-id attribute, e.g. event.currentTarget) resolves the same instance.
    const alias = fakeMainThreadElement({ 'canvas-id': canvas.canvasId });
    expect(wrapCanvas(alias)).toBe(canvas);
    releaseCanvas(el);
  });

  it('syncs layout via notifyLayout and falls back to boundingClientRect', async () => {
    const el = fakeMainThreadElement();
    el.invoke.mockResolvedValueOnce({ left: 4, top: 8, width: 200, height: 100 });
    const canvas = wrapCanvas(el);
    await Promise.resolve();
    expect(canvas.clientWidth).toBe(200);
    expect(canvas.clientHeight).toBe(100);
    expect(canvas.getBoundingClientRect()).toMatchObject({
      left: 4,
      top: 8,
      width: 200,
      height: 100,
    });

    const observed = vi.fn();
    canvas.observeLayout(observed);
    notifyLayout(el, { detail: { left: 0, top: 10, width: 320, height: 180 } });
    expect(observed).toHaveBeenCalledWith({
      left: 0,
      top: 10,
      width: 320,
      height: 180,
    });
    expect([canvas.clientWidth, canvas.clientHeight]).toEqual([320, 180]);
    releaseCanvas(canvas);
  });

  it('releases the context and unregisters the wrapper on releaseCanvas', () => {
    const bridge = createFakeWebGLBridge();
    setWebGLBridgeForTesting(bridge);
    ɵenableWebGL2();
    const el = fakeMainThreadElement();
    const canvas = wrapCanvas(el);
    canvas.getContext('webgl2');
    releaseCanvas(el);
    expect(bridge.destroy).toHaveBeenCalledOnce();
    const recreated = wrapCanvas(el);
    expect(recreated).not.toBe(canvas);
    releaseCanvas(recreated);
  });

  it('installs the canvas’s classes and document.createElement as globals', () => {
    ɵenableCanvas();
    const globals = globalThis as unknown as Record<string, any>;
    expect(globals['OffscreenCanvas']).toBe(LynxOffscreenCanvas);
    expect(globals['Image']).toBe(LynxImageElement);
    expect(globals['document'].createElement('canvas')).toBeInstanceOf(
      LynxDetachedCanvas,
    );
    expect(globals['document'].createElement('img')).toBeInstanceOf(
      LynxImageElement,
    );
  });

  it('comes with the 2D context and the WebGL2 context, which need a canvas', () => {
    ɵenableCanvas2D();
    const globals = globalThis as unknown as Record<string, unknown>;
    expect(globals['OffscreenCanvas']).toBe(LynxOffscreenCanvas);
    delete globals['OffscreenCanvas'];
    ɵenableWebGL2();
    expect(globals['OffscreenCanvas']).toBe(LynxOffscreenCanvas);
  });

  it('comes with the contexts on the web too, where they do nothing more', () => {
    vi.stubGlobal('__WEB__', true);
    ɵenableCanvas2D();
    ɵenableWebGL2();
    expect((globalThis as unknown as Record<string, unknown>)['Image']).toBe(
      LynxImageElement,
    );
  });
});
