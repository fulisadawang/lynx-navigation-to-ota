import type { MainThread } from '@lynx-js/types'
import {
  ensureCanvasRuntime,
  releaseCanvas,
  wrapCanvas,
  wrapVideo,
  type LynxVideoElement,
} from '../../native-elements/canvas/index.js'

/** A 1x1 cyan PNG (0, 255, 255). */
const CYAN_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+P//PwAF/wL+Xg47rQAAAABJRU5ErkJggg=='

/**
 * Expected Bitmap check reads from AngularLynx packages/e2e/fixtures/canvas.ts.
 */
const BITMAP_READS = [
  '0,128,0,255 255,0,0,255 0,0,255,255 0,0,0,0 255,0,0,255 255,0,0,255 0,0,0,0 none',
  '0,255,0,255 255,0,0,255 255,0,0,255 0,255,0,255',
  '0,0,255,255 0,0,0,0 255,0,0,255',
  '0,255,255,255 0,0,0,0 0,255,255,255',
  '255,0,0,255 0 2x1 2x1 2x1 255,0,0,255 0,0,0,0',
].join(' ')

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform vec4 tint;
out vec4 color;
void main() {
  color = texture(image, uv) * tint;
}`

/** Which video a video check reads: the one shown, or the one with `display: none`. */
export type VideoCheck = 'shown' | 'hidden'

/**
 * A video pixel's color by name: a video's colors are near, not exact,
 * after its YUV encoding.
 */
function colorName({ 0: r, 1: g, 2: b }: ArrayLike<number>): string {
  return r > 180 && g < 80 && b < 80
    ? 'red'
    : b > 180 && r < 80 && g < 80
      ? 'blue'
      : `${r} ${g} ${b}`
}

/**
 * "sub-ms" if `performance.now()` reads in fractions of a millisecond, "ms"
 * if it steps in whole ones.
 */
function clockResolution(): string {
  let last = performance.now()
  let fractional = last % 1 !== 0
  for (let moves = 0, reads = 0; moves < 20 && reads < 1_000_000; reads++) {
    const now = performance.now()
    if (now === last) continue
    moves++
    last = now
    if (now % 1 !== 0) fractional = true
  }
  return fractional ? 'sub-ms' : 'ms'
}

function shadowComposites(): string {
  const cases: [GlobalCompositeOperation, string, number[]][] = [
    ['copy', 'grayscale(1)', [18, 18, 18, 255]],
    ['copy', 'none', [0, 0, 255, 255]],
    ['source-in', 'none', [0, 0, 0, 0]],
    ['source-out', 'none', [0, 0, 255, 255]],
    ['destination-in', 'none', [0, 0, 0, 0]],
    ['destination-atop', 'none', [0, 0, 255, 255]],
  ]
  const near = (actual: number[], expected: number[]) =>
    actual.every((value, index) => Math.abs(value - expected[index]) <= 2)
  let ok = true
  const reads = cases.map(([operation, filter, square]) => {
    const canvas = document.createElement('canvas')
    canvas.width = 12
    canvas.height = 4
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(0, 128, 0)'
    context.fillRect(0, 0, 12, 4)
    context.filter = filter
    context.globalCompositeOperation = operation
    context.shadowColor = 'rgb(255, 0, 0)'
    context.shadowOffsetX = 6
    context.fillStyle = 'rgb(0, 0, 255)'
    context.fillRect(1, 1, 2, 2)
    const squareRead = Array.from(context.getImageData(1, 1, 1, 1).data)
    const shadowRead = Array.from(context.getImageData(7, 1, 1, 1).data)
    ok &&= near(squareRead, square) && near(shadowRead, [0, 0, 0, 0])
    return `${operation}:${squareRead.join(',')}/${shadowRead.join(',')}`
  })

  const far = document.createElement('canvas').getContext('2d')!
  far.canvas.width = 12
  far.canvas.height = 4
  far.fillStyle = 'rgb(0, 128, 0)'
  far.fillRect(0, 0, 12, 4)
  far.globalCompositeOperation = 'source-in'
  far.shadowColor = 'rgb(255, 0, 0)'
  far.shadowOffsetX = 400
  far.fillStyle = 'rgb(0, 0, 255)'
  far.fillRect(-396, 0, 408, 4)
  const farReads = [1, 6].map((x) =>
    Array.from(far.getImageData(x, 1, 1, 1).data),
  )
  ok &&=
    near(farReads[0], [0, 0, 0, 0]) && near(farReads[1], [0, 0, 255, 255])
  return ok ? 'ok' : [...reads, `far:${farReads.join('/')}`].join(' ')
}

function drawFilters(): string {
  const make = (width: number, height: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d')!
  }
  const pixel = (context: CanvasRenderingContext2D, x: number, y: number) =>
    Array.from(context.getImageData(x, y, 1, 1).data)

  const gray = make(2, 2)
  gray.filter = 'grayscale(1)'
  gray.filter = 'nope'
  gray.fillStyle = 'rgb(255, 0, 0)'
  gray.fillRect(0, 0, 2, 2)
  const grayRead = pixel(gray, 0, 0)

  const shadow = make(6, 2)
  shadow.filter = 'drop-shadow(3px 0 blue)'
  shadow.fillStyle = 'rgb(255, 0, 0)'
  shadow.fillRect(0, 0, 2, 2)
  const shadowReads = [pixel(shadow, 0, 0), pixel(shadow, 4, 0)]

  const faded = make(2, 2)
  faded.globalAlpha = 0.5
  faded.filter = 'drop-shadow(0 0 red)'
  faded.fillStyle = 'rgb(0, 0, 255)'
  faded.fillRect(0, 0, 2, 2)
  const fadedAlpha = pixel(faded, 0, 0)[3]

  const offCanvas = make(8, 2)
  offCanvas.filter = 'grayscale(1)'
  offCanvas.shadowColor = 'rgb(255, 0, 0)'
  offCanvas.shadowOffsetX = 6
  offCanvas.fillRect(-4, 0, 4, 2)
  const offCanvasRead = pixel(offCanvas, 3, 0)

  const farReads = [false, true].map((filtered) => {
    const far = make(8, 8)
    if (filtered) far.filter = 'grayscale(1)'
    far.shadowColor = 'rgb(255, 0, 0)'
    far.shadowOffsetX = 10000
    far.fillRect(-10000, 0, 4, 8)
    return pixel(far, 1, 4)
  })

  const cornerReads = [true, false].flatMap((filtered) => {
    const corner = make(8, 8)
    if (filtered) corner.filter = 'grayscale(1)'
    corner.shadowColor = 'rgb(255, 0, 0)'
    corner.shadowOffsetX = 4
    corner.shadowOffsetY = 4
    corner.fillStyle = 'rgba(0, 0, 0, 0.5)'
    corner.fillRect(-4, -4, 6, 6)
    return [pixel(corner, 1, 1), pixel(corner, 4, 4)]
  })

  const wideBlurRead = (() => {
    const wide = make(8, 8)
    wide.filter = 'grayscale(1)'
    wide.shadowColor = 'rgb(255, 0, 0)'
    wide.shadowBlur = 400
    wide.shadowOffsetX = -100
    wide.fillRect(-250, -256, 80, 520)
    return pixel(wide, 1, 4)
  })()

  const widerReads = [
    (() => {
      const wider = make(100, 100)
      wider.filter = 'grayscale(1)'
      wider.shadowColor = 'rgb(255, 0, 0)'
      wider.shadowBlur = 1000
      wider.fillRect(-1000, -1000, 700, 2000)
      return [pixel(wider, 0, 50), pixel(wider, 99, 50)]
    })(),
    ...['blur(300px)', 'drop-shadow(0 0 300px red)'].map((filter) => {
      const wider = make(100, 100)
      wider.filter = filter
      wider.fillRect(-2000, -2000, 1700, 4000)
      return [pixel(wider, 0, 50), pixel(wider, 99, 50)]
    }),
    ...[
      ['blur(300px) drop-shadow(20000px 0 0 red)', -2000],
      ['drop-shadow(2000px 0 300px red)', -4000],
    ].map(([filter, left]) => {
      const wider = make(100, 100)
      wider.filter = filter as string
      wider.fillRect(left as number, -2000, 1700, 4000)
      return [pixel(wider, 0, 50), pixel(wider, 99, 50)]
    }),
  ]
  const widerExpected = [
    [255, 0, 0, 64, 49],
    [0, 0, 0, 38, 21],
    [255, 0, 0, 39, 21],
    [0, 0, 0, 38, 21],
    [255, 0, 0, 39, 21],
  ]

  const farShadowReads = [
    'drop-shadow(1000px 0 0 red)',
    'drop-shadow(1000px 0 0 red) drop-shadow(0 1000px 0 blue)',
  ].map((filter, index) => {
    const moved = make(8, 8)
    moved.filter = filter
    moved.fillRect(-1000, index === 0 ? 0 : -1000, 4, index === 0 ? 8 : 4)
    return [pixel(moved, 1, index === 0 ? 4 : 1), pixel(moved, 5, 5)]
  })

  const halfShadowReads = (() => {
    const moved = make(8, 8)
    moved.filter = 'drop-shadow(1000.5px 0 0 red)'
    moved.fillRect(-1000, 0, 4, 8)
    return [pixel(moved, 0, 4), pixel(moved, 4, 4)]
  })()

  const fadedShadowReads = (() => {
    const fadedShadow = make(6, 2)
    fadedShadow.globalAlpha = 0.5
    fadedShadow.shadowColor = 'rgb(255, 0, 0)'
    fadedShadow.shadowOffsetX = 3
    fadedShadow.fillStyle = 'rgb(0, 0, 255)'
    fadedShadow.fillRect(0, 0, 2, 2)
    return [pixel(fadedShadow, 3, 0), pixel(fadedShadow, 4, 1)]
  })()

  const green = document.createElement('canvas')
  green.width = 2
  green.height = 2
  const greenContext = green.getContext('2d')!
  greenContext.fillStyle = 'rgb(0, 128, 0)'
  greenContext.fillRect(0, 0, 2, 2)
  const ownColorReads = (['image', 'gradient', 'pattern'] as const).map(
    (kind) => {
      const cast = make(6, 2)
      cast.shadowColor = 'rgb(255, 0, 0)'
      cast.shadowOffsetX = 3
      if (kind === 'image') {
        cast.drawImage(green, 0, 0)
      } else {
        if (kind === 'gradient') {
          const gradient = cast.createLinearGradient(0, 0, 2, 0)
          gradient.addColorStop(0, 'rgb(0, 128, 0)')
          gradient.addColorStop(1, 'rgb(0, 128, 0)')
          cast.fillStyle = gradient
        } else {
          cast.fillStyle = cast.createPattern(green, 'repeat')!
        }
        cast.fillRect(0, 0, 2, 2)
      }
      return [pixel(cast, 0, 0), pixel(cast, 4, 0)]
    },
  )

  const far = make(8, 2)
  far.shadowColor = 'rgb(255, 0, 0)'
  far.shadowOffsetX = 303
  far.drawImage(green, -300, 0, 4, 2)
  const farImageReads = [pixel(far, 1, 0), pixel(far, 5, 0)]

  const blur = make(12, 12)
  blur.filter = 'blur(2px)'
  blur.fillRect(0, 0, 6, 12)
  const edge = pixel(blur, 6, 6)[3]

  const near = (actual: number[], expected: number[]) =>
    actual.every((value, index) => Math.abs(value - expected[index]) <= 2)
  const ok =
    gray.filter === 'grayscale(1)' &&
    near(grayRead, [54, 54, 54, 255]) &&
    near(shadowReads[0], [255, 0, 0, 255]) &&
    near(shadowReads[1], [0, 0, 255, 255]) &&
    Math.abs(fadedAlpha - 191) <= 3 &&
    near(offCanvasRead, [255, 0, 0, 255]) &&
    farReads.every((read) => near(read, [255, 0, 0, 255])) &&
    cornerReads.every((read, index) =>
      read.every(
        (value, channel) =>
          Math.abs(
            value -
              (index % 2 === 0 ? [85, 0, 0, 191] : [255, 0, 0, 128])[channel],
          ) <= 4,
      ),
    ) &&
    wideBlurRead[0] >= 200 &&
    wideBlurRead[1] <= 2 &&
    wideBlurRead[2] <= 2 &&
    wideBlurRead[3] > 0 &&
    wideBlurRead[3] <= 40 &&
    widerReads.every(([edgeRead, across], index) => {
      const [r, g, b, alpha, acrossAlpha] = widerExpected[index]
      const close = (actual: number[], expected: number[], within: number) =>
        actual.every((value, at) => Math.abs(value - expected[at]) <= within)
      return (
        close(edgeRead, [r, g, b, alpha], 8) &&
        close(across, [r, g, b, acrossAlpha], 12)
      )
    }) &&
    near(farShadowReads[0][0], [255, 0, 0, 255]) &&
    near(farShadowReads[1][0], [0, 0, 255, 255]) &&
    farShadowReads.every(([, beside]) => beside[3] === 0) &&
    halfShadowReads.every((read) =>
      read.every(
        (value, channel) => Math.abs(value - [255, 0, 0, 128][channel]) <= 4,
      ),
    ) &&
    fadedShadowReads.every((read) => near(read, [255, 0, 0, 128])) &&
    ownColorReads.every(
      ([shape, cast]) =>
        near(shape, [0, 128, 0, 255]) && near(cast, [255, 0, 0, 255]),
    ) &&
    farImageReads[0][3] === 0 &&
    near(farImageReads[1], [255, 0, 0, 255]) &&
    edge >= 64 &&
    edge <= 160
  const composites = shadowComposites()
  return ok && composites === 'ok'
    ? 'ok'
    : [
        gray.filter,
        grayRead,
        ...shadowReads,
        fadedAlpha,
        offCanvasRead,
        ...farReads,
        ...cornerReads,
        wideBlurRead,
        ...widerReads.flat(),
        ...farShadowReads.flat(),
        ...halfShadowReads,
        ...fadedShadowReads,
        ...ownColorReads.flat(),
        ...farImageReads,
        edge,
        composites,
      ].join(' ')
}

function draw2D(gl: WebGL2RenderingContext, program: WebGLProgram): string {
  const square = document.createElement('canvas')
  square.width = 2
  square.height = 2
  const squareContext = square.getContext('2d')
  if (!squareContext) return 'none'
  squareContext.fillStyle = 'rgb(0, 128, 0)'
  squareContext.fillRect(0, 0, 2, 2)
  const target = document.createElement('canvas')
  target.width = 4
  target.height = 4
  const context = target.getContext('2d')!
  context.scale(2, 2)
  context.imageSmoothingEnabled = false
  context.drawImage(square, 0, 0)
  const read = Array.from(context.getImageData(1, 1, 1, 1).data).join(',')

  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, target)
  gl.uniform4f(gl.getUniformLocation(program, 'tint'), 1, 1, 1, 1)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const pixel = new Uint8Array(4)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  const uploaded = Array.from(pixel).join(',')
  const reads = read === uploaded ? read : `${read} / ${uploaded}`
  return `${reads} filter ${drawFilters()}`
}

async function cropBitmaps(): Promise<string[]> {
  const target = document.createElement('canvas')
  target.width = 1
  target.height = 1
  const context = target.getContext('2d')!
  const pixel = (bitmap: ImageBitmap, x: number, y: number) => {
    context.clearRect(0, 0, 1, 1)
    context.drawImage(bitmap, x, y, 1, 1, 0, 0, 1, 1)
    return Array.from(context.getImageData(0, 0, 1, 1).data).join(',')
  }

  const stripes = new ImageData(
    new Uint8ClampedArray([0, 255, 0, 255, 255, 0, 0, 255]),
    1,
    2,
  )
  const ofData = await createImageBitmap(stripes)
  const flipped = await createImageBitmap(ofData, {
    imageOrientation: 'flipY',
  })
  const bottom = await createImageBitmap(ofData, 0, 1, 1, 1)
  const reads = [
    pixel(ofData, 0, 0),
    pixel(flipped, 0, 0),
    pixel(bottom, 0, 0),
    pixel(ofData, 0, 0),
  ]

  const source = new OffscreenCanvas(2, 1)
  const sourceContext = source.getContext('2d')!
  sourceContext.fillStyle = 'rgb(255, 0, 0)'
  sourceContext.fillRect(0, 0, 1, 1)
  sourceContext.fillStyle = 'rgb(0, 0, 255)'
  sourceContext.fillRect(1, 0, 1, 1)
  const right = await createImageBitmap(source, 2, 0, -1, 1)
  const shifted = await createImageBitmap(source, -1, 0, 2, 1)
  reads.push(pixel(right, 0, 0), pixel(shifted, 0, 0), pixel(shifted, 1, 0))

  const png = Uint8Array.from(atob(CYAN_PNG), (c) => c.charCodeAt(0))
  const wide = await createImageBitmap(
    new Blob([png], { type: 'image/png' }),
    0,
    0,
    2,
    1,
  )
  reads.push(pixel(wide, 0, 0), pixel(wide, 1, 0))

  const image = new Image()
  image.src = `data:image/png;base64,${CYAN_PNG}`
  await image.decode()
  reads.push(pixel(await createImageBitmap(image, 0, 0, 1, 1), 0, 0))
  return reads
}

async function drawBitmaps(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  webglCanvas: HTMLCanvasElement,
  shownCanvas: HTMLCanvasElement,
): Promise<string> {
  const ofWebGL = createImageBitmap(webglCanvas)
  const source = new OffscreenCanvas(2, 2)
  const sourceContext = source.getContext('2d')!
  sourceContext.fillStyle = 'rgb(255, 0, 0)'
  sourceContext.fillRect(0, 0, 2, 2)
  const red = createImageBitmap(source)
  sourceContext.fillStyle = 'rgb(0, 0, 255)'
  sourceContext.fillRect(0, 0, 2, 2)
  const blue = source.transferToImageBitmap()
  const cleared = Array.from(sourceContext.getImageData(0, 0, 1, 1).data)

  const target = document.createElement('canvas')
  target.width = 1
  target.height = 1
  const context = target.getContext('2d')!
  const read = (bitmap: ImageBitmap | OffscreenCanvas) => {
    context.clearRect(0, 0, 1, 1)
    context.drawImage(bitmap, 0, 0, 1, 1)
    return Array.from(context.getImageData(0, 0, 1, 1).data).join(',')
  }
  const redBitmap = await red
  const reads = [
    read(await ofWebGL),
    read(redBitmap),
    read(blue),
    cleared.join(','),
  ]

  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    redBitmap,
  )
  gl.uniform4f(gl.getUniformLocation(program, 'tint'), 1, 1, 1, 1)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const pixel = new Uint8Array(4)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  reads.push(Array.from(pixel).join(','))

  const glSource = new OffscreenCanvas(1, 1)
  const glSourceContext = glSource.getContext('webgl2')
  if (!glSourceContext) return 'no WebGL2 OffscreenCanvas'
  glSourceContext.clearColor(1, 0, 0, 1)
  glSourceContext.clear(glSourceContext.COLOR_BUFFER_BIT)
  glSourceContext.drawBuffers([glSourceContext.NONE])
  const transferred = glSource.transferToImageBitmap()
  const after = new Uint8Array(4)
  glSourceContext.readPixels(
    0,
    0,
    1,
    1,
    glSourceContext.RGBA,
    glSourceContext.UNSIGNED_BYTE,
    after,
  )
  const drawBuffer = glSourceContext.getParameter(glSourceContext.DRAW_BUFFER0)
  reads.push(
    read(transferred),
    Array.from(after).join(','),
    drawBuffer === glSourceContext.NONE ? 'none' : `${drawBuffer}`,
    ...(await cropBitmaps()),
  )

  const redFrame = (width: number, height: number) => {
    const frame = new OffscreenCanvas(width, height)
    const frameContext = frame.getContext('2d')!
    frameContext.fillStyle = 'rgb(255, 0, 0)'
    frameContext.fillRect(0, 0, width, height)
    return frame.transferToImageBitmap()
  }

  const shownOffscreen = new OffscreenCanvas(4, 4)
  const renderer = shownOffscreen.getContext('bitmaprenderer')
  if (!renderer) return 'no bitmaprenderer'
  const handed = redFrame(2, 1)
  renderer.transferFromImageBitmap(handed)
  reads.push(read(shownOffscreen), `${handed.width}`)
  const size = (bitmap: ImageBitmap) => `${bitmap.width}x${bitmap.height}`
  reads.push(
    size(await createImageBitmap(shownOffscreen)),
    size(shownOffscreen.transferToImageBitmap()),
    size(shownOffscreen.transferToImageBitmap()),
  )
  renderer.transferFromImageBitmap(redFrame(2, 1))
  reads.push(read(shownOffscreen))
  renderer.transferFromImageBitmap(null)
  reads.push(read(shownOffscreen))
  const shownRenderer = shownCanvas.getContext('bitmaprenderer')
  if (!shownRenderer) return 'no bitmaprenderer on <canvas>'
  shownRenderer.transferFromImageBitmap(redFrame(2, 2))

  const all = reads.join(' ')
  return all === BITMAP_READS ? 'ok' : all
}

export interface CanvasE2ECallbacks {
  onWebGL: (result: string) => void
  on2D: (result: string) => void
  onBitmap: (result: string) => void
  onClock: (result: string) => void
  onVideo: (result: string) => void
}

export interface CanvasE2EController {
  onVideoFirstFrame: (check: VideoCheck) => void
  onVideoError: (check: VideoCheck, detail?: string) => void
  dispose: () => void
}

export function runCanvasE2E(
  elements: {
    canvas: MainThread.Element
    shown: MainThread.Element
    video?: MainThread.Element | null
    hiddenVideo?: MainThread.Element | null
  },
  callbacks: CanvasE2ECallbacks,
): CanvasE2EController {
  ensureCanvasRuntime()

  callbacks.onClock(clockResolution())

  const canvasWrapped = wrapCanvas(elements.canvas)
  const shownWrapped = wrapCanvas(elements.shown)
  canvasWrapped.width = 2
  canvasWrapped.height = 2
  shownWrapped.width = 2
  shownWrapped.height = 2

  const shownVideoWrapped: LynxVideoElement | null = elements.video
    ? wrapVideo(elements.video)
    : null
  const hiddenVideoWrapped: LynxVideoElement | null = elements.hiddenVideo
    ? wrapVideo(elements.hiddenVideo)
    : null

  const canvas = canvasWrapped as unknown as HTMLCanvasElement
  const shown = shownWrapped as unknown as HTMLCanvasElement

  let disposed = false
  let glState: { gl: WebGL2RenderingContext; program: WebGLProgram } | undefined
  const videoResults: Partial<Record<VideoCheck, string>> = {}
  const video2D: Partial<Record<VideoCheck, string>> = {}
  const timers = new Set<ReturnType<typeof setTimeout>>()

  const schedule = (fn: () => void, ms: number): void => {
    if (disposed) return
    const timer = setTimeout(() => {
      timers.delete(timer)
      if (!disposed) fn()
    }, ms)
    timers.add(timer)
  }

  const emitVideoSummary = (): void => {
    if (disposed) return
    if (!shownVideoWrapped && !hiddenVideoWrapped) {
      callbacks.onVideo('unsupported')
      return
    }
    const { shown: shownResult, hidden: hiddenResult } = videoResults
    if (shownResult !== undefined && shownResult === hiddenResult) {
      callbacks.onVideo(shownResult)
      return
    }
    if (shownResult === undefined && hiddenResult === undefined) {
      callbacks.onVideo('…')
      return
    }
    callbacks.onVideo(`${shownResult ?? '…'} | hidden ${hiddenResult ?? '…'}`)
  }

  const setVideoResult = (check: VideoCheck, result: string): void => {
    videoResults[check] = result
    emitVideoSummary()
  }

  const getVideoElement = (check: VideoCheck): HTMLVideoElement | null => {
    const wrapped = check === 'shown' ? shownVideoWrapped : hiddenVideoWrapped
    return wrapped ? (wrapped as unknown as HTMLVideoElement) : null
  }

  const drawVideo2D = (check: VideoCheck): string | undefined => {
    const video = getVideoElement(check)
    if (!video) return 'missing ref'
    if (video.videoWidth === 0) return undefined
    const target = document.createElement('canvas')
    target.width = video.videoWidth
    target.height = video.videoHeight
    const context = target.getContext('2d')
    if (!context) return 'none'
    context.drawImage(video, 0, 0)
    const middle = Math.floor(target.width / 2)
    const top = colorName(context.getImageData(middle, 4, 1, 1).data)
    const bottom = colorName(
      context.getImageData(middle, target.height - 4, 1, 1).data,
    )
    return `${target.width}x${target.height} ${top},${bottom}`
  }

  const uploadVideoNow = (check: VideoCheck): string => {
    if (!glState) return 'no WebGL'
    const { gl, program } = glState
    const video = getVideoElement(check)
    if (!video) return 'missing ref'
    // Blue first: the texture may hold the bitmap check's red, which an
    // upload that did nothing would leave to be read back.
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 255, 255]),
    )
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
    gl.uniform4f(gl.getUniformLocation(program, 'tint'), 1, 1, 1, 1)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    const read = (x: number, y: number) => {
      const pixel = new Uint8Array(4)
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      return colorName(pixel)
    }
    return `${read(1, 0)},${read(0, 1)}`
  }

  const uploadVideo = (check: VideoCheck, tries = 20): void => {
    if (disposed) return
    if (!glState && tries > 0) {
      schedule(() => uploadVideo(check, tries - 1), 100)
      return
    }
    try {
      setVideoResult(check, `${video2D[check]} / ${uploadVideoNow(check)}`)
    } catch (error) {
      setVideoResult(check, `error ${(error as Error).message}`)
    }
  }

  const onVideoFirstFrame = (check: VideoCheck, frameRetries = 10): void => {
    if (disposed) return
    let drawn: string | undefined
    try {
      drawn = drawVideo2D(check)
    } catch (error) {
      setVideoResult(check, `error ${(error as Error).message}`)
      return
    }
    if (drawn === undefined) {
      if (frameRetries > 0) {
        schedule(() => onVideoFirstFrame(check, frameRetries - 1), 100)
        return
      }
      setVideoResult(check, 'no frame at bindfirstframe')
      return
    }
    video2D[check] = drawn
    uploadVideo(check)
  }

  const onVideoError = (check: VideoCheck, detail?: string): void => {
    if (disposed) return
    setVideoResult(check, detail ? `error ${detail}` : 'error')
  }

  emitVideoSummary()
  if (shownVideoWrapped || hiddenVideoWrapped) {
    schedule(() => {
      if (shownVideoWrapped && videoResults.shown === undefined) {
        setVideoResult('shown', 'timeout')
      }
      if (hiddenVideoWrapped && videoResults.hidden === undefined) {
        setVideoResult('hidden', 'timeout')
      }
    }, 10_000)
  }

  const run = async (): Promise<string> => {
    const gl = canvas.getContext('webgl2')
    if (!gl) return 'none'

    const instances = [
      canvas instanceof HTMLCanvasElement,
      canvas instanceof HTMLElement,
      ...(shownVideoWrapped
        ? [
            (shownVideoWrapped as unknown as HTMLVideoElement) instanceof
              HTMLVideoElement,
          ]
        : []),
      gl instanceof WebGL2RenderingContext,
      !(gl instanceof WebGLRenderingContext),
      WebGL2RenderingContext.TEXTURE_2D === gl.TEXTURE_2D,
      gl.canvas instanceof HTMLCanvasElement,
    ]
    if (instances.includes(false)) return `instanceof ${instances.join(',')}`

    const shader = (type: number, source: string) => {
      const created = gl.createShader(type)!
      gl.shaderSource(created, source)
      gl.compileShader(created)
      return created
    }
    const program = gl.createProgram()
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      return `link failed ${gl.getProgramInfoLog(program)}`
    }
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    )
    const position = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    const png = Uint8Array.from(atob(CYAN_PNG), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(
      new Blob([png], { type: 'image/png' }),
    )
    const texture = gl.createTexture()
    const objects = [
      texture instanceof WebGLTexture,
      !(texture instanceof WebGLBuffer),
      buffer instanceof WebGLBuffer,
      program instanceof WebGLProgram,
      gl.getUniformLocation(program, 'image') instanceof WebGLUniformLocation,
    ]
    if (objects.includes(false)) return `objects ${objects.join(',')}`
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
    gl.uniform1i(gl.getUniformLocation(program, 'image'), 0)
    gl.uniform4f(gl.getUniformLocation(program, 'tint'), 1, 0, 1, 1)

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.enable(0)
    gl.lineWidth(0)
    const pixel = new Uint8Array(4)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    if (gl.getError() === gl.NO_ERROR) return 'errors lost'
    while (gl.getError() !== gl.NO_ERROR);

    glState = { gl, program }
    for (const [check, result] of Object.entries(videoResults)) {
      if (result?.endsWith('no WebGL')) {
        uploadVideo(check as VideoCheck)
      }
    }

    try {
      callbacks.on2D(draw2D(gl, program))
    } catch (error) {
      callbacks.on2D(`error ${(error as Error).message}`)
    }

    drawBitmaps(gl, program, canvas, shown).then(
      (result) => callbacks.onBitmap(result),
      (error: Error) => callbacks.onBitmap(`error ${error.message}`),
    )

    return Array.from(pixel).join(',')
  }

  run().then(
    (result) => callbacks.onWebGL(result),
    (error: Error) => callbacks.onWebGL(`error ${error.message}`),
  )

  return {
    onVideoFirstFrame: (check) => onVideoFirstFrame(check),
    onVideoError,
    dispose: () => {
      disposed = true
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      releaseCanvas(canvasWrapped)
      releaseCanvas(shownWrapped)
    },
  }
}
