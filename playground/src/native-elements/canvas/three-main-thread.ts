import type { MainThread } from '@lynx-js/types'
import * as THREE from 'three'
import {
  ensureCanvasRuntime,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
  wrapVideo,
  type LayoutChangeInput,
  type LayoutRect,
  type LynxCanvasElement,
  type LynxVideoElement,
} from './index.js'
import {
  runCanvasE2E,
  type CanvasE2ECallbacks,
  type CanvasE2EController,
  type VideoCheck,
} from '../../pages/canvas-e2e/e2e-runner.js'
import {
  startSolarSystemScene,
  type SolarSystemController,
  type SolarSystemLabel,
} from '../../pages/canvas-solar-system/scene/solar-system-runner.js'

export type {
  CanvasE2ECallbacks,
  CanvasE2EController,
  LynxVideoElement,
  SolarSystemController,
  SolarSystemLabel,
  VideoCheck,
}
export { runCanvasE2E, startSolarSystemScene, wrapVideo }

export interface ElementCanvasController {
  notifyLayout: (eventOrRect: LayoutChangeInput) => void
  grab: (offsetX: number) => void
  drag: (offsetX: number) => void
  release: () => void
  dispose: () => void
}

/**
 * 1:1 port of AngularLynx `examples/element-canvas/src/app/app.ts`.
 * A lit three.js TorusKnot with soft shadows, spinning on its own and faster
 * when dragged.
 */
export function startElementCanvasScene(
  canvasElement: MainThread.Element,
  options: {
    initialLayout?: LayoutRect | null
    onStatus: (text: string) => void
  },
): ElementCanvasController {
  ensureCanvasRuntime()
  const canvas = wrapCanvas(canvasElement)
  if (options.initialLayout) {
    notifyLayout(canvas, options.initialLayout)
  }

  const domCanvas = canvas as unknown as HTMLCanvasElement
  if (!canvas.getContext('webgl2')) {
    options.onStatus(
      'No WebGL here: open this in the web preview, or in an app built with ng build --platform ios|android.',
    )
    return {
      notifyLayout: (eventOrRect) => notifyLayout(canvas, eventOrRect),
      grab: () => {},
      drag: () => {},
      release: () => {},
      dispose: () => releaseCanvas(canvas),
    }
  }

  let spin = 0.6
  let lastX: number | null = null

  const renderer = new THREE.WebGLRenderer({
    canvas: domCanvas,
    antialias: true,
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x1f2233)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50)
  camera.position.set(0, 2.6, 7.5)
  camera.lookAt(0, 0.8, 0)

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.4))
  const sun = new THREE.DirectionalLight(0xffffff, 2.4)
  sun.position.set(3, 6, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  scene.add(sun)

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 64),
    new THREE.MeshStandardMaterial({ color: 0x3b4262, roughness: 0.9 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.75, 0.26, 160, 24),
    new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      roughness: 0.35,
      metalness: 0.2,
    }),
  )
  knot.position.y = 1.4
  knot.castShadow = true
  scene.add(knot)

  const resize = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  })
  resize.observe(domCanvas)

  const clock = new THREE.Clock()
  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta()
    spin += (0.6 - spin) * Math.min(1, delta * 1.5)
    knot.rotation.y += delta * spin
    knot.rotation.x += delta * 0.3
    renderer.render(scene, camera)
  })
  options.onStatus('Drag the knot to spin it faster.')

  return {
    notifyLayout: (eventOrRect) => notifyLayout(canvas, eventOrRect),
    grab: (offsetX) => {
      lastX = offsetX
    },
    drag: (offsetX) => {
      if (lastX === null) return
      spin += (offsetX - lastX) * 0.05
      lastX = offsetX
    },
    release: () => {
      lastX = null
    },
    dispose: () => {
      renderer.setAnimationLoop(null)
      resize.disconnect()
      renderer.dispose()
      releaseCanvas(canvas)
    },
  }
}

const SALES = [
  { month: 'Jan', value: 42 },
  { month: 'Feb', value: 58 },
  { month: 'Mar', value: 35 },
  { month: 'Apr', value: 71 },
  { month: 'May', value: 64 },
  { month: 'Jun', value: 88 },
]

/**
 * A bar chart: a dashed grid, gradient bars with rounded tops, labels,
 * and a pink trend line over the bars.
 */
