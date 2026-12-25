import { LAYOUT_CHANGED_EVENT } from './layout.js'
import { getLynxRuntime, getNativeModulesTable } from './runtime.js'

export type ColorScheme = 'light' | 'dark'
export type ColorSchemePreference = 'light' | 'dark' | 'system'
export type LunaPalette = 'luna' | 'lunaris'
export type LunaThemeClass =
  | 'luna-light'
  | 'luna-dark'
  | 'lunaris-light'
  | 'lunaris-dark'

export const THEME_CHANGED_EVENTS = [
  'lynxShellThemeChanged',
  'themeChanged',
] as const

function parseExplicitColorScheme(value: unknown): ColorScheme | undefined {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'dark') return 'dark'
    if (normalized === 'light') return 'light'
  }
  return undefined
}

function parseColorSchemeRecord(
  record: Record<string, unknown> | undefined,
): ColorScheme | undefined {
  if (!record) return undefined

  const direct =
    parseExplicitColorScheme(record.theme) ??
    parseExplicitColorScheme(record.colorScheme) ??
    parseExplicitColorScheme(record.scheme)
  if (direct) return direct

  if (typeof record.isDarkMode === 'boolean') {
    return record.isDarkMode ? 'dark' : 'light'
  }

  const layout =
    record.__lynxShellLayout &&
    typeof record.__lynxShellLayout === 'object' &&
    !Array.isArray(record.__lynxShellLayout)
      ? (record.__lynxShellLayout as Record<string, unknown>)
      : undefined
  if (layout) {
    const fromLayout =
      parseExplicitColorScheme(layout.theme) ??
      parseExplicitColorScheme(layout.colorScheme)
    if (fromLayout) return fromLayout
    if (typeof layout.isDarkMode === 'boolean') {
      return layout.isDarkMode ? 'dark' : 'light'
    }
  }

  return undefined
}

function unwrapEventPayload(payload: unknown): unknown {
  let value = payload
  while (Array.isArray(value) && value.length > 0) {
    value = value[0]
  }
  return value
}

function parseThemeEventPayload(payload: unknown): ColorScheme | undefined {
  const unwrapped = unwrapEventPayload(payload)
  const fromString = parseExplicitColorScheme(unwrapped)
  if (fromString) return fromString

  if (!unwrapped || typeof unwrapped !== 'object' || Array.isArray(unwrapped)) {
    return undefined
  }
  const obj = unwrapped as Record<string, unknown>
  const direct = parseColorSchemeRecord(obj)
  if (direct) return direct

  const nested =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : undefined
  return parseColorSchemeRecord(nested)
}

/**
 * Reads the initial color scheme from `globalProps` (or `lynx.__globalProps`):
 * checks `theme`, `colorScheme`, `isDarkMode`, and `__lynxShellLayout.theme`.
 * Case-insensitive `'dark'` (or `isDarkMode === true`) resolves to `'dark'`, else `'light'`.
 */
export function readInitialColorScheme(
  globalProps?: Record<string, unknown> | null,
): ColorScheme {
  const gp = globalProps ?? getLynxRuntime()?.__globalProps ?? {}
  return parseColorSchemeRecord(gp) ?? 'light'
}

/**
 * Notifies the native host shell about the preferred color scheme (`'light'`, `'dark'`, or `'system'`).
 * Safely no-ops when the host shell module does not expose `setColorScheme`.
 */
export function setHostColorScheme(preference: ColorSchemePreference): void {
  const modules = getNativeModulesTable() as
    | Record<
        string,
        { setColorScheme?: (scheme: ColorScheme | null) => void } | undefined
      >
    | undefined
  if (!modules) return

  const value: ColorScheme | null = preference === 'system' ? null : preference
  const setter =
    typeof modules.AngularLynxShellModule?.setColorScheme === 'function'
      ? modules.AngularLynxShellModule.setColorScheme.bind(
          modules.AngularLynxShellModule,
        )
      : typeof modules.AngularLynxShell?.setColorScheme === 'function'
        ? modules.AngularLynxShell.setColorScheme.bind(modules.AngularLynxShell)
        : undefined

  if (!setter) return
  try {
    setter(value)
  } catch {
    // Ignore when host shell does not support dynamic theme overrides.
  }
}

/**
 * Subscribes to `GlobalEventEmitter` for `lynxShellThemeChanged`, `themeChanged`,
 * and `lynxShellLayoutChanged` (when its payload carries `theme` / `colorScheme` / `isDarkMode`).
 */
export function onThemeChanged(
  listener: (scheme: ColorScheme) => void,
): () => void {
  const emitter = getLynxRuntime()?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}

  const handler = (payload: unknown) => {
    const scheme = parseThemeEventPayload(payload)
    if (scheme) {
      listener(scheme)
    }
  }

  for (let i = 0; i < THEME_CHANGED_EVENTS.length; i += 1) {
    emitter.addListener(THEME_CHANGED_EVENTS[i], handler)
  }
  emitter.addListener(LAYOUT_CHANGED_EVENT, handler)

  return () => {
    for (let i = 0; i < THEME_CHANGED_EVENTS.length; i += 1) {
      emitter.removeListener(THEME_CHANGED_EVENTS[i], handler)
    }
    emitter.removeListener(LAYOUT_CHANGED_EVENT, handler)
  }
}

/**
 * Formats a Luna/Lunaris palette + color scheme into its CSS theme class
 * (`'luna-light' | 'luna-dark' | 'lunaris-light' | 'lunaris-dark'`).
 */
export function getLunaThemeClass(
  palette: LunaPalette,
  scheme: ColorScheme,
): LunaThemeClass {
  return `${palette}-${scheme}` as LunaThemeClass
}
