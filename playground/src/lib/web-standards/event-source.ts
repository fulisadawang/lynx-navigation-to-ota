import { createDOMException } from './dom-exception.js';
import {
  parseHttpUrl,
  streamFetch,
  type AbortSignalLike,
} from './stream-fetch.js';
import { LynxTextDecoder } from './text-codec.js';

/**
 * Full HTML Standard `EventSource` (Server-Sent Events) implementation for
 * Lynx main and background threads, built on `streamFetch` +
 * `LynxTextDecoder('utf-8')` (`stream: true`).
 */

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;
const AT_TARGET = 2;

const DEFAULT_RECONNECTION_TIME = 3000;
const DIGITS = /^[0-9]+$/;

const enqueueMicrotask = (callback: () => void): void => {
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(callback);
  } else {
    void Promise.resolve().then(callback);
  }
};

export class EventSourceEvent {
  readonly bubbles = false;
  readonly cancelable = false;
  readonly composed = false;
  readonly isTrusted = true;
  readonly timeStamp = Date.now();
  defaultPrevented = false;
  eventPhase = 0;
  target: unknown = undefined;
  currentTarget: unknown = undefined;

  constructor(readonly type: string) {}

  preventDefault(): void {}
  stopPropagation(): void {}
  stopImmediatePropagation(): void {}
  composedPath(): unknown[] {
    return this.target ? [this.target] : [];
  }
}

export class EventSourceMessageEvent extends EventSourceEvent {
  readonly ports: readonly unknown[] = [];
  readonly source = null;

  constructor(
    type: string,
    readonly data: string,
    readonly origin: string,
    readonly lastEventId: string,
  ) {
    super(type);
  }
}

export type EventSourceEventListener =
  | ((event: any) => unknown)
  | { handleEvent(event: any): unknown };

export type EventSourceAddEventListenerOptions =
  | boolean
  | { once?: boolean; signal?: AbortSignalLike };

type RegisteredListener = {
  listener: EventSourceEventListener;
  once: boolean;
  abortCleanup?: () => void;
};

class SimpleEventTarget {
  readonly #listeners = new Map<string, RegisteredListener[]>();

  constructor(private readonly owner: object) {}

  addEventListener(
    type: string,
    listener: EventSourceEventListener | null,
    options?: EventSourceAddEventListenerOptions,
  ): void {
    if (!listener) return;
    const opts = typeof options === 'object' && options !== null ? options : {};
    if (opts.signal?.aborted) return;
    let list = this.#listeners.get(type);
    if (!list) {
      list = [];
      this.#listeners.set(type, list);
    }
    if (list.some((entry) => entry.listener === listener)) return;
    const entry: RegisteredListener = {
      listener,
      once: Boolean(opts.once),
    };
    if (opts.signal) {
      const onAbort = () => this.removeEventListener(type, listener);
      opts.signal.addEventListener?.('abort', onAbort, { once: true });
      entry.abortCleanup = () =>
        opts.signal?.removeEventListener?.('abort', onAbort);
    }
    list.push(entry);
  }

  removeEventListener(
    type: string,
    listener: EventSourceEventListener | null,
  ): void {
    if (!listener) return;
    const list = this.#listeners.get(type);
    if (!list) return;
    const index = list.findIndex((entry) => entry.listener === listener);
    if (index === -1) return;
    const [removed] = list.splice(index, 1);
    removed?.abortCleanup?.();
    if (list.length === 0) this.#listeners.delete(type);
  }

  dispatchEvent(event: { type: string }): boolean {
    const list = this.#listeners.get(event.type);
    if (!list || list.length === 0) return true;
    const snapshot = [...list];
    for (const entry of snapshot) {
      if (entry.once) {
        this.removeEventListener(event.type, entry.listener);
      }
      try {
        if (typeof entry.listener === 'function') {
          entry.listener.call(this.owner, event);
        } else {
          entry.listener.handleEvent(event);
        }
      } catch (error) {
        enqueueMicrotask(() => {
          throw error;
        });
      }
    }
    return true;
  }
}

/**
 * Minimal PrimJS-safe abort controller avoiding reliance on global `AbortController`.
 */
