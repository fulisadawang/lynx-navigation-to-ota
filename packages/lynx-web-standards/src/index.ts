/**
 * ReactLynx-compatible Web Standards runtime gap-fill:
 * - `crypto.getRandomValues` / `crypto.randomUUID` (+ Main->Background pool seeding)
 * - WHATWG `WebSocket` (Main Thread MTS & Background Thread NativeModules)
 * - `TextEncoder` / `TextDecoder` (UTF-8 with multi-byte streaming buffer)
 * - `ReadableStream`, `streamFetch` (`AngularLynxHttpStream`), and `EventSource` (SSE)
 * - `Blob`, `DOMException`, `atob`/`btoa`, `structuredClone`, and word/base64 codecs
 */

import {
  base64ToBytes,
  bytesToBase64,
  installBase64Globals,
  lynxAtob,
  lynxBtoa,
} from './base64.js';
import {
  isHeldBlob,
  LynxBlob,
  registerHeldBlob,
  utf8Decode,
  utf8Encode,
  type HeldBlob,
  type LynxBlobPart,
} from './blob.js';
import {
  CRYPTO_MODULE,
  getRandomValues,
  installCrypto,
  MAX_RANDOM_BYTES,
  POOL_SIZE,
  randomUUID,
  resetCryptoForTesting,
  seededPoolBytesRemaining,
  seedRandomPool,
  type RandomSource,
} from './crypto.js';
import { createDOMException, LynxDOMException } from './dom-exception.js';
import {
  EventSourceEvent,
  EventSourceMessageEvent,
  installEventSource,
  LynxEventSource,
  type EventSourceAddEventListenerOptions,
  type EventSourceEventListener,
} from './event-source.js';
import {
  installReadableStream,
  isDisturbed,
  LynxReadableStream,
  LynxReadableStreamController,
  LynxReadableStreamDefaultReader,
  ReadableStreamDefaultController,
  ReadableStreamDefaultReader,
  type QueuingStrategy,
  type ReadResult,
  type UnderlyingSource,
} from './readable-stream.js';
import {
  dispatchHttpStreamNativeEvent,
  HTTP_STREAM_EVENT,
  HTTP_STREAM_MODULE,
  parseHttpUrl,
  resetHttpStreamsForTesting,
  streamFetch,
  StreamHeaders,
  type AbortSignalLike,
  type HttpStreamNativeEvent,
  type ParsedHttpUrl,
  type StreamedResponse,
  type StreamFetchBody,
  type StreamFetchInit,
  type StreamHeadersInit,
} from './stream-fetch.js';
import {
  installStructuredClone,
  lynxStructuredClone,
  structuredClonePolyfill,
  type CloneOptions,
} from './structured-clone.js';
import {
  installTextCodec,
  LynxTextDecoder,
  LynxTextEncoder,
  type TextBufferSource,
} from './text-codec.js';
import {
  dispatchWebSocketNativeEvent,
  installWebSocket,
  LynxWebSocket,
  resetWebSocketsForTesting,
  SocketCloseEvent,
  SocketEvent,
  SocketMessageEvent,
  utf8Length,
  WEBSOCKET_EVENT,
  WEBSOCKET_MODULE,
  type AddEventListenerOptions,
  type WebSocketEventListener,
  type WebSocketNativeEvent,
} from './websocket.js';
import { fromWords, numbersFrom, toWords } from './words.js';

export const crypto = {
  getRandomValues,
  randomUUID,
} as const;

export {
  base64ToBytes,
  bytesToBase64,
  createDOMException,
  CRYPTO_MODULE,
  dispatchHttpStreamNativeEvent,
  dispatchWebSocketNativeEvent,
  EventSourceEvent,
  EventSourceMessageEvent,
  fromWords,
  getRandomValues,
  HTTP_STREAM_EVENT,
  HTTP_STREAM_MODULE,
  installBase64Globals,
  installCrypto,
  installEventSource,
  installReadableStream,
  installStructuredClone,
  installTextCodec,
  installWebSocket,
  isDisturbed,
  isHeldBlob,
  lynxAtob,
  LynxBlob,
  lynxBtoa,
  LynxDOMException,
  LynxEventSource,
  LynxReadableStream,
  LynxReadableStreamController,
  LynxReadableStreamDefaultReader,
  lynxStructuredClone,
  LynxTextDecoder,
  LynxTextEncoder,
  LynxWebSocket,
  MAX_RANDOM_BYTES,
  numbersFrom,
  parseHttpUrl,
  POOL_SIZE,
  randomUUID,
  ReadableStreamDefaultController,
  ReadableStreamDefaultReader,
  registerHeldBlob,
  resetCryptoForTesting,
  resetHttpStreamsForTesting,
  resetWebSocketsForTesting,
  seededPoolBytesRemaining,
  seedRandomPool,
  SocketCloseEvent,
  SocketEvent,
  SocketMessageEvent,
  streamFetch,
  StreamHeaders,
  structuredClonePolyfill,
  toWords,
  utf8Decode,
  utf8Encode,
  utf8Length,
  WEBSOCKET_EVENT,
  WEBSOCKET_MODULE,
};

export type {
  AbortSignalLike,
  AddEventListenerOptions,
  CloneOptions,
  EventSourceAddEventListenerOptions,
  EventSourceEventListener,
  HeldBlob,
  HttpStreamNativeEvent,
  LynxBlobPart,
  ParsedHttpUrl,
  QueuingStrategy,
  RandomSource,
  ReadResult,
  StreamedResponse,
  StreamFetchBody,
  StreamFetchInit,
  StreamHeadersInit,
  TextBufferSource,
  UnderlyingSource,
  WebSocketEventListener,
  WebSocketNativeEvent,
};

/**
 * Installs all Web Standards polyfills (`DOMException`, `atob`/`btoa`, `Blob`,
 * `structuredClone`, `TextEncoder`/`TextDecoder`, `ReadableStream`,
 * `EventSource`, `crypto.getRandomValues`, `crypto.randomUUID`, and
 * `WebSocket`) onto `target` (defaults to `globalThis`).
 */
export const installWebStandards = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): void => {
  if (typeof target['DOMException'] !== 'function') {
    target['DOMException'] = LynxDOMException;
  }
  installBase64Globals(target);
  if (typeof target['Blob'] !== 'function') {
    target['Blob'] = LynxBlob;
  }
  if (options.force) {
    target['structuredClone'] = structuredClonePolyfill;
  } else {
    installStructuredClone(target);
  }
  installTextCodec(target, options);
  installReadableStream(target, options);
  installEventSource(target, options);
  installCrypto(target, options);
  installWebSocket(target, options);
};
