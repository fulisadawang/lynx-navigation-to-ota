import { type LayoutRect, toDOMRect } from './react-lynx-element.js';
import { CANVAS_SOURCE } from './canvas-source.js';
import { lynxAtob, lynxBtoa } from './network-helpers.js';
import { acceptPageInstances } from './web-instanceof.js';
import {
  WEBGL2_CONTEXT,
  WEBGL_OBJECT,
  WEBGL_OBJECT_NAMES,
  type WebGLObjectName,
} from './webgl2-brand.js';

const isWeb = (): boolean => Boolean((globalThis as { __WEB__?: unknown }).__WEB__);

const ANIMATION_TIMING_PROPERTIES = [
  'animation-name',
  'animation-duration',
  'animation-delay',
  'animation-iteration-count',
  'transition-property',
  'transition-duration',
  'transition-delay',
] as const;

/**
 * A template's element: a LynxElement, told apart by shape rather than class,
 * so these polyfills, which run before everything else, don't load the
 * element module.
 */
type LayoutElement = {
  readonly element: unknown;
  readonly layoutRect: LayoutRect | null;
  observeLayout(observer: (rect: LayoutRect) => void): () => void;
  animationTiming?(
    property: AnimationTimingProperty,
  ): string | null | undefined;
};

type AnimationTimingProperty = (typeof ANIMATION_TIMING_PROPERTIES)[number];

const isLynxElement = (value: unknown): value is LayoutElement =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as LayoutElement).observeLayout === 'function' &&
  'element' in value;

/**
 * The main thread's `performance`, which native Lynx doesn't have.
 *
 * Its clock is `__date_clock()`, a global of PrimJS, the engine that runs
 * the main thread on every platform (`js_global_funcs` in its
 * `quickjs.cc`): the time since the epoch, in microseconds, from the
 * system's wall clock. Dividing by 1,000 gives milliseconds with three decimal
 * places, as a browser's `performance.now()` has, where `Date.now()` steps in
 * whole milliseconds, longer than most of the work an app would time.
 * `Date.now()` is the fallback for an engine without it. Neither clock is
 * monotonic, as a browser's is: a change to the device's time moves both.
 */
const createPerformance = (
  target: Record<string, any>,
): { timeOrigin: number; now: () => number } => {
  const dateClock: unknown = target['__date_clock'];
  if (typeof dateClock !== 'function') {
    const timeOrigin = Date.now();
    return { timeOrigin, now: () => Date.now() - timeOrigin };
  }
  const micros = (): number => Number((dateClock as () => number)());
  const originMicros = micros();
  // Subtracted in microseconds, then divided: the epoch's microseconds are
  // whole numbers a double holds exactly, while its milliseconds, about
  // 1.8e12 with three decimal places, would round each reading to a quarter
  // of a microsecond.
  return {
    timeOrigin: originMicros / 1000,
    now: () => (micros() - originMicros) / 1000,
  };
};

/**
 * Installs `requestAnimationFrame` / `cancelAnimationFrame` on `target` when
 * missing on the ReactLynx main thread, preferring `lynx.requestAnimationFrame`
 * and falling back to `setTimeout(..., 16)` so three.js `setAnimationLoop`
 * always runs.
 */
const installAnimationFrameFallback = (target: Record<string, any>): void => {
  const lynxGlobal = (
    globalThis as {
      lynx?: {
        requestAnimationFrame?: (cb: (timestamp: number) => void) => number;
        cancelAnimationFrame?: (id: number) => void;
      };
    }
  ).lynx;
  if (typeof target['requestAnimationFrame'] !== 'function') {
    if (typeof lynxGlobal?.requestAnimationFrame === 'function') {
      const lynxRaf = lynxGlobal.requestAnimationFrame.bind(lynxGlobal);
      target['requestAnimationFrame'] = (cb: (timestamp: number) => void) =>
        lynxRaf((timestamp?: number) =>
          cb(
            typeof timestamp === 'number'
              ? timestamp
              : (target['performance']?.now?.() ?? Date.now()),
          ),
        );
    } else {
      target['requestAnimationFrame'] = (cb: (timestamp: number) => void) =>
        setTimeout(
          () => cb(target['performance']?.now?.() ?? Date.now()),
          16,
        ) as unknown as number;
    }
  }
  if (typeof target['cancelAnimationFrame'] !== 'function') {
    if (typeof lynxGlobal?.cancelAnimationFrame === 'function') {
      target['cancelAnimationFrame'] =
        lynxGlobal.cancelAnimationFrame.bind(lynxGlobal);
    } else {
      target['cancelAnimationFrame'] = (id: number) =>
        clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
    }
  }
};

