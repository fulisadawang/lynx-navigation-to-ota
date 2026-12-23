import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  HTTP_STREAM_EVENT,
  HTTP_STREAM_MODULE,
  LynxTextDecoder,
  LynxTextEncoder,
  resetHttpStreamsForTesting,
  streamFetch,
  StreamHeaders,
  type HttpStreamNativeEvent,
} from './index.js';

const globalAny = globalThis as unknown as Record<string, unknown>;

type StartCall = {
  id: number;
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyText: string | null;
  bodyBase64: string | null;
};

const setupBackgroundMock = () => {
  const listeners = new Map<string, Set<(ev: HttpStreamNativeEvent) => void>>();
  const startCalls: StartCall[] = [];
  const cancelCalls: number[] = [];

  const emitter = {
    addListener: vi.fn(
      (name: string, listener: (ev: HttpStreamNativeEvent) => void) => {
        let set = listeners.get(name);
        if (!set) {
          set = new Set();
          listeners.set(name, set);
        }
        set.add(listener);
      },
    ),
    removeListener: vi.fn(
      (name: string, listener: (ev: HttpStreamNativeEvent) => void) => {
        listeners.get(name)?.delete(listener);
      },
    ),
  };

  globalAny['lynx'] = {
    getJSModule: (name: string) =>
      name === 'GlobalEventEmitter' ? emitter : undefined,
  };
  globalAny['NativeModules'] = {
    [HTTP_STREAM_MODULE]: {
      start: vi.fn(
        (
          id: number,
          url: string,
          method: string,
          headers: Record<string, string>,
          bodyText: string | null,
          bodyBase64: string | null,
        ) => {
          startCalls.push({ id, url, method, headers, bodyText, bodyBase64 });
        },
      ),
      cancel: vi.fn((id: number) => {
        cancelCalls.push(id);
      }),
    },
  };

  const emit = (event: HttpStreamNativeEvent) => {
    for (const listener of [...(listeners.get(HTTP_STREAM_EVENT) ?? [])]) {
      listener(event);
    }
  };

  return { emitter, startCalls, cancelCalls, emit };
};

