import { createDOMException } from './dom-exception.js';
import { fromWords, numbersFrom } from './words.js';

/**
 * Cryptographically secure `crypto.getRandomValues()` and `crypto.randomUUID()`
 * for both Lynx's Main Thread (`lynx.module('AngularLynxCrypto')`) and
 * Background Thread (`NativeModules.AngularLynxCrypto` or pre-seeded entropy
 * delivered via `seedRandomPool()`).
 *
 * Never falls back to `Math.random()`: when no native CSPRNG or seeded pool
 * bytes are available, throws an `OperationError` `DOMException`.
 */

export const MAX_RANDOM_BYTES = 65536;
export const POOL_SIZE = 256;
export const CRYPTO_MODULE = 'AngularLynxCrypto';

const MAX_SEEDED_BYTES = 262144;

export type RandomSource = (byteLength: number) => Uint8Array<ArrayBuffer>;

type MainThreadModule = { invoke(method: string, ...args: unknown[]): unknown };
type BackgroundCryptoModule = {
  getRandomValues?: (byteLength: number) => unknown;
};

const INTEGER_ARRAYS: ReadonlySet<string> = new Set([
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'BigInt64Array',
  'BigUint64Array',
]);

const typedArrayName = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag,
)?.get as (this: unknown) => string | undefined;

let mtsPool: Uint8Array<ArrayBuffer> = new Uint8Array(0);
let mtsPoolUsed = 0;

let seededPool: Uint8Array<ArrayBuffer> = new Uint8Array(0);
let seededPoolUsed = 0;

const decodeVerifiedWords = (
  raw: unknown,
  expectedByteLength: number,
): Uint8Array<ArrayBuffer> | null => {
  const words = numbersFrom(raw);
  if (
    words.length === 0 ||
    words[words.length - 1] !== expectedByteLength ||
    words.length !== Math.ceil(expectedByteLength / 4) + 1
  ) {
    return null;
  }
  return fromWords(words);
};

const resolveLynxGlobal = (): { module?: unknown } | undefined => {
  const fromGlobal = (globalThis as { lynx?: { module?: unknown } }).lynx;
  if (fromGlobal && typeof fromGlobal === 'object') {
    return fromGlobal;
  }
  try {
    if (typeof lynx !== 'undefined' && lynx) {
      return lynx as unknown as { module?: unknown };
    }
  } catch {
    // Ignore ReferenceError in plain Node test environments.
  }
  return undefined;
};

const resolveNativeModulesTable = ():
  | Record<string, BackgroundCryptoModule | undefined>
  | undefined => {
  const fromGlobal = (
    globalThis as unknown as {
      NativeModules?: Record<string, BackgroundCryptoModule | undefined>;
    }
  ).NativeModules;
  if (fromGlobal && typeof fromGlobal === 'object') {
    return fromGlobal;
  }
  try {
    if (typeof NativeModules !== 'undefined' && NativeModules) {
      return NativeModules as unknown as Record<
        string,
        BackgroundCryptoModule | undefined
      >;
    }
  } catch {
    // Ignore ReferenceError in plain Node test environments.
  }
  return undefined;
};

const tryMainThreadSource = (): RandomSource | null => {
  const lynxGlobal = resolveLynxGlobal();
  if (typeof lynxGlobal?.module !== 'function') return null;
  let mod: Partial<MainThreadModule> | undefined;
  try {
    mod = (lynxGlobal.module as (name: string) => unknown)(CRYPTO_MODULE) as
      | Partial<MainThreadModule>
      | undefined;
  } catch {
    return null;
  }
  if (typeof mod?.invoke !== 'function') return null;
  const cryptoMod = mod as MainThreadModule;
  return (byteLength) => {
    const bytes = decodeVerifiedWords(
      cryptoMod.invoke('getRandomValues', byteLength),
      byteLength,
    );
    if (!bytes) {
      throw createDOMException(
        'The secure random source returned no bytes.',
        'OperationError',
      );
    }
    return bytes;
  };
};

const tryBackgroundSyncSource = (
  byteLength: number,
): Uint8Array<ArrayBuffer> | null => {
  const nativeModules = resolveNativeModulesTable();
  const mod = nativeModules?.[CRYPTO_MODULE];
  if (typeof mod?.getRandomValues !== 'function') return null;
  try {
    return decodeVerifiedWords(mod.getRandomValues(byteLength), byteLength);
  } catch {
    return null;
  }
};