/**
 * The browser globals three.js and canvas code reach for on Lynx's main
 * thread, which has no DOM. Each is installed only where it's missing.
 */
export const installCanvasGlobals = (target: Record<string, any>): void => {
  const install = (name: string, value: unknown): void => {
    if (typeof target[name] === 'undefined') target[name] = value;
  };

  if (typeof target['performance'] === 'undefined') {
    target['performance'] = createPerformance(target);
  }
  install('crypto', { randomUUID });
  install('self', target);
  install('HTMLElement', LynxHTMLElement);
  if (typeof target['queueMicrotask'] !== 'function') {
    target['queueMicrotask'] = (callback: () => void) =>
      void Promise.resolve().then(callback);
  }
  if (typeof target['atob'] !== 'function') {
    target['atob'] = lynxAtob;
  }
  if (typeof target['btoa'] !== 'function') {
    target['btoa'] = lynxBtoa;
  }
  installAnimationFrameFallback(target);
  if (isWeb()) acceptPageInstances(target);
  if (typeof target['devicePixelRatio'] === 'undefined') {
    target['devicePixelRatio'] = pixelRatio();
  }

  const nativeGetComputedStyle = target['getComputedStyle'];
  if (typeof nativeGetComputedStyle !== 'function') {
    target['getComputedStyle'] = Object.assign(
      (element: unknown) => computedStyleOf(element),
      // Already takes a Lynx element, so it's never wrapped.
      { forLynxElements: true },
    );
  } else if (!nativeGetComputedStyle.forLynxElements) {
    const wrapped = (element: unknown, pseudo?: string | null) => {
      if (!isLynxElement(element)) {
        return nativeGetComputedStyle.call(target, element, pseudo);
      }
      const node = element.element as unknown as Element;
      const view = node.ownerDocument?.defaultView;
      return view
        ? view.getComputedStyle(node, pseudo)
        : computedStyleOf(element);
    };
    target['getComputedStyle'] = Object.assign(wrapped, {
      forLynxElements: true,
    });
  }
};

/**
 * The classes three.js and WebGL libraries tell an object apart by, where the
 * target has none of its own.
 */
export const installCanvasInstanceClasses = (
  target: Record<string, any>,
): void => {
  const install = (name: string, value: unknown): void => {
    if (typeof target[name] === 'undefined') target[name] = value;
  };
  install('ProgressEvent', LynxProgressEvent);
  install('HTMLCanvasElement', LynxHTMLCanvasElement);
  install('HTMLVideoElement', LynxHTMLVideoElement);
  install('WebGL2RenderingContext', LynxWebGL2RenderingContextGlobal);
  install('WebGLRenderingContext', LynxWebGLRenderingContextGlobal);
  for (const name of WEBGL_OBJECT_NAMES) {
    if (typeof target[name] === 'undefined') {
      target[name] = webGLObjectGlobal(name);
    }
  }
  if (isWeb()) acceptPageInstances(target);
};

/**
 * `ResizeObserver`, which takes a Lynx element: from each element's
 * `layoutchange` on Lynx (see react-lynx-element.ts), and the browser's in
 * the web preview, wrapped to take a template's element for its DOM element.
 */
export const installResizeObserver = (target: Record<string, any>): void => {
  const nativeResizeObserver = target['ResizeObserver'];
  if (typeof nativeResizeObserver === 'undefined') {
    target['ResizeObserver'] = LynxResizeObserver;
  } else if (!nativeResizeObserver.forLynxElements) {
    target['ResizeObserver'] = wrapResizeObserver(nativeResizeObserver);
  }
};