function drawChart(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const left = 36
  const bottom = height - 28
  const top = 16
  const right = width - 12
  const max = 100

  context.clearRect(0, 0, width, height)
  context.font = '11px sans-serif'
  context.fillStyle = '#71717a'
  context.textAlign = 'right'
  context.textBaseline = 'middle'
  context.strokeStyle = '#e4e4e7'
  context.lineWidth = 1
  context.setLineDash([4, 4])
  for (let value = 0; value <= max; value += 25) {
    const y = bottom - ((bottom - top) * value) / max
    context.beginPath()
    context.moveTo(left, y)
    context.lineTo(right, y)
    context.stroke()
    context.fillText(String(value), left - 8, y)
  }
  context.setLineDash([])

  const slot = (right - left) / SALES.length
  const barWidth = slot * 0.56
  const gradient = context.createLinearGradient(0, top, 0, bottom)
  gradient.addColorStop(0, '#818cf8')
  gradient.addColorStop(1, '#4338ca')
  context.textAlign = 'center'
  SALES.forEach(({ month, value }, index) => {
    const x = left + slot * index + (slot - barWidth) / 2
    const y = bottom - ((bottom - top) * value) / max
    context.save()
    context.shadowColor = 'rgba(67, 56, 202, 0.35)'
    context.shadowBlur = 8
    context.shadowOffsetY = 3
    context.fillStyle = gradient
    context.beginPath()
    context.roundRect(x, y, barWidth, bottom - y, [6, 6, 0, 0])
    context.fill()
    context.restore()
    context.fillStyle = '#18181b'
    context.textBaseline = 'bottom'
    context.fillText(String(value), x + barWidth / 2, y - 4)
    context.fillStyle = '#71717a'
    context.textBaseline = 'top'
    context.fillText(month, x + barWidth / 2, bottom + 8)
  })

  context.strokeStyle = '#ec4899'
  context.lineWidth = 2
  context.beginPath()
  SALES.forEach(({ value }, index) => {
    const x = left + slot * index + slot / 2
    const y = bottom - ((bottom - top) * value) / max
    if (index === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.stroke()
  context.fillStyle = '#ec4899'
  SALES.forEach(({ value }, index) => {
    const x = left + slot * index + slot / 2
    const y = bottom - ((bottom - top) * value) / max
    context.beginPath()
    context.arc(x, y, 3.5, 0, Math.PI * 2)
    context.fill()
  })
}

export interface Canvas2DPageController {
  notifyChartLayout: (eventOrRect: LayoutChangeInput) => void
  notifySignatureLayout: (eventOrRect: LayoutChangeInput) => void
  notifySceneLayout: (eventOrRect: LayoutChangeInput) => void
  startStroke: (offsetX: number, offsetY: number) => void
  continueStroke: (offsetX: number, offsetY: number) => void
  endStroke: () => void
  clearSignature: () => void
  saveSignature: () => string | null
  dispose: () => void
}

/**
 * 1:1 port of AngularLynx `examples/element-canvas-2d/src/app/app.ts`.
 * Chart + Signature pad + 2D-canvas-as-three.js-texture cube + pixel probe.
 */
export function startCanvas2DPage(
  elements: {
    chart: MainThread.Element
    signature: MainThread.Element
    scene: MainThread.Element
  },
  options: {
    initialLayouts?: {
      chart?: LayoutRect | null
      signature?: LayoutRect | null
      scene?: LayoutRect | null
    }
    onStatus: (text: string) => void
  },
): Canvas2DPageController {
  ensureCanvasRuntime()

  const chartCanvas = wrapCanvas(elements.chart)
  const signatureCanvas = wrapCanvas(elements.signature)
  const sceneCanvas = wrapCanvas(elements.scene)

  if (options.initialLayouts?.chart) {
    notifyLayout(chartCanvas, options.initialLayouts.chart)
  }
  if (options.initialLayouts?.signature) {
    notifyLayout(signatureCanvas, options.initialLayouts.signature)
  }
  if (options.initialLayouts?.scene) {
    notifyLayout(sceneCanvas, options.initialLayouts.scene)
  }

  let pad: CanvasRenderingContext2D | null = null
  let last: { x: number; y: number } | null = null

  const sizeToLayout = (
    canvas: LynxCanvasElement,
    draw: (
      context: CanvasRenderingContext2D,
      width: number,
      height: number,
    ) => void,
  ): (() => void) => {
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | null
    if (!context) {
      options.onStatus(
        'No 2D canvas here: open this in the web preview, or in an app built with ng build --platform ios|android.',
      )
      return () => {}
    }
    const target = canvas as unknown as HTMLCanvasElement
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) return
      const ratio = devicePixelRatio
      target.width = Math.round(width * ratio)
      target.height = Math.round(height * ratio)
      context.scale(ratio, ratio)
      draw(context, width, height)
    })
    observer.observe(target)
    return () => observer.disconnect()
  }

  const startScene = (): (() => void) => {
    const domCanvas = sceneCanvas as unknown as HTMLCanvasElement
    if (!sceneCanvas.getContext('webgl2')) return () => {}

    const label = document.createElement('canvas')
    label.width = 256
    label.height = 256
    const context = label.getContext('2d')
    if (!context) return () => {}
    const gradient = context.createLinearGradient(0, 0, 256, 256)
    gradient.addColorStop(0, '#6366f1')
    gradient.addColorStop(1, '#ec4899')
    context.fillStyle = gradient
    context.fillRect(0, 0, 256, 256)
    context.fillStyle = 'white'
    context.font = 'bold 64px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText('Lynx', 128, 112)
    context.font = '28px sans-serif'
    context.fillText('2D → WebGL', 128, 176)

    const renderer = new THREE.WebGLRenderer({
      canvas: domCanvas,
      antialias: true,
    })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1f2233)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50)
    camera.position.set(0, 0, 4.2)
    const texture = new THREE.CanvasTexture(label)
    texture.colorSpace = THREE.SRGBColorSpace
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.6, 1.6),
      new THREE.MeshBasicMaterial({ map: texture }),
    )
    scene.add(cube)

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    })
    resize.observe(domCanvas)

    const clock = new THREE.Clock()
    renderer.setAnimationLoop(() => {
      const delta = clock.getDelta()
      cube.rotation.y += delta * 0.7
      cube.rotation.x += delta * 0.25
      renderer.render(scene, camera)
    })

    const probe = document.createElement('canvas')
    probe.width = 4
    probe.height = 4
    const probeContext = probe.getContext('2d')
    if (probeContext) {
      probeContext.fillStyle = 'rgb(255, 0, 0)'
      probeContext.fillRect(0, 0, 4, 4)
      const [r, g, b, a] = probeContext.getImageData(1, 1, 1, 1).data
      const width = Math.round(context.measureText('Lynx').width)
      options.onStatus(
        `Pixel (${r}, ${g}, ${b}, ${a}); "Lynx" is ${width}px wide at 28px.`,
      )
    }

    return () => {
      renderer.setAnimationLoop(null)
      resize.disconnect()
      texture.dispose()
      renderer.dispose()
    }
  }

  const stops = [
    sizeToLayout(chartCanvas, (context, w, h) => drawChart(context, w, h)),
    sizeToLayout(signatureCanvas, (context) => {
      pad = context
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.lineWidth = 3
      context.strokeStyle = '#312e81'
    }),
    startScene(),
  ]

  return {
    notifyChartLayout: (eventOrRect) => notifyLayout(chartCanvas, eventOrRect),
    notifySignatureLayout: (eventOrRect) => notifyLayout(signatureCanvas, eventOrRect),
    notifySceneLayout: (eventOrRect) => notifyLayout(sceneCanvas, eventOrRect),
    startStroke: (offsetX, offsetY) => {
      last = { x: offsetX, y: offsetY }
    },
    continueStroke: (offsetX, offsetY) => {
      if (!pad || !last) return
      pad.beginPath()
      pad.moveTo(last.x, last.y)
      pad.lineTo(offsetX, offsetY)
      pad.stroke()
      last = { x: offsetX, y: offsetY }
    },
    endStroke: () => {
      last = null
    },
    clearSignature: () => {
      if (!pad) return
      pad.save()
      pad.setTransform(1, 0, 0, 1, 0, 0)
      pad.clearRect(0, 0, pad.canvas.width, pad.canvas.height)
      pad.restore()
    },
    saveSignature: () => {
      const canvas = pad?.canvas
      return canvas ? canvas.toDataURL('image/png') : null
    },
    dispose: () => {
      stops.forEach((stop) => stop())
      releaseCanvas(chartCanvas)
      releaseCanvas(signatureCanvas)
      releaseCanvas(sceneCanvas)
    },
  }
}

export default {
  startElementCanvasScene,
  startCanvas2DPage,
  runCanvasE2E,
  startSolarSystemScene,
  wrapVideo,
}