const createAbortController = (): {
  signal: AbortSignalLike;
  abort: (reason?: unknown) => void;
} => {
  let aborted = false;
  let reason: unknown;
  const listeners = new Set<() => void>();
  const signal: AbortSignalLike = {
    get aborted(): boolean {
      return aborted;
    },
    get reason(): unknown {
      return reason;
    },
    addEventListener(type: 'abort', listener: () => void): void {
      if (type !== 'abort') return;
      if (aborted) {
        listener();
        return;
      }
      listeners.add(listener);
    },
    removeEventListener(type: 'abort', listener: () => void): void {
      if (type !== 'abort') return;
      listeners.delete(listener);
    },
  };
  const abort = (abortReason?: unknown): void => {
    if (aborted) return;
    aborted = true;
    reason =
      abortReason ??
      createDOMException('The operation was aborted.', 'AbortError');
    const snapshot = [...listeners];
    listeners.clear();
    for (const listener of snapshot) {
      try {
        listener();
      } catch {
        // Ignore listener errors during abort.
      }
    }
  };
  return { signal, abort };
};

const originOf = (url: string, fallback: string): string => {
  try {
    return parseHttpUrl(url, 'EventSource').origin;
  } catch {
    return fallback;
  }
};

const contentTypeEssence = (contentType: string | null): string =>
  (contentType ?? '').split(';')[0]!.trim().toLowerCase();

export class LynxEventSource {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSED = CLOSED;
  readonly CONNECTING = CONNECTING;
  readonly OPEN = OPEN;
  readonly CLOSED = CLOSED;

  readonly url: string;
  readonly withCredentials: boolean;
  readyState: number = CONNECTING;
  onopen: ((event: EventSourceEvent) => unknown) | null = null;
  onmessage: ((event: EventSourceMessageEvent) => unknown) | null = null;
  onerror: ((event: EventSourceEvent) => unknown) | null = null;

  readonly #target = new SimpleEventTarget(this);
  #reconnectionTime = DEFAULT_RECONNECTION_TIME;
  #lastEventId = '';
  #controller: { signal: AbortSignalLike; abort: (reason?: unknown) => void } | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #origin = '';

  #line = '';
  #afterCR = false;
  #data = '';
  #eventType = '';
  #idBuffer = '';

  constructor(url: string | URL, init: { withCredentials?: boolean } = {}) {
    const parsed = parseHttpUrl(url, 'EventSource');
    this.url = parsed.href;
    this.withCredentials = Boolean(init.withCredentials);
    this.#origin = parsed.origin;
    this.#connect();
  }

  addEventListener(
    type: string,
    listener: EventSourceEventListener | null,
    options?: EventSourceAddEventListenerOptions,
  ): void {
    this.#target.addEventListener(type, listener, options);
  }

  removeEventListener(
    type: string,
    listener: EventSourceEventListener | null,
  ): void {
    this.#target.removeEventListener(type, listener);
  }

  dispatchEvent(event: { type: string }): boolean {
    const targetEvent = event as EventSourceEvent;
    targetEvent.target = this;
    targetEvent.currentTarget = this;
    targetEvent.eventPhase = AT_TARGET;
    try {
      const handler = (this as unknown as Record<string, unknown>)[
        `on${event.type}`
      ];
      if (typeof handler === 'function') {
        try {
          (handler as (ev: EventSourceEvent) => unknown).call(
            this,
            targetEvent,
          );
        } catch (error) {
          enqueueMicrotask(() => {
            throw error;
          });
        }
      }
      return this.#target.dispatchEvent(event);
    } finally {
      targetEvent.currentTarget = undefined;
      targetEvent.eventPhase = 0;
    }
  }

  close(): void {
    this.readyState = CLOSED;
    this.#stop();
  }

