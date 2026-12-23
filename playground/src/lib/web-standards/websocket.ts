import { base64ToBytes, bytesToBase64 } from './base64.js';
import { isHeldBlob, LynxBlob } from './blob.js';
import { createDOMException, LynxDOMException } from './dom-exception.js';

/**
 * WHATWG `WebSocket` implementation for Lynx Main Thread
 * (`lynx.module('AngularLynxWebSocket')`) and Background Thread
 * (`NativeModules.AngularLynxWebSocket` + `GlobalEventEmitter`).
 */

export const WEBSOCKET_MODULE = 'AngularLynxWebSocket';
export const WEBSOCKET_EVENT = 'angularLynxWebSocket';

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

const ABNORMAL_CLOSURE = 1006;
const PROTOCOL_ERROR = 1002;
const MAX_REASON_BYTES = 123;
const AT_TARGET = 2;

const enqueueMicrotask = (callback: () => void): void => {
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(callback);
  } else {
    void Promise.resolve().then(callback);
  }
};

type MainThreadModule = { invoke(method: string, ...args: unknown[]): unknown };
type BackgroundWebSocketModule = {
  connect(id: number, url: string, protocols: string[]): unknown;
  sendText(id: number, text: string): unknown;
  sendBinary(id: number, base64: string): unknown;
  close(id: number, code: number, reason: string): unknown;
  bufferedAmount?: (id: number) => unknown;
};

type WebSocketBridge = {
  connect(id: number, url: string, protocols: string[]): void;
  sendText(id: number, text: string): void;
  sendBinary(id: number, base64: string): void;
  close(id: number, code: number, reason: string): void;
  bufferedAmount(id: number): number | null;
};

export type WebSocketNativeEvent = {
  readonly type?: string;
  readonly id?: number;
  readonly protocol?: string;
  readonly extensions?: string;
  readonly data?: string;
  readonly binary?: boolean;
  readonly code?: number;
  readonly reason?: string;
  readonly wasClean?: boolean;
  readonly message?: string;
};

type Emitter = {
  addListener(
    name: string,
    listener: (event: WebSocketNativeEvent) => void,
  ): unknown;
  removeListener?(
    name: string,
    listener: (event: WebSocketNativeEvent) => void,
  ): unknown;
};

export type WebSocketEventListener =
  | ((event: SocketEvent) => unknown)
  | { handleEvent(event: SocketEvent): unknown };

export type AddEventListenerOptions =
  | boolean
  | { once?: boolean; signal?: AbortSignal };

export class SocketEvent {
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

export class SocketMessageEvent extends SocketEvent {
  readonly lastEventId = '';
  readonly ports: readonly unknown[] = [];
  readonly source = null;

  constructor(
    readonly data: string | ArrayBuffer | LynxBlob,
    readonly origin: string,
  ) {
    super('message');
  }
}

export class SocketCloseEvent extends SocketEvent {
  constructor(
    readonly wasClean: boolean,
    readonly code: number,
    readonly reason: string,
  ) {
    super('close');
  }
}

type RegisteredListener = {
  listener: WebSocketEventListener;
  once: boolean;
  abortCleanup?: () => void;
};

class SimpleEventTarget {
  readonly #listeners = new Map<string, RegisteredListener[]>();

  constructor(private readonly owner: object) {}

  addEventListener(
    type: string,
    listener: WebSocketEventListener | null,
    options?: AddEventListenerOptions,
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
      opts.signal.addEventListener('abort', onAbort, { once: true });
      entry.abortCleanup = () =>
        opts.signal?.removeEventListener('abort', onAbort);
    }
    list.push(entry);
  }

