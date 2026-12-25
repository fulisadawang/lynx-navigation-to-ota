import { callCapacitor } from './capacitor.js'
import {
  getLynxRuntime,
  tryGetCapacitorModule,
  type LynxResourcePrefetchConfigLike,
  type LynxResourcePrefetchItemLike,
} from './runtime.js'

export type PrefetchResourceType = 'image' | 'video' | 'font'

export interface ResourcePrefetchOptions {
  awaitComplete?: boolean
  awaitTimeout?: number
  type?: PrefetchResourceType
}

export interface ResourcePrefetchResponse {
  code: number
  msg?: string
  details?: unknown
}

export interface CancelResourcePrefetchResponse {
  code: number
  msg?: string
}

export interface AccessibilityAnnounceOptions {
  language?: string
}

const FONT_EXTENSIONS = ['.woff2', '.woff', '.ttf', '.otf', '.eot']
const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.m3u8', '.webm', '.mkv']

function inferResourceType(
  uri: string,
  explicitType?: PrefetchResourceType,
): PrefetchResourceType {
  if (explicitType) {
    return explicitType
  }
  const cleanPath = String(uri ?? '')
    .split('?')[0]
    .split('#')[0]
    .toLowerCase()
  for (let i = 0; i < FONT_EXTENSIONS.length; i += 1) {
    if (cleanPath.endsWith(FONT_EXTENSIONS[i])) {
      return 'font'
    }
  }
  for (let i = 0; i < VIDEO_EXTENSIONS.length; i += 1) {
    if (cleanPath.endsWith(VIDEO_EXTENSIONS[i])) {
      return 'video'
    }
  }
  return 'image'
}

function toPrefetchItems(
  uris: readonly string[],
  explicitType?: PrefetchResourceType,
): LynxResourcePrefetchItemLike[] {
  const items: LynxResourcePrefetchItemLike[] = []
  for (let i = 0; i < uris.length; i += 1) {
    const uri = typeof uris[i] === 'string' ? uris[i].trim() : ''
    if (!uri) continue
    items.push({
      uri,
      type: inferResourceType(uri, explicitType),
    })
  }
  return items
}

/**
 * Dynamically registers a font face via `lynx.addFont({ 'font-family', src }, callback)`.
 * Resolves gracefully when `lynx.addFont` is unavailable (e.g. Node tests or older hosts).
 */
export function loadFont(familyName: string, url: string): Promise<void> {
  const family = typeof familyName === 'string' ? familyName.trim() : ''
  const src = typeof url === 'string' ? url.trim() : ''
  if (!family || !src) {
    return Promise.resolve()
  }

  const runtime = getLynxRuntime()
  if (!runtime || typeof runtime.addFont !== 'function') {
    return Promise.resolve()
  }

  return new Promise<void>((resolve) => {
    let settled = false
    const done = () => {
      if (!settled) {
        settled = true
        resolve()
      }
    }
    try {
      runtime.addFont!({ 'font-family': family, src }, done)
    } catch {
      done()
    }
  })
}

/**
 * Prefetches images, videos, or fonts into the native Lynx resource cache via
 * `lynx.requestResourcePrefetch(data, callback, config)`.
 */
export function prefetchResources(
  uris: readonly string[],
  options?: ResourcePrefetchOptions,
): Promise<ResourcePrefetchResponse> {
  const items = Array.isArray(uris) ? toPrefetchItems(uris, options?.type) : []
  if (items.length === 0) {
    return Promise.resolve({ code: 0, msg: 'empty', details: [] })
  }

  const runtime = getLynxRuntime()
  if (!runtime || typeof runtime.requestResourcePrefetch !== 'function') {
    return Promise.resolve({ code: 0, msg: 'unavailable', details: [] })
  }

  const config: LynxResourcePrefetchConfigLike | undefined =
    options && (options.awaitComplete !== undefined || options.awaitTimeout !== undefined)
      ? {
          ...(options.awaitComplete !== undefined
            ? { awaitComplete: options.awaitComplete }
            : {}),
          ...(options.awaitTimeout !== undefined
            ? { awaitTimeout: options.awaitTimeout }
            : {}),
        }
      : undefined

  return new Promise<ResourcePrefetchResponse>((resolve) => {
    try {
      runtime.requestResourcePrefetch!(
        { data: items },
        (res) => {
          resolve({
            code: typeof res?.code === 'number' ? res.code : 0,
            msg: res?.msg,
            details: res?.details,
          })
        },
        config,
      )
    } catch (error) {
      resolve({
        code: -1,
        msg: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/**
 * Cancels in-flight resource prefetch requests via `lynx.cancelResourcePrefetch(data, callback)`.
 */
export function cancelResourcePrefetch(
  uris: readonly string[],
  options?: { type?: PrefetchResourceType },
): Promise<CancelResourcePrefetchResponse> {
  const items = Array.isArray(uris) ? toPrefetchItems(uris, options?.type) : []
  if (items.length === 0) {
    return Promise.resolve({ code: 0, msg: 'empty' })
  }

  const runtime = getLynxRuntime()
  if (!runtime || typeof runtime.cancelResourcePrefetch !== 'function') {
    return Promise.resolve({ code: 0, msg: 'unavailable' })
  }

  return new Promise<CancelResourcePrefetchResponse>((resolve) => {
    try {
      runtime.cancelResourcePrefetch!({ data: items }, (res) => {
        resolve({
          code: typeof res?.code === 'number' ? res.code : 0,
          msg: res?.msg,
        })
      })
    } catch (error) {
      resolve({
        code: -1,
        msg: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/**
 * Accessibility helpers backed by `LynxCapacitorModule` (`ScreenReader.speak`)
 * with clean fallback when the Capacitor module is unavailable.
 */
export const accessibility = {
  async announce(
    message: string,
    options?: AccessibilityAnnounceOptions,
  ): Promise<void> {
    const trimmed = typeof message === 'string' ? message.trim() : ''
    if (!trimmed) {
      return
    }
    if (!tryGetCapacitorModule()) {
      return
    }
    const payload: Record<string, unknown> = { value: trimmed }
    if (options?.language) {
      payload.language = options.language
    }
    try {
      await callCapacitor('ScreenReader', 'speak', payload)
    } catch {
      // Fallback cleanly when ScreenReader native plugin is unavailable.
    }
  },
}
