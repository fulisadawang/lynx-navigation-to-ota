import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  dispatchWebSocketNativeEvent,
  installWebSocket,
  LynxBlob,
  LynxWebSocket,
  resetWebSocketsForTesting,
  WEBSOCKET_EVENT,
  WEBSOCKET_MODULE,
  type WebSocketNativeEvent,
} from './index.js';

const globalAny = globalThis as unknown as Record<string, unknown>;

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('web-standards LynxWebSocket', () => {
  afterEach(() => {
    delete globalAny['lynx'];
    delete globalAny['NativeModules'];
    resetWebSocketsForTesting();
    vi.restoreAllMocks();
  });

  it('validates URLs, subprotocols, and missing native module errors', () => {
    expect(() => new LynxWebSocket('wss://echo.example.com/ws')).toThrow(
      /not available/,
    );

    globalAny['NativeModules'] = {
      [WEBSOCKET_MODULE]: {
        connect: vi.fn(),
        sendText: vi.fn(),
        sendBinary: vi.fn(),
        close: vi.fn(),
        bufferedAmount: () => 0,
      },
    };

    expect(() => new LynxWebSocket('/relative')).toThrow(/invalid/i);
    expect(() => new LynxWebSocket('ftp://example.com')).toThrow(/scheme/);
    expect(() => new LynxWebSocket('wss://example.com/ws#hash')).toThrow(
      /fragment/,
    );
    expect(() => new LynxWebSocket('wss://example.com', 'bad proto')).toThrow(
      /invalid/,
    );
    expect(
      () => new LynxWebSocket('wss://example.com', ['chat', 'chat']),
    ).toThrow(/duplicated/);

    const httpUpgraded = new LynxWebSocket('https://example.com/live');
    expect(httpUpgraded.url).toBe('wss://example.com/live');
    httpUpgraded.close();
  });

  it('runs full WHATWG lifecycle over Main Thread MTS module', async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    let nativeQueue = 0;

    globalAny['lynx'] = {
      module: (name: string) => {
        if (name !== WEBSOCKET_MODULE) return undefined;
        return {
          invoke: (method: string, ...args: unknown[]) => {
            calls.push({ method, args });
            if (method === 'bufferedAmount') return nativeQueue;
            return undefined;
          },
        };
      },
    };

    const ws = new LynxWebSocket('wss://ws.example.com/chat', ['json', 'v2']);
    expect(ws.readyState).toBe(LynxWebSocket.CONNECTING);
    expect(() => ws.send('too early')).toThrow(/CONNECTING/);

    await flushMicrotasks();
    const connectCall = calls.find((c) => c.method === 'connect');
    expect(connectCall).toBeDefined();
    const socketId = connectCall!.args[0] as number;
    expect(connectCall!.args[1]).toBe('wss://ws.example.com/chat');
    expect(connectCall!.args[2]).toEqual(['json', 'v2']);

    const opened = vi.fn();
    const onceListener = vi.fn();
    ws.onopen = opened;
    ws.addEventListener('open', onceListener, { once: true });

    dispatchWebSocketNativeEvent({
      type: 'open',
      id: socketId,
      protocol: 'json',
      extensions: 'permessage-deflate',
    });

    expect(ws.readyState).toBe(LynxWebSocket.OPEN);
    expect(ws.protocol).toBe('json');
    expect(ws.extensions).toBe('permessage-deflate');
    expect(opened).toHaveBeenCalledTimes(1);
    expect(onceListener).toHaveBeenCalledTimes(1);

    // Text and binary sends (ArrayBuffer, Uint8Array, LynxBlob)
    ws.send('hello');
    ws.send(new Uint8Array([1, 2, 3]));
    ws.send(new LynxBlob(['AB']).bytesSync().buffer);
    ws.send(new LynxBlob([new Uint8Array([9, 8])]));

    expect(ws.bufferedAmount).toBe(5 + 3 + 2 + 2);
    expect(calls.filter((c) => c.method === 'sendText')[0]?.args).toEqual([
      socketId,
      'hello',
    ]);
    const binaryCalls = calls.filter((c) => c.method === 'sendBinary');
    expect(binaryCalls.map((c) => c.args[1])).toEqual([
      bytesToBase64(new Uint8Array([1, 2, 3])),
      bytesToBase64(new Uint8Array([65, 66])),
      bytesToBase64(new Uint8Array([9, 8])),
    ]);

    // Receive text, Blob binary, and ArrayBuffer binary messages
    const received: unknown[] = [];
    ws.onmessage = (event) => received.push(event.data);

    dispatchWebSocketNativeEvent({
      type: 'message',
      id: socketId,
      data: 'server-text',
    });

    dispatchWebSocketNativeEvent({
      type: 'message',
      id: socketId,
      binary: true,
      data: bytesToBase64(new Uint8Array([10, 20, 30])),
    });

    // Invalid binaryType is ignored per Web IDL enum semantics
    ws.binaryType = 'invalid' as 'blob';
    expect(ws.binaryType).toBe('blob');
    ws.binaryType = 'arraybuffer';
    expect(ws.binaryType).toBe('arraybuffer');

    dispatchWebSocketNativeEvent({
      type: 'message',
      id: socketId,
      binary: true,
      data: bytesToBase64(new Uint8Array([40, 50])),
    });

    expect(received[0]).toBe('server-text');
    expect(received[1]).toBeInstanceOf(LynxBlob);
    expect(Array.from((received[1] as LynxBlob).bytesSync())).toEqual([
      10, 20, 30,
    ]);
    expect(received[2]).toBeInstanceOf(ArrayBuffer);
    expect(Array.from(new Uint8Array(received[2] as ArrayBuffer))).toEqual([
      40, 50,
    ]);

    // Close validation
    expect(() => ws.close(1001)).toThrow(/1000, or between 3000 and 4999/);
    expect(() => ws.close(1000, 'a'.repeat(124))).toThrow(/123 UTF-8 bytes/);

    // Clean close handshake
    const onClose = vi.fn();
    ws.onclose = onClose;
    ws.close(1000, 'done');
    expect(ws.readyState).toBe(LynxWebSocket.CLOSING);
    const closeCall = calls.find((c) => c.method === 'close');
    expect(closeCall?.args).toEqual([socketId, 1000, 'done']);

    dispatchWebSocketNativeEvent({
      type: 'close',
      id: socketId,
      code: 1000,
      reason: 'done',
      wasClean: true,
    });
    expect(ws.readyState).toBe(LynxWebSocket.CLOSED);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose.mock.calls[0]?.[0]).toMatchObject({
      code: 1000,
      reason: 'done',
      wasClean: true,
    });
  });

  it('rejects unnegotiated server subprotocol with 1002 close and error/1006 events', async () => {
    const closeSpy = vi.fn();
    globalAny['NativeModules'] = {
      [WEBSOCKET_MODULE]: {
        connect: vi.fn(),
        sendText: vi.fn(),
        sendBinary: vi.fn(),
        close: closeSpy,
      },
    };

    const ws = new LynxWebSocket('wss://ws.example.com/sub', ['v1']);
    await flushMicrotasks();
    const errors: unknown[] = [];
    const closes: unknown[] = [];
    ws.onerror = (e) => errors.push(e);
    ws.onclose = (e) => closes.push(e);

    dispatchWebSocketNativeEvent({
      type: 'open',
      id: 1,
      protocol: 'unexpected',
      extensions: '',
    });

    expect(closeSpy).toHaveBeenCalledWith(1, 1002, '');
    expect(errors).toHaveLength(1);
    expect(closes).toHaveLength(1);
    expect(closes[0]).toMatchObject({ code: 1006, wasClean: false });
    expect(ws.readyState).toBe(LynxWebSocket.CLOSED);
  });

  it('works on Background Thread with NativeModules and GlobalEventEmitter lifecycle', async () => {
    const listeners = new Map<string, Set<(ev: WebSocketNativeEvent) => void>>();
    const addListener = vi.fn(
      (name: string, fn: (ev: WebSocketNativeEvent) => void) => {
        let set = listeners.get(name);
        if (!set) {
          set = new Set();
          listeners.set(name, set);
        }
        set.add(fn);
      },
    );
    const removeListener = vi.fn(
      (name: string, fn: (ev: WebSocketNativeEvent) => void) => {
        listeners.get(name)?.delete(fn);
      },
    );

    const connectSpy = vi.fn();
    const sendTextSpy = vi.fn();
    const sendBinarySpy = vi.fn();
    const closeSpy = vi.fn();

    globalAny['lynx'] = {
      getJSModule: (name: string) =>
        name === 'GlobalEventEmitter'
          ? { addListener, removeListener }
          : undefined,
    };
    globalAny['NativeModules'] = {
      [WEBSOCKET_MODULE]: {
        connect: connectSpy,
        sendText: sendTextSpy,
        sendBinary: sendBinarySpy,
        close: closeSpy,
      },
    };

    const emitGlobal = (payload: WebSocketNativeEvent) => {
      for (const listener of listeners.get(WEBSOCKET_EVENT) ?? []) {
        listener(payload);
      }
    };

    const ws = new LynxWebSocket('wss://bg.example.com/events');
    await flushMicrotasks();

    expect(addListener).toHaveBeenCalledTimes(1);
    expect(addListener).toHaveBeenCalledWith(
      WEBSOCKET_EVENT,
      expect.any(Function),
    );
    expect(connectSpy).toHaveBeenCalledWith(1, 'wss://bg.example.com/events', []);

    const messages: string[] = [];
    const controller = new AbortController();
    ws.addEventListener(
      'message',
      (ev) => messages.push(String((ev as { data?: unknown }).data)),
      { signal: controller.signal },
    );

    emitGlobal({ type: 'open', id: 1, protocol: '', extensions: '' });
    ws.send('ping');
    expect(sendTextSpy).toHaveBeenCalledWith(1, 'ping');

    emitGlobal({ type: 'message', id: 1, data: 'pong-1' });
    controller.abort();
    emitGlobal({ type: 'message', id: 1, data: 'pong-2' });
    expect(messages).toEqual(['pong-1']);

    emitGlobal({
      type: 'close',
      id: 1,
      code: 1000,
      reason: 'bye',
      wasClean: true,
    });
    expect(ws.readyState).toBe(LynxWebSocket.CLOSED);
    // Listener is released once the last socket closes.
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it('installs WebSocket, Blob, and DOMException on a target object', () => {
    const target: Record<string, unknown> = {};
    expect(installWebSocket(target)).toBe(true);
    expect(target['WebSocket']).toBe(LynxWebSocket);
    expect(target['Blob']).toBe(LynxBlob);
    expect(typeof target['DOMException']).toBe('function');
  });

  it('parses WebSocket URLs in PrimJS environments where globalThis.URL is a stub', () => {
    const savedURL = globalAny['URL'];
    try {
      // Simulate PrimJS where URL exists (e.g. for createObjectURL) without WHATWG instance properties
      globalAny['URL'] = function PrimJSStubURL() {} as unknown;
      globalAny['NativeModules'] = {
        [WEBSOCKET_MODULE]: {
          connect: vi.fn(),
          sendText: vi.fn(),
          sendBinary: vi.fn(),
          close: vi.fn(),
          bufferedAmount: () => 0,
        },
      };

      const ws = new LynxWebSocket('ws://127.0.0.1:18765/ws-echo?token=1');
      expect(ws.url).toBe('ws://127.0.0.1:18765/ws-echo?token=1');
      ws.close();

      const defaultPortStripped = new LynxWebSocket('HTTPS://Example.COM:443');
      expect(defaultPortStripped.url).toBe('wss://example.com/');
      defaultPortStripped.close();

      expect(() => new LynxWebSocket('ftp://invalid-scheme.example')).toThrow(
        /scheme/,
      );
      expect(() => new LynxWebSocket('ws://127.0.0.1:18765/ws#frag')).toThrow(
        /fragment/,
      );
    } finally {
      globalAny['URL'] = savedURL;
    }
  });
});