const takeFromPooledSource = (
  source: RandomSource,
  byteLength: number,
): Uint8Array<ArrayBuffer> => {
  if (byteLength > POOL_SIZE / 2) return source(byteLength);
  if (mtsPoolUsed + byteLength > mtsPool.byteLength) {
    mtsPool = source(POOL_SIZE);
    mtsPoolUsed = 0;
  }
  const bytes = mtsPool.slice(mtsPoolUsed, mtsPoolUsed + byteLength);
  mtsPool.fill(0, mtsPoolUsed, mtsPoolUsed + byteLength);
  mtsPoolUsed += byteLength;
  return bytes;
};

const takeFromSeededPool = (
  byteLength: number,
): Uint8Array<ArrayBuffer> | null => {
  const remaining = seededPool.byteLength - seededPoolUsed;
  if (remaining < byteLength) return null;
  const bytes = seededPool.slice(seededPoolUsed, seededPoolUsed + byteLength);
  seededPool.fill(0, seededPoolUsed, seededPoolUsed + byteLength);
  seededPoolUsed += byteLength;
  if (seededPoolUsed >= seededPool.byteLength) {
    seededPool = new Uint8Array(0);
    seededPoolUsed = 0;
  }
  return bytes;
};

const readSecureBytes = (byteLength: number): Uint8Array<ArrayBuffer> => {
  // 1. Main Thread synchronous MTS module (with 256-byte pool).
  const mtsSource = tryMainThreadSource();
  if (mtsSource) {
    return takeFromPooledSource(mtsSource, byteLength);
  }

  // 2. Background Thread synchronous NativeModules return (with 256-byte pool).
  const bgPoolProbe =
    byteLength <= POOL_SIZE / 2 && mtsPoolUsed + byteLength <= mtsPool.byteLength
      ? takeFromPooledSource(() => {
          throw new Error('unreachable');
        }, byteLength)
      : null;
  if (bgPoolProbe) return bgPoolProbe;

  const requestSize = byteLength <= POOL_SIZE / 2 ? POOL_SIZE : byteLength;
  const bgBytes = tryBackgroundSyncSource(requestSize);
  if (bgBytes) {
    if (requestSize === byteLength) return bgBytes;
    mtsPool = bgBytes;
    mtsPoolUsed = byteLength;
    const slice = mtsPool.slice(0, byteLength);
    mtsPool.fill(0, 0, byteLength);
    return slice;
  }

  // 3. Background Thread pre-seeded entropy pool populated via seedRandomPool().
  const seeded = takeFromSeededPool(byteLength);
  if (seeded) return seeded;

  throw createDOMException(
    'The secure random source returned no bytes. Ensure AngularLynxCrypto is registered or seedRandomPool() was called.',
    'OperationError',
  );
};

/**
 * Feeds secure random words (32-bit little-endian words + trailing byteLength
 * returned by `AngularLynxCrypto.getRandomValues`) into the local pool so
 * `getRandomValues()` and `randomUUID()` work synchronously on the Background
 * Thread without ever falling back to `Math.random()`.
 */
export const seedRandomPool = (words: number[]): void => {
  const list = numbersFrom(words);
  if (list.length === 0) return;
  const byteLength = list[list.length - 1] ?? -1;
  if (
    !Number.isInteger(byteLength) ||
    byteLength < 0 ||
    list.length !== Math.ceil(byteLength / 4) + 1
  ) {
    throw createDOMException(
      'Invalid random word payload supplied to seedRandomPool().',
      'OperationError',
    );
  }
  if (byteLength === 0) return;
  const fresh = fromWords(list);
  const unread = seededPool.subarray(seededPoolUsed);
  const totalLength = Math.min(unread.byteLength + fresh.byteLength, MAX_SEEDED_BYTES);
  const keepUnread = Math.max(0, totalLength - fresh.byteLength);
  const next = new Uint8Array(totalLength);
  if (keepUnread > 0) {
    next.set(unread.subarray(unread.byteLength - keepUnread), 0);
  }
  const freshToCopy = fresh.subarray(0, totalLength - keepUnread);
  next.set(freshToCopy, keepUnread);
  seededPool.fill(0);
  seededPool = next;
  seededPoolUsed = 0;
};

