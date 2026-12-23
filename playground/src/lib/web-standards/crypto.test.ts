import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  CRYPTO_MODULE,
  fromWords,
  getRandomValues,
  installCrypto,
  installWebStandards,
  lynxAtob,
  lynxBtoa,
  MAX_RANDOM_BYTES,
  POOL_SIZE,
  randomUUID,
  resetCryptoForTesting,
  seededPoolBytesRemaining,
  seedRandomPool,
  structuredClonePolyfill,
  toWords,
} from './index.js';

const globalAny = globalThis as unknown as Record<string, unknown>;

const deterministicBytes = (length: number, offset = 1): Uint8Array => {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    bytes[i] = (i * 37 + offset) & 0xff;
  }
  return bytes;
};

describe('web-standards crypto, codecs, and structuredClone', () => {
  afterEach(() => {
    delete globalAny['lynx'];
    delete globalAny['NativeModules'];
    resetCryptoForTesting();
    vi.restoreAllMocks();
  });

  it('round-trips bytes through toWords and fromWords including unaligned views', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 16, 17, 63, 64]) {
      const input = deterministicBytes(length, length + 7);
      const words = toWords(input);
      expect(words.at(-1)).toBe(length);
      expect(words.length).toBe(Math.ceil(length / 4) + 1);
      expect(Array.from(fromWords(words))).toEqual(Array.from(input));
    }

    // Unaligned subarray slice
    const backing = deterministicBytes(12, 3);
    const slice = backing.subarray(1, 10);
    expect(Array.from(fromWords(toWords(slice)))).toEqual(Array.from(slice));

    // iOS-style array-like exposing .map()
    const words = toWords(new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x42]));
    const arrayLike = { map: (fn: (x: unknown) => number) => words.map(fn) };
    expect(Array.from(fromWords(arrayLike))).toEqual([
      0xde, 0xad, 0xbe, 0xef, 0x42,
    ]);
  });

  it('encodes and decodes base64 and strict atob/btoa', () => {
    const sample = deterministicBytes(19, 11);
    const b64 = bytesToBase64(sample);
    expect(Array.from(base64ToBytes(b64))).toEqual(Array.from(sample));
    expect(lynxBtoa('hello world')).toBe('aGVsbG8gd29ybGQ=');
    expect(lynxAtob('aGVsbG8gd29ybGQ=')).toBe('hello world');
    expect(() => lynxBtoa('中文')).toThrow(/Latin1/);
    expect(() => lynxAtob('!!!')).toThrow(/not correctly encoded/);
  });

  it('deep-clones graphs, typed arrays, Map/Set, and rejects non-cloneables', () => {
    const shared = new Uint8Array([1, 2, 3, 4]);
    const cyclic: Record<string, unknown> = {
      date: new Date('2026-01-02T03:04:05.000Z'),
      regex: /lynx-\d+/gi,
      map: new Map([['k', { nested: 42 }]]),
      set: new Set(['a', 'b']),
      viewA: new Uint8Array(shared.buffer, 0, 2),
      viewB: new Uint8Array(shared.buffer, 2, 2),
      err: new TypeError('boom'),
    };
    cyclic['self'] = cyclic;

    const copy = structuredClonePolyfill(cyclic);
    expect(copy).not.toBe(cyclic);
    expect(copy['self']).toBe(copy);
    expect((copy['date'] as Date).toISOString()).toBe(
      '2026-01-02T03:04:05.000Z',
    );
    expect((copy['regex'] as RegExp).source).toBe('lynx-\\d+');
    expect((copy['regex'] as RegExp).flags).toBe('gi');
    expect((copy['map'] as Map<string, { nested: number }>).get('k')).toEqual({
      nested: 42,
    });
    expect(Array.from(copy['set'] as Set<string>)).toEqual(['a', 'b']);
    expect((copy['viewA'] as Uint8Array).buffer).toBe(
      (copy['viewB'] as Uint8Array).buffer,
    );
    expect((copy['viewA'] as Uint8Array).buffer).not.toBe(shared.buffer);
    expect((copy['err'] as Error).name).toBe('TypeError');
    expect((copy['err'] as Error).message).toBe('boom');

    expect(() => structuredClonePolyfill(() => {})).toThrow(/could not be cloned/);
    expect(() => structuredClonePolyfill(Symbol('x'))).toThrow(
      /could not be cloned/,
    );
    expect(() => structuredClonePolyfill(new WeakMap())).toThrow(
      /could not be cloned/,
    );
  });

  it('uses Main Thread AngularLynxCrypto with a 256-byte pool and bypasses pool for large requests', () => {
    let callCount = 0;
    const requestedSizes: number[] = [];
    globalAny['lynx'] = {
      module: (name: string) => {
        if (name !== CRYPTO_MODULE) return undefined;
        return {
          invoke: (method: string, byteLength: number) => {
            expect(method).toBe('getRandomValues');
            callCount++;
            requestedSizes.push(byteLength);
            return toWords(deterministicBytes(byteLength, callCount * 13));
          },
        };
      },
    };

    // Multiple small requests draw from a single 256-byte refill.
    const a = getRandomValues(new Uint8Array(16));
    const b = getRandomValues(new Uint8Array(16));
    expect(callCount).toBe(1);
    expect(requestedSizes).toEqual([POOL_SIZE]);
    expect(Array.from(a)).not.toEqual(Array.from(b));

    // Request larger than POOL_SIZE / 2 calls native directly.
    const big = getRandomValues(new Uint8Array(200));
    expect(callCount).toBe(2);
    expect(requestedSizes).toEqual([POOL_SIZE, 200]);
    expect(big.byteLength).toBe(200);

    // Zero-length array does not touch native source.
    const empty = getRandomValues(new Uint8Array(0));
    expect(empty.byteLength).toBe(0);
    expect(callCount).toBe(2);
  });

  it('enforces Web Crypto type and quota checks on getRandomValues', () => {
    globalAny['lynx'] = {
      module: () => ({
        invoke: (_m: string, n: number) => toWords(deterministicBytes(n, 5)),
      }),
    };

    expect(() => (getRandomValues as () => unknown)()).toThrow(TypeError);
    expect(() => getRandomValues(null)).toThrow(TypeError);
    expect(() => getRandomValues(new Float32Array(4))).toThrow(
      /not an integer array type/,
    );
    expect(() => getRandomValues(new DataView(new ArrayBuffer(8)))).toThrow(
      /not an integer array type/,
    );
    expect(() =>
      getRandomValues(new Uint8Array(MAX_RANDOM_BYTES + 1)),
    ).toThrow(/exceeds the number of bytes/);

    // Integer views all succeed.
    const i16 = getRandomValues(new Int16Array(4));
    const u32 = getRandomValues(new Uint32Array(2));
    expect(i16.length).toBe(4);
    expect(u32.length).toBe(2);
  });

  it('supports Background Thread synchronous NativeModules.AngularLynxCrypto', () => {
    const spy = vi.fn((byteLength: number) =>
      toWords(deterministicBytes(byteLength, 29)),
    );
    globalAny['NativeModules'] = {
      [CRYPTO_MODULE]: {
        getRandomValues: spy,
      },
    };

    const buf = getRandomValues(new Uint8Array(16));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(POOL_SIZE);
    expect(buf.some((value) => value !== 0)).toBe(true);
  });

  it('serves Background Thread synchronously from seedRandomPool and never falls back to Math.random', () => {
    const mathRandomSpy = vi.spyOn(Math, 'random');
    // Simulate Background Thread where NativeModules method returns undefined (async bridge).
    globalAny['NativeModules'] = {
      [CRYPTO_MODULE]: {
        getRandomValues: () => undefined,
      },
    };

    // Without seeded bytes, getRandomValues throws OperationError instead of calling Math.random().
    expect(() => getRandomValues(new Uint8Array(16))).toThrow(
      /returned no bytes/,
    );
    expect(mathRandomSpy).not.toHaveBeenCalled();

    // Seed 32 bytes from Main Thread word payload -> enough for two UUIDs (16 bytes each).
    seedRandomPool(toWords(deterministicBytes(32, 91)));
    expect(seededPoolBytesRemaining()).toBe(32);

    const uuid1 = randomUUID();
    const uuid2 = randomUUID();
    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(uuid1).toMatch(uuidV4Regex);
    expect(uuid2).toMatch(uuidV4Regex);
    expect(uuid1).not.toBe(uuid2);
    expect(seededPoolBytesRemaining()).toBe(0);

    // Exhausted pool throws rather than silently using Math.random().
    expect(() => randomUUID()).toThrow(/returned no bytes/);
    expect(mathRandomSpy).not.toHaveBeenCalled();

    // Malformed seed payload is rejected.
    expect(() => seedRandomPool([1, 2, 999])).toThrow(/Invalid random word/);
  });

  it('installs crypto and full web standards cleanly onto a target object', () => {
    const target: Record<string, unknown> = {};
    expect(installCrypto(target)).toBe(true);
    expect(
      typeof (target['crypto'] as Record<string, unknown>)['getRandomValues'],
    ).toBe('function');
    expect(
      typeof (target['crypto'] as Record<string, unknown>)['randomUUID'],
    ).toBe('function');

    const freshTarget: Record<string, unknown> = {};
    installWebStandards(freshTarget);
    expect(typeof freshTarget['DOMException']).toBe('function');
    expect(typeof freshTarget['Blob']).toBe('function');
    expect(typeof freshTarget['atob']).toBe('function');
    expect(typeof freshTarget['btoa']).toBe('function');
    expect(typeof freshTarget['structuredClone']).toBe('function');
    expect(typeof freshTarget['WebSocket']).toBe('function');
    expect(typeof freshTarget['crypto']).toBe('object');
  });
});
