import { useCallback, useEffect, useState } from '@lynx-js/react'

import { getShellLayoutFromGlobalProps, onLayoutChanged } from './layout.js'
import {
  onLocaleChanged,
  parseLocaleState,
  readInitialLocaleState,
  setLocale as bridgeSetLocale,
} from './locale.js'
import {
  getLunaThemeClass,
  onThemeChanged,
  readInitialColorScheme,
  setHostColorScheme,
  type ColorScheme,
  type ColorSchemePreference,
  type LunaPalette,
  type LunaThemeClass,
} from './theme.js'
import type {
  LocaleSelection,
  LocaleState,
  NativeResult,
  SafeAreaInsets,
  ShellLayoutSnapshot,
  SupportedLocale,
} from './types.js'

export interface UseLocaleResult {
  locale: SupportedLocale
  state: LocaleState
  setLocale: (
    locale: LocaleSelection,
  ) => Promise<NativeResult<LocaleState & { affectedCount?: number }>>
  isZh: boolean
  isEn: boolean
}

export interface UseThemeOptions {
  defaultPreference?: ColorSchemePreference
  palette?: LunaPalette
}

export interface UseThemeResult {
  scheme: ColorScheme
  preference: ColorSchemePreference
  setPreference: (preference: ColorSchemePreference) => void
  isDark: boolean
  palette: LunaPalette
  themeClass: LunaThemeClass
}

/**
 * Reactive ReactLynx hook for app locale state (`zh-CN` / `en-US`).
 */
export function useLocale(): UseLocaleResult {
  const [state, setState] = useState<LocaleState>(() => readInitialLocaleState())

  useEffect(() => {
    return onLocaleChanged((next) => {
      setState(next)
    })
  }, [])

  const setLocale = useCallback(
    async (
      locale: LocaleSelection,
    ): Promise<NativeResult<LocaleState & { affectedCount?: number }>> => {
      const result = await bridgeSetLocale(locale)
      const parsed = parseLocaleState(result?.data)
      if (parsed) {
        setState(parsed)
      }
      return result
    },
    [],
  )

  return {
    locale: state.locale,
    state,
    setLocale,
    isZh: state.language === 'zh',
    isEn: state.language === 'en',
  }
}

/**
 * Reactive ReactLynx hook for viewport geometry, orientation, fold state, and safe-area insets.
 */
export function useViewport(): ShellLayoutSnapshot {
  const [layout, setLayout] = useState<ShellLayoutSnapshot>(() =>
    getShellLayoutFromGlobalProps(),
  )

  useEffect(() => {
    return onLayoutChanged((next) => {
      setLayout(next)
    })
  }, [])

  return layout
}

/**
 * Reactive ReactLynx hook returning the current safe-area insets derived from `useViewport()`.
 */
export function useSafeArea(): SafeAreaInsets {
  return useViewport().safeAreaInsets
}

/**
 * Reactive ReactLynx hook for host color scheme + Luna/Lunaris theme class resolution.
 */
export function useTheme(options?: UseThemeOptions): UseThemeResult {
  const palette: LunaPalette = options?.palette ?? 'luna'
  const defaultPreference: ColorSchemePreference =
    options?.defaultPreference ?? 'system'

  const [systemScheme, setSystemScheme] = useState<ColorScheme>(() =>
    readInitialColorScheme(),
  )
  const [preference, setPreferenceState] =
    useState<ColorSchemePreference>(defaultPreference)

  useEffect(() => {
    return onThemeChanged((next) => {
      setSystemScheme(next)
    })
  }, [])

  const setPreference = useCallback((next: ColorSchemePreference) => {
    setPreferenceState(next)
    setHostColorScheme(next)
  }, [])

  const scheme: ColorScheme =
    preference === 'system' ? systemScheme : preference

  return {
    scheme,
    preference,
    setPreference,
    isDark: scheme === 'dark',
    palette,
    themeClass: getLunaThemeClass(palette, scheme),
  }
}

export {
  loadFont,
  prefetchResources,
  cancelResourcePrefetch,
  accessibility,
  type PrefetchResourceType,
  type ResourcePrefetchOptions,
  type ResourcePrefetchResponse,
  type CancelResourcePrefetchResponse,
  type AccessibilityAnnounceOptions,
} from './resources.js'

export {
  THEME_CHANGED_EVENTS,
  getLunaThemeClass,
  readInitialColorScheme,
  setHostColorScheme,
  onThemeChanged,
  type ColorScheme,
  type ColorSchemePreference,
  type LunaPalette,
  type LunaThemeClass,
} from './theme.js'