  removeEventListener(
    type: string,
    listener: WebSocketEventListener | null,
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
          entry.listener.call(this.owner, event as SocketEvent);
        } else {
          entry.listener.handleEvent(event as SocketEvent);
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

/** Returns the UTF-8 byte length of `text`, counting lone surrogates as U+FFFD (3 bytes). */
export const utf8Length = (text: string): number => {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      i + 1 < text.length &&
      (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00
    ) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
};

const bytesOf = (data: unknown): Uint8Array | null => {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (isHeldBlob(data)) return data.bytesSync();
  return null;
};

const sockets = new Map<number, (event: WebSocketNativeEvent) => void>();
let nextSocketId = 1;
let listeningEmitter: Emitter | undefined;

let task = 0;
let taskEnding = false;

const endTask = (): void => {
  task++;
  taskEnding = false;
};

const thisTask = (): number => {
  if (!taskEnding) {
    taskEnding = true;
    setTimeout(endTask, 0);
  }
  return task;
};

/**
 * Dispatches a native `angularLynxWebSocket` event payload to the matching
 * [LynxWebSocket] instance. Also usable when relaying events from the
 * Background Thread to Main Thread sockets.
 */
export const dispatchWebSocketNativeEvent = (
  event: WebSocketNativeEvent,
): void => {
  task++;
  if (typeof event?.id === 'number') {
    sockets.get(event.id)?.(event);
  }
};

const resolveLynxGlobal = (): {
  module?: unknown;
  getJSModule?: (name: string) => unknown;
} | undefined => {
  const fromGlobal = (
    globalThis as unknown as {
      lynx?: { module?: unknown; getJSModule?: (name: string) => unknown };
    }
  ).lynx;
  if (fromGlobal && typeof fromGlobal === 'object') {
    return fromGlobal;
  }
  try {
    if (typeof lynx !== 'undefined' && lynx) {
      return lynx as unknown as {
        module?: unknown;
        getJSModule?: (name: string) => unknown;
      };
    }
  } catch {
    // Ignore ReferenceError in plain Node test environments.
  }
  return undefined;
};

const resolveNativeModulesTable = ():
  | Record<string, Partial<BackgroundWebSocketModule> | undefined>
  | undefined => {
  const fromGlobal = (
    globalThis as unknown as {
      NativeModules?: Record<
        string,
        Partial<BackgroundWebSocketModule> | undefined
      >;
    }
  ).NativeModules;
  if (fromGlobal && typeof fromGlobal === 'object') {
    return fromGlobal;
  }
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules) {
      return NativeModules as unknown as Record<
        string,
        Partial<BackgroundWebSocketModule> | undefined
      >;
    }
  } catch {
    // Ignore ReferenceError in plain Node test environments.
  }
  return undefined;
};

const resolveGlobalEventEmitter = (): Emitter | undefined => {
  const lynxGlobal = resolveLynxGlobal();
  if (typeof lynxGlobal?.getJSModule === 'function') {
    const emitter = lynxGlobal.getJSModule('GlobalEventEmitter') as
      | Partial<Emitter>
      | undefined;
    if (typeof emitter?.addListener === 'function') {
      return emitter as Emitter;
    }
  }
  return undefined;
};

const ensureListening = (): Promise<void> =>
  Promise.resolve().then(() => {
    if (listeningEmitter) return;
    const emitter = resolveGlobalEventEmitter();
    if (!emitter) return;
    listeningEmitter = emitter;
    emitter.addListener(WEBSOCKET_EVENT, dispatchWebSocketNativeEvent);
  });

const forget = (id: number): void => {
  sockets.delete(id);
  if (sockets.size > 0 || !listeningEmitter) return;
  const emitter = listeningEmitter;
  listeningEmitter = undefined;
  try {
    emitter.removeListener?.(WEBSOCKET_EVENT, dispatchWebSocketNativeEvent);
  } catch {
    // Ignore teardown races if the emitter is already gone.
  }
};

