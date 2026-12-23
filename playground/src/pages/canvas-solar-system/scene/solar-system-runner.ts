import type { MainThread } from '@lynx-js/types'
import * as THREE from 'three'
import {
  ensureCanvasRuntime,
  notifyLayout,
  releaseCanvas,
  wrapCanvas,
  type LayoutChangeInput,
  type LayoutRect,
} from '../../../native-elements/canvas/index.js'
import earthClouds from '../assets/planets/earth-clouds.jpg?inline'
import earthDay from '../assets/planets/earth-day.jpg?inline'
import earthNight from '../assets/planets/earth-night.jpg?inline'
import mars from '../assets/planets/mars.jpg?inline'
import mercury from '../assets/planets/mercury.jpg?inline'
import moon from '../assets/planets/moon.jpg?inline'
import type { BodyId } from '../sky/bodies.js'
import type { Maps } from './bodies-3d.js'
import { OrreryScene, type Label } from './orrery-scene.js'

export type { Label as SolarSystemLabel }

export interface SolarSystemController {
  notifyLayout: (eventOrRect: LayoutChangeInput) => void
  setTime: (time: number) => void
  setFocus: (id: BodyId | null, animate: boolean) => void
  setMotion: (on: boolean) => void
  orbit: (dx: number, dy: number) => void
  spin: (dx: number) => void
  pick: (x: number, y: number) => BodyId | null
  dispose: () => void
}

function unwrapDataUrl(asset: unknown): string {
  if (typeof asset === 'string') return asset
  if (asset && typeof asset === 'object' && 'default' in asset) {
    const inner = (asset as { default?: unknown }).default
    if (typeof inner === 'string') return inner
  }
  return ''
}

function createEmptyTexture(): THREE.Texture {
  const texture = new THREE.Texture()
  texture.anisotropy = 4
  texture.wrapS = THREE.RepeatWrapping
  return texture
}

/**
 * Loads the 6 planet textures serially (one after another across macrotasks)
 * so Android API 26's 48MB Java heap never sees 6 concurrent boxed
 * `JavaOnlyArray` image decodes on the first frame.
 */
function loadMapsSerially(): { maps: Maps; cancel: () => void } {
  const maps: Maps = {
    earthDay: createEmptyTexture(),
    earthNight: createEmptyTexture(),
    earthClouds: createEmptyTexture(),
    moon: createEmptyTexture(),
    mars: createEmptyTexture(),
    mercury: createEmptyTexture(),
  }

  const queue: readonly { name: string; asset: unknown; texture: THREE.Texture }[] = [
    { name: 'earth-day', asset: earthDay, texture: maps.earthDay },
    { name: 'earth-night', asset: earthNight, texture: maps.earthNight },
    { name: 'earth-clouds', asset: earthClouds, texture: maps.earthClouds! },
    { name: 'mars', asset: mars, texture: maps.mars },
    { name: 'mercury', asset: mercury, texture: maps.mercury },
    { name: 'moon', asset: moon, texture: maps.moon },
  ]

  let disposed = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const ImageCtor = (globalThis as unknown as { Image?: typeof Image }).Image

  const loadAt = (index: number) => {
    if (disposed || index >= queue.length) return
    const item = queue[index]!
    const url = unwrapDataUrl(item.asset)
    const scheduleNext = () => {
      if (disposed) return
      timer = setTimeout(() => {
        timer = null
        loadAt(index + 1)
      }, 16)
    }
    if (!url || typeof ImageCtor !== 'function') {
      scheduleNext()
      return
    }
    const image = new ImageCtor()
    image.onload = () => {
      if (!disposed) {
        item.texture.image = image
        item.texture.needsUpdate = true
      }
      scheduleNext()
    }
    image.onerror = (err) => {
      console.warn(`[canvas-solar-system] failed to decode ${item.name}:`, err)
      scheduleNext()
    }
    image.src = url
  }

  // Defer the first texture decode one frame so initial geometry upload finishes first.
  timer = setTimeout(() => {
    timer = null
    loadAt(0)
  }, 32)

  return {
    maps,
    cancel: () => {
      disposed = true
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    },
  }
}

/**
 * 1:1 port of AngularLynx `examples/solar-system` 3D Orrery scene,
 * running in `three-runtime` external section via `wrapCanvas` + `notifyLayout`.
 */
export function startSolarSystemScene(
  canvasElement: MainThread.Element,
  options: {
    initialLayout?: LayoutRect | null
    initialTime: number
    initialFocus: BodyId | null
    motion: boolean
    onHasGl: (hasGl: boolean) => void
    onLabels: (labels: Label[], width: number) => void
  },
): SolarSystemController {
  ensureCanvasRuntime()

  const canvas = wrapCanvas(canvasElement)
  if (options.initialLayout) {
    notifyLayout(canvas, options.initialLayout)
  }

  const domCanvas = canvas as unknown as HTMLCanvasElement
  if (!canvas.getContext('webgl2')) {
    options.onHasGl(false)
    return {
      notifyLayout: (eventOrRect) => notifyLayout(canvas, eventOrRect),
      setTime: () => {},
      setFocus: () => {},
      setMotion: () => {},
      orbit: () => {},
      spin: () => {},
      pick: () => null,
      dispose: () => releaseCanvas(canvas),
    }
  }

  let stage = 'loadMaps'
  let cancelLoads: (() => void) | null = null
  try {
    const loadedMaps = loadMapsSerially()
    cancelLoads = loadedMaps.cancel
    const { maps } = loadedMaps
    stage = 'OrreryScene'
    const scene = new OrreryScene(domCanvas, maps, (labels) => {
      options.onLabels(labels, canvas.clientWidth || 402)
    })
    stage = 'setTime'
    scene.setTime(options.initialTime)
    stage = 'setMotion'
    scene.setMotion(options.motion)
    if (options.initialFocus) {
      stage = 'setFocus'
      scene.setFocus(options.initialFocus, false)
    }
    options.onHasGl(true)

    return {
      notifyLayout: (eventOrRect) => notifyLayout(canvas, eventOrRect),
      setTime: (time) => scene.setTime(time),
      setFocus: (id, animate) => scene.setFocus(id, animate),
      setMotion: (on) => scene.setMotion(on),
      orbit: (dx, dy) => scene.orbit(dx, dy),
      spin: (dx) => scene.spin(dx),
      pick: (x, y) => scene.pick(x, y),
      dispose: () => {
        cancelLoads?.()
        scene.dispose()
        maps.earthDay.dispose()
        maps.earthNight.dispose()
        maps.earthClouds?.dispose()
        maps.moon.dispose()
        maps.mars.dispose()
        maps.mercury.dispose()
        releaseCanvas(canvas)
      },
    }
  } catch (error) {
    cancelLoads?.()
    const detail =
      error instanceof Error
        ? `${error.name}: ${error.message}${error.stack ? `\n${error.stack}` : ''}`
        : String(error)
    throw new Error(`[stage=${stage}] ${detail}`)
  }
}
