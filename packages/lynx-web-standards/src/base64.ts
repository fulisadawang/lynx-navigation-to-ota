import { createDOMException } from './dom-exception.js';

/**
 * Standard Base64 codec and WHATWG `atob` / `btoa` polyfills for Lynx threads.
 */

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const SLICE = 8192;

/** Encodes bytes as standard padded base64. */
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

/** Decodes standard base64 into a tightly-sized `Uint8Array<ArrayBuffer>`. */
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

const invalidCharacter = (method: string, message: string): Error =>
  createDOMException(
    `Failed to execute '${method}' on 'Window': ${message}`,
    'InvalidCharacterError',
  );

/** Encodes a Latin-1 binary string as base64 per WHATWG `btoa`. */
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

/** Decodes strict base64 into a binary string per WHATWG `atob`. */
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

/** Installs `atob` and `btoa` on `target` when missing. */
export const installBase64Globals = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
): void => {
  if (typeof target['btoa'] !== 'function') {
    target['btoa'] = lynxBtoa;
  }
  if (typeof target['atob'] !== 'function') {
    target['atob'] = lynxAtob;
  }
};
