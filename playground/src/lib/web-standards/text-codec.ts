/**
 * `TextEncoder` and `TextDecoder` polyfills for Lynx main & background threads
 * (PrimJS implements core JavaScript without the WHATWG Encoding Standard).
 *
 * Supports UTF-8 with full multi-byte boundary buffering (`stream: true`) so
 * 2-byte, 3-byte CJK/Chinese, and 4-byte emoji sequences split across arbitrary
 * byte chunks decode cleanly.
 */

const UTF8_LABELS = new Set([
  'unicode-1-1-utf-8',
  'unicode11utf8',
  'unicode20utf8',
  'utf-8',
  'utf8',
  'x-unicode20utf8',
]);

const REPLACEMENT_CHARACTER = 0xfffd;
const BYTE_ORDER_MARK = 0xfeff;
const SLICE = 8192;

const NON_ASCII_CHARACTERS = /[\u0080-\uffff]+/g;
const NON_ASCII_BYTE = /[\x80-\xff]/g;

export type TextBufferSource = ArrayBuffer | ArrayBufferView;

const toBytes = (input: TextBufferSource | undefined): Uint8Array => {
  if (input === undefined) return new Uint8Array(0);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw new TypeError(
    "Failed to execute 'decode' on 'TextDecoder': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'.",
  );
};

/** Returns the length of the UTF-8 sequence started by `lead`, or 1 if invalid. */
const sequenceLength = (lead: number): number => {
  if (lead >= 0xc2 && lead <= 0xdf) return 2;
  if (lead >= 0xe0 && lead <= 0xef) return 3;
  if (lead >= 0xf0 && lead <= 0xf4) return 4;
  return 1;
};

/**
 * Returns the prefix length of `bytes` that can be decoded immediately without
 * cutting off a trailing incomplete multi-byte UTF-8 sequence.
 */
const completeLength = (bytes: ArrayLike<number>): number => {
  for (let back = 1; back <= 3 && back <= bytes.length; back++) {
    const byte = bytes[bytes.length - back] as number;
    if ((byte & 0xc0) !== 0x80) {
      return sequenceLength(byte) > back ? bytes.length - back : bytes.length;
    }
  }
  return bytes.length;
};

/**
 * Encodes `source` as UTF-8 into `destination`, stopping before any character
 * that does not fit. Lone surrogates are replaced with U+FFFD.
 */
const encodeUtf8Into = (
  source: string,
  destination: Uint8Array,
): { read: number; written: number } => {
  let read = 0;
  let written = 0;
  while (read < source.length) {
    NON_ASCII_CHARACTERS.lastIndex = read;
    const match = NON_ASCII_CHARACTERS.exec(source);
    const asciiEnd = match === null ? source.length : match.index;
    const copyEnd = Math.min(asciiEnd, read + destination.length - written);
    while (read < copyEnd) {
      destination[written++] = source.charCodeAt(read++);
    }
    if (read < asciiEnd || match === null) break;
    const runEnd = asciiEnd + match[0].length;
    while (read < runEnd) {
      let codePoint = source.charCodeAt(read);
      let units = 1;
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
        const next = source.charCodeAt(read + 1);
        if (codePoint <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
          codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
          units = 2;
        } else {
          codePoint = REPLACEMENT_CHARACTER;
        }
      }
      const size = codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
      if (written + size > destination.length) return { read, written };
      if (size === 2) {
        destination[written] = 0xc0 | (codePoint >> 6);
        destination[written + 1] = 0x80 | (codePoint & 0x3f);
      } else if (size === 3) {
        destination[written] = 0xe0 | (codePoint >> 12);
        destination[written + 1] = 0x80 | ((codePoint >> 6) & 0x3f);
        destination[written + 2] = 0x80 | (codePoint & 0x3f);
      } else {
        destination[written] = 0xf0 | (codePoint >> 18);
        destination[written + 1] = 0x80 | ((codePoint >> 12) & 0x3f);
        destination[written + 2] = 0x80 | ((codePoint >> 6) & 0x3f);
        destination[written + 3] = 0x80 | (codePoint & 0x3f);
      }
      written += size;
      read += units;
    }
  }
  return { read, written };
};

export class LynxTextEncoder {
  readonly encoding = 'utf-8';

  encode(input = ''): Uint8Array<ArrayBuffer> {
    const text = String(input);
    NON_ASCII_CHARACTERS.lastIndex = 0;
    if (!NON_ASCII_CHARACTERS.test(text)) {
      const bytes = new Uint8Array(text.length);
      encodeUtf8Into(text, bytes);
      return bytes;
    }
    const bytes = new Uint8Array(text.length * 3);
    return bytes.slice(0, encodeUtf8Into(text, bytes).written);
  }

