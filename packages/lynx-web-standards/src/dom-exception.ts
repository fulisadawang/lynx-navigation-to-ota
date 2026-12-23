/**
 * `DOMException` polyfill and factory for Lynx main and background threads.
 */

const CODES: Record<string, number> = {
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
    this.code = CODES[name] ?? 0;
  }
}

/**
 * Constructs a `DOMException` using the host realm's `DOMException` when
 * available, falling back to [LynxDOMException] on Lynx threads.
 */
export const createDOMException = (message: string, name: string): Error => {
  const DOMExceptionClass =
    (globalThis as unknown as { DOMException?: typeof LynxDOMException })
      .DOMException ?? LynxDOMException;
  return new DOMExceptionClass(message, name);
};
