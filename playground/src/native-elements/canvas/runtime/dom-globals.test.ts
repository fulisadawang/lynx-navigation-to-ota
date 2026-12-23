import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installCanvasGlobals,
  installCanvasInstanceClasses,
  installResizeObserver,
} from './dom-globals.js';
import {
  ɵenableCanvasGlobals,
  ɵenableResizeObserver,
} from './enable-canvas-globals.js';
import { LynxCanvasRenderingContext2D } from './canvas-2d-context.js';
import { LynxDetachedCanvas, LynxOffscreenCanvas } from './detached-canvas.js';
import { CANVAS_SOURCE } from './canvas-source.js';
import {
  WEBGL2_CONTEXT,
  WEBGL_OBJECT,
  WEBGL_OBJECT_NAMES,
} from './webgl2-brand.js';
import type { LayoutRect } from './react-lynx-element.js';

/**
 * A Lynx element, as the globals tell one apart: by shape.
 */
const element = (rect: LayoutRect | null = null) => {
  const observers = new Set<(rect: LayoutRect) => void>();
  return {
    element: { node: true },
    layoutRect: rect,
    observeLayout: vi.fn((observer: (rect: LayoutRect) => void) => {
      observers.add(observer);
      return () => observers.delete(observer);
    }),
    layout(next: LayoutRect) {
      for (const observer of Array.from(observers)) observer(next);
    },
    observers,
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('installCanvasGlobals', () => {
  it('installs what three.js and angular-three need, where it’s missing', () => {
    vi.stubGlobal('lynx', { SystemInfo: { pixelRatio: 3 } });
    const target: Record<string, any> = { document: {} };
    installCanvasGlobals(target);
    expect(target['performance'].now()).toBeGreaterThanOrEqual(0);
    expect(target['performance'].timeOrigin).toBeGreaterThan(0);
    expect(target['crypto'].randomUUID()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(target['crypto'].getRandomValues).toBeUndefined();
    expect(target['self']).toBe(target);
    expect(target['devicePixelRatio']).toBe(3);
    // The classes that make a canvas or an image come with the canvas
    // (enable-canvas.ts), and the 2D context's with the context
    // (enable-canvas-2d.ts), in the apps that can use them: here they'd be in
    // every app.
    expect(target['document'].createElement).toBeUndefined();
    for (const name of [
      'OffscreenCanvas',
      'ImageData',
      'Image',
      'HTMLImageElement',
      'ImageBitmap',
      'ImageBitmapRenderingContext',
      'createImageBitmap',
      'CanvasRenderingContext2D',
      'OffscreenCanvasRenderingContext2D',
      'CanvasGradient',
      'CanvasPattern',
      'TextMetrics',
      'Path2D',
      // The classes WebGL libraries check against, and ResizeObserver, come
      // where a module names them (installCanvasInstanceClasses,
      // installResizeObserver).
      'ProgressEvent',
      'HTMLCanvasElement',
      'HTMLVideoElement',
      'WebGL2RenderingContext',
      'WebGLRenderingContext',
      ...WEBGL_OBJECT_NAMES,
      'ResizeObserver',
    ]) {
      expect(target[name], name).toBeUndefined();
    }
  });

  it('makes a template’s elements HTMLElements, and canvases HTMLCanvasElements', () => {
    const target: Record<string, any> = {};
    installCanvasGlobals(target);
    installCanvasInstanceClasses(target);
    expect(element() instanceof target['HTMLElement']).toBe(true);
    expect({} instanceof target['HTMLElement']).toBe(false);
    expect((null as unknown) instanceof target['HTMLElement']).toBe(false);
    expect(element() instanceof target['HTMLCanvasElement']).toBe(false);
    expect((null as unknown) instanceof target['HTMLCanvasElement']).toBe(
      false,
    );
    expect(
      new LynxDetachedCanvas() instanceof target['HTMLCanvasElement'],
    ).toBe(true);
    expect(
      new LynxOffscreenCanvas(1, 1) instanceof target['HTMLCanvasElement'],
    ).toBe(false);
    // Told apart by their tags, not their classes, which come with the
    // canvas (enable-canvas.ts).
    const canvas = { [CANVAS_SOURCE]: {}, tagName: 'canvas' };
    const video = { [CANVAS_SOURCE]: {}, tagName: 'video' };
    expect(canvas instanceof target['HTMLCanvasElement']).toBe(true);
    expect(video instanceof target['HTMLCanvasElement']).toBe(false);
    expect(video instanceof target['HTMLVideoElement']).toBe(true);
    expect(canvas instanceof target['HTMLVideoElement']).toBe(false);
    expect({ tagName: 'canvas' } instanceof target['HTMLCanvasElement']).toBe(
      false,
    );
    expect(
      { [CANVAS_SOURCE]: {}, tagName: 1 } instanceof
        target['HTMLCanvasElement'],
    ).toBe(false);
    expect(new LynxDetachedCanvas() instanceof target['HTMLElement']).toBe(
      true,
    );
    expect(new LynxOffscreenCanvas(1, 1) instanceof target['HTMLElement']).toBe(
      false,
    );
  });

  it('makes a WebGL2 context a WebGL2RenderingContext, and nothing a WebGLRenderingContext', () => {
    const target: Record<string, any> = {};
    installCanvasInstanceClasses(target);
    // The runtime's context, as the global tells one apart: by its mark.
    const context = { [WEBGL2_CONTEXT]: true };
    expect(context instanceof target['WebGL2RenderingContext']).toBe(true);
    expect({} instanceof target['WebGL2RenderingContext']).toBe(false);
    expect(
      { [WEBGL2_CONTEXT]: false } instanceof target['WebGL2RenderingContext'],
    ).toBe(false);
    expect((null as unknown) instanceof target['WebGL2RenderingContext']).toBe(
      false,
    );
    // A 2D context, without the bridge and canvas a real one is made with.
    const context2D = Object.create(LynxCanvasRenderingContext2D.prototype);
    expect(context2D).toBeInstanceOf(LynxCanvasRenderingContext2D);
    expect(context2D instanceof target['WebGL2RenderingContext']).toBe(false);
    // As in a browser, a WebGL2 context isn't a WebGL1 one.
    expect(context instanceof target['WebGLRenderingContext']).toBe(false);
    expect({} instanceof target['WebGLRenderingContext']).toBe(false);
    // Contexts come from getContext(), as in a browser.
    expect(() => new target['WebGL2RenderingContext']()).toThrow(
      'Illegal constructor',
    );
    expect(() => new target['WebGLRenderingContext']()).toThrow(
      'Illegal constructor',
    );
  });

  it('makes each WebGL object an instance of its interface’s global, and of no other', () => {
    const target: Record<string, any> = {};
    installCanvasInstanceClasses(target);
    for (const name of WEBGL_OBJECT_NAMES) {
      const Global = target[name];
      // twgl.js asks `typeof WebGLTexture !== 'undefined'` before its check.
      expect(typeof Global).toBe('function');
      expect(Global.name).toBe(name);
      // The runtime's object, as the global tells one apart: by its mark.
      for (const other of WEBGL_OBJECT_NAMES) {
        expect({ [WEBGL_OBJECT]: other } instanceof Global).toBe(
          other === name,
        );
      }
      expect({} instanceof Global).toBe(false);
      expect((null as unknown) instanceof Global).toBe(false);
      expect((name as unknown) instanceof Global).toBe(false);
      // The context isn't one of its objects.
      expect({ [WEBGL2_CONTEXT]: true } instanceof Global).toBe(false);
      // The objects come from the context, as in a browser.
      expect(() => new Global()).toThrow('Illegal constructor');
    }
  });

  it('fires progress events', () => {
    const target: Record<string, any> = {};
    installCanvasInstanceClasses(target);
    const event = new target['ProgressEvent']('progress', {
      lengthComputable: true,
      loaded: 5,
      total: 10,
    });
    expect(event).toMatchObject({
      type: 'progress',
      lengthComputable: true,
      loaded: 5,
      total: 10,
    });
    event.preventDefault();
    event.stopPropagation();
    expect(event.defaultPrevented).toBe(true);
    expect(new target['ProgressEvent']('load')).toMatchObject({
      lengthComputable: false,
      loaded: 0,
      total: 0,
    });
  });

  it('reads the pixel ratio from the global SystemInfo, or assumes 1', () => {
    vi.stubGlobal('lynx', {});
    vi.stubGlobal('SystemInfo', { pixelRatio: 2 });
    const withGlobal: Record<string, any> = {};
    installCanvasGlobals(withGlobal);
    expect(withGlobal['devicePixelRatio']).toBe(2);
    vi.stubGlobal('SystemInfo', {});
    vi.stubGlobal('lynx', undefined);
    const without: Record<string, any> = {};
    installCanvasGlobals(without);
    expect(without['devicePixelRatio']).toBe(1);
  });

  it('times performance.now() in fractions of a millisecond with the engine’s __date_clock()', () => {
    // PrimJS's clock: microseconds since the epoch.
    let micros = 1_795_000_000_123_456;
    const target: Record<string, any> = {
      document: {},
      __date_clock: () => micros,
    };
    installCanvasGlobals(target);
    expect(target['performance'].timeOrigin).toBe(1_795_000_000_123.456);
    expect(target['performance'].now()).toBe(0);
    micros += 65;
    expect(target['performance'].now()).toBe(0.065);
    micros += 2_500;
    expect(target['performance'].now()).toBe(2.565);
  });

  it('falls back to Date.now() for performance.now() without __date_clock()', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const target: Record<string, any> = { document: {} };
      installCanvasGlobals(target);
      expect(target['performance'].timeOrigin).toBe(1_000);
      now.mockReturnValue(1_007);
      expect(target['performance'].now()).toBe(7);
    } finally {
      now.mockRestore();
    }
  });

  it('keeps what the runtime has (the web preview)', () => {
    const own = { now: () => 1 };
    const createElement = () => 'div';
    class WebGL2RenderingContext {}
    class WebGLRenderingContext {}
    class WebGLTexture {}
    const target: Record<string, any> = {
      performance: own,
      crypto: own,
      devicePixelRatio: 2,
      document: { createElement },
      WebGL2RenderingContext,
      WebGLRenderingContext,
      WebGLTexture,
    };
    installCanvasGlobals(target);
    installCanvasInstanceClasses(target);
    installResizeObserver(target);
    expect(target['performance']).toBe(own);
    expect(target['WebGL2RenderingContext']).toBe(WebGL2RenderingContext);
    expect(target['WebGLRenderingContext']).toBe(WebGLRenderingContext);
    expect(target['WebGLTexture']).toBe(WebGLTexture);
    expect(target['crypto']).toBe(own);
    expect(target['devicePixelRatio']).toBe(2);
    expect(target['document'].createElement).toBe(createElement);
    // Installed twice: the wrappers aren't wrapped again.
    const resizeObserver = target['ResizeObserver'];
    const getComputedStyle = target['getComputedStyle'];
    installCanvasGlobals(target);
    installResizeObserver(target);
    expect(target['ResizeObserver']).toBe(resizeObserver);
    expect(target['getComputedStyle']).toBe(getComputedStyle);
  });
});

describe('getComputedStyle', () => {
  it('answers empty values on Lynx, which has no computed styles', () => {
    const target: Record<string, any> = {};
    installCanvasGlobals(target);
    const style = target['getComputedStyle'](element());
    expect(style.overflow).toBe('');
    expect(style.getPropertyValue('overflow')).toBe('');
  });

  it('wraps the browser’s, reading a Lynx element’s DOM node', () => {
    const own = vi.fn(() => ({ overflow: 'own' }));
    const node = {
      ownerDocument: {
        defaultView: { getComputedStyle: () => ({ overflow: 'hidden' }) },
      },
    };
    const target: Record<string, any> = { getComputedStyle: own };
    installCanvasGlobals(target);
    expect(target['getComputedStyle']({ tag: 'div' })).toEqual({
      overflow: 'own',
    });
    const lynxElement = { ...element(), element: node };
    expect(target['getComputedStyle'](lynxElement)).toEqual({
      overflow: 'hidden',
    });
    const detached = { ...element(), element: {} };
    expect(target['getComputedStyle'](detached).overflow).toBe('');
  });
});

describe('ResizeObserver on Lynx', () => {
  const install = () => {
    const target: Record<string, any> = {};
    installResizeObserver(target);
    return target['ResizeObserver'];
  };

  it('reports an element’s size from its layouts', async () => {
    const ResizeObserver = install();
    const callback = vi.fn();
    const observer = new ResizeObserver(callback);
    const target = element();
    observer.observe(target);
    observer.observe(target);
    expect(target.observeLayout).toHaveBeenCalledOnce();
    target.layout({ left: 1, top: 2, width: 100, height: 50 });
    expect(callback).toHaveBeenCalledOnce();
    const [[entries, which]] = callback.mock.calls;
    expect(which).toBe(observer);
    expect(entries[0]).toMatchObject({
      target,
      contentRect: { x: 0, y: 0, width: 100, height: 50 },
      borderBoxSize: [{ inlineSize: 100, blockSize: 50 }],
      contentBoxSize: [{ inlineSize: 100, blockSize: 50 }],
      devicePixelContentBoxSize: [{ inlineSize: 100, blockSize: 50 }],
    });
    // Moving without resizing isn't a resize.
    target.layout({ left: 9, top: 9, width: 100, height: 50 });
    expect(callback).toHaveBeenCalledOnce();
    target.layout({ left: 9, top: 9, width: 100, height: 60 });
    expect(callback).toHaveBeenCalledTimes(2);
    observer.unobserve(target);
    observer.unobserve({});
    expect(target.observers.size).toBe(0);
  });

  it('reports the size an element already has when observing starts', async () => {
    const ResizeObserver = install();
    const callback = vi.fn();
    const observer = new ResizeObserver(callback);
    observer.observe(element({ left: 0, top: 0, width: 10, height: 10 }));
    expect(callback).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(callback).toHaveBeenCalledOnce();

    const stopped = element({ left: 0, top: 0, width: 10, height: 10 });
    observer.observe(stopped);
    observer.disconnect();
    await Promise.resolve();
    expect(callback).toHaveBeenCalledOnce();
  });

  it('takes only elements', () => {
    const observer = new (install())(() => {});
    expect(() => observer.observe({})).toThrow(TypeError);
    expect(() => observer.observe(null)).toThrow(TypeError);
  });
});

describe('ResizeObserver on the web', () => {
  it('wraps the browser’s, reporting Lynx elements as the targets', () => {
    let fire: (entries: unknown[]) => void = () => {};
    const observe = vi.fn();
    const unobserve = vi.fn();
    const disconnect = vi.fn();
    class BrowserResizeObserver {
      constructor(callback: (entries: unknown[]) => void) {
        fire = callback;
      }
      observe = observe;
      unobserve = unobserve;
      disconnect = disconnect;
    }
    const target: Record<string, any> = {
      ResizeObserver: BrowserResizeObserver,
    };
    installResizeObserver(target);
    const callback = vi.fn();
    const observer = new target['ResizeObserver'](callback);
    const lynxElement = element();
    const plain = { plain: true };
    observer.observe(lynxElement, { box: 'content-box' });
    observer.observe(plain);
    expect(observe).toHaveBeenCalledWith(lynxElement.element, {
      box: 'content-box',
    });
    expect(observe).toHaveBeenCalledWith(plain, undefined);
    const entry = (of: object) => ({
      target: of,
      contentRect: { width: 1 },
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    });
    fire([entry(lynxElement.element), entry(plain)]);
    const [[entries, which]] = callback.mock.calls;
    expect(which).toBe(observer);
    expect(entries[0].target).toBe(lynxElement);
    expect(entries[0].contentRect).toEqual({ width: 1 });
    expect(entries[1].target).toBe(plain);
    observer.unobserve(lynxElement);
    observer.unobserve(plain);
    expect(unobserve).toHaveBeenCalledWith(lynxElement.element);
    observer.disconnect();
    expect(disconnect).toHaveBeenCalled();
  });
});

describe('the canvas APIs on the web', () => {
  it('take a template’s <video> as an instance of the browser’s class', () => {
    vi.stubGlobal('__WEB__', true);
    /**
     * The page's video, of the window web-core's iframe is in.
     */
    class PageVideo {}
    const page = { HTMLVideoElement: PageVideo };
    class HTMLVideoElement {}
    installCanvasGlobals({ HTMLVideoElement, parent: page });
    const video = Object.assign(element(), { element: new PageVideo() });
    expect(video).toBeInstanceOf(HTMLVideoElement);
  });

  it('keep what the runtime’s classes take, where the realm has none', () => {
    vi.stubGlobal('__WEB__', true);
    // The runtime's classes go in first, then take the page's instances too:
    // what they took before, they still do.
    const target: Record<string, any> = {};
    installCanvasGlobals(target);
    installCanvasInstanceClasses(target);
    const detached = new LynxDetachedCanvas();
    expect(element()).toBeInstanceOf(target['HTMLElement']);
    expect(detached).toBeInstanceOf(target['HTMLElement']);
    expect(detached).toBeInstanceOf(target['HTMLCanvasElement']);
    expect({ [CANVAS_SOURCE]: {}, tagName: 'video' }).toBeInstanceOf(
      target['HTMLVideoElement'],
    );
  });
});

describe('ɵenableCanvasGlobals and ɵenableResizeObserver', () => {
  it('install their globals on the main thread, once', () => {
    const names = [
      'ProgressEvent',
      'HTMLCanvasElement',
      'HTMLVideoElement',
      'WebGL2RenderingContext',
      'WebGLRenderingContext',
      ...WEBGL_OBJECT_NAMES,
      'ResizeObserver',
    ];
    for (const name of names) vi.stubGlobal(name, undefined);
    ɵenableCanvasGlobals();
    ɵenableResizeObserver();
    const installed = names.map(
      (name) => (globalThis as Record<string, unknown>)[name],
    );
    for (const [i, value] of installed.entries()) {
      expect(typeof value, names[i]).toBe('function');
    }
    expect({ [WEBGL2_CONTEXT]: true }).toBeInstanceOf(
      (globalThis as Record<string, any>)['WebGL2RenderingContext'],
    );
    // Called again, as each module that names one calls it: nothing changes.
    ɵenableCanvasGlobals();
    ɵenableResizeObserver();
    expect(
      names.map((name) => (globalThis as Record<string, unknown>)[name]),
    ).toEqual(installed);
  });
});