const randomUUID = (): string => {
  const hex = (count: number) =>
    Array.from({ length: count }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join('');
  // Version 4, variant 10xx.
  const variant = (8 + Math.floor(Math.random() * 4)).toString(16);
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
};

const pixelRatio = (): number => {
  const lynxGlobal = (
    globalThis as { lynx?: { SystemInfo?: { pixelRatio?: number } } }
  ).lynx;
  const systemInfo =
    lynxGlobal?.SystemInfo ??
    (globalThis as { SystemInfo?: { pixelRatio?: number } }).SystemInfo;
  return systemInfo?.pixelRatio ?? 1;
};

class LynxProgressEvent {
  readonly lengthComputable: boolean;
  readonly loaded: number;
  readonly total: number;
  defaultPrevented = false;
  constructor(
    readonly type: string,
    init: { lengthComputable?: boolean; loaded?: number; total?: number } = {},
  ) {
    this.lengthComputable = init.lengthComputable ?? false;
    this.loaded = init.loaded ?? 0;
    this.total = init.total ?? 0;
  }
  preventDefault(): void {
    this.defaultPrevented = true;
  }
  stopPropagation(): void {}
}

/**
 * The tag of something a canvas context can read as an image (see
 * canvas-source.ts), in lower case: `canvas` for a template's `<canvas>`
 * and one made with `document.createElement('canvas')`, `video` for a
 * template's `<video>`. Undefined for an OffscreenCanvas, which has no tag.
 */
const sourceTag = (value: unknown): string | undefined => {
  if (typeof value !== 'object' || value === null || !(CANVAS_SOURCE in value))
    return undefined;
  const tagName = (value as { tagName?: unknown }).tagName;
  return typeof tagName === 'string' ? tagName.toLowerCase() : undefined;
};

class LynxHTMLElement {
  static [Symbol.hasInstance](value: unknown): boolean {
    return isLynxElement(value) || sourceTag(value) === 'canvas';
  }
}

class LynxHTMLCanvasElement {
  static [Symbol.hasInstance](value: unknown): boolean {
    return sourceTag(value) === 'canvas';
  }
}

class LynxHTMLVideoElement {
  static readonly HAVE_NOTHING = 0;
  static readonly HAVE_METADATA = 1;
  static readonly HAVE_CURRENT_DATA = 2;
  static readonly HAVE_FUTURE_DATA = 3;
  static readonly HAVE_ENOUGH_DATA = 4;

  static [Symbol.hasInstance](value: unknown): boolean {
    return sourceTag(value) === 'video';
  }
}

/**
 * The `WebGL2RenderingContext` global on iOS and Android.
 */
export class LynxWebGL2RenderingContextGlobal {
  constructor() {
    throw new TypeError('Illegal constructor');
  }

  static [Symbol.hasInstance](value: unknown): boolean {
    return (
      typeof value === 'object' &&
      value !== null &&
      (value as Record<symbol, unknown>)[WEBGL2_CONTEXT] === true
    );
  }
}

/**
 * The `WebGLRenderingContext` global on iOS and Android, which nothing is an
 * instance of.
 */
class LynxWebGLRenderingContextGlobal {
  constructor() {
    throw new TypeError('Illegal constructor');
  }

  static [Symbol.hasInstance](): boolean {
    return false;
  }
}

const webGLObjectGlobal = (name: WebGLObjectName) => {
  const Global = class {
    constructor() {
      throw new TypeError('Illegal constructor');
    }

    static [Symbol.hasInstance](value: unknown): boolean {
      return (
        typeof value === 'object' &&
        value !== null &&
        (value as Record<symbol, unknown>)[WEBGL_OBJECT] === name
      );
    }
  };
  Object.defineProperty(Global, 'name', { value: name });
  return Global;
};

const INITIAL_ANIMATION_TIMING: Record<AnimationTimingProperty, string> = {
  'animation-name': 'none',
  'animation-duration': '0s',
  'animation-delay': '0s',
  'animation-iteration-count': '1',
  'transition-property': 'all',
  'transition-duration': '0s',
  'transition-delay': '0s',
};

const isAnimationTimingProperty = (
  name: string,
): name is AnimationTimingProperty =>
  (ANIMATION_TIMING_PROPERTIES as readonly string[]).includes(name);

const computedStyleOf = (element?: unknown): Record<string, unknown> => {
  const timing =
    isLynxElement(element) && element.animationTiming
      ? element.animationTiming.bind(element)
      : undefined;
  const getPropertyValue = (name: string): string =>
    timing && isAnimationTimingProperty(name)
      ? (timing(name) ?? INITIAL_ANIMATION_TIMING[name])
      : '';
  return new Proxy(
    { getPropertyValue },
    {
      get: (target, name) =>
        name in target ? target[name as 'getPropertyValue'] : '',
    },
  );
};

type ResizeCallback = (entries: unknown[], observer: unknown) => void;

const sizeOf = (width: number, height: number) => [
  { inlineSize: width, blockSize: height },
];

const entryFor = (target: LayoutElement, rect: LayoutRect) => {
  const ratio = pixelRatio();
  return {
    target,
    contentRect: toDOMRect({
      left: 0,
      top: 0,
      width: rect.width,
      height: rect.height,
    }),
    borderBoxSize: sizeOf(rect.width, rect.height),
    contentBoxSize: sizeOf(rect.width, rect.height),
    devicePixelContentBoxSize: sizeOf(
      Math.round(rect.width * ratio),
      Math.round(rect.height * ratio),
    ),
  };
};

class LynxResizeObserver {
  static readonly forLynxElements = true;
  readonly #callback: ResizeCallback;
  readonly #observed = new Map<LayoutElement, () => void>();

  constructor(callback: ResizeCallback) {
    this.#callback = callback;
  }

  observe(target: unknown): void {
    if (!isLynxElement(target)) {
      throw new TypeError(
        "Failed to execute 'observe' on 'ResizeObserver': the target is not an element",
      );
    }
    if (this.#observed.has(target)) return;
    let last: LayoutRect | null = null;
    const notify = (rect: LayoutRect) => {
      if (last && last.width === rect.width && last.height === rect.height) {
        return;
      }
      last = rect;
      this.#callback([entryFor(target, rect)], this);
    };
    this.#observed.set(target, target.observeLayout(notify));
    const rect = target.layoutRect;
    if (rect) {
      queueMicrotask(() => {
        if (this.#observed.has(target)) notify(rect);
      });
    }
  }

  unobserve(target: unknown): void {
    if (!isLynxElement(target)) return;
    this.#observed.get(target)?.();
    this.#observed.delete(target);
  }

  disconnect(): void {
    for (const stop of this.#observed.values()) stop();
    this.#observed.clear();
  }
}

const wrapResizeObserver = (NativeResizeObserver: any) => {
  return class LynxWebResizeObserver {
    static readonly forLynxElements = true;
    readonly #observer: any;
    readonly #targets = new Map<unknown, unknown>();

    constructor(callback: ResizeCallback) {
      this.#observer = new NativeResizeObserver((entries: any[]) => {
        callback(
          entries.map((entry) => {
            const wrapper = this.#targets.get(entry.target);
            if (!wrapper) return entry;
            return {
              target: wrapper,
              contentRect: entry.contentRect,
              borderBoxSize: entry.borderBoxSize,
              contentBoxSize: entry.contentBoxSize,
              devicePixelContentBoxSize: entry.devicePixelContentBoxSize,
            };
          }),
          this,
        );
      });
    }

    observe(target: unknown, options?: unknown): void {
      const node = isLynxElement(target) ? target.element : target;
      if (isLynxElement(target)) this.#targets.set(node, target);
      this.#observer.observe(node, options);
    }

    unobserve(target: unknown): void {
      const node = isLynxElement(target) ? target.element : target;
      this.#targets.delete(node);
      this.#observer.unobserve(node);
    }

    disconnect(): void {
      this.#targets.clear();
      this.#observer.disconnect();
    }
  };
};
