import { createDOMException } from './dom-exception.js';

/**
 * HTML-spec `structuredClone()` polyfill for Lynx main and background threads.
 *
 * Handles primitives, primitive wrappers, Date, RegExp, ArrayBuffer, typed
 * arrays, DataView, Map, Set, Error subclasses, sparse arrays, cyclic graphs,
 * and `{ transfer }` lists while rejecting functions, symbols, WeakMap/WeakSet,
 * Promises, iterators, and SharedArrayBuffer with `DataCloneError`.
 */

export type CloneOptions = { transfer?: Iterable<unknown> };

const ERROR_NAMES: ReadonlySet<string> = new Set([
  'Error',
  'EvalError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'TypeError',
  'URIError',
]);

const HIDDEN_STATE_TAGS: ReadonlySet<string> = new Set([
  'Promise',
  'Generator',
  'AsyncGenerator',
  'AsyncFunction',
  'Array Iterator',
  'Map Iterator',
  'Set Iterator',
  'String Iterator',
  'RegExp String Iterator',
  'Iterator Helper',
  'Async-from-Sync Iterator',
]);

const toStringTag = (value: object): string =>
  Object.prototype.toString.call(value).slice(8, -1);

const branded = (brand: (value: object) => unknown, value: object): boolean => {
  try {
    brand(value);
    return true;
  } catch {
    return false;
  }
};

const getter = (proto: object, name: string): ((this: unknown) => unknown) =>
  Object.getOwnPropertyDescriptor(proto, name)?.get as (
    this: unknown,
  ) => unknown;

const arrayBufferByteLength = getter(ArrayBuffer.prototype, 'byteLength');

const arrayBufferState = <T>(
  name: string,
  fallback: T,
): ((buffer: ArrayBuffer) => T) => {
  const read = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, name)
    ?.get as ((this: ArrayBuffer) => T) | undefined;
  return read ? (buffer) => read.call(buffer) : () => fallback;
};

const isDetached = arrayBufferState('detached', false);
const isResizable = arrayBufferState('resizable', false);
const maxByteLengthOf = arrayBufferState('maxByteLength', 0);

const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? getter(SharedArrayBuffer.prototype, 'byteLength')
    : undefined;

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayName = getter(typedArrayPrototype, Symbol.toStringTag as never);
const regExpSource = getter(RegExp.prototype, 'source');
const regExpFlags = getter(RegExp.prototype, 'flags');
const mapSize = getter(Map.prototype, 'size');
const setSize = getter(Set.prototype, 'size');
const typedArrayBuffer = getter(typedArrayPrototype, 'buffer');
const typedArrayByteOffset = getter(typedArrayPrototype, 'byteOffset');
const typedArrayLength = getter(typedArrayPrototype, 'length');
const dataViewBuffer = getter(DataView.prototype, 'buffer');
const dataViewByteOffset = getter(DataView.prototype, 'byteOffset');
const dataViewByteLength = getter(DataView.prototype, 'byteLength');

const isPlainObject = (value: object): boolean => {
  const proto: unknown = Object.getPrototypeOf(value);
  return (
    (proto === Object.prototype || proto === null) &&
    toStringTag(value) === 'Object'
  );
};

const dataCloneError = (message: string): Error =>
  createDOMException(message, 'DataCloneError');

const describe = (value: unknown): string => {
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `function ${value.name || ''}`.trim();
  return `#<${toStringTag(value as object)}>`;
};

const cannotClone = (value: unknown): Error =>
  dataCloneError(`${describe(value)} could not be cloned.`);

const define = (target: object, key: string, value: unknown): void => {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
};

const LEAVES: readonly {
  tag: string;
  is: (value: object) => boolean;
  copy?: (value: object) => object;
}[] = [
  {
    tag: 'Boolean',
    is: (value) => branded((v) => Boolean.prototype.valueOf.call(v), value),
    copy: (value) => Object(Boolean.prototype.valueOf.call(value)),
  },
  {
    tag: 'Number',
    is: (value) => branded((v) => Number.prototype.valueOf.call(v), value),
    copy: (value) => Object(Number.prototype.valueOf.call(value)),
  },
  {
    tag: 'BigInt',
    is: (value) =>
      typeof BigInt === 'function' &&
      branded((v) => BigInt.prototype.valueOf.call(v), value),
    copy: (value) => Object(BigInt.prototype.valueOf.call(value)),
  },
  {
    tag: 'String',
    is: (value) => branded((v) => String.prototype.valueOf.call(v), value),
    copy: (value) => Object(String.prototype.valueOf.call(value)),
  },
  {
    tag: 'Date',
    is: (value) => branded((v) => Date.prototype.getTime.call(v), value),
    copy: (value) => new Date(Date.prototype.getTime.call(value)),
  },
  {
    tag: 'RegExp',
    is: (value) =>
      value !== RegExp.prototype && branded((v) => regExpSource.call(v), value),
    copy: (value) =>
      new RegExp(
        regExpSource.call(value) as string,
        regExpFlags.call(value) as string,
      ),
  },
  {
    tag: 'ArrayBuffer',
    is: (value) => branded((v) => arrayBufferByteLength.call(v), value),
  },
  {
    tag: 'SharedArrayBuffer',
    is: (value) =>
      sharedArrayBufferByteLength !== undefined &&
      branded((v) => sharedArrayBufferByteLength.call(v), value),
  },
];

