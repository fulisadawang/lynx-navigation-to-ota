import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureCanvasRuntime,
  LynxBlob,
  LynxCanvasElement,
  LynxVideoElement,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
  wrapVideo,
} from './index.js';
import { setVideoFrameSizeForTesting } from './runtime/webgl-bridge.js';
import type { MainThreadElementLike } from './index.js';

const createFakeElement = (
  initialAttrs: Record<string, unknown> = {},
): MainThreadElementLike & {
  attrs: Map<string, unknown>;
  styles: Map<string, string>;
} => {
  const attrs = new Map<string, unknown>(Object.entries(initialAttrs));
  const styles = new Map<string, string>();
  return {
    attrs,
    styles,
    setAttribute(name, value) {
      attrs.set(name, value);
    },
    getAttribute(name) {
      return attrs.get(name);
    },
    setStyleProperty(name, value) {
      styles.set(name, value);
    },
    setStyleProperties(record) {
      for (const [k, v] of Object.entries(record)) styles.set(k, v);
    },
    async invoke() {
      return null;
    },
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ReactLynx canvas entrypoint (index.ts)', () => {
  it('installs complete globals including rAF/cAF fallback, atob/btoa, Blob, document.createElement, and ResizeObserver', () => {
    const target: Record<string, any> = {};
    ensureCanvasRuntime(target);
    expect(typeof target['performance'].now).toBe('function');
    expect(typeof target['devicePixelRatio']).toBe('number');
    expect(typeof target['ResizeObserver']).toBe('function');
    expect(target['self']).toBe(target);
    expect(typeof target['document'].createElement).toBe('function');
    expect(typeof target['requestAnimationFrame']).toBe('function');
    expect(typeof target['cancelAnimationFrame']).toBe('function');
    expect(typeof target['atob']).toBe('function');
    expect(typeof target['btoa']).toBe('function');
    expect(target['Blob']).toBe(LynxBlob);
    expect(target['atob'](target['btoa']('lynx'))).toBe('lynx');
  });

  it('uses lynx.requestAnimationFrame when available and falls back to setTimeout(16) otherwise', () => {
    vi.useFakeTimers();
    try {
      const targetNoLynx: Record<string, any> = {};
      vi.stubGlobal('lynx', undefined);
      ensureCanvasRuntime(targetNoLynx);
      const cb = vi.fn();
      const id = targetNoLynx['requestAnimationFrame'](cb);
      vi.advanceTimersByTime(16);
      expect(cb).toHaveBeenCalledOnce();
      const cancelled = vi.fn();
      const cancelId = targetNoLynx['requestAnimationFrame'](cancelled);
      targetNoLynx['cancelAnimationFrame'](cancelId);
      vi.advanceTimersByTime(32);
      expect(cancelled).not.toHaveBeenCalled();
      expect(id).toBeDefined();

      const lynxRaf = vi.fn((fn: (ts?: number) => void) => {
        fn(42);
        return 7;
      });
      const lynxCaf = vi.fn();
      vi.stubGlobal('lynx', {
        requestAnimationFrame: lynxRaf,
        cancelAnimationFrame: lynxCaf,
      });
      const targetWithLynx: Record<string, any> = {};
      ensureCanvasRuntime(targetWithLynx);
      const cb2 = vi.fn();
      expect(targetWithLynx['requestAnimationFrame'](cb2)).toBe(7);
      expect(cb2).toHaveBeenCalledWith(42);
      targetWithLynx['cancelAnimationFrame'](7);
      expect(lynxCaf).toHaveBeenCalledWith(7);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shares wrapCanvas and notifyLayout state across distinct MainThread.Element handles and supports no-op setPointerCapture', async () => {
    const el1 = createFakeElement();
    // Simulate layout arriving before wrapCanvas via event.currentTarget
    notifyLayout(el1, { params: { left: 0, top: 0, width: 300, height: 220 } });
    const canvasId = el1.attrs.get('canvas-id') as string;
    expect(canvasId).toMatch(/^c[0-9a-z]+-\d+$/);

    const el2 = createFakeElement({ 'canvas-id': canvasId });
    const canvas = wrapCanvas(el2);
    expect(canvas).toBeInstanceOf(LynxCanvasElement);
    expect(canvas.clientWidth).toBe(300);
    expect(canvas.clientHeight).toBe(220);

    const observed = vi.fn();
    const observer = new ResizeObserver(observed);
    observer.observe(canvas as unknown as Element);
    await Promise.resolve();
    expect(observed).toHaveBeenCalledOnce();
    expect(observed.mock.calls[0]![0][0].contentRect).toMatchObject({
      width: 300,
      height: 220,
    });
    observer.disconnect();

    expect(() => canvas.setPointerCapture(1)).not.toThrow();
    expect(() => canvas.releasePointerCapture(1)).not.toThrow();
    expect(canvas.hasPointerCapture(1)).toBe(false);
    releaseCanvas(canvas);
  });

  it('wraps <video> elements via wrapVideo, assigns or adopts video-id, and queries videoWidth/videoHeight', () => {
    setVideoFrameSizeForTesting((videoId) =>
      videoId === 'v-preset-1'
        ? { width: 32, height: 64 }
        : { width: 640, height: 360 },
    );
    try {
      const freshEl = createFakeElement();
      const video1 = wrapVideo(freshEl);
      expect(video1).toBeInstanceOf(LynxVideoElement);
      expect(video1.videoId).toMatch(/^v[0-9a-z]+-\d+$/);
      expect(freshEl.attrs.get('video-id')).toBe(video1.videoId);
      expect(wrapVideo(freshEl)).toBe(video1);
      expect(video1.videoWidth).toBe(640);
      expect(video1.videoHeight).toBe(360);

      const presetEl = createFakeElement({ 'video-id': 'v-preset-1' });
      const video2 = wrapVideo(presetEl);
      expect(video2.videoId).toBe('v-preset-1');
      expect(video2.videoWidth).toBe(32);
      expect(video2.videoHeight).toBe(64);
    } finally {
      setVideoFrameSizeForTesting(undefined);
    }
  });
});
