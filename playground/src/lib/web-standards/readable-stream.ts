/**
 * WHATWG `ReadableStream` implementation for Lynx main and background threads.
 *
 * Covers the constructor (`start`, `pull`, `cancel` + queuing strategy),
 * `ReadableStreamDefaultReader`, `ReadableStreamDefaultController`, `locked`,
 * `getReader()`, `cancel()`, `tee()`, `values()`, `[Symbol.asyncIterator]`
 * (`for await`), and `ReadableStream.from()`.
 */

export type UnderlyingSource<T> = {
  type?: string;
  start?(controller: ReadableStreamDefaultController<T>): unknown;
  pull?(controller: ReadableStreamDefaultController<T>): unknown;
  cancel?(reason: unknown): unknown;
};

export type QueuingStrategy<T> = {
  highWaterMark?: number;
  size?(chunk: T): number;
};

export type ReadResult<T> =
  | { done: false; value: T }
  | { done: true; value: undefined };

type ReadRequest<T> = {
  resolve: (result: ReadResult<T>) => void;
  reject: (error: unknown) => void;
};

class StreamState<T> {
  state: 'readable' | 'closed' | 'errored' = 'readable';
  storedError: unknown;
  queue: { value: T; size: number }[] = [];
  queueSize = 0;
  closeRequested = false;
  started = false;
  pulling = false;
  pullAgain = false;
  disturbed = false;
  reader: ReadableStreamDefaultReader<T> | undefined;
  readRequests: ReadRequest<T>[] = [];

  constructor(
    readonly source: UnderlyingSource<T>,
    readonly highWaterMark: number,
    readonly sizeOf: (chunk: T) => number,
    readonly controller: ReadableStreamDefaultController<T>,
  ) {}

  get desiredSize(): number | null {
    if (this.state === 'errored') return null;
    if (this.state === 'closed') return 0;
    return this.highWaterMark - this.queueSize;
  }

  pullIfNeeded(): void {
    if (
      this.state !== 'readable' ||
      this.closeRequested ||
      !this.started ||
      (this.readRequests.length === 0 && this.desiredSize! <= 0)
    ) {
      return;
    }
    if (this.pulling) {
      this.pullAgain = true;
      return;
    }
    this.pulling = true;
    let pulled: unknown;
    try {
      pulled = this.source.pull?.(this.controller);
    } catch (error) {
      this.error(error);
      return;
    }
    Promise.resolve(pulled).then(
      () => {
        this.pulling = false;
        if (this.pullAgain) {
          this.pullAgain = false;
          this.pullIfNeeded();
        }
      },
      (error) => this.error(error),
    );
  }

  enqueue(chunk: T): void {
    if (this.closeRequested || this.state !== 'readable') {
      throw new TypeError(
        "Failed to execute 'enqueue' on 'ReadableStreamDefaultController': Cannot enqueue a chunk into a readable stream that is closed or has been requested to be closed",
      );
    }
    const request = this.readRequests.shift();
    if (request) {
      request.resolve({ done: false, value: chunk });
    } else {
      let size: number;
      try {
        size = this.sizeOf(chunk);
      } catch (error) {
        this.error(error);
        throw error;
      }
      this.queue.push({ value: chunk, size });
      this.queueSize += size;
    }
    this.pullIfNeeded();
  }

  close(): void {
    if (this.closeRequested || this.state !== 'readable') {
      throw new TypeError(
        "Failed to execute 'close' on 'ReadableStreamDefaultController': Cannot close a readable stream that is closed or has been requested to be closed",
      );
    }
    this.closeRequested = true;
    if (this.queue.length === 0) this.finish();
  }

  error(error: unknown): void {
    if (this.state !== 'readable') return;
    this.state = 'errored';
    this.storedError = error;
    this.queue = [];
    this.queueSize = 0;
    for (const request of this.readRequests.splice(0)) request.reject(error);
    this.reader?.settleClosed(error);
  }

  finish(): void {
    this.state = 'closed';
    for (const request of this.readRequests.splice(0)) {
      request.resolve({ done: true, value: undefined });
    }
    this.reader?.settleClosed();
  }

  read(): Promise<ReadResult<T>> {
    this.disturbed = true;
    if (this.state === 'errored') return Promise.reject(this.storedError);
    const next = this.queue.shift();
    if (next) {
      this.queueSize -= next.size;
      if (this.closeRequested && this.queue.length === 0) {
        this.finish();
      } else {
        this.pullIfNeeded();
      }
      return Promise.resolve({ done: false, value: next.value });
    }
    if (this.state === 'closed') {
      return Promise.resolve({ done: true, value: undefined });
    }
    return new Promise((resolve, reject) => {
      this.readRequests.push({ resolve, reject });
      this.pullIfNeeded();
    });
  }