/** Returns how many unread bytes remain in the pre-seeded pool. */
export const seededPoolBytesRemaining = (): number =>
  seededPool.byteLength - seededPoolUsed;

/**
 * Fills an integer `ArrayBufferView` with cryptographically secure random bytes
 * and returns it, enforcing all Web Crypto specification checks.
 */
export const getRandomValues = <T extends ArrayBufferView | null>(
  ...args: [array?: T]
): T => {
  if (args.length === 0) {
    throw new TypeError(
      "Failed to execute 'getRandomValues' on 'Crypto': 1 argument required, but only 0 present.",
    );
  }
  const [array] = args;
  if (!ArrayBuffer.isView(array)) {
    throw new TypeError(
      "Failed to execute 'getRandomValues' on 'Crypto': parameter 1 is not of type 'ArrayBufferView'.",
    );
  }
  const name = typedArrayName.call(array);
  if (name === undefined || !INTEGER_ARRAYS.has(name)) {
    throw createDOMException(
      `The provided ArrayBufferView is of type '${name ?? 'DataView'}', which is not an integer array type.`,
      'TypeMismatchError',
    );
  }
  if (array.byteLength > MAX_RANDOM_BYTES) {
    throw createDOMException(
      `The ArrayBufferView's byte length (${array.byteLength}) exceeds the number of bytes of entropy available via this API (${MAX_RANDOM_BYTES}).`,
      'QuotaExceededError',
    );
  }
  if (array.byteLength > 0) {
    new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(
      readSecureBytes(array.byteLength),
    );
  }
  return array as T;
};

const HEX: readonly string[] = Array.from({ length: 256 }, (_, index) =>
  index.toString(16).padStart(2, '0'),
);

/**
 * Generates an RFC 4122 version 4 UUID using [getRandomValues].
 */
export const randomUUID = (): string => {
  const bytes = getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  return (
    `${HEX[bytes[0] as number]}${HEX[bytes[1] as number]}${HEX[bytes[2] as number]}${HEX[bytes[3] as number]}-` +
    `${HEX[bytes[4] as number]}${HEX[bytes[5] as number]}-` +
    `${HEX[bytes[6] as number]}${HEX[bytes[7] as number]}-` +
    `${HEX[bytes[8] as number]}${HEX[bytes[9] as number]}-` +
    `${HEX[bytes[10] as number]}${HEX[bytes[11] as number]}${HEX[bytes[12] as number]}${HEX[bytes[13] as number]}${HEX[bytes[14] as number]}${HEX[bytes[15] as number]}`
  );
};

/**
 * Installs `crypto.getRandomValues` and `crypto.randomUUID` on `target`
 * (defaults to `globalThis`). Pass `{ force: true }` to override existing
 * host properties (useful in tests or controlled sandboxes).
 */
export const installCrypto = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): boolean => {
  const existing = target['crypto'] as
    | { getRandomValues?: unknown; randomUUID?: unknown }
    | undefined;
  if (
    !options.force &&
    typeof existing?.getRandomValues === 'function' &&
    typeof existing?.randomUUID === 'function'
  ) {
    return false;
  }
  const cryptoObj: Record<string, unknown> =
    existing && typeof existing === 'object'
      ? (existing as Record<string, unknown>)
      : {};
  if (options.force || typeof cryptoObj['getRandomValues'] !== 'function') {
    Object.defineProperty(cryptoObj, 'getRandomValues', {
      value: getRandomValues,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  if (options.force || typeof cryptoObj['randomUUID'] !== 'function') {
    Object.defineProperty(cryptoObj, 'randomUUID', {
      value: randomUUID,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  if (target['crypto'] !== cryptoObj) {
    Object.defineProperty(target, 'crypto', {
      value: cryptoObj,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return true;
};

/** Clears internal random pools for isolated unit tests. */
export const resetCryptoForTesting = (): void => {
  mtsPool.fill(0);
  mtsPool = new Uint8Array(0);
  mtsPoolUsed = 0;
  seededPool.fill(0);
  seededPool = new Uint8Array(0);
  seededPoolUsed = 0;
};