  encodeInto(
    source: string,
    destination: Uint8Array,
  ): { read: number; written: number } {
    const text = String(source);
    return encodeUtf8Into(
      text.length > destination.length + 1
        ? text.slice(0, destination.length + 1)
        : text,
      destination,
    );
  }
}

export class LynxTextDecoder {
  readonly encoding = 'utf-8';
  readonly fatal: boolean;
  readonly ignoreBOM: boolean;
  #pending: number[] = [];
  #started = false;

  constructor(
    label = 'utf-8',
    options: { fatal?: boolean; ignoreBOM?: boolean } = {},
  ) {
    if (!UTF8_LABELS.has(String(label).trim().toLowerCase())) {
      throw new RangeError(
        `The encoding label provided ('${label}') is invalid or isn't supported on Lynx, which only decodes UTF-8.`,
      );
    }
    this.fatal = !!options.fatal;
    this.ignoreBOM = !!options.ignoreBOM;
  }

  decode(
    input?: TextBufferSource,
    options: { stream?: boolean } = {},
  ): string {
    let bytes = toBytes(input);
    if (this.#pending.length > 0) {
      const joined = new Uint8Array(this.#pending.length + bytes.length);
      joined.set(this.#pending);
      joined.set(bytes, this.#pending.length);
      bytes = joined;
    }
    const end = options.stream ? completeLength(bytes) : bytes.length;
    this.#pending = Array.from(bytes.subarray(end));
    let output = this.#decode(bytes, end);
    const hadOutput = output.length > 0;
    if (
      !this.ignoreBOM &&
      !this.#started &&
      output.charCodeAt(0) === BYTE_ORDER_MARK
    ) {
      output = output.slice(1);
    }
    this.#started = options.stream ? this.#started || hadOutput : false;
    return output;
  }

  #decode(bytes: Uint8Array, end: number): string {
    const parts: string[] = [];
    let index = 0;
    while (index < end) {
      const start = index;
      const sliceEnd = Math.min(end, start + SLICE);
      const latin1 = String.fromCharCode.apply(
        null,
        bytes.subarray(start, sliceEnd) as unknown as number[],
      );
      let at = 0;
      for (;;) {
        NON_ASCII_BYTE.lastIndex = at;
        const match = NON_ASCII_BYTE.exec(latin1);
        const asciiEnd = match === null ? latin1.length : match.index;
        parts.push(
          at === 0 && asciiEnd === latin1.length
            ? latin1
            : latin1.slice(at, asciiEnd),
        );
        if (match === null) {
          index = sliceEnd;
          break;
        }
        index = this.#decodeRun(bytes, start + asciiEnd, end, parts);
        if (index >= sliceEnd) break;
        at = index - start;
      }
    }
    return parts.join('');
  }

  #decodeRun(
    bytes: Uint8Array,
    index: number,
    end: number,
    parts: string[],
  ): number {
    const codes: number[] = [];
    while (index < end && (bytes[index] as number) >= 0x80) {
      const lead = bytes[index] as number;
      const needed = sequenceLength(lead) - 1;
      let lower = lead === 0xe0 ? 0xa0 : lead === 0xf0 ? 0x90 : 0x80;
      let upper = lead === 0xed ? 0x9f : lead === 0xf4 ? 0x8f : 0xbf;
      let codePoint = lead & (0xff >> (needed + 2));
      let seen = 0;
      while (seen < needed && index + 1 + seen < end) {
        const next = bytes[index + 1 + seen] as number;
        if (next < lower || next > upper) break;
        lower = 0x80;
        upper = 0xbf;
        codePoint = (codePoint << 6) | (next & 0x3f);
        seen++;
      }
      if (needed === 0 || seen < needed) {
        if (this.fatal) {
          throw new TypeError(
            "Failed to execute 'decode' on 'TextDecoder': The encoded data was not valid.",
          );
        }
        codes.push(REPLACEMENT_CHARACTER);
        index += 1 + seen;
      } else {
        if (codePoint > 0xffff) {
          codePoint -= 0x10000;
          codes.push(0xd800 | (codePoint >> 10), 0xdc00 | (codePoint & 0x3ff));
        } else {
          codes.push(codePoint);
        }
        index += 1 + needed;
      }
      if (codes.length >= SLICE) {
        parts.push(String.fromCharCode.apply(null, codes));
        codes.length = 0;
      }
    }
    parts.push(String.fromCharCode.apply(null, codes));
    return index;
  }
}

/** Installs `TextEncoder` and `TextDecoder` on `target` when missing (or forced). */
export const installTextCodec = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): void => {
  if (options.force || typeof target['TextEncoder'] !== 'function') {
    target['TextEncoder'] = LynxTextEncoder;
  }
  if (options.force || typeof target['TextDecoder'] !== 'function') {
    target['TextDecoder'] = LynxTextDecoder;
  }
};
