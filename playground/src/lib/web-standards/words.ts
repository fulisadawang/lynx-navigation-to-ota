/**
 * 32-bit little-endian word transport helpers for Lynx's native module bridge.
 *
 * Lynx's bridge does not transfer raw binary buffers reliably across threads,
 * so bytes travel as an array of unsigned 32-bit little-endian words followed
 * by the exact byte length as the final element.
 */

/** Packs bytes into 32-bit little-endian words with the byte count appended last. */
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
 * Coerces a native-module array-like return value into a plain JS `number[]`.
 * On iOS, Lynx may return an array-like that `.map()` reads while typed array
 * constructors treat it as empty.
 */
export const numbersFrom = (value: unknown): number[] =>
  value && typeof (value as unknown[]).map === 'function'
    ? (value as unknown[]).map(Number)
    : [];

/** Unpacks 32-bit little-endian words (with trailing byte count) back into bytes. */
export const fromWords = (words: unknown): Uint8Array<ArrayBuffer> => {
  const list = numbersFrom(words);
  const byteLength = list[list.length - 1] ?? 0;
  if (byteLength <= 0) return new Uint8Array(0);
  const wordBuffer = new Uint32Array(list).buffer;
  const clamped = Math.min(byteLength, Math.max(0, (list.length - 1) * 4));
  return new Uint8Array(wordBuffer, 0, clamped).slice();
};
