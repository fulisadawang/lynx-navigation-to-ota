import { base64ToBytes, bytesToBase64 } from './base64.js';
import { createDOMException } from './dom-exception.js';
import {
  isDisturbed,
  LynxReadableStream,
  type ReadableStreamDefaultController,
} from './readable-stream.js';
import { LynxTextDecoder } from './text-codec.js';

/**
 * Chunk-by-chunk HTTP streaming client (`streamFetch`) backed by the native
 * `AngularLynxHttpStream` module (`start` / `cancel`) and the
 * `"angularLynxHttpStream"` global event channel.
 *
 * Works on both Background Thread (`NativeModules.AngularLynxHttpStream` +
 * `lynx.getJSModule('GlobalEventEmitter')`) and Main Thread
 * (`lynx.module('AngularLynxHttpStream')`).
 */

export const HTTP_STREAM_MODULE = 'AngularLynxHttpStream';
export const HTTP_STREAM_EVENT = 'angularLynxHttpStream';

const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const normalizeHeaderName = (name: unknown): string => {
  const normalized = String(name);
  if (!HEADER_NAME.test(normalized)) {
    throw new TypeError(`Invalid header name: ${JSON.stringify(name)}`);
  }
  return normalized.toLowerCase();
};

const normalizeHeaderValue = (value: unknown): string => {
  const normalized = String(value).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, '');
  if (/[\r\n]/.test(normalized) || normalized.includes('\0')) {
    throw new TypeError(`Invalid header value: ${JSON.stringify(value)}`);
  }
  return normalized;
};

export type StreamHeadersInit =
  | StreamHeaders
  | Iterable<readonly [string, string]>
  | Record<string, string | readonly string[]>
  | { forEach(callback: (value: string, key: string) => void): void };

/**
 * Fetch-compatible case-insensitive HTTP headers container safe for PrimJS.
 */
export class StreamHeaders {
  #list: [name: string, value: string][] = [];

  constructor(init?: StreamHeadersInit | null) {
    if (init == null) return;
    if (init instanceof StreamHeaders) {
      this.#list = init.#list.map(([name, value]) => [name, value]);
      return;
    }
    if (typeof (init as Iterable<unknown>)[Symbol.iterator] === 'function') {
      for (const pair of init as Iterable<readonly string[]>) {
        if (!pair || pair.length !== 2) {
          throw new TypeError(
            "Failed to construct 'StreamHeaders': each header must be a [name, value] pair",
          );
        }
        this.append(pair[0] as string, pair[1] as string);
      }
      return;
    }
    if (
      typeof (init as { forEach?: unknown }).forEach === 'function' &&
      !Array.isArray(init)
    ) {
      (init as { forEach(cb: (value: string, key: string) => void): void }).forEach(
        (value, key) => {
          this.append(key, value);
        },
      );
      return;
    }
    for (const key of Object.keys(init)) {
      const raw = (init as Record<string, string | readonly string[]>)[key];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          this.append(key, String(item));
        }
      } else if (raw !== undefined) {
        this.append(key, String(raw));
      }
    }
  }

  append(name: string, value: string): void {
    this.#list.push([normalizeHeaderName(name), normalizeHeaderValue(value)]);
  }

  delete(name: string): void {
    const key = normalizeHeaderName(name);
    this.#list = this.#list.filter(([listed]) => listed !== key);
  }

  get(name: string): string | null {
    const key = normalizeHeaderName(name);
    const values = this.#list
      .filter(([listed]) => listed === key)
      .map(([, value]) => value);
    return values.length > 0 ? values.join(', ') : null;
  }

  getSetCookie(): string[] {
    return this.#list
      .filter(([name]) => name === 'set-cookie')
      .map(([, value]) => value);
  }

  has(name: string): boolean {
    const key = normalizeHeaderName(name);
    return this.#list.some(([listed]) => listed === key);
  }

  set(name: string, value: string): void {
    const key = normalizeHeaderName(name);
    const index = this.#list.findIndex(([listed]) => listed === key);
    if (index === -1) {
      this.append(key, value);
      return;
    }
    this.#list[index] = [key, normalizeHeaderValue(value)];
    this.#list = this.#list.filter(
      ([listed], i) => listed !== key || i === index,
    );
  }

  forEach(
    callback: (value: string, name: string, parent: StreamHeaders) => void,
    thisArg?: unknown,
  ): void {
    for (const [name, value] of this.entries()) {
      callback.call(thisArg, value, name, this);
    }
  }

  *entries(): IterableIterator<[string, string]> {
    const names = [...new Set(this.#list.map(([name]) => name))].sort();
    for (const name of names) {
      if (name === 'set-cookie') {
        for (const value of this.getSetCookie()) yield [name, value];
      } else {
        yield [name, this.get(name) as string];
      }
    }
  }

  *keys(): IterableIterator<string> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): IterableIterator<string> {
    for (const [, value] of this.entries()) yield value;
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.entries();
  }

  toRecord(): Record<string, string> {
    const record: Record<string, string> = {};
    const names = [...new Set(this.#list.map(([name]) => name))];
    for (const name of names) {
      const value = this.get(name);
      if (value !== null) {
        record[name] = value;
      }
    }
    return record;
  }
}

export type ParsedHttpUrl = {
  readonly protocol: 'http:' | 'https:';
  readonly host: string;
  readonly origin: string;
  readonly href: string;
};

/**
 * Pure-JS HTTP/HTTPS URL parser safe for PrimJS (where `globalThis.URL` may
 * be absent or a stub lacking `.protocol` / `.host` / `.origin`).
 */
export const parseHttpUrl = (
  rawUrl: string | URL,
  context = 'streamFetch',
): ParsedHttpUrl => {
  const fail = (why: string): never => {
    throw createDOMException(
      `Failed to execute '${context}': ${why}`,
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
      `The URL '${original}' is invalid. Lynx requires an absolute http:// or https:// URL.`,
    );
  }

  const scheme = schemeMatch[1]!.toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') {
    fail(
      `The URL's scheme must be 'http' or 'https'. '${scheme}' is not allowed.`,
    );
  }

  const afterColon = schemeMatch[2]!;
  if (!afterColon.startsWith('//')) {
    fail(`The URL '${original}' is invalid.`);
  }

  const withoutSlashes = afterColon.slice(2);
  const hashIndex = withoutSlashes.indexOf('#');
  const beforeHash =
    hashIndex === -1 ? withoutSlashes : withoutSlashes.slice(0, hashIndex);

  let boundary = -1;
  for (let i = 0; i < beforeHash.length; i++) {
    const ch = beforeHash[i];
    if (ch === '/' || ch === '?' || ch === '\\') {
      boundary = i;
      break;
    }
  }

  const authority = boundary === -1 ? beforeHash : beforeHash.slice(0, boundary);
  let pathAndQuery =
    boundary === -1 ? '/' : beforeHash.slice(boundary).replace(/\\/g, '/');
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
      (scheme === 'http' && portNum === 80) ||
      (scheme === 'https' && portNum === 443);
    if (!isDefaultPort) {
      normalizedPort = String(portNum);
    }
  }

  const protocol: 'http:' | 'https:' = scheme === 'https' ? 'https:' : 'http:';
  const host = normalizedPort ? `${hostname}:${normalizedPort}` : hostname;
  const origin = `${protocol}//${host}`;
  const href = `${origin.slice(0, protocol.length + 2)}${userinfo}${host}${pathAndQuery}`;
  return { protocol, host, origin, href };
};