describe('web-standards streamFetch', () => {
  afterEach(() => {
    delete globalAny['lynx'];
    delete globalAny['NativeModules'];
    resetHttpStreamsForTesting();
    vi.restoreAllMocks();
  });

  it('streams multi-chunk UTF-8 responses incrementally via AngularLynxHttpStream + GlobalEventEmitter', async () => {
    const { startCalls, emit, emitter } = setupBackgroundMock();
    const encoder = new LynxTextEncoder();
    const payloadBytes = encoder.encode('你好 Lynx 🚀 AI流式');

    const responsePromise = streamFetch('https://api.example.com/stream?x=1', {
      method: 'post',
      headers: [
        ['Accept', 'text/plain'],
        ['X-Custom', 'value-1'],
      ],
      body: JSON.stringify({ prompt: 'hi' }),
    });

    expect(startCalls).toHaveLength(1);
    const req = startCalls[0]!;
    expect(req.url).toBe('https://api.example.com/stream?x=1');
    expect(req.method).toBe('POST');
    expect(req.headers).toEqual({
      accept: 'text/plain',
      'x-custom': 'value-1',
    });
    expect(req.bodyText).toBe('{"prompt":"hi"}');
    expect(req.bodyBase64).toBeNull();

    // Emit head immediately — streamFetch should resolve before body ends
    emit({
      id: req.id,
      type: 'head',
      status: 200,
      statusText: 'OK',
      url: 'https://api.example.com/stream?x=1',
      redirected: false,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });

    const response = await responsePromise;
    expect(response.status).toBe(200);
    expect(response.ok).toBe(true);
    expect(response.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8',
    );
    expect(response.bodyUsed).toBe(false);

    // Split bytes across multi-byte Chinese & emoji characters
    const split1 = payloadBytes.subarray(0, 2);
    const split2 = payloadBytes.subarray(2, 13);
    const split3 = payloadBytes.subarray(13);

    emit({ id: req.id, type: 'chunk', base64: bytesToBase64(split1) });
    emit({ id: req.id, type: 'chunk', base64: bytesToBase64(split2) });
    emit({ id: req.id, type: 'chunk', base64: bytesToBase64(split3) });
    emit({ id: req.id, type: 'end' });

    const reader = response.body.getReader();
    const decoder = new LynxTextDecoder('utf-8');
    let chunksRead = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunksRead++;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();

    expect(chunksRead).toBe(3);
    expect(text).toBe('你好 Lynx 🚀 AI流式');
    expect(response.bodyUsed).toBe(true);
    expect(emitter.removeListener).toHaveBeenCalledWith(
      HTTP_STREAM_EVENT,
      expect.any(Function),
    );
  });

  it('supports binary bodies, response.json()/text(), and reader.cancel() native cancellation', async () => {
    const { startCalls, cancelCalls, emit } = setupBackgroundMock();
    const binaryBody = new Uint8Array([1, 2, 3, 4]);

    const p1 = streamFetch('https://api.example.com/json', {
      method: 'PUT',
      headers: new StreamHeaders({ 'Content-Type': 'application/octet-stream' }),
      body: binaryBody,
    });
    const req1 = startCalls[0]!;
    expect(req1.bodyText).toBeNull();
    expect(req1.bodyBase64).toBe(bytesToBase64(binaryBody));

    emit({
      id: req1.id,
      type: 'head',
      status: 201,
      statusText: 'Created',
      headers: { 'content-type': 'application/json' },
    });
    emit({
      id: req1.id,
      type: 'chunk',
      base64: bytesToBase64(new LynxTextEncoder().encode('{"ok":true,"n":42}')),
    });
    emit({ id: req1.id, type: 'end' });

    const res1 = await p1;
    expect(res1.status).toBe(201);
    expect(await res1.json<{ ok: boolean; n: number }>()).toEqual({
      ok: true,
      n: 42,
    });

    // Reader cancel calls native cancel(id)
    const p2 = streamFetch('https://api.example.com/infinite');
    const req2 = startCalls[1]!;
    emit({ id: req2.id, type: 'head', status: 200, statusText: 'OK' });
    const res2 = await p2;
    const reader2 = res2.body.getReader();
    await reader2.cancel('stop');
    expect(cancelCalls).toEqual([req2.id]);
  });

  it('cancels via AbortSignal (before head and mid-stream) and supports Main Thread lynx.module', async () => {
    const { startCalls, cancelCalls, emit } = setupBackgroundMock();

    // Abort before head arrives
    const ac1 = new AbortController();
    const p1 = streamFetch('https://api.example.com/slow', {
      signal: ac1.signal,
    });
    const req1 = startCalls[0]!;
    ac1.abort();
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancelCalls).toEqual([req1.id]);

    // Abort mid-stream after head arrived
    const ac2 = new AbortController();
    const p2 = streamFetch('https://api.example.com/live', {
      signal: ac2.signal,
    });
    const req2 = startCalls[1]!;
    emit({ id: req2.id, type: 'head', status: 200, statusText: 'OK' });
    const res2 = await p2;
    const reader2 = res2.body.getReader();
    const pendingRead = reader2.read();
    ac2.abort();
    await expect(pendingRead).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancelCalls).toEqual([req1.id, req2.id]);

    // Pre-aborted signal rejects immediately without calling native
    const ac3 = new AbortController();
    ac3.abort();
    await expect(
      streamFetch('https://api.example.com/never', { signal: ac3.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(startCalls).toHaveLength(2);

    // Main Thread lynx.module fallback
    delete globalAny['NativeModules'];
    const mtsInvoke = vi.fn();
    globalAny['lynx'] = {
      module: (name: string) =>
        name === HTTP_STREAM_MODULE ? { invoke: mtsInvoke } : undefined,
    };
    const p3 = streamFetch('http://127.0.0.1:8080/mts');
    expect(mtsInvoke).toHaveBeenCalledWith(
      'start',
      expect.any(Number),
      'http://127.0.0.1:8080/mts',
      'GET',
      {},
      null,
      null,
    );
    const mtsId = mtsInvoke.mock.calls[0]![1] as number;
    const { dispatchHttpStreamNativeEvent } = await import('./index.js');
    dispatchHttpStreamNativeEvent({ id: mtsId, type: 'error', message: 'offline' });
    await expect(p3).rejects.toThrow('offline');
  });

  it('rejects relative URLs, non-http schemes, and missing native modules', async () => {
    await expect(streamFetch('/relative')).rejects.toMatchObject({
      name: 'SyntaxError',
    });
    await expect(streamFetch('ws://example.com')).rejects.toMatchObject({
      name: 'SyntaxError',
    });
    await expect(streamFetch('https://example.com')).rejects.toMatchObject({
      name: 'NotSupportedError',
    });
  });
});
