/**
 * Minimal ReactLynx element adapter replacing AngularLynx's
 * `../lynx-element/lynx-element` and `../lynx-element/layout`.
 *
 * Bridges ReactLynx `MainThread.Element` (and upstream PAPI test stubs) to
 * the exact surface `LynxCanvasElement`, `LynxVideoElement`, and
 * `dom-globals.ts` expect:
 * - `setAttribute`, `setProperty`, `setStyle`, `removeStyle`
 * - `addEventListener`, `removeEventListener`
 * - `getBoundingClientRect`, `clientWidth`, `clientHeight`, `layoutRect`,
 *   `observeLayout`, `notifyLayout`
 * - `tagName`
 * - `setPointerCapture` / `releasePointerCapture` (no-op on ReactLynx;
 *   native touch slide capture is handled via `<canvas consume-slide-event>`).
 */

/** An element's box, relative to the LynxView, in px. */
export type LayoutRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** The DOMRect `getBoundingClientRect()` returns. */
export type LynxDOMRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
  toJSON(): Omit<LynxDOMRect, 'toJSON'>;
};

export const toDOMRect = (rect: LayoutRect | null): LynxDOMRect => {
  const { left = 0, top = 0, width = 0, height = 0 } = rect ?? {};
  const box = {
    x: left,
    y: top,
    width,
    height,
    top,
    left,
    right: left + width,
    bottom: top + height,
  };
  return { ...box, toJSON: () => ({ ...box }) };
};

/**
 * Subset of ReactLynx `MainThread.Element` used by the canvas runtime.
 * Declared structurally so runtime code and Node tests stay decoupled from
 * `@lynx-js/types` runtime imports while remaining directly assignable from
 * `MainThread.Element`.
 */
export type MainThreadElementLike = {
  setAttribute?(name: string, value: unknown): void;
  getAttribute?(name: string): unknown;
  setStyleProperty?(name: string, value: string): void;
  setStyleProperties?(styles: Record<string, string>): void;
  invoke?(methodName: string, params?: Record<string, unknown>): Promise<unknown>;
};

/** Alias matching upstream `ElementRef` imports in canvas runtime and tests. */
export type ElementRef = MainThreadElementLike;

/**
 * Accepted inputs to `notifyLayout`: a ReactLynx `MainThread.LayoutChangeEvent`
 * (using `detail`, or Android's deprecated `params`), or a plain rect object.
 */
export type LayoutChangeInput =
  | {
      detail?: Partial<LayoutRect> | null;
      params?: Partial<LayoutRect> | null;
    }
  | (Partial<LayoutRect> & { width: number; height: number });

type PapiGlobals = {
  __SetAttribute?: (el: unknown, name: string, value: unknown) => void;
  __AddInlineStyle?: (el: unknown, name: string, value: unknown) => void;
  __SetInlineStyles?: (el: unknown, value: unknown) => void;
  __AddEvent?: (
    el: unknown,
    type: string,
    name: string,
    handler: unknown,
  ) => void;
  __InvokeUIMethod?: (
    el: unknown,
    method: string,
    params: Record<string, unknown>,
    callback: (result: { code?: number; data?: unknown }) => void,
  ) => void;
};

const papi = (): PapiGlobals => globalThis as unknown as PapiGlobals;

const parseEventName = (
  name: string,
): { eventType: string; eventName: string } => {
  for (const [prefix, eventType] of [
    ['capture-catch', 'capture-catchEvent'],
    ['capture-bind', 'capture-bindEvent'],
    ['global-bind', 'global-bindEvent'],
    ['catch', 'catchEvent'],
    ['bind', 'bindEvent'],
  ] as const) {
    if (name.startsWith(prefix)) {
      return { eventType, eventName: name.slice(prefix.length) };
    }
  }
  return { eventType: 'bindEvent', eventName: name };
};

const extractLayoutRect = (input: LayoutChangeInput): LayoutRect | null => {
  if (!input || typeof input !== 'object') return null;
  const source =
    'detail' in input && input.detail && typeof input.detail.width === 'number'
      ? input.detail
      : 'params' in input &&
          input.params &&
          typeof input.params.width === 'number'
        ? input.params
        : 'width' in input && typeof input.width === 'number'
          ? input
          : null;
  if (!source || typeof source.width !== 'number' || typeof source.height !== 'number') {
    return null;
  }
  return {
    left: typeof source.left === 'number' ? source.left : 0,
    top: typeof source.top === 'number' ? source.top : 0,
    width: source.width,
    height: source.height,
  };
};

/**
 * Base element wrapper for ReactLynx `MainThread.Element` (and PAPI test refs).
 */
export class ReactLynxElement {
  readonly element: MainThreadElementLike;
  tagName = '';

  readonly #listeners = new Map<string, Set<(event: any) => any>>();
  readonly #inlineStyles = new Map<string, string>();
  readonly #layoutObservers = new Set<(rect: LayoutRect) => void>();
  #setsVariables = false;
  #layoutRect: LayoutRect | null = null;
  #layoutTrackingStarted = false;

  constructor(element: MainThreadElementLike) {
    this.element = element;
  }

  get layoutRect(): LayoutRect | null {
    return this.#layoutRect;
  }

  get clientWidth(): number {
    return this.#layoutRect ? Math.round(this.#layoutRect.width) : 0;
  }

  get clientHeight(): number {
    return this.#layoutRect ? Math.round(this.#layoutRect.height) : 0;
  }