  cancel(reason: unknown): Promise<void> {
    this.disturbed = true;
    if (this.state === 'closed') return Promise.resolve();
    if (this.state === 'errored') return Promise.reject(this.storedError);
    this.queue = [];
    this.queueSize = 0;
    this.finish();
    try {
      return Promise.resolve(this.source.cancel?.(reason)).then(() => {});
    } catch (error) {
      return Promise.reject(error);
    }
  }
}

const states = new WeakMap<object, StreamState<any>>();

const stateOf = <T>(stream: LynxReadableStream<T>): StreamState<T> => {
  const state = states.get(stream);
  if (!state) {
    throw new TypeError('Invalid ReadableStream instance');
  }
  return state;
};

/** Returns whether `stream` has been read from or canceled (for `Response.bodyUsed`). */
export const isDisturbed = (stream: LynxReadableStream<any>): boolean =>
  stateOf(stream).disturbed;

export class ReadableStreamDefaultController<T = unknown> {
  readonly #state: () => StreamState<T>;

  constructor(state: () => StreamState<T>) {
    this.#state = state;
  }

  get desiredSize(): number | null {
    return this.#state().desiredSize;
  }

  enqueue(chunk: T): void {
    this.#state().enqueue(chunk);
  }

  close(): void {
    this.#state().close();
  }

  error(error?: unknown): void {
    this.#state().error(error);
  }
}

export class ReadableStreamDefaultReader<T = unknown> {
  #state: StreamState<T> | undefined;
  #settle!: (...error: unknown[]) => void;
  #closed: Promise<undefined>;

  constructor(stream: LynxReadableStream<T>) {
    const state = stateOf(stream);
    if (state.reader) {
      throw new TypeError(
        "Failed to construct 'ReadableStreamDefaultReader': This stream has already been locked for exclusive reading by another reader",
      );
    }
    state.reader = this;
    this.#state = state;
    this.#closed = new Promise((resolve, reject) => {
      this.#settle = (...error) =>
        error.length > 0 ? reject(error[0]) : resolve(undefined);
    });
    this.#closed.catch(() => {});
    if (state.state === 'closed') this.#settle();
    else if (state.state === 'errored') this.#settle(state.storedError);
  }

  get closed(): Promise<undefined> {
    return this.#closed;
  }

  /** @internal */
  settleClosed(...error: unknown[]): void {
    this.#settle(...error);
  }

  read(): Promise<ReadResult<T>> {
    if (!this.#state) {
      return Promise.reject(new TypeError('This reader has been released'));
    }
    return this.#state.read();
  }

  cancel(reason?: unknown): Promise<void> {
    if (!this.#state) {
      return Promise.reject(new TypeError('This reader has been released'));
    }
    return this.#state.cancel(reason);
  }

  releaseLock(): void {
    const state = this.#state;
    if (!state) return;
    const released = new TypeError('This reader has been released');
    for (const request of state.readRequests.splice(0)) {
      request.reject(released);
    }
    if (state.state === 'readable') {
      this.#settle(released);
    } else {
      this.#closed = Promise.reject(released);
      this.#closed.catch(() => {});
    }
    state.reader = undefined;
    this.#state = undefined;
  }
}

export {
  ReadableStreamDefaultController as LynxReadableStreamController,
  ReadableStreamDefaultReader as LynxReadableStreamDefaultReader,
};

export class LynxReadableStream<R = Uint8Array> {
  constructor(
    source: UnderlyingSource<R> = {},
    strategy: QueuingStrategy<R> = {},
  ) {
    const highWaterMark =
      strategy.highWaterMark ?? (source.type === 'bytes' ? 0 : 1);
    if (Number.isNaN(highWaterMark) || highWaterMark < 0) {
      throw new RangeError(
        "Failed to construct 'ReadableStream': Cannot create a stream with a negative or NaN high-water mark",
      );
    }
    const controller: ReadableStreamDefaultController<R> =
      new ReadableStreamDefaultController<R>(() => state);
    const state: StreamState<R> = new StreamState<R>(
      source,
      highWaterMark,
      strategy.size ?? (() => 1),
      controller,
    );
    states.set(this, state);
    const started = source.start?.(controller);
    Promise.resolve(started).then(
      () => {
        state.started = true;
        state.pullIfNeeded();
      },
      (error) => state.error(error),
    );
  }

