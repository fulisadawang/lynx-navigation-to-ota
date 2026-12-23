import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  HTTP_STREAM_EVENT,
  HTTP_STREAM_MODULE,
  installEventSource,
  LynxEventSource,
  LynxTextEncoder,
  resetHttpStreamsForTesting,
  type EventSourceMessageEvent,
  type HttpStreamNativeEvent,
} from './index.js';

const globalAny = globalThis as unknown as Record<string, unknown>;
const encoder = new LynxTextEncoder();

type MockStream = {
  id: number;
  url: string;
  method: string;
  headers: Record<string, string>;
  canceled: boolean;
  sendHead(
    status?: number,
    contentType?: string | null,
    url?: string,
  ): void;
  write(text: string | Uint8Array): void;
  end(): void;
  error(message?: string): void;
};

const setupMockHttpStream = () => {
  const listeners = new Map<string, Set<(ev: HttpStreamNativeEvent) => void>>();
  const streams: MockStream[] = [];

  const emit = (event: HttpStreamNativeEvent) => {
    for (const listener of [...(listeners.get(HTTP_STREAM_EVENT) ?? [])]) {
      listener(event);
    }
  };

  const emitter = {
    addListener: (
      name: string,
      listener: (ev: HttpStreamNativeEvent) => void,
    ) => {
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(listener);
    },
    removeListener: (
      name: string,
      listener: (ev: HttpStreamNativeEvent) => void,
    ) => {
      listeners.get(name)?.delete(listener);
    },
  };

  globalAny['lynx'] = {
    getJSModule: (name: string) =>
      name === 'GlobalEventEmitter' ? emitter : undefined,
  };
  globalAny['NativeModules'] = {
    [HTTP_STREAM_MODULE]: {
      start: (
        id: number,
        url: string,
        method: string,
        headers: Record<string, string>,
      ) => {
        const record: MockStream = {
          id,
          url,
          method,
          headers,
          canceled: false,
          sendHead(
            status = 200,
            contentType: string | null = 'text/event-stream; charset=utf-8',
            responseUrl = url,
          ) {
            const respHeaders: Record<string, string> = {};
            if (contentType !== null) {
              respHeaders['Content-Type'] = contentType;
            }
            emit({
              id,
              type: 'head',
              status,
              statusText: status === 200 ? 'OK' : 'Status',
              url: responseUrl,
              headers: respHeaders,
            });
          },
          write(text: string | Uint8Array) {
            const bytes =
              typeof text === 'string' ? encoder.encode(text) : text;
            emit({ id, type: 'chunk', base64: bytesToBase64(bytes) });
          },
          end() {
            emit({ id, type: 'end' });
          },
          error(message = 'connection dropped') {
            emit({ id, type: 'error', message });
          },
        };
        streams.push(record);
      },
      cancel: (id: number) => {
        const found = streams.find((s) => s.id === id);
        if (found) found.canceled = true;
      },
    },
  };

  return { streams };
};

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};