  setAttribute(name: string, value: any): void {
    if (typeof this.element.setAttribute === 'function') {
      this.element.setAttribute(name, value);
      return;
    }
    papi().__SetAttribute?.(this.element, name, value);
  }

  setProperty(name: string, value: any): void {
    this.setAttribute(name, value);
  }

  setStyle(name: string, value: string): void {
    this.#inlineStyles.set(name, value);
    if (name.startsWith('--')) this.#setsVariables = true;

    if (typeof this.element.setStyleProperty === 'function') {
      this.element.setStyleProperty(name, value);
      return;
    }
    if (typeof this.element.setStyleProperties === 'function') {
      this.element.setStyleProperties({ [name]: value });
      return;
    }

    if (this.#setsVariables) {
      this.#flushInlineStylesPapi();
    } else {
      papi().__AddInlineStyle?.(this.element, name, value);
    }
  }

  removeStyle(name: string): void {
    this.#inlineStyles.delete(name);

    if (typeof this.element.setStyleProperty === 'function') {
      this.element.setStyleProperty(name, '');
      return;
    }
    if (typeof this.element.setStyleProperties === 'function') {
      this.element.setStyleProperties({ [name]: '' });
      return;
    }

    if (this.#setsVariables) {
      this.#flushInlineStylesPapi();
    } else {
      papi().__AddInlineStyle?.(this.element, name, '');
    }
  }

  #flushInlineStylesPapi(): void {
    const declarations = [...this.#inlineStyles.entries()]
      .map(([key, value]) => `${key}: ${value}`)
      .join('; ');
    papi().__SetInlineStyles?.(this.element, declarations);
  }

  addEventListener(name: string, cb: (event: any) => any): () => void {
    let listeners = this.#listeners.get(name);
    if (!listeners) {
      listeners = new Set();
      this.#listeners.set(name, listeners);
    }
    listeners.add(cb);

    const hasMainThreadElementApi =
      typeof this.element.setAttribute === 'function' ||
      typeof this.element.invoke === 'function';
    const addEvent = papi().__AddEvent;
    if (!hasMainThreadElementApi && typeof addEvent === 'function') {
      const { eventType, eventName } = parseEventName(name);
      addEvent(this.element, eventType, eventName, (event: any) => {
        for (const listener of Array.from(this.#listeners.get(name) ?? [])) {
          listener(event);
        }
      });
    }
    return () => {
      this.#listeners.get(name)?.delete(cb);
    };
  }

  removeEventListener(name: string, cb: (event: any) => any): void {
    this.#listeners.get(name)?.delete(cb);
  }

  /**
   * Feeds a layout box (from ReactLynx `main-thread:bindlayoutchange` or
   * `boundingClientRect`) into this element and notifies any `ResizeObserver`
   * callbacks if the box changed.
   */
  notifyLayout(input: LayoutChangeInput): void {
    const next = extractLayoutRect(input);
    if (!next) return;
    const old = this.#layoutRect;
    this.#layoutRect = next;
    if (
      old &&
      old.left === next.left &&
      old.top === next.top &&
      old.width === next.width &&
      old.height === next.height
    ) {
      return;
    }
    for (const observer of Array.from(this.#layoutObservers)) {
      observer(next);
    }
  }

  observeLayout(observer: (rect: LayoutRect) => void): () => void {
    this.#startLayoutTracking();
    this.#layoutObservers.add(observer);
    return () => {
      this.#layoutObservers.delete(observer);
    };
  }

  getBoundingClientRect(): LynxDOMRect {
    this.#startLayoutTracking();
    return toDOMRect(this.#layoutRect);
  }

  /**
   * Intentional no-op on ReactLynx: main-thread touch events do not expose
   * DOM pointer capture. Use `<canvas consume-slide-event={[[-180, 180]]}>`
   * on the native view when a gesture (e.g. signature pad) must prevent scroll
   * interception.
   */
  setPointerCapture(_pointerId: number): void {}

  /** Intentional no-op companion to `setPointerCapture`. */
  releasePointerCapture(_pointerId: number): void {}

  /** Intentional no-op companion to `setPointerCapture`. */
  hasPointerCapture(_pointerId: number): boolean {
    return false;
  }

  #startLayoutTracking(): void {
    if (this.#layoutTrackingStarted) return;
    this.#layoutTrackingStarted = true;

    // On ReactLynx MainThread.Element, layouts are pushed via
    // `main-thread:bindlayoutchange` -> `notifyLayout(...)`. As a fallback for
    // already-laid-out elements (or pages that haven't wired layoutchange),
    // also ask native once via `invoke('boundingClientRect', {})` if available.
    if (typeof this.element.invoke === 'function') {
      void this.element
        .invoke('boundingClientRect', {})
        .then((data) => {
          if (data && !this.#layoutRect) {
            this.notifyLayout(data as LayoutChangeInput);
          }
        })
        .catch(() => {});
      return;
    }

    // PAPI fallback (matches upstream LayoutTracker in unit tests).
    const globals = papi();
    if (typeof globals.__AddEvent === 'function') {
      globals.__AddEvent(
        this.element,
        'bindEvent',
        'layoutchange',
        (event: LayoutChangeInput) => this.notifyLayout(event),
      );
    }
    if (typeof globals.__InvokeUIMethod === 'function') {
      globals.__InvokeUIMethod(
        this.element,
        'boundingClientRect',
        {},
        (result) => {
          if (result?.code === 0 && result.data && !this.#layoutRect) {
            this.notifyLayout(result.data as LayoutChangeInput);
          }
        },
      );
    }
  }
}

export { ReactLynxElement as LynxElement };