  #stop(): void {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
    }
    this.#controller?.abort();
    this.#controller = undefined;
  }

  #connect(): void {
    const controller = createAbortController();
    this.#controller = controller;
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
    };
    if (this.#lastEventId !== '') {
      headers['Last-Event-ID'] = this.#lastEventId;
    }

    const isLive = (): boolean =>
      this.#controller === controller && this.readyState !== CLOSED;

    Promise.resolve()
      .then(() => {
        if (!isLive()) return undefined;
        return streamFetch(this.url, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
      })
      .then(async (response) => {
        if (!response || !isLive()) {
          void response?.body.cancel().catch(() => {});
          return;
        }
        if (
          response.status === 204 ||
          response.status !== 200 ||
          contentTypeEssence(response.headers.get('content-type')) !==
            'text/event-stream'
        ) {
          this.#fail();
          void response.body.cancel().catch(() => {});
          return;
        }
        this.#origin = originOf(response.url || this.url, this.#origin);
        this.#resetParser();
        this.readyState = OPEN;
        this.dispatchEvent(new EventSourceEvent('open'));
        if (!isLive()) {
          void response.body.cancel().catch(() => {});
          return;
        }
        const reader = response.body.getReader();
        const decoder = new LynxTextDecoder('utf-8');
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (!isLive()) {
              void reader.cancel().catch(() => {});
              return;
            }
            if (done) break;
            this.#parse(decoder.decode(value, { stream: true }));
          }
          this.#parse(decoder.decode());
        } finally {
          reader.releaseLock();
        }
        if (isLive()) {
          this.#reconnect();
        }
      })
      .catch(() => {
        if (!isLive()) return;
        this.#reconnect();
      });
  }

  #fail(): void {
    this.readyState = CLOSED;
    this.#controller = undefined;
    this.dispatchEvent(new EventSourceEvent('error'));
  }

  #reconnect(): void {
    this.#controller = undefined;
    setTimeout(() => {
      if (this.readyState === CLOSED) return;
      this.readyState = CONNECTING;
      this.dispatchEvent(new EventSourceEvent('error'));
      if (this.readyState !== CONNECTING) return;
      this.#timer = setTimeout(() => {
        this.#timer = undefined;
        if (this.readyState === CLOSED) return;
        this.#connect();
      }, this.#reconnectionTime);
    }, 0);
  }

  #resetParser(): void {
    this.#line = '';
    this.#afterCR = false;
    this.#data = '';
    this.#eventType = '';
    this.#idBuffer = this.#lastEventId;
  }

  #parse(text: string): void {
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code !== 0x0a && code !== 0x0d) continue;
      if (code === 0x0a && this.#afterCR && i === start) {
        this.#afterCR = false;
        start = i + 1;
        continue;
      }
      this.#afterCR = false;
      this.#handleLine(this.#line + text.slice(start, i));
      this.#line = '';
      if (code === 0x0d) {
        if (i + 1 < text.length) {
          if (text.charCodeAt(i + 1) === 0x0a) i++;
        } else {
          this.#afterCR = true;
        }
      }
      start = i + 1;
    }
    if (start < text.length) {
      this.#afterCR = false;
      this.#line += text.slice(start);
    }
  }

  #handleLine(line: string): void {
    if (line === '') {
      this.#dispatchMessage();
      return;
    }
    if (line.charCodeAt(0) === 0x3a) return;
    const colon = line.indexOf(':');
    let field = line;
    let value = '';
    if (colon >= 0) {
      field = line.slice(0, colon);
      value = line.slice(colon + 1);
      if (value.charCodeAt(0) === 0x20) value = value.slice(1);
    }
    switch (field) {
      case 'event':
        this.#eventType = value;
        break;
      case 'data':
        this.#data += `${value}\n`;
        break;
      case 'id':
        if (!value.includes('\0')) this.#idBuffer = value;
        break;
      case 'retry':
        if (DIGITS.test(value)) {
          this.#reconnectionTime = Number(value);
        }
        break;
      default:
        break;
    }
  }

  #dispatchMessage(): void {
    this.#lastEventId = this.#idBuffer;
    if (this.#data === '') {
      this.#eventType = '';
      return;
    }
    const data = this.#data.slice(0, -1);
    const type = this.#eventType || 'message';
    this.#data = '';
    this.#eventType = '';
    const event = new EventSourceMessageEvent(
      type,
      data,
      this.#origin,
      this.#lastEventId,
    );
    setTimeout(() => {
      if (this.readyState !== CLOSED) {
        this.dispatchEvent(event);
      }
    }, 0);
  }
}

/** Installs `EventSource` on `target` when missing (or forced). */
export const installEventSource = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): void => {
  if (options.force || typeof target['EventSource'] !== 'function') {
    target['EventSource'] = LynxEventSource;
  }
};
