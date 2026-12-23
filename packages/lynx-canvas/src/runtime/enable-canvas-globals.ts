import {
  installCanvasInstanceClasses,
  installResizeObserver,
} from './dom-globals.js';

/**
 * Gives the app `ProgressEvent`, `HTMLCanvasElement`, `HTMLVideoElement`,
 * `WebGL2RenderingContext`, `WebGLRenderingContext` and WebGL2's object
 * classes (`WebGLTexture` and the rest) as globals, where the main thread has
 * none of its own (see installCanvasInstanceClasses). three.js and WebGL
 * libraries check what they're given against them.
 *
 * Apps don't call this: the build plugin calls it at the top of every
 * main-thread module that names one of them, as an `instanceof` or a
 * `typeof` of one must. They were in every app's main-thread script, which
 * PrimJS reads whole as it loads it, so every app paid for them in memory
 * (#707). A module that reaches one by a name built at runtime
 * (`globalThis['HTML' + 'CanvasElement']`) can call this first. Calling it
 * again changes nothing.
 */
export const ɵenableCanvasGlobals = (): void => {
  installCanvasInstanceClasses(globalThis as unknown as Record<string, any>);
};

/**
 * Gives the app a `ResizeObserver` that observes a template's elements (see
 * installResizeObserver), as angular-three and ngxtension size a canvas by.
 *
 * Apps don't call this: the build plugin calls it at the top of every
 * main-thread module that names `ResizeObserver`, so the apps that never
 * observe a size leave it out of their main-thread script (#707). Calling it
 * again changes nothing.
 */
export const ɵenableResizeObserver = (): void => {
  installResizeObserver(globalThis as unknown as Record<string, any>);
};
