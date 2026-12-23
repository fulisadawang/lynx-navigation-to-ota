import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeWebGLBridge,
  type FakeWebGLBridge,
} from '../testing/fake-webgl-bridge.js';
import type { ElementRef } from './react-lynx-element.js';
import { LynxCanvasElement } from './canvas-element.js';
import { setWebGL2ContextFactory } from './canvas-surface.js';
import {
  installCanvasInstanceClasses,
  LynxWebGL2RenderingContextGlobal,
} from './dom-globals.js';
import { WEBGL2_CONSTANTS as GL } from './webgl-constants.js';
import { ɵenableWebGL2 } from './enable-webgl2.js';
import { setWebGLBridgeForTesting } from './webgl-bridge.js';
import { LynxWebGL2RenderingContext } from './webgl2-context.js';
import {
  LynxWebGLActiveInfo,
  LynxWebGLShaderPrecisionFormat,
  LynxWebGLUniformLocation,
} from './webgl-objects.js';

const canvasWithBridge = (): {
  canvas: LynxCanvasElement;
  bridge: FakeWebGLBridge;
} => {
  const bridge = createFakeWebGLBridge();
  setWebGLBridgeForTesting(bridge);
  globalThis.__GetElementUniqueID = vi.fn(() => 1);
  globalThis.__SetAttribute = vi.fn();
  globalThis.__AddEvent = vi.fn();
  globalThis.__SetDataset = vi.fn();
  globalThis.__InvokeUIMethod = vi.fn();
  return { canvas: new LynxCanvasElement({} as ElementRef), bridge };
};

afterEach(() => {
  setWebGLBridgeForTesting(undefined);
  setWebGL2ContextFactory(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ɵenableWebGL2', () => {
  it('gives a canvas its WebGL2 context, with the attributes it asked for', () => {
    const { canvas, bridge } = canvasWithBridge();
    ɵenableWebGL2();
    // A second module that names 'webgl2' calls it again.
    ɵenableWebGL2();
    const gl = canvas.getContext('webgl2', {
      alpha: false,
    }) as LynxWebGL2RenderingContext;
    expect(gl).toBeInstanceOf(LynxWebGL2RenderingContext);
    expect(gl.canvas).toBe(canvas);
    expect(gl.getContextAttributes()).toMatchObject({ alpha: false });
    expect(bridge.create).toHaveBeenCalledTimes(1);
  });

  it('makes the context an instance of the WebGL2RenderingContext global, which it gives the constants', () => {
    const { canvas } = canvasWithBridge();
    const target: Record<string, any> = {};
    installCanvasInstanceClasses(target);
    ɵenableWebGL2();
    const gl = canvas.getContext('webgl2');
    expect(gl instanceof target['WebGL2RenderingContext']).toBe(true);
    expect(gl instanceof target['WebGLRenderingContext']).toBe(false);
    expect(target['WebGL2RenderingContext']).toBe(
      LynxWebGL2RenderingContextGlobal,
    );
    expect(target['WebGL2RenderingContext'].FLOAT).toBe(GL.FLOAT);
    expect(target['WebGL2RenderingContext'].TEXTURE_2D).toBe(GL.TEXTURE_2D);
  });

  it('makes the objects the context hands out instances of the WebGL object globals', () => {
    const { canvas } = canvasWithBridge();
    const target: Record<string, any> = {};
    installCanvasInstanceClasses(target);
    ɵenableWebGL2();
    const gl = canvas.getContext('webgl2') as LynxWebGL2RenderingContext;
    const program = gl.createProgram();
    const made: Record<string, unknown> = {
      WebGLBuffer: gl.createBuffer(),
      WebGLFramebuffer: gl.createFramebuffer(),
      WebGLRenderbuffer: gl.createRenderbuffer(),
      WebGLTexture: gl.createTexture(),
      WebGLProgram: program,
      WebGLShader: gl.createShader(GL.VERTEX_SHADER),
      WebGLVertexArrayObject: gl.createVertexArray(),
      WebGLQuery: gl.createQuery(),
      WebGLSampler: gl.createSampler(),
      WebGLSync: gl.fenceSync(GL.SYNC_GPU_COMMANDS_COMPLETE, 0),
      WebGLTransformFeedback: gl.createTransformFeedback(),
      // These three need a linked program's reflection, or the shell's
      // precisions: their classes are what the context returns them as.
      WebGLUniformLocation: new LynxWebGLUniformLocation(program, 0, 0),
      WebGLActiveInfo: new LynxWebGLActiveInfo('color', 1, GL.FLOAT_VEC4),
      WebGLShaderPrecisionFormat: new LynxWebGLShaderPrecisionFormat(
        127,
        127,
        23,
      ),
    };
    for (const [name, value] of Object.entries(made)) {
      expect(value, name).not.toBeNull();
      expect(value instanceof target[name], name).toBe(true);
      // A texture isn't a buffer, as in a browser.
      const other = name === 'WebGLBuffer' ? 'WebGLTexture' : 'WebGLBuffer';
      expect(value instanceof target[other], name).toBe(false);
    }
    expect(gl instanceof target['WebGLTexture']).toBe(false);
  });

  it('leaves a canvas without a WebGL2 context until it’s called, and says so once', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { canvas, bridge } = canvasWithBridge();
    const failed = vi.fn();
    canvas.addEventListener('webglcontextcreationerror', failed);
    expect(canvas.getContext('webgl2')).toBeNull();
    expect(canvas.getContext('webgl2')).toBeNull();
    expect(bridge.create).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledTimes(2);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("names 'webgl2'"),
    );
    ɵenableWebGL2();
    expect(canvas.getContext('webgl2')).toBeInstanceOf(
      LynxWebGL2RenderingContext,
    );
  });

  it('does nothing on Lynx for Web, where the canvas is the browser’s', () => {
    vi.stubGlobal('__WEB__', true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    ɵenableWebGL2();
    vi.stubGlobal('__WEB__', false);
    const { canvas } = canvasWithBridge();
    expect(canvas.getContext('webgl2')).toBeNull();
  });
});