const findBridge = (): WebSocketBridge | undefined => {
  const lynxGlobal = resolveLynxGlobal();
  if (typeof lynxGlobal?.module === 'function') {
    try {
      const mts = (lynxGlobal.module as (name: string) => unknown)(
        WEBSOCKET_MODULE,
      ) as Partial<MainThreadModule> | undefined;
      if (
        typeof mts?.invoke === 'function' &&
        typeof mts.invoke('bufferedAmount', 0) === 'number'
      ) {
        const mod = mts as MainThreadModule;
        return {
          connect: (id, url, protocols) => {
            mod.invoke('connect', id, url, protocols);
          },
          sendText: (id, text) => {
            mod.invoke('sendText', id, text);
          },
          sendBinary: (id, base64) => {
            mod.invoke('sendBinary', id, base64);
          },
          close: (id, code, reason) => {
            mod.invoke('close', id, code, reason);
          },
          bufferedAmount: (id) => {
            const value = Number(mod.invoke('bufferedAmount', id));
            return Number.isFinite(value) ? value : 0;
          },
        };
      }
    } catch {
      // Fall through to Background Thread NativeModules check.
    }
  }

  const nativeModules = resolveNativeModulesTable();
  const bg = nativeModules?.[WEBSOCKET_MODULE];
  if (
    bg &&
    typeof bg.connect === 'function' &&
    typeof bg.sendText === 'function' &&
    typeof bg.sendBinary === 'function' &&
    typeof bg.close === 'function'
  ) {
    const mod = bg as BackgroundWebSocketModule;
    return {
      connect: (id, url, protocols) => {
        mod.connect(id, url, protocols);
      },
      sendText: (id, text) => {
        mod.sendText(id, text);
      },
      sendBinary: (id, base64) => {
        mod.sendBinary(id, base64);
      },
      close: (id, code, reason) => {
        mod.close(id, code, reason);
      },
      bufferedAmount: (id) => {
        if (typeof mod.bufferedAmount !== 'function') return null;
        const raw = mod.bufferedAmount(id);
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
      },
    };
  }

  return undefined;
};

/** Resets global WebSocket registry state between unit tests. */
export const resetWebSocketsForTesting = (): void => {
  sockets.clear();
  nextSocketId = 1;
  listeningEmitter = undefined;
  endTask();
};

