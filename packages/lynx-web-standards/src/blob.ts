/**
 * Framework-agnostic `Blob` implementation for Lynx main and background
 * threads, supporting synchronous byte extraction for WebSocket/binary bridges.
 */

const REPLACEMENT_CHARACTER = 0xfffd;

/** Encodes a JS string as UTF-8 bytes, replacing lone surrogates with U+FFFD. */
export const utf8Encode = (input: string): Uint8Array<ArrayBuffer> => {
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
  return new Uint8Array(bytes);
};

/** Decodes UTF-8 bytes into a JS string, substituting invalid sequences with U+FFFD. */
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

export type HeldBlob = {
  readonly type: string;
  readonly size: number;
  bytesSync(): Uint8Array<ArrayBuffer>;
};

const heldBlobs = new WeakSet<object>();

export const registerHeldBlob = (blob: HeldBlob): void => {
  heldBlobs.add(blob);
};

export const isHeldBlob = (value: unknown): value is HeldBlob => {
  if (typeof value !== 'object' || value === null) return false;
  if (heldBlobs.has(value)) return true;
  return typeof (value as Partial<HeldBlob>).bytesSync === 'function';
};

export type LynxBlobPart = ArrayBuffer | ArrayBufferView | HeldBlob | string;

const bytesOfPart = (part: LynxBlobPart): Uint8Array => {
  if (typeof part === 'string') return utf8Encode(part);
  if (isHeldBlob(part)) return part.bytesSync();
  if (part instanceof ArrayBuffer) return new Uint8Array(part);
  if (ArrayBuffer.isView(part)) {
    return new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
  }
  return utf8Encode(String(part));
};

export class LynxBlob {
  readonly #bytes: Uint8Array<ArrayBuffer>;
  readonly type: string;

  constructor(parts: LynxBlobPart[] = [], options: { type?: string } = {}) {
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

  /** Returns the backing bytes synchronously without copying. */
  bytesSync(): Uint8Array<ArrayBuffer> {
    return this.#bytes;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return this.#bytes.slice().buffer;
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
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
