/**
 * Minimal standalone network/encoding helpers ported 1:1 from AngularLynx
 * (`packages/runtime/src/lib/network/{words,base64,dom-exception,blob-urls,blob}.ts`
 * and `url/percent-encoding.ts`) so the canvas runtime works on PrimJS main thread
 * without `atob`/`btoa`/`Blob` or Angular-specific network modules.
 */

// --- words.ts ---

/** Bytes to send. The count goes last because appending is O(1). */
export const toWords = (bytes: Uint8Array): number[] => {
  const length = bytes.byteLength;
  let aligned: Uint32Array;
  if (bytes.byteOffset % 4 === 0 && length % 4 === 0) {
    aligned = new Uint32Array(bytes.buffer, bytes.byteOffset, length / 4);
  } else {
    const padded = new Uint8Array(Math.ceil(length / 4) * 4);
    padded.set(bytes);
    aligned = new Uint32Array(padded.buffer);
  }
  const words = Array.from(aligned);
  words.push(length);
  return words;
};

/**
 * A list a native module returned, as a plain array of numbers. On iOS, Lynx
 * hands native arrays back as array-likes that `.map()` reads but a typed
 * array's constructor sees as empty.
 */
export const numbersFrom = (value: unknown): number[] =>
  value && typeof (value as unknown[]).map === 'function'
    ? (value as unknown[]).map(Number)
    : [];

/** Bytes back from words. */
export const fromWords = (words: unknown): Uint8Array => {
  const list = numbersFrom(words);
  const byteLength = list[list.length - 1] ?? 0;
  // The trailing count comes along and is left out of the view.
  return new Uint8Array(new Uint32Array(list).buffer, 0, byteLength);
};

// --- dom-exception.ts ---

const DOM_EXCEPTION_CODES: Record<string, number> = {
  InvalidCharacterError: 5,
  NotSupportedError: 9,
  InvalidStateError: 11,
  SyntaxError: 12,
  InvalidAccessError: 15,
  TypeMismatchError: 17,
  NetworkError: 19,
  AbortError: 20,
  QuotaExceededError: 22,
  TimeoutError: 23,
  DataCloneError: 25,
};

export class LynxDOMException extends Error {
  readonly code: number;

  constructor(message = '', name = 'Error') {
    super(message);
    this.name = name;
    this.code = DOM_EXCEPTION_CODES[name] ?? 0;
  }
}

// --- percent-encoding.ts (UTF-8 subset) ---

const REPLACEMENT_CHARACTER = 0xfffd;

export const utf8Encode = (input: string): number[] => {
  const bytes: number[] = [];
  for (const char of input) {
    let codePoint = char.codePointAt(0) as number;
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
      codePoint = REPLACEMENT_CHARACTER;
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return bytes;
};

export const utf8Decode = (bytes: ArrayLike<number>): string => {
  let output = '';
  let index = 0;
  while (index < bytes.length) {
    const lead = bytes[index] as number;
    if (lead < 0x80) {
      output += String.fromCharCode(lead);
      index++;
      continue;
    }
    let lower = 0x80;
    let upper = 0xbf;
    let needed: number;
    let codePoint: number;
    if (lead >= 0xc2 && lead <= 0xdf) {
      needed = 1;
      codePoint = lead & 0x1f;
    } else if (lead >= 0xe0 && lead <= 0xef) {
      if (lead === 0xe0) lower = 0xa0;
      if (lead === 0xed) upper = 0x9f;
      needed = 2;
      codePoint = lead & 0xf;
    } else if (lead >= 0xf0 && lead <= 0xf4) {
      if (lead === 0xf0) lower = 0x90;
      if (lead === 0xf4) upper = 0x8f;
      needed = 3;
      codePoint = lead & 0x7;
    } else {
      output += String.fromCharCode(REPLACEMENT_CHARACTER);
      index++;
      continue;
    }
    let seen = 0;
    while (seen < needed) {
      const next = bytes[index + 1 + seen];
      if (next === undefined || next < lower || next > upper) break;
      lower = 0x80;
      upper = 0xbf;
      codePoint = (codePoint << 6) | (next & 0x3f);
      seen++;
    }
    if (seen < needed) {
      output += String.fromCharCode(REPLACEMENT_CHARACTER);
      index += 1 + seen;
      continue;
    }
    output += String.fromCodePoint(codePoint);
    index += 1 + needed;
  }
  return output;
};

// --- base64.ts ---

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const SLICE = 8192;

export const bytesToBase64 = (bytes: Uint8Array): string => {
  const codes: number[] = [];
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] as number;
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    codes.push(
      ALPHABET.charCodeAt(a >> 2),
      ALPHABET.charCodeAt(((a & 0x3) << 4) | ((b ?? 0) >> 4)),
      b === undefined
        ? 0x3d
        : ALPHABET.charCodeAt(((b & 0xf) << 2) | ((c ?? 0) >> 6)),
      c === undefined ? 0x3d : ALPHABET.charCodeAt(c & 0x3f),
    );
    if (codes.length >= SLICE) {
      output += String.fromCharCode(...codes);
      codes.length = 0;
    }
  }
  return output + String.fromCharCode(...codes);
};

