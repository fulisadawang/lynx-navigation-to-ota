import { LynxElement, type ElementRef } from './react-lynx-element.js';
import { CANVAS_SOURCE, type CanvasSource } from './canvas-source.js';
import { getVideoFrameSize } from './webgl-bridge.js';

const isWeb = (): boolean => Boolean((globalThis as { __WEB__?: unknown }).__WEB__);

// A page-unique prefix for video ids, as canvas ids have (canvas-surface.ts):
// two LynxViews in one app each have their own JavaScript, and the shell's
// registry is the app's.
const ID_PREFIX = `v${Math.floor(Math.random() * 0x7fffffff).toString(36)}`;
let nextVideoId = 1;

/** HTMLMediaElement's readyState values. */
const HAVE_NOTHING = 0;
const HAVE_ENOUGH_DATA = 4;

/**
 * `<video>`: Lynx's video element, which can also be read as an image, as
 * an HTMLVideoElement can. `drawImage()` and `createPattern()` on a 2D
 * canvas, and WebGL's `texImage2D()` (three.js's VideoTexture), read the
 * frame it's showing.
 *
 * On iOS and Android the shell's video element (AngularLynxVideo.m,
 * VideoUI.kt) keeps the player's latest frame, which the canvas contexts
 * read by the video's id, as they read a canvas by its id, so the pixels
 * never travel through JavaScript. `videoWidth`, `videoHeight` and
 * `readyState` ask the shell for the frame it has; before the first frame
 * they're 0 and HAVE_NOTHING, and a canvas draws nothing from the video,
 * as a browser does. On Lynx for Web the element is the browser's own
 * HTMLVideoElement, which they read.
 */
export class LynxVideoElement extends LynxElement {
  /** The id that pairs this video with its native view. */
  readonly videoId: string;

  /**
   * HTMLMediaElement's readyState constants, as getters on the prototype
   * rather than fields every element would carry.
   */
  get HAVE_NOTHING(): number {
    return HAVE_NOTHING;
  }
  get HAVE_METADATA(): number {
    return 1;
  }
  get HAVE_CURRENT_DATA(): number {
    return 2;
  }
  get HAVE_FUTURE_DATA(): number {
    return 3;
  }
  get HAVE_ENOUGH_DATA(): number {
    return HAVE_ENOUGH_DATA;
  }

  constructor(element: ElementRef) {
    super(element);
    this.tagName = 'video';
    const existingId =
      typeof element.getAttribute === 'function'
        ? element.getAttribute('video-id')
        : undefined;
    this.videoId =
      typeof existingId === 'string' && existingId.length > 0
        ? existingId
        : `${ID_PREFIX}-${nextVideoId++}`;
    // Pairs the native view with the id the canvas contexts read it by.
    if (!isWeb()) this.setAttribute('video-id', this.videoId);
  }

  /**
   * The video as an image for the canvas contexts, by its id. A getter, on
   * the prototype: the frame's size is the shell's, and changes as the video
   * plays (a new source, a stream changing resolution). None on Lynx for
   * Web, where the browser's canvas reads the browser's video.
   */
  get [CANVAS_SOURCE](): CanvasSource | undefined {
    if (isWeb()) return undefined;
    const videoId = this.videoId;
    const { width, height } = getVideoFrameSize(videoId);
    return {
      canvasId: videoId,
      width,
      height,
      readable: true,
      video: true,
      // The shell reads the frame when the context's calls run.
      flush: () => {},
    };
  }

  get #dom(): HTMLVideoElement {
    return this.element as unknown as HTMLVideoElement;
  }

  /**
   * The width of the frame the video shows, in pixels; 0 before the first.
   */
  get videoWidth(): number {
    return isWeb()
      ? this.#dom.videoWidth
      : getVideoFrameSize(this.videoId).width;
  }

  /**
   * The height of the frame the video shows, in pixels; 0 before the first.
   */
  get videoHeight(): number {
    return isWeb()
      ? this.#dom.videoHeight
      : getVideoFrameSize(this.videoId).height;
  }

  /**
   * HAVE_ENOUGH_DATA once the shell has a frame of the video, HAVE_NOTHING
   * before. three.js's VideoTexture uploads a frame each render while it's at
   * least HAVE_CURRENT_DATA. Lynx's player doesn't say how much it has
   * buffered, so the states between aren't told apart.
   */
  get readyState(): number {
    if (isWeb()) return this.#dom.readyState;
    return getVideoFrameSize(this.videoId).width > 0
      ? HAVE_ENOUGH_DATA
      : HAVE_NOTHING;
  }
}
