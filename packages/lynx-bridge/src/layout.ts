import { getLynxRuntime } from './runtime.js'
import type { SafeAreaInsets, ShellLayoutSnapshot } from './types.js'

export const LAYOUT_CHANGED_EVENT = 'lynxShellLayoutChanged'

function toNumber(value: unknown): number {
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value
  }
  if (typeof value === 'string') {
    const n = parseFloat(value)
    return Number.isNaN(n) ? 0 : n
  }
  return 0
}

export function getSafeAreaInsetsFromGlobalProps(
  globalProps?: Record<string, unknown> | null,
): SafeAreaInsets {
  const gp = globalProps ?? getLynxRuntime()?.__globalProps
  if (!gp) {
    return { top: 0, right: 0, bottom: 0, left: 0 }
  }

  const layout = gp.__lynxShellLayout as { safeAreaInsets?: SafeAreaInsets } | undefined
  const insets = layout?.safeAreaInsets ?? (gp.safeAreaInsets as SafeAreaInsets | undefined)
  if (insets) {
    return {
      top: toNumber(insets.top),
      right: toNumber(insets.right),
      bottom: toNumber(insets.bottom),
      left: toNumber(insets.left),
    }
  }

  const android = String(gp.os ?? '').toLowerCase() === 'android'
  return {
    top: toNumber(
      gp.safeAreaTop ??
        (android
          ? (gp.statusBarHeight ?? gp.topHeight)
          : (gp.topHeight ?? gp.statusBarHeight)),
    ),
    right: toNumber(gp.safeAreaRight),
    bottom: toNumber(
      gp.safeAreaBottom ??
        (android
          ? (gp.navigationBarHeight ?? gp.bottomHeight)
          : (gp.bottomHeight ?? gp.navigationBarHeight)),
    ),
    left: toNumber(gp.safeAreaLeft),
  }
}

export function getShellLayoutFromGlobalProps(
  globalProps?: Record<string, unknown> | null,
): ShellLayoutSnapshot {
  const gp = globalProps ?? getLynxRuntime()?.__globalProps ?? {}
  const layout = (gp.__lynxShellLayout ?? {}) as Record<string, unknown>
  return {
    screenWidth: toNumber(layout.screenWidth ?? gp.screenWidth) || undefined,
    screenHeight: toNumber(layout.screenHeight ?? gp.screenHeight) || undefined,
    viewportWidth: toNumber(layout.viewportWidth ?? gp.viewportWidth) || undefined,
    viewportHeight: toNumber(layout.viewportHeight ?? gp.viewportHeight) || undefined,
    orientation:
      typeof (layout.orientation ?? gp.orientation) === 'string'
        ? String(layout.orientation ?? gp.orientation)
        : undefined,
    windowMode:
      typeof (layout.windowMode ?? gp.windowMode) === 'string'
        ? String(layout.windowMode ?? gp.windowMode)
        : undefined,
    layoutRevision: toNumber(layout.layoutRevision ?? gp.layoutRevision),
    safeAreaInsets: getSafeAreaInsetsFromGlobalProps(gp),
    fold:
      layout.fold && typeof layout.fold === 'object'
        ? (layout.fold as Record<string, unknown>)
        : undefined,
  }
}

export function onLayoutChanged(listener: (layout: ShellLayoutSnapshot) => void): () => void {
  const emitter = getLynxRuntime()?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}
  const handler = (payload: unknown) => {
    const raw = Array.isArray(payload) && payload.length === 1 ? payload[0] : payload
    if (raw && typeof raw === 'object') {
      listener(getShellLayoutFromGlobalProps({ __lynxShellLayout: raw as Record<string, unknown> }))
    }
  }
  emitter.addListener(LAYOUT_CHANGED_EVENT, handler)
  return () => emitter.removeListener(LAYOUT_CHANGED_EVENT, handler)
}