  get locked(): boolean {
    return stateOf(this).reader !== undefined;
  }

  getReader(
    options: { mode?: string } = {},
  ): ReadableStreamDefaultReader<R> {
    if (options.mode !== undefined) {
      throw new TypeError(
        `Failed to execute 'getReader' on 'ReadableStream': Lynx supports only default readers, not '${options.mode}' readers`,
      );
    }
    return new ReadableStreamDefaultReader(this);
  }

  cancel(reason?: unknown): Promise<void> {
    if (this.locked) {
      return Promise.reject(
        new TypeError(
          "Failed to execute 'cancel' on 'ReadableStream': Cannot cancel a locked stream",
        ),
      );
    }
    return stateOf(this).cancel(reason);
  }

  tee(): [LynxReadableStream<R>, LynxReadableStream<R>] {
    const reader = this.getReader();
    const controllers: ReadableStreamDefaultController<R>[] = [];
    const canceled = [false, false];
    const reasons: unknown[] = [];
    let reading: Promise<void> | undefined;
    const pull = () =>
      (reading ??= reader.read().then(
        (result) => {
          reading = undefined;
          controllers.forEach((controller, i) => {
            if (canceled[i]) return;
            if (result.done) controller.close();
            else controller.enqueue(result.value);
          });
        },
        (error) => controllers.forEach((controller) => controller.error(error)),
      ));
    const branch = (i: number) =>
      new LynxReadableStream<R>({
        start: (controller) => {
          controllers[i] = controller;
        },
        pull,
        cancel: (reason) => {
          canceled[i] = true;
          reasons[i] = reason;
          if (canceled[0] && canceled[1]) return reader.cancel(reasons);
          return undefined;
        },
      });
    return [branch(0), branch(1)];
  }

  values(
    options: { preventCancel?: boolean } = {},
  ): AsyncIterableIterator<R> {
    const reader = this.getReader();
    let finished = false;
    const finish = async (shouldCancel: boolean): Promise<void> => {
      if (finished) return;
      finished = true;
      if (shouldCancel && !options.preventCancel) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel errors during iterator teardown.
        }
      }
      reader.releaseLock();
    };
    const iterator: AsyncIterableIterator<R> = {
      next: async (): Promise<IteratorResult<R, undefined>> => {
        if (finished) return { done: true, value: undefined };
        try {
          const result = await reader.read();
          if (result.done) {
            await finish(false);
            return { done: true, value: undefined };
          }
          return { done: false, value: result.value };
        } catch (error) {
          await finish(false);
          throw error;
        }
      },
      return: async (): Promise<IteratorResult<R, undefined>> => {
        await finish(true);
        return { done: true, value: undefined };
      },
      [Symbol.asyncIterator]() {
        return iterator;
      },
    };
    return iterator;
  }

  [Symbol.asyncIterator](
    options: { preventCancel?: boolean } = {},
  ): AsyncIterableIterator<R> {
    return this.values(options);
  }

  static from<T>(
    iterable: Iterable<T> | AsyncIterable<T>,
  ): LynxReadableStream<T> {
    const iterator: Iterator<T> | AsyncIterator<T> =
      typeof (iterable as any)[Symbol.asyncIterator] === 'function'
        ? (iterable as AsyncIterable<T>)[Symbol.asyncIterator]()
        : (iterable as Iterable<T>)[Symbol.iterator]();
    return new LynxReadableStream<T>(
      {
        pull: async (controller) => {
          const result = await iterator.next();
          if (result.done) controller.close();
          else controller.enqueue(await result.value);
        },
        cancel: async (reason) => {
          await iterator.return?.(reason);
        },
      },
      { highWaterMark: 0 },
    );
  }
}

/** Installs `ReadableStream` globals on `target` when missing (or forced). */
export const installReadableStream = (
  target: Record<string, unknown> = globalThis as unknown as Record<
    string,
    unknown
  >,
  options: { force?: boolean } = {},
): void => {
  if (options.force || typeof target['ReadableStream'] !== 'function') {
    target['ReadableStream'] = LynxReadableStream;
  }
  if (
    options.force ||
    typeof target['ReadableStreamDefaultReader'] !== 'function'
  ) {
    target['ReadableStreamDefaultReader'] = ReadableStreamDefaultReader;
  }
  if (
    options.force ||
    typeof target['ReadableStreamDefaultController'] !== 'function'
  ) {
    target['ReadableStreamDefaultController'] = ReadableStreamDefaultController;
  }
};
