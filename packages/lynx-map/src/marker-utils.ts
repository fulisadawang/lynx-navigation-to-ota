import { isFiniteCoordinate, LYNX_MAP_LIMITS } from './contract.js'

export interface LynxMapMarkerPosition {
  latitude: number
  longitude: number
}

export interface LynxMapMarkerRefreshResult {
  ok: boolean
  width?: number
  height?: number
}

export interface LynxMapMarkerHandle {
  refreshMarker(): Promise<LynxMapMarkerRefreshResult>
}

export interface LynxMapMarkerNormalizationInput {
  id: string
  position: LynxMapMarkerPosition
  anchor?: [number, number] | { x: number; y: number }
  zIndex?: number
  alpha?: number
  enableClick?: boolean
  draggable?: boolean
  selected?: boolean
}

export interface NormalizedLynxMapMarkerProps {
  markerId: string
  domId: string
  position: LynxMapMarkerPosition
  anchor: [number, number]
  zIndex: number
  alpha: number
  enableClick: boolean
  draggable: boolean
  selected: boolean
}

export interface SelectorQueryRuntime {
  createSelectorQuery?: () => {
    select: (selector: string) => {
      invoke: (options: {
        method: string
        params?: Record<string, unknown>
        success?: (result: unknown) => void
        fail?: (error: unknown) => void
      }) => {
        exec: () => void
      }
    }
  }
}

export const DEFAULT_MARKER_ANCHOR: readonly [number, number] = [0.5, 1]

function isFiniteUnit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

export function buildMarkerDomId(markerId: string): string {
  const trimmed = markerId.trim()
  if (/^[A-Za-z][A-Za-z0-9_-]*$/.test(trimmed)) {
    return trimmed
  }
  const safe = trimmed.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return `lynx-map-marker-${safe || 'item'}`
}

export function normalizeMarkerAnchor(
  anchor?: [number, number] | { x: number; y: number },
): [number, number] {
  if (anchor === undefined) {
    return [DEFAULT_MARKER_ANCHOR[0], DEFAULT_MARKER_ANCHOR[1]]
  }
  if (Array.isArray(anchor)) {
    if (anchor.length !== 2 || !isFiniteUnit(anchor[0]) || !isFiniteUnit(anchor[1])) {
      throw new Error('marker anchor 数组必须包含两个 0 到 1 之间的有限数值')
    }
    return [anchor[0], anchor[1]]
  }
  if (anchor && typeof anchor === 'object' && isFiniteUnit(anchor.x) && isFiniteUnit(anchor.y)) {
    return [anchor.x, anchor.y]
  }
  throw new Error('marker anchor 必须在 0 到 1 之间')
}

export function normalizeMarkerPosition(
  position: LynxMapMarkerPosition,
): LynxMapMarkerPosition {
  if (!isFiniteCoordinate(position)) {
    throw new Error('marker position 坐标无效')
  }
  return {
    latitude: position.latitude,
    longitude: position.longitude,
  }
}

export function normalizeMarkerAlpha(alpha?: number): number {
  if (alpha === undefined) return 1
  if (!isFiniteUnit(alpha)) {
    throw new Error('marker alpha 必须在 0 到 1 之间')
  }
  return alpha
}

export function normalizeMarkerZIndex(zIndex?: number): number {
  if (zIndex === undefined) return 0
  if (
    typeof zIndex !== 'number' ||
    !Number.isFinite(zIndex) ||
    Math.abs(zIndex) > LYNX_MAP_LIMITS.zIndexMagnitudeMax
  ) {
    throw new Error('marker zIndex 超出允许范围')
  }
  return Math.round(zIndex)
}

export function normalizeMarkerProps(
  props: LynxMapMarkerNormalizationInput,
): NormalizedLynxMapMarkerProps {
  if (
    typeof props.id !== 'string' ||
    props.id.trim().length === 0 ||
    props.id.length > LYNX_MAP_LIMITS.identifierLength
  ) {
    throw new Error('marker id 必须为非空字符串且不超过 128 个字符')
  }
  const markerId = props.id.trim()
  return {
    markerId,
    domId: buildMarkerDomId(markerId),
    position: normalizeMarkerPosition(props.position),
    anchor: normalizeMarkerAnchor(props.anchor),
    zIndex: normalizeMarkerZIndex(props.zIndex),
    alpha: normalizeMarkerAlpha(props.alpha),
    enableClick: props.enableClick ?? true,
    draggable: props.draggable ?? false,
    selected: props.selected ?? false,
  }
}

export function resolveLynxRuntime(): SelectorQueryRuntime | undefined {
  try {
    if (typeof lynx !== 'undefined' && lynx) {
      return lynx as unknown as SelectorQueryRuntime
    }
  } catch {
    // Fallback to globalThis in non-Lynx / Vitest environments.
  }
  return (globalThis as unknown as { lynx?: SelectorQueryRuntime }).lynx
}

function normalizeRefreshResult(raw: unknown): LynxMapMarkerRefreshResult {
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    if ('code' in record && typeof record.code === 'number' && record.code !== 0) {
      return { ok: false }
    }
    const payload =
      'data' in record && record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : record
    const ok = typeof payload.ok === 'boolean' ? payload.ok : true
    const width =
      typeof payload.width === 'number' && Number.isFinite(payload.width)
        ? payload.width
        : undefined
    const height =
      typeof payload.height === 'number' && Number.isFinite(payload.height)
        ? payload.height
        : undefined
    return { ok, width, height }
  }
  return { ok: Boolean(raw) }
}

export function invokeRefreshMarker(
  domId: string,
  runtime?: SelectorQueryRuntime,
): Promise<LynxMapMarkerRefreshResult> {
  const lynxRuntime = runtime ?? resolveLynxRuntime()
  if (!lynxRuntime || typeof lynxRuntime.createSelectorQuery !== 'function') {
    return Promise.resolve({ ok: false })
  }
  return new Promise<LynxMapMarkerRefreshResult>((resolve) => {
    try {
      lynxRuntime
        .createSelectorQuery!()
        .select(`#${domId}`)
        .invoke({
          method: 'refreshMarker',
          params: {},
          success: (result: unknown) => {
            resolve(normalizeRefreshResult(result))
          },
          fail: () => {
            resolve({ ok: false })
          },
        })
        .exec()
    } catch {
      resolve({ ok: false })
    }
  })
}