const VALUES = new Uint8Array(256).fill(0xff);
for (let index = 0; index < ALPHABET.length; index++) {
  VALUES[ALPHABET.charCodeAt(index)] = index;
}

export const base64ToBytes = (base64: string): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(Math.floor((base64.length * 3) / 4));
  let byteIndex = 0;
  let bits = 0;
  let count = 0;
  for (let index = 0; index < base64.length; index++) {
    const code = base64.charCodeAt(index);
    const value = code < 256 ? (VALUES[code] as number) : 0xff;
    if (value === 0xff) continue;
    bits = (bits << 6) | value;
    if (++count === 4) {
      bytes[byteIndex++] = bits >> 16;
      bytes[byteIndex++] = (bits >> 8) & 0xff;
      bytes[byteIndex++] = bits & 0xff;
      bits = 0;
      count = 0;
    }
  }
  if (count === 2) {
    bytes[byteIndex++] = bits >> 4;
  } else if (count === 3) {
    bytes[byteIndex++] = bits >> 10;
    bytes[byteIndex++] = (bits >> 2) & 0xff;
  }
  return byteIndex === bytes.length ? bytes : bytes.slice(0, byteIndex);
};

const invalidCharacter = (method: string, message: string) =>
  new LynxDOMException(
    `Failed to execute '${method}' on 'Window': ${message}`,
    'InvalidCharacterError',
  );

export const lynxBtoa = (data: unknown): string => {
  const text = String(data);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code > 0xff) {
      throw invalidCharacter(
        'btoa',
        'The string to be encoded contains characters outside of the Latin1 range.',
      );
    }
    bytes[index] = code;
  }
  return bytesToBase64(bytes);
};

export const lynxAtob = (data: unknown): string => {
  let text = String(data).replace(/[\t\n\f\r ]/g, '');
  if (text.length % 4 === 0) text = text.replace(/==?$/, '');
  if (text.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(text)) {
    throw invalidCharacter(
      'atob',
      'The string to be decoded is not correctly encoded.',
    );
  }
  const bytes = base64ToBytes(text);
  let output = '';
  for (let index = 0; index < bytes.length; index += SLICE) {
    output += String.fromCharCode(...bytes.subarray(index, index + SLICE));
  }
  return output;
};

// --- blob-urls.ts ---

export type HeldBlob = {
  readonly type: string;
  readonly size: number;
  bytesSync(): Uint8Array;
};

const heldBlobs = new WeakSet<object>();

export const registerHeldBlob = (blob: HeldBlob): void => {
  heldBlobs.add(blob);
};

export const isHeldBlob = (value: unknown): value is HeldBlob =>
  typeof value === 'object' && value !== null && heldBlobs.has(value);

const objectURLs = new Map<string, HeldBlob>();
let nextObjectURL = 1;

export const createObjectURL = (blob: HeldBlob): string => {
  const url = `blob:lynx/${nextObjectURL++}`;
  objectURLs.set(url, blob);
  return url;
};