class Cloner {
  readonly #memory = new Map<object, unknown>();
  readonly #transfer: ReadonlySet<ArrayBuffer>;

  constructor(transfer: ReadonlySet<ArrayBuffer>) {
    this.#transfer = transfer;
  }

  clone(value: unknown): unknown {
    if (typeof value === 'symbol') throw cannotClone(value);
    if (typeof value === 'function') throw cannotClone(value);
    if (typeof value !== 'object' || value === null) return value;
    if (this.#memory.has(value)) return this.#memory.get(value);
    return this.#cloneObject(value);
  }

  #remember<T>(source: object, copy: T): T {
    this.#memory.set(source, copy);
    return copy;
  }

  detachTransferred(): void {
    for (const buffer of this.#transfer) {
      const transfer = (buffer as { transfer?: () => ArrayBuffer }).transfer;
      if (typeof transfer === 'function') transfer.call(buffer);
    }
  }

  #cloneObject(value: object): unknown {
    if (Array.isArray(value) || isPlainObject(value)) {
      return this.#cloneProperties(value);
    }
    if (ArrayBuffer.isView(value)) return this.#cloneView(value);
    const tag = toStringTag(value);

    if (tag === 'Map' && branded((v) => mapSize.call(v), value)) {
      return this.#cloneMap(value as Map<unknown, unknown>);
    }
    if (tag === 'Set' && branded((v) => setSize.call(v), value)) {
      return this.#cloneSet(value as Set<unknown>);
    }
    const copy = this.#cloneLeaf(value, tag);
    if (copy !== undefined) return this.#remember(value, copy);
    if (branded((v) => mapSize.call(v), value)) {
      return this.#cloneMap(value as Map<unknown, unknown>);
    }
    if (branded((v) => setSize.call(v), value)) {
      return this.#cloneSet(value as Set<unknown>);
    }
    if (tag === 'Error') {
      return this.#remember(value, cloneError(value as Error));
    }
    this.#refuseHidden(value);
    return this.#cloneProperties(value);
  }

  #cloneMap(value: Map<unknown, unknown>): Map<unknown, unknown> {
    const map = this.#remember(value, new Map());
    const entries: [unknown, unknown][] = [];
    Map.prototype.forEach.call(value, (v: unknown, k: unknown) =>
      entries.push([k, v]),
    );
    for (const [k, v] of entries) map.set(this.clone(k), this.clone(v));
    return map;
  }

  #cloneSet(value: Set<unknown>): Set<unknown> {
    const set = this.#remember(value, new Set());
    const members: unknown[] = [];
    Set.prototype.forEach.call(value, (v: unknown) => members.push(v));
    for (const v of members) set.add(this.clone(v));
    return set;
  }

  #cloneProperties(value: object): object {
    let copy: object = {};
    if (Array.isArray(value)) {
      const array: unknown[] = [];
      array.length = value.length;
      copy = array;
    }
    const target = this.#remember(value, copy);
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
      define(target, key, this.clone((value as Record<string, unknown>)[key]));
    }
    return target;
  }

  #cloneLeaf(value: object, tag: string): object | undefined {
    const first = LEAVES.find((leaf) => leaf.tag === tag);
    for (const leaf of first ? [first, ...LEAVES] : LEAVES) {
      if (!leaf.is(value)) continue;
      if (leaf.copy) return leaf.copy(value);
      if (leaf.tag === 'ArrayBuffer') {
        return this.#cloneBuffer(value as ArrayBuffer);
      }
      throw cannotClone(value);
    }
    return undefined;
  }

  #cloneBuffer(buffer: ArrayBuffer): ArrayBuffer {
    if (isDetached(buffer)) {
      throw dataCloneError('A detached ArrayBuffer could not be cloned.');
    }
    const bytes = ArrayBuffer.prototype.slice.call(buffer, 0);
    if (!isResizable(buffer)) return bytes;
    const resizable = new (ArrayBuffer as unknown as new (
      length: number,
      options: { maxByteLength: number },
    ) => ArrayBuffer)(bytes.byteLength, {
      maxByteLength: maxByteLengthOf(buffer),
    });
    new Uint8Array(resizable).set(new Uint8Array(bytes));
    return resizable;
  }

  #cloneView(view: ArrayBufferView): ArrayBufferView {
    const name = typedArrayName.call(view) as string | undefined;
    if (name === undefined) {
      const buffer = this.clone(dataViewBuffer.call(view)) as ArrayBuffer;
      return this.#remember(
        view,
        new DataView(
          buffer,
          dataViewByteOffset.call(view) as number,
          dataViewByteLength.call(view) as number,
        ),
      );
    }
    const buffer = this.clone(typedArrayBuffer.call(view)) as ArrayBuffer;
    const Constructor = (globalThis as unknown as Record<string, unknown>)[
      name
    ] as new (
      buffer: ArrayBuffer,
      offset: number,
      length: number,
    ) => ArrayBufferView;
    return this.#remember(
      view,
      new Constructor(
        buffer,
        typedArrayByteOffset.call(view) as number,
        typedArrayLength.call(view) as number,
      ),
    );
  }

  #refuseHidden(value: object): void {
    const hidden =
      (typeof WeakMap === 'function' &&
        branded((v) => WeakMap.prototype.has.call(v, {}), value)) ||
      (typeof WeakSet === 'function' &&
        branded((v) => WeakSet.prototype.has.call(v, {}), value)) ||
      (typeof WeakRef === 'function' &&
        branded((v) => WeakRef.prototype.deref.call(v), value)) ||
      (typeof FinalizationRegistry === 'function' &&
        branded(
          (v) => FinalizationRegistry.prototype.unregister.call(v, {}),
          value,
        )) ||
      branded((v) => Symbol.prototype.valueOf.call(v), value) ||
      HIDDEN_STATE_TAGS.has(toStringTag(value));
    if (hidden) throw cannotClone(value);
  }
}