type ParsedWebSocketUrl = {
  protocol: 'ws:' | 'wss:';
  host: string;
  href: string;
};

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const parseUrl = (rawUrl: string | URL): ParsedWebSocketUrl => {
  const fail = (why: string): never => {
    throw createDOMException(
      `Failed to construct 'WebSocket': ${why}`,
      'SyntaxError',
    );
  };
  const original =
    typeof rawUrl === 'string'
      ? rawUrl
      : typeof (rawUrl as { href?: unknown })?.href === 'string'
        ? (rawUrl as { href: string }).href
        : String(rawUrl);
  const cleaned = original
    .replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '')
    .replace(/[\t\n\r]/g, '');

  const schemeMatch = /^([A-Za-z][A-Za-z0-9+.-]*):(.*)$/.exec(cleaned);
  if (!schemeMatch) {
    return fail(
      `The URL '${original}' is invalid. Lynx has no page URL to resolve a relative URL against, so an absolute URL is required.`,
    );
  }

  let scheme = schemeMatch[1]!.toLowerCase();
  const afterColon = schemeMatch[2]!;
  if (scheme === 'http') scheme = 'ws';
  else if (scheme === 'https') scheme = 'wss';
  if (scheme !== 'ws' && scheme !== 'wss') {
    fail(
      `The URL's scheme must be either 'http', 'https', 'ws', or 'wss'. '${scheme}' is not allowed.`,
    );
  }

  const hashIndex = afterColon.indexOf('#');
  if (hashIndex !== -1) {
    const hash = afterColon.slice(hashIndex);
    fail(
      `The URL contains a fragment identifier ('${hash}'). Fragment identifiers are not allowed in WebSocket URLs.`,
    );
  }

  // Normalize special-scheme leading slashes (WHATWG treats ws:/host and ws://host after // validation; require at least //).
  const normalizedSlashes = afterColon.replace(/^[\\/]+/, '//');
  if (!afterColon.startsWith('//') && !afterColon.startsWith('\\\\')) {
    fail(`The URL '${original}' is invalid.`);
  }
  const remainder = normalizedSlashes.slice(2);
  let boundary = -1;
  for (let i = 0; i < remainder.length; i++) {
    const ch = remainder[i];
    if (ch === '/' || ch === '?' || ch === '\\') {
      boundary = i;
      break;
    }
  }

  const authority = boundary === -1 ? remainder : remainder.slice(0, boundary);
  let pathAndQuery =
    boundary === -1 ? '/' : remainder.slice(boundary).replace(/\\/g, '/');
  if (pathAndQuery.startsWith('?')) {
    pathAndQuery = `/${pathAndQuery}`;
  } else if (!pathAndQuery.startsWith('/')) {
    pathAndQuery = `/${pathAndQuery}`;
  }

  if (!authority) {
    fail(`The URL '${original}' is invalid.`);
  }

  const atIndex = authority.lastIndexOf('@');
  const userinfo = atIndex >= 0 ? authority.slice(0, atIndex + 1) : '';
  const hostPort = atIndex >= 0 ? authority.slice(atIndex + 1) : authority;
  if (!hostPort || /\s/.test(hostPort)) {
    fail(`The URL '${original}' is invalid.`);
  }

  let hostname = '';
  let portText = '';
  if (hostPort.startsWith('[')) {
    const closeBracket = hostPort.indexOf(']');
    if (closeBracket <= 1) {
      fail(`The URL '${original}' is invalid.`);
    }
    hostname = hostPort.slice(0, closeBracket + 1).toLowerCase();
    const afterBracket = hostPort.slice(closeBracket + 1);
    if (afterBracket !== '') {
      if (!afterBracket.startsWith(':')) {
        fail(`The URL '${original}' is invalid.`);
      }
      portText = afterBracket.slice(1);
    }
  } else {
    const colonIndex = hostPort.indexOf(':');
    if (colonIndex === -1) {
      hostname = hostPort.toLowerCase();
    } else {
      if (hostPort.indexOf(':', colonIndex + 1) !== -1) {
        fail(`The URL '${original}' is invalid.`);
      }
      hostname = hostPort.slice(0, colonIndex).toLowerCase();
      portText = hostPort.slice(colonIndex + 1);
    }
  }

  if (!hostname) {
    fail(`The URL '${original}' is invalid.`);
  }

  let normalizedPort = '';
  if (portText !== '') {
    if (!/^\d+$/.test(portText)) {
      fail(`The URL '${original}' has an invalid port '${portText}'.`);
    }
    const portNum = Number(portText);
    if (!Number.isInteger(portNum) || portNum < 0 || portNum > 65535) {
      fail(`The URL '${original}' has an out-of-range port '${portText}'.`);
    }
    const isDefaultPort =
      (scheme === 'ws' && portNum === 80) ||
      (scheme === 'wss' && portNum === 443);
    if (!isDefaultPort) {
      normalizedPort = String(portNum);
    }
  }

  const protocol: 'ws:' | 'wss:' = scheme === 'wss' ? 'wss:' : 'ws:';
  const host = normalizedPort ? `${hostname}:${normalizedPort}` : hostname;
  const href = `${protocol}//${userinfo}${host}${pathAndQuery}`;
  return { protocol, host, href };
};

const parseProtocols = (protocols: string | string[] | undefined): string[] => {
  const list =
    protocols === undefined
      ? []
      : typeof protocols === 'string'
        ? [protocols]
        : [...protocols].map(String);
  const seen = new Set<string>();
  for (const protocol of list) {
    if (!TOKEN.test(protocol)) {
      throw createDOMException(
        `Failed to construct 'WebSocket': The subprotocol '${protocol}' is invalid.`,
        'SyntaxError',
      );
    }
    if (seen.has(protocol)) {
      throw createDOMException(
        `Failed to construct 'WebSocket': The subprotocol '${protocol}' is duplicated.`,
        'SyntaxError',
      );
    }
    seen.add(protocol);
  }
  return list;
};