describe('web-standards LynxEventSource', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete globalAny['lynx'];
    delete globalAny['NativeModules'];
    resetHttpStreamsForTesting();
    vi.restoreAllMocks();
  });

  it('parses chunk-split SSE lines (CRLF/LF/CR), UTF-8 multi-byte splits, comments, default and named events', async () => {
    const { streams } = setupMockHttpStream();
    const es = new LynxEventSource('https://sse.example.com:8443/chat');
    expect(es.readyState).toBe(LynxEventSource.CONNECTING);
    expect(es.url).toBe('https://sse.example.com:8443/chat');

    const events: Array<{
      type: string;
      data?: string;
      lastEventId?: string;
      origin?: string;
    }> = [];
    es.onopen = () => events.push({ type: 'open' });
    es.onmessage = (ev) =>
      events.push({
        type: `onmessage:${ev.type}`,
        data: ev.data,
        lastEventId: ev.lastEventId,
        origin: ev.origin,
      });
    es.addEventListener('token', (ev: EventSourceMessageEvent) =>
      events.push({
        type: `listener:${ev.type}`,
        data: ev.data,
        lastEventId: ev.lastEventId,
        origin: ev.origin,
      }),
    );

    await flushMicrotasks();
    expect(streams).toHaveLength(1);
    expect(streams[0]!.headers).toEqual({
      accept: 'text/event-stream',
      'cache-control': 'no-cache',
    });

    streams[0]!.sendHead(200, 'text/event-stream; charset=utf-8');
    await flushMicrotasks();
    expect(es.readyState).toBe(LynxEventSource.OPEN);

    // Split CRLF and UTF-8 Chinese/emoji across multiple chunks
    streams[0]!.write(': keepalive comment\r\n');
    const tokenBytes = encoder.encode('event: token\nid: t-1\ndata: 你好 🚀\r');
    streams[0]!.write(tokenBytes.subarray(0, 29)); // cuts inside '你'
    streams[0]!.write(tokenBytes.subarray(29));
    streams[0]!.write('\n\r\n');
    streams[0]!.write('da');
    streams[0]!.write('ta: line 1\rdata: line 2\n\n');

    await vi.advanceTimersByTimeAsync(10);

    expect(events).toEqual([
      { type: 'open' },
      {
        type: 'listener:token',
        data: '你好 🚀',
        lastEventId: 't-1',
        origin: 'https://sse.example.com:8443',
      },
      {
        type: 'onmessage:message',
        data: 'line 1\nline 2',
        lastEventId: 't-1',
        origin: 'https://sse.example.com:8443',
      },
    ]);

    es.close();
    expect(es.readyState).toBe(LynxEventSource.CLOSED);
    expect(streams[0]!.canceled).toBe(true);
  });

  it('reconnects after retry ms with Last-Event-ID on stream EOF and stops when close() is called', async () => {
    const { streams } = setupMockHttpStream();
    const es = new LynxEventSource('https://sse.example.com/events');
    const log: string[] = [];
    es.onopen = () => log.push('open');
    es.onerror = () => log.push(`error:${es.readyState}`);
    es.onmessage = (ev) => log.push(`msg:${ev.lastEventId}:${ev.data}`);

    await flushMicrotasks();
    streams[0]!.sendHead(200, 'text/event-stream');
    await flushMicrotasks();

    streams[0]!.write('retry: 500\nid: evt-7\ndata: first\n\n');
    streams[0]!.end();
    await vi.advanceTimersByTimeAsync(10);

    expect(log).toEqual(['open', 'msg:evt-7:first', 'error:0']);
    expect(es.readyState).toBe(LynxEventSource.CONNECTING);
    expect(streams).toHaveLength(1);

    // Before 500ms elapses, no reconnect yet
    await vi.advanceTimersByTimeAsync(400);
    expect(streams).toHaveLength(1);

    // At 500ms, reconnects with Last-Event-ID: evt-7
    await vi.advanceTimersByTimeAsync(150);
    expect(streams).toHaveLength(2);
    expect(streams[1]!.headers).toEqual({
      accept: 'text/event-stream',
      'cache-control': 'no-cache',
      'last-event-id': 'evt-7',
    });

    streams[1]!.sendHead(200, 'text/event-stream');
    await flushMicrotasks();
    streams[1]!.write('data: resumed\n\n');
    await vi.advanceTimersByTimeAsync(10);

    expect(log).toEqual([
      'open',
      'msg:evt-7:first',
      'error:0',
      'open',
      'msg:evt-7:resumed',
    ]);

    es.close();
    streams[1]!.end();
    await vi.advanceTimersByTimeAsync(5000);
    expect(streams).toHaveLength(2);
  });

  it('permanently closes without retry on HTTP 204, non-200, or non-event-stream Content-Type', async () => {
    const cases: Array<{ status: number; contentType: string | null }> = [
      { status: 204, contentType: 'text/event-stream' },
      { status: 500, contentType: 'text/event-stream' },
      { status: 200, contentType: 'application/json' },
      { status: 200, contentType: null },
    ];

    for (const testCase of cases) {
      resetHttpStreamsForTesting();
      const { streams } = setupMockHttpStream();
      const es = new LynxEventSource('https://sse.example.com/fail');
      const errors = vi.fn();
      es.onerror = errors;

      await flushMicrotasks();
      streams[0]!.sendHead(testCase.status, testCase.contentType);
      await vi.advanceTimersByTimeAsync(5000);

      expect(es.readyState).toBe(LynxEventSource.CLOSED);
      expect(errors).toHaveBeenCalledTimes(1);
      expect(streams).toHaveLength(1);
    }
  });

  it('rejects relative URLs and installs global EventSource via installEventSource', () => {
    expect(() => new LynxEventSource('/relative-sse')).toThrow(/invalid/i);

    const target: Record<string, unknown> = {};
    installEventSource(target);
    expect(target['EventSource']).toBe(LynxEventSource);
  });
});