export type AbortSignalLike = {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener?(
    type: 'abort',
    listener: () => void,
    options?: { once?: boolean },
  ): void;
  removeEventListener?(type: 'abort', listener: () => void): void;
};

export type StreamFetchBody = string | ArrayBuffer | ArrayBufferView | null;

export type StreamFetchInit = {
  method?: string;
  headers?: StreamHeadersInit;
  body?: StreamFetchBody;
  signal?: AbortSignalLike | null;
};

export type StreamedResponse = {
  readonly status: number;
  readonly statusText: string;
  readonly ok: boolean;
  readonly url: string;
  readonly redirected: boolean;
  readonly headers: StreamHeaders;
  readonly body: LynxReadableStream<Uint8Array>;
  readonly bodyUsed: boolean;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
  json<T = unknown>(): Promise<T>;
};

export type HttpStreamNativeEvent = {
  readonly id?: number;
  readonly type?: string;
  readonly status?: number;
  readonly statusText?: string;
  readonly url?: string;
  readonly redirected?: boolean;
  readonly headers?: Record<string, string | readonly string[]>;
  readonly base64?: string;
  readonly message?: string;
};

type MainThreadModule = { invoke(method: string, ...args: unknown[]): unknown };
type BackgroundHttpStreamModule = {
  start(
    id: number,
    url: string,
    method: string,
    headers: Record<string, string>,
    bodyText: string | null,
    bodyBase64: string | null,
  ): unknown;
  cancel(id: number): unknown;
};

type HttpStreamBridge = {
  start(
    id: number,
    url: string,
    method: string,
    headers: Record<string, string>,
    bodyText: string | null,
    bodyBase64: string | null,
  ): void;
  cancel(id: number): void;
};

type Emitter = {
  addListener(
    name: string,
    listener: (event: HttpStreamNativeEvent) => void,
  ): unknown;
  removeListener?(
    name: string,
    listener: (event: HttpStreamNativeEvent) => void,
  ): unknown;
};

const activeStreams = new Map<number, (event: HttpStreamNativeEvent) => void>();
let nextStreamId = 1;
let listeningEmitter: Emitter | undefined;