export class LynxWebSocket {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSING = CLOSING;
  static readonly CLOSED = CLOSED;
  readonly CONNECTING = CONNECTING;
  readonly OPEN = OPEN;
  readonly CLOSING = CLOSING;
  readonly CLOSED = CLOSED;

  readonly url: string;
  onopen: ((event: SocketEvent) => unknown) | null = null;
  onmessage: ((event: SocketMessageEvent) => unknown) | null = null;
  onerror: ((event: SocketEvent) => unknown) | null = null;
  onclose: ((event: SocketCloseEvent) => unknown) | null = null;

  readonly #target = new SimpleEventTarget(this);
  readonly #bridge: WebSocketBridge;
  readonly #id: number;
  readonly #origin: string;
  readonly #protocols: readonly string[];
  #readyState = CONNECTING;
  #protocol = '';
  #extensions = '';
  #binaryType: 'blob' | 'arraybuffer' = 'blob';
  #connecting = false;
  #unsent = 0;
  #queuedTask = -1;
  #queued = 0;

  constructor(url: string | URL, protocols?: string | string[]) {
    const target = parseUrl(url);
    const list = parseProtocols(protocols);
    const bridge = findBridge();
    if (!bridge) {
      throw createDOMException(
        "Failed to construct 'WebSocket': AngularLynxWebSocket native module is not available in this host.",
        'NotSupportedError',
      );
    }
    this.url = target.href;
    this.#origin = `${target.protocol}//${target.host}`;
    this.#bridge = bridge;
    this.#protocols = list;
    this.#id = nextSocketId++;
    sockets.set(this.#id, (event) => this.#onNative(event));

    ensureListening()
      .then(() => {
        if (this.#readyState !== CONNECTING) return;
        this.#connecting = true;
        this.#bridge.connect(this.#id, this.url, list);
      })
      .catch(() => this.#fail());
  }

  get readyState(): number {
    return this.#readyState;
  }

  get protocol(): string {
    return this.#protocol;
  }

  get extensions(): string {
    return this.#extensions;
  }

  get binaryType(): 'blob' | 'arraybuffer' {
    return this.#binaryType;
  }

  set binaryType(value: 'blob' | 'arraybuffer') {
    if (value === 'blob' || value === 'arraybuffer') this.#binaryType = value;
  }

  get bufferedAmount(): number {
    if (this.#readyState === CLOSED || !this.#connecting) return this.#unsent;
    return this.#queuedThisTask() + this.#unsent;
  }

  #queuedThisTask(): number {
    const now = thisTask();
    if (this.#queuedTask !== now) {
      this.#queuedTask = now;
      const nativeQueued = this.#bridge.bufferedAmount(this.#id);
      this.#queued = nativeQueued ?? 0;
    }
    return this.#queued;
  }

  addEventListener(
    type: string,
    listener: WebSocketEventListener | null,
    options?: AddEventListenerOptions,
  ): void {
    this.#target.addEventListener(type, listener, options);
  }

  removeEventListener(
    type: string,
    listener: WebSocketEventListener | null,
  ): void {
    this.#target.removeEventListener(type, listener);
  }

  dispatchEvent(event: { type: string }): boolean {
    const targetEvent = event as SocketEvent;
    targetEvent.target = this;
    targetEvent.currentTarget = this;
    targetEvent.eventPhase = AT_TARGET;
    try {
      const handler = (this as unknown as Record<string, unknown>)[
        `on${event.type}`
      ];
      if (typeof handler === 'function') {
        try {
          (handler as (ev: SocketEvent) => unknown).call(this, targetEvent);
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

  send(data: string | ArrayBufferLike | ArrayBufferView | LynxBlob): void {
    if (this.#readyState === CONNECTING) {
      throw createDOMException(
        "Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.",
        'InvalidStateError',
      );
    }
    const bytes = bytesOf(data);
    const text = bytes ? '' : String(data);
    const size = bytes ? bytes.byteLength : utf8Length(text);
    if (this.#readyState !== OPEN) {
      this.#unsent += size;
      return;
    }
    this.#queuedThisTask();
    this.#queued += size;
    if (bytes) {
      this.#bridge.sendBinary(this.#id, bytesToBase64(bytes));
    } else {
      this.#bridge.sendText(this.#id, text);
    }
  }

  close(code?: number, reason?: string): void {
    if (
      code !== undefined &&
      code !== 1000 &&
      !(code >= 3000 && code <= 4999)
    ) {
      throw createDOMException(
        `Failed to execute 'close' on 'WebSocket': The close code must be either 1000, or between 3000 and 4999. ${code} is neither.`,
        'InvalidAccessError',
      );
    }
    const why = reason === undefined ? '' : String(reason);
    if (utf8Length(why) > MAX_REASON_BYTES) {
      throw createDOMException(
        "Failed to execute 'close' on 'WebSocket': The close reason must not be greater than 123 UTF-8 bytes.",
        'SyntaxError',
      );
    }
    if (this.#readyState === CLOSING || this.#readyState === CLOSED) return;
    const connecting = this.#readyState === CONNECTING;
    this.#readyState = CLOSING;
    if (connecting && !this.#connecting) {
      setTimeout(() => this.#fail(), 0);
      return;
    }
    this.#bridge.close(this.#id, Math.trunc(code ?? 1000), why);
  }

  #onNative(event: WebSocketNativeEvent): void {
    switch (event.type) {
      case 'open': {
        if (this.#readyState !== CONNECTING) return;
        const protocol = String(event.protocol ?? '');
        if (!this.#negotiated(protocol)) {
          this.#readyState = CLOSING;
          this.#bridge.close(this.#id, PROTOCOL_ERROR, '');
          this.#fail();
          return;
        }
        this.#readyState = OPEN;
        this.#protocol = protocol;
        this.#extensions = String(event.extensions ?? '');
        this.dispatchEvent(new SocketEvent('open'));
        return;
      }
      case 'message':
        if (this.#readyState !== OPEN) return;
        this.dispatchEvent(
          new SocketMessageEvent(this.#messageData(event), this.#origin),
        );
        return;
      case 'error':
        this.dispatchEvent(new SocketEvent('error'));
        return;
      case 'close':
        this.#closed(
          Boolean(event.wasClean),
          Number(event.code ?? ABNORMAL_CLOSURE),
          String(event.reason ?? ''),
        );
        return;
      default:
        return;
    }
  }

  #negotiated(protocol: string): boolean {
    return protocol === ''
      ? this.#protocols.length === 0
      : this.#protocols.includes(protocol);
  }

  #messageData(event: WebSocketNativeEvent): string | ArrayBuffer | LynxBlob {
    const data = String(event.data ?? '');
    if (!event.binary) return data;
    const bytes = base64ToBytes(data);
    return this.#binaryType === 'arraybuffer'
      ? bytes.buffer
      : new LynxBlob([bytes]);
  }

  #fail(): void {
    if (this.#readyState === CLOSED) return;
    this.dispatchEvent(new SocketEvent('error'));
    this.#closed(false, ABNORMAL_CLOSURE, '');
  }

  #closed(wasClean: boolean, code: number, reason: string): void {
    this.#readyState = CLOSED;
    forget(this.#id);
    this.dispatchEvent(new SocketCloseEvent(wasClean, code, reason));
  }
}

/**
 * Installs `WebSocket` (and `Blob` / `DOMException` if absent) on `target`
 * (defaults to `globalThis`).
 */
export const installWebSocket = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): boolean => {
  if (typeof target['DOMException'] !== 'function') {
    target['DOMException'] = LynxDOMException;
  }
  if (typeof target['Blob'] !== 'function') {
    target['Blob'] = LynxBlob;
  }
  if (!options.force && typeof target['WebSocket'] === 'function') {
    return false;
  }
  target['WebSocket'] = LynxWebSocket;
  return true;
};