export const revokeObjectURL = (url: string): void => {
  objectURLs.delete(url);
};

export const blobForURL = (url: string): HeldBlob | undefined =>
  objectURLs.get(url);

export const installObjectURLs = (target: Record<string, unknown>): void => {
  const url = target['URL'] as
    | { createObjectURL?: unknown; revokeObjectURL?: unknown }
    | undefined;
  if (url && typeof url.createObjectURL !== 'function') {
    url.createObjectURL = createObjectURL;
    url.revokeObjectURL = revokeObjectURL;
  }
};

export const decodeDataURL = (
  url: string,
): { bytes: Uint8Array; type: string } | null => {
  const match = /^data:([^,]*?)(;base64)?,(.*)$/s.exec(url);
  if (!match) return null;
  const [, type, base64, data] = match;
  if (base64) {
    return {
      bytes: base64ToBytes(data),
      type: type || 'text/plain;charset=US-ASCII',
    };
  }
  return {
    bytes: new Uint8Array(utf8Encode(decodeURIComponent(data))),
    type: type || 'text/plain;charset=US-ASCII',
  };
};

// --- blob.ts ---

type BlobPart = ArrayBuffer | ArrayBufferView | HeldBlob | string;

const bytesOfPart = (part: BlobPart): Uint8Array => {
  if (typeof part === 'string') return new Uint8Array(utf8Encode(part));
  if (isHeldBlob(part)) return part.bytesSync();
  if (part instanceof ArrayBuffer) return new Uint8Array(part);
  if (ArrayBuffer.isView(part)) {
    return new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
  }
  return new Uint8Array(utf8Encode(String(part)));
};

export class LynxBlob {
  readonly #bytes: Uint8Array;
  readonly type: string;

  constructor(parts: BlobPart[] = [], options: { type?: string } = {}) {
    const chunks = parts.map(bytesOfPart);
    const size = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    this.#bytes = bytes;
    const type = options.type ?? '';
    this.type = /^[\x20-\x7e]*$/.test(type) ? type.toLowerCase() : '';
    registerHeldBlob(this);
  }

  get size(): number {
    return this.#bytes.byteLength;
  }

  bytesSync(): Uint8Array {
    return this.#bytes;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return this.#bytes.slice().buffer as ArrayBuffer;
  }

  async bytes(): Promise<Uint8Array> {
    return this.#bytes.slice();
  }

  async text(): Promise<string> {
    return utf8Decode(this.#bytes);
  }

  slice(start = 0, end = this.size, type = ''): LynxBlob {
    const clamp = (value: number) =>
      value < 0 ? Math.max(this.size + value, 0) : Math.min(value, this.size);
    return new LynxBlob([this.#bytes.slice(clamp(start), clamp(end))], {
      type,
    });
  }

  get [Symbol.toStringTag](): string {
    return 'Blob';
  }
}

// --- bundled-asset.ts & relay.ts subset ---

const isRelativeUrl = (url: string): boolean =>
  !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url);

export const readBundledAsset = (url: string): Uint8Array | null => {
  const lynxGlobal = (globalThis as { lynx?: { module?: unknown } }).lynx;
  if (typeof lynxGlobal?.module !== 'function') return null;
  try {
    const module = (
      lynxGlobal.module as (
        name: string,
      ) => { invoke(method: string, ...args: unknown[]): unknown } | undefined
    )('AngularLynxAssets');
    const words = module?.invoke('read', url);
    return words ? fromWords(words) : null;
  } catch {
    return null;
  }
};

/**
 * Reads a bundled relative URL via `AngularLynxAssets` when `fetch` is
 * unavailable on the main thread; throws for non-bundled URLs since ReactLynx
 * does not ship AngularLynx's background fetch relay.
 */
export const relayBytes = async (url: string): Promise<Uint8Array> => {
  if (isRelativeUrl(url)) {
    const bytes = readBundledAsset(url);
    if (!bytes) {
      throw new TypeError(
        `Failed to load ${url}: the app bundles no such file`,
      );
    }
    return bytes;
  }
  throw new Error(
    `Failed to load ${url}: fetch is not available on this thread`,
  );
};