/**
 * Dispatches a native `angularLynxHttpStream` event payload to the matching
 * active `streamFetch` request.
 */
export const dispatchHttpStreamNativeEvent = (
  event: HttpStreamNativeEvent,
): void => {
  if (typeof event?.id === 'number') {
    activeStreams.get(event.id)?.(event);
  }
};

const resolveLynxGlobal = ():
  | {
      module?: unknown;
      getJSModule?: (name: string) => unknown;
    }
  | undefined => {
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
  | Record<string, Partial<BackgroundHttpStreamModule> | undefined>
  | undefined => {
  const fromGlobal = (
    globalThis as unknown as {
      NativeModules?: Record<
        string,
        Partial<BackgroundHttpStreamModule> | undefined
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
        Partial<BackgroundHttpStreamModule> | undefined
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

const ensureListening = (): void => {
  if (listeningEmitter) return;
  const emitter = resolveGlobalEventEmitter();
  if (!emitter) return;
  listeningEmitter = emitter;
  emitter.addListener(HTTP_STREAM_EVENT, dispatchHttpStreamNativeEvent);
};

const forgetStream = (id: number): void => {
  activeStreams.delete(id);
  if (activeStreams.size > 0 || !listeningEmitter) return;
  const emitter = listeningEmitter;
  listeningEmitter = undefined;
  try {
    emitter.removeListener?.(HTTP_STREAM_EVENT, dispatchHttpStreamNativeEvent);
  } catch {
    // Ignore teardown races if the emitter is already gone.
  }
};

const findBridge = (): HttpStreamBridge | undefined => {
  const nativeModules = resolveNativeModulesTable();
  const bg = nativeModules?.[HTTP_STREAM_MODULE];
  if (bg && typeof bg.start === 'function' && typeof bg.cancel === 'function') {
    const mod = bg as BackgroundHttpStreamModule;
    return {
      start: (id, url, method, headers, bodyText, bodyBase64) => {
        mod.start(id, url, method, headers, bodyText, bodyBase64);
      },
      cancel: (id) => {
        mod.cancel(id);
      },
    };
  }

  const lynxGlobal = resolveLynxGlobal();
  if (typeof lynxGlobal?.module === 'function') {
    try {
      const mts = (lynxGlobal.module as (name: string) => unknown)(
        HTTP_STREAM_MODULE,
      ) as Partial<MainThreadModule> | undefined;
      if (typeof mts?.invoke === 'function') {
        const mod = mts as MainThreadModule;
        return {
          start: (id, url, method, headers, bodyText, bodyBase64) => {
            mod.invoke('start', id, url, method, headers, bodyText, bodyBase64);
          },
          cancel: (id) => {
            mod.invoke('cancel', id);
          },
        };
      }
    } catch {
      // Fall through if module lookup fails.
    }
  }

  return undefined;
};

/** Resets global HTTP stream registry state between unit tests. */
export const resetHttpStreamsForTesting = (): void => {
  activeStreams.clear();
  nextStreamId = 1;
  if (listeningEmitter) {
    const emitter = listeningEmitter;
    listeningEmitter = undefined;
    try {
      emitter.removeListener?.(
        HTTP_STREAM_EVENT,
        dispatchHttpStreamNativeEvent,
      );
    } catch {
      // Ignore teardown errors in tests.
    }
  }
};

const abortErrorOf = (signal?: AbortSignalLike | null): Error => {
  if (signal?.reason !== undefined) {
    return signal.reason instanceof Error
      ? signal.reason
      : createDOMException(String(signal.reason), 'AbortError');
  }
  return createDOMException('The operation was aborted.', 'AbortError');
};

const serializeBody = (
  body: StreamFetchBody | undefined,
): { bodyText: string | null; bodyBase64: string | null } => {
  if (body === undefined || body === null) {
    return { bodyText: null, bodyBase64: null };
  }
  if (typeof body === 'string') {
    return { bodyText: body, bodyBase64: null };
  }
  if (body instanceof ArrayBuffer) {
    return { bodyText: null, bodyBase64: bytesToBase64(new Uint8Array(body)) };
  }
  if (ArrayBuffer.isView(body)) {
    const view = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return { bodyText: null, bodyBase64: bytesToBase64(view) };
  }
  return { bodyText: String(body), bodyBase64: null };
};

const readAllChunks = async (
  stream: LynxReadableStream<Uint8Array>,
): Promise<Uint8Array[]> => {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    return chunks;
  } finally {
    reader.releaseLock();
  }
};

/**
 * Performs a streaming HTTP request backed by `AngularLynxHttpStream`.
 *
 * Resolves as soon as response headers (`type: "head"`) arrive, delivering
 * decoded `Uint8Array` chunks through `response.body` (`LynxReadableStream`)
 * as native `"chunk"` events arrive.
 */
export const streamFetch = (
  url: string | URL,
  init: StreamFetchInit = {},
): Promise<StreamedResponse> => {
  let parsed: ParsedHttpUrl;
  try {
    parsed = parseHttpUrl(url, 'streamFetch');
  } catch (error) {
    return Promise.reject(error);
  }

  const signal = init.signal ?? null;
  if (signal?.aborted) {
    return Promise.reject(abortErrorOf(signal));
  }

  const bridge = findBridge();
  if (!bridge) {
    return Promise.reject(
      createDOMException(
        `Failed to execute 'streamFetch': ${HTTP_STREAM_MODULE} native module is not available in this host.`,
        'NotSupportedError',
      ),
    );
  }

  let headersRecord: Record<string, string>;
  try {
    headersRecord = new StreamHeaders(init.headers).toRecord();
  } catch (error) {
    return Promise.reject(error);
  }

  const method = String(init.method ?? 'GET').toUpperCase();
  const { bodyText, bodyBase64 } = serializeBody(init.body);

  return new Promise<StreamedResponse>((resolve, reject) => {
    const id = nextStreamId++;
    let headResolved = false;
    let settled = false;
    let canceled = false;
    let controller!: ReadableStreamDefaultController<Uint8Array>;

    const detachAbort = (): void => {
      if (signal && onAbort) {
        signal.removeEventListener?.('abort', onAbort);
      }
    };

    const cleanup = (): void => {
      settled = true;
      detachAbort();
      forgetStream(id);
    };

    const cancelNative = (): void => {
      if (canceled || settled) return;
      canceled = true;
      cleanup();
      try {
        bridge.cancel(id);
      } catch {
        // Ignore native cancel errors after teardown.
      }
    };

    const body = new LynxReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
      cancel() {
        cancelNative();
      },
    });

    const onAbort = (): void => {
      if (settled) return;
      const error = abortErrorOf(signal);
      cancelNative();
      if (!headResolved) {
        reject(error);
      } else {
        controller.error(error);
      }
    };

    if (signal) {
      signal.addEventListener?.('abort', onAbort, { once: true });
    }

    activeStreams.set(id, (event) => {
      if (settled) return;
      switch (event.type) {
        case 'head': {
          if (headResolved) return;
          headResolved = true;
          const status =
            typeof event.status === 'number' && Number.isFinite(event.status)
              ? event.status
              : 0;
          const statusText = String(event.statusText ?? '');
          const responseUrl =
            typeof event.url === 'string' && event.url ? event.url : parsed.href;
          const redirected = Boolean(event.redirected);
          const headers = new StreamHeaders(event.headers);
          const response: StreamedResponse = {
            status,
            statusText,
            ok: status >= 200 && status < 300,
            url: responseUrl,
            redirected,
            headers,
            body,
            get bodyUsed(): boolean {
              return isDisturbed(body);
            },
            async text(): Promise<string> {
              const reader = body.getReader();
              const decoder = new LynxTextDecoder('utf-8');
              let out = '';
              try {
                for (;;) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  out += decoder.decode(value, { stream: true });
                }
                out += decoder.decode();
                return out;
              } finally {
                reader.releaseLock();
              }
            },
            async arrayBuffer(): Promise<ArrayBuffer> {
              const chunks = await readAllChunks(body);
              let total = 0;
              for (const chunk of chunks) total += chunk.byteLength;
              const combined = new Uint8Array(total);
              let offset = 0;
              for (const chunk of chunks) {
                combined.set(chunk, offset);
                offset += chunk.byteLength;
              }
              return combined.buffer;
            },
            async json<T = unknown>(): Promise<T> {
              return JSON.parse(await this.text()) as T;
            },
          };
          resolve(response);
          return;
        }
        case 'chunk': {
          if (typeof event.base64 === 'string' && event.base64.length > 0) {
            const bytes = base64ToBytes(event.base64);
            if (bytes.byteLength > 0) {
              try {
                controller.enqueue(bytes);
              } catch {
                // Stream already closed/canceled by consumer.
              }
            }
          }
          return;
        }
        case 'end': {
          cleanup();
          if (!headResolved) {
            reject(
              new TypeError(
                'HTTP stream ended before response headers arrived',
              ),
            );
          } else {
            try {
              controller.close();
            } catch {
              // Stream already closed/canceled.
            }
          }
          return;
        }
        case 'error': {
          cleanup();
          const error = new TypeError(
            String(event.message || 'Network request failed'),
          );
          if (!headResolved) {
            reject(error);
          } else {
            controller.error(error);
          }
          return;
        }
        default:
          return;
      }
    });

    try {
      ensureListening();
      bridge.start(id, parsed.href, method, headersRecord, bodyText, bodyBase64);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
};