const cloneError = (error: Error): Error => {
  const name = String(error.name);
  const constructorName = ERROR_NAMES.has(name) ? name : 'Error';
  const ErrorClass = (
    globalThis as unknown as Record<string, ErrorConstructor>
  )[constructorName];
  const copy = new ErrorClass();
  const message = Object.getOwnPropertyDescriptor(error, 'message');
  if (message && 'value' in message) {
    Object.defineProperty(copy, 'message', {
      value: String(message.value),
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
  const stack = (error as { stack?: unknown }).stack;
  if (typeof stack === 'string') {
    Object.defineProperty(copy, 'stack', {
      value: stack,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
  return copy;
};

const transferList = (
  options: CloneOptions | null | undefined,
): ReadonlySet<ArrayBuffer> => {
  const list = options?.transfer;
  if (list === undefined) return new Set();
  if (
    list === null ||
    typeof (list as Iterable<unknown>)[Symbol.iterator] !== 'function'
  ) {
    throw new TypeError(
      "Failed to read the 'transfer' property: The provided value cannot be converted to a sequence.",
    );
  }
  const buffers = new Set<ArrayBuffer>();
  for (const item of list) {
    if (
      typeof item !== 'object' ||
      item === null ||
      !branded((v) => arrayBufferByteLength.call(v), item)
    ) {
      throw dataCloneError('Value in the transfer list is not an ArrayBuffer.');
    }
    if (buffers.has(item as ArrayBuffer)) {
      throw dataCloneError('An ArrayBuffer is in the transfer list twice.');
    }
    if (isDetached(item as ArrayBuffer)) {
      throw dataCloneError('An ArrayBuffer in the transfer list is detached.');
    }
    buffers.add(item as ArrayBuffer);
  }
  return buffers;
};

/** Deep-copies `value` per the HTML structured clone specification. */
export const structuredClonePolyfill = <T>(
  ...args: [value?: T, options?: CloneOptions | null]
): T => {
  if (args.length === 0) {
    throw new TypeError(
      "Failed to execute 'structuredClone': 1 argument required, but only 0 present.",
    );
  }
  const [value, options] = args;
  const cloner = new Cloner(transferList(options));
  const copy = cloner.clone(value) as T;
  cloner.detachTransferred();
  return copy;
};

export const lynxStructuredClone = structuredClonePolyfill;

/** Installs `structuredClone` on `target` when missing. */
export const installStructuredClone = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
): void => {
  if (typeof target['structuredClone'] !== 'function') {
    target['structuredClone'] = structuredClonePolyfill;
  }
};
