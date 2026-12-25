import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Context,
  type ReactNode,
} from '@lynx-js/react'
import type { CSSProperties } from '@lynx-js/types'

export type LunaColorScheme = 'light' | 'dark'
export type LunaColorSchemePreference = 'light' | 'dark' | 'system'
export type LunaPalette = 'luna' | 'lunaris'
export type LunaThemeClass =
  | 'luna-light'
  | 'luna-dark'
  | 'lunaris-light'
  | 'lunaris-dark'

export const LUNA_THEME_EVENTS = [
  'lynxShellThemeChanged',
  'themeChanged',
  'lynxShellLayoutChanged',
] as const

export interface LunaThemeContextValue {
  readonly scheme: LunaColorScheme
  readonly preference: LunaColorSchemePreference
  readonly setPreference: (preference: LunaColorSchemePreference) => void
  readonly isDark: boolean
  readonly palette: LunaPalette
  readonly setPalette: (palette: LunaPalette) => void
  readonly themeClass: LunaThemeClass
}

export interface LunaThemeProviderProps {
  /** Luna palette family (`'luna'` or `'lunaris'`, default `'luna'`). */
  readonly palette?: LunaPalette
  /** Initial scheme preference (`'light'`, `'dark'`, or `'system'`, default `'system'`). */
  readonly defaultPreference?: LunaColorSchemePreference
  readonly className?: string
  readonly style?: Record<string, unknown>
  readonly children?: ReactNode
}

interface GlobalEmitterLike {
  addListener(eventName: string, listener: (payload: unknown) => void): void
  removeListener(eventName: string, listener: (payload: unknown) => void): void
}

interface HostGlobals {
  lynx?: {
    __globalProps?: Record<string, unknown>
    getJSModule?(name: 'GlobalEventEmitter'): GlobalEmitterLike
  }
  NativeModules?: Record<
    string,
    { setColorScheme?: (scheme: LunaColorScheme | null) => void } | undefined
  >
}

function getHostGlobals(): HostGlobals {
  return globalThis as unknown as HostGlobals
}

function parseSchemeString(value: unknown): LunaColorScheme | undefined {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'dark') return 'dark'
    if (normalized === 'light') return 'light'
  }
  return undefined
}

function parseSchemeFromRecord(
  record: Record<string, unknown> | undefined,
): LunaColorScheme | undefined {
  if (!record) return undefined
  const direct =
    parseSchemeString(record.theme) ??
    parseSchemeString(record.colorScheme) ??
    parseSchemeString(record.scheme)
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
      parseSchemeString(layout.theme) ?? parseSchemeString(layout.colorScheme)
    if (fromLayout) return fromLayout
    if (typeof layout.isDarkMode === 'boolean') {
      return layout.isDarkMode ? 'dark' : 'light'
    }
  }
  return undefined
}

function parseThemeEvent(payload: unknown): LunaColorScheme | undefined {
  let value = payload
  while (Array.isArray(value) && value.length > 0) {
    value = value[0]
  }
  const direct = parseSchemeString(value)
  if (direct) return direct
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const obj = value as Record<string, unknown>
  const top = parseSchemeFromRecord(obj)
  if (top) return top
  const nested =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : undefined
  return parseSchemeFromRecord(nested)
}

export function resolveLunaThemeClass(
  palette: LunaPalette,
  scheme: LunaColorScheme,
): LunaThemeClass {
  return `${palette}-${scheme}` as LunaThemeClass
}

export function readInitialLunaColorScheme(
  globalProps?: Record<string, unknown> | null,
): LunaColorScheme {
  const gp = globalProps ?? getHostGlobals().lynx?.__globalProps ?? {}
  return parseSchemeFromRecord(gp) ?? 'light'
}

export function notifyHostColorScheme(
  preference: LunaColorSchemePreference,
): void {
  const modules = getHostGlobals().NativeModules
  if (!modules) return

  const value: LunaColorScheme | null =
    preference === 'system' ? null : preference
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
    // Ignore when native host does not implement setColorScheme.
  }
}

export function subscribeHostThemeChange(
  listener: (scheme: LunaColorScheme) => void,
): () => void {
  const emitter = getHostGlobals().lynx?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}

  const handler = (payload: unknown) => {
    const next = parseThemeEvent(payload)
    if (next) {
      listener(next)
    }
  }

  for (let i = 0; i < LUNA_THEME_EVENTS.length; i += 1) {
    emitter.addListener(LUNA_THEME_EVENTS[i], handler)
  }

  return () => {
    for (let i = 0; i < LUNA_THEME_EVENTS.length; i += 1) {
      emitter.removeListener(LUNA_THEME_EVENTS[i], handler)
    }
  }
}

const DEFAULT_LUNA_THEME_CONTEXT: LunaThemeContextValue = {
  scheme: 'light',
  preference: 'system',
  setPreference: () => {},
  isDark: false,
  palette: 'luna',
  setPalette: () => {},
  themeClass: 'luna-light',
}

export const LunaThemeContext: Context<LunaThemeContextValue> =
  createContext<LunaThemeContextValue>(DEFAULT_LUNA_THEME_CONTEXT)

/**
 * Provides reactive Luna/Lunaris light & dark theme state synchronized with
 * `lynx.__globalProps`, `GlobalEventEmitter` (`lynxShellThemeChanged`,
 * `themeChanged`, `lynxShellLayoutChanged`), and `NativeModules.AngularLynxShellModule.setColorScheme`.
 *
 * Applies `.luna-light`, `.luna-dark`, `.lunaris-light`, or `.lunaris-dark` on the wrapper `<view>`.
 */
export function LunaThemeProvider(props: LunaThemeProviderProps) {
  const {
    palette = 'luna',
    defaultPreference = 'system',
    className,
    style,
    children,
  } = props

  const [systemScheme, setSystemScheme] = useState<LunaColorScheme>(() =>
    readInitialLunaColorScheme(),
  )
  const [preference, setPreferenceState] =
    useState<LunaColorSchemePreference>(defaultPreference)
  const [activePalette, setActivePalette] = useState<LunaPalette>(palette)

  useEffect(() => {
    setActivePalette(palette)
  }, [palette])

  useEffect(() => {
    return subscribeHostThemeChange((next) => {
      setSystemScheme(next)
    })
  }, [])

  const setPreference = useCallback((next: LunaColorSchemePreference) => {
    setPreferenceState(next)
    notifyHostColorScheme(next)
  }, [])

  const scheme: LunaColorScheme =
    preference === 'system' ? systemScheme : preference
  const themeClass = resolveLunaThemeClass(activePalette, scheme)
  const combinedClass = className ? `${themeClass} ${className}` : themeClass

  const value = useMemo<LunaThemeContextValue>(
    () => ({
      scheme,
      preference,
      setPreference,
      isDark: scheme === 'dark',
      palette: activePalette,
      setPalette: setActivePalette,
      themeClass,
    }),
    [scheme, preference, setPreference, activePalette, themeClass],
  )

  return (
    <LunaThemeContext.Provider value={value}>
      <view
        className={combinedClass}
        style={style as CSSProperties | undefined}
      >
        {children}
      </view>
    </LunaThemeContext.Provider>
  )
}

export function useLunaTheme(): LunaThemeContextValue {
  return useContext(LunaThemeContext)
}
