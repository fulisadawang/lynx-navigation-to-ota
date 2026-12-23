import { describe, expect, it, vi } from 'vitest';
import {
  installReadableStream,
  isDisturbed,
  LynxReadableStream,
  ReadableStreamDefaultController,
  ReadableStreamDefaultReader,
} from './index.js';

describe('web-standards LynxReadableStream', () => {
  it('enqueues, reads in order, tracks locked/disturbed state, and resolves closed', async () => {
    const stream = new LynxReadableStream<string>({
      start(controller) {
        expect(controller.desiredSize).toBe(1);
        controller.enqueue('chunk-1');
        expect(controller.desiredSize).toBe(0);
        controller.enqueue('chunk-2');
        controller.close();
      },
    });

    expect(stream.locked).toBe(false);
    expect(isDisturbed(stream)).toBe(false);

    const reader = stream.getReader();
    expect(stream.locked).toBe(true);
    expect(() => stream.getReader()).toThrow(TypeError);

    expect(await reader.read()).toEqual({ done: false, value: 'chunk-1' });
    expect(isDisturbed(stream)).toBe(true);
    expect(await reader.read()).toEqual({ done: false, value: 'chunk-2' });
    expect(await reader.read()).toEqual({ done: true, value: undefined });
    await expect(reader.closed).resolves.toBeUndefined();

    reader.releaseLock();
    expect(stream.locked).toBe(false);
    await expect(reader.read()).rejects.toThrow(/released/);
  });

  it('supports pull-based streaming and async iteration (for await + early break cancel)', async () => {
    const items = ['alpha', 'beta', 'gamma'];
    const onCancel = vi.fn();
    const stream = new LynxReadableStream<string>({
      pull(controller) {
        const next = items.shift();
        if (next === undefined) {
          controller.close();
        } else {
          controller.enqueue(next);
        }
      },
      cancel: onCancel,
    });

    const received: string[] = [];
    for await (const value of stream) {
      received.push(value);
    }
    expect(received).toEqual(['alpha', 'beta', 'gamma']);
    expect(stream.locked).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();

    // Early break cancels the underlying source
    const cancelSpy = vi.fn();
    let count = 0;
    const infinite = new LynxReadableStream<number>({
      pull(controller) {
        controller.enqueue(++count);
      },
      cancel: cancelSpy,
    });
    const taken: number[] = [];
    for await (const num of infinite) {
      taken.push(num);
      if (num === 2) break;
    }
    expect(taken).toEqual([1, 2]);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(infinite.locked).toBe(false);
  });

  it('propagates cancel reasons and controller errors to waiting readers', async () => {
    const cancelSpy = vi.fn();
    let ctrl!: ReadableStreamDefaultController<string>;
    const stream = new LynxReadableStream<string>({
      start(controller) {
        ctrl = controller;
      },
      cancel: cancelSpy,
    });

    const reader = stream.getReader();
    const pendingRead = reader.read();
    ctrl.enqueue('live');
    expect(await pendingRead).toEqual({ done: false, value: 'live' });

    await reader.cancel('user-abort');
    expect(cancelSpy).toHaveBeenCalledWith('user-abort');
    expect(await reader.read()).toEqual({ done: true, value: undefined });

    // Error propagation
    let errCtrl!: ReadableStreamDefaultController<string>;
    const failing = new LynxReadableStream<string>({
      start(controller) {
        errCtrl = controller;
      },
    });
    const errReader = failing.getReader();
    const waiting = errReader.read();
    const boom = new Error('stream failure');
    errCtrl.error(boom);
    await expect(waiting).rejects.toBe(boom);
    await expect(errReader.closed).rejects.toBe(boom);
  });

  it('supports tee(), ReadableStream.from(), and installReadableStream()', async () => {
    const source = LynxReadableStream.from(['a', 'b', 'c']);
    const [left, right] = source.tee();
    const leftOut: string[] = [];
    const rightOut: string[] = [];
    for await (const chunk of left) leftOut.push(chunk);
    for await (const chunk of right) rightOut.push(chunk);
    expect(leftOut).toEqual(['a', 'b', 'c']);
    expect(rightOut).toEqual(['a', 'b', 'c']);

    const target: Record<string, unknown> = {};
    installReadableStream(target);
    expect(target['ReadableStream']).toBe(LynxReadableStream);
    expect(target['ReadableStreamDefaultReader']).toBe(
      ReadableStreamDefaultReader,
    );
    expect(target['ReadableStreamDefaultController']).toBe(
      ReadableStreamDefaultController,
    );
  });
});
