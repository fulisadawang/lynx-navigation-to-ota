/**
 * Platform glass design selection for ReactLynx:
 * - `'glass'`: Liquid Glass (iOS 26+, web, or Android opt-in).
 * - `'frosted'`: UIKit blur materials (iOS 15–25).
 * - `'material'`: Clean translucent / tonal fallback on Android and other platforms.
 */

export type GlassDesign = 'glass' | 'frosted' | 'material'

export type GlassVariant = 'regular' | 'clear'

export type GlassMaterial =
  | 'ultra-thin'
  | 'thin'
  | 'regular'
  | 'thick'
  | 'chrome'

export type GlassOptions = {
  /**
   * What Android gets: `'material'` (the default), or `'glass'` for a blurred
   * translucent surface.
   */
  readonly android?: 'material' | 'glass'
}

/** The first iOS major version whose `blur-view` draws native Liquid Glass. */
export const FIRST_GLASS_IOS = 26

export const glassDesignFor = (
  platform: string | undefined,
  osVersion: string,
  options: GlassOptions = {},
): GlassDesign => {
  const normalized = (platform ?? '').toLowerCase()
  if (normalized === 'ios') {
    const major = parseInt(osVersion, 10)
    if (Number.isFinite(major) && major < FIRST_GLASS_IOS) {
      return 'frosted'
    }
    return 'glass'
  }
  if (normalized === 'android') {
    return options.android ?? 'material'
  }
  if (normalized === 'web') {
    return 'glass'
  }
  return 'material'
}

export type LynxPlatformSnapshot = {
  readonly platform: string
  readonly osVersion: string
  readonly isIOS: boolean
  readonly isAndroid: boolean
  readonly colorScheme: 'light' | 'dark'
}

export const readLynxPlatformSnapshot = (): LynxPlatformSnapshot => {
  const g = globalThis as unknown as {
    SystemInfo?: { platform?: string; osVersion?: string }
    lynx?: {
      __globalProps?: Record<string, unknown>
    }
  }
  const gp = g.lynx?.__globalProps ?? {}
  const rawPlatform = String(
    g.SystemInfo?.platform ?? gp.os ?? gp.platform ?? '',
  )
  const rawVersion = String(
    g.SystemInfo?.osVersion ?? gp.osVersion ?? gp.systemVersion ?? '',
  )
  const lower = rawPlatform.toLowerCase()
  const theme = String(gp.theme ?? '').toLowerCase()
  return {
    platform: rawPlatform,
    osVersion: rawVersion,
    isIOS: lower === 'ios',
    isAndroid: lower === 'android',
    colorScheme: theme === 'dark' ? 'dark' : 'light',
  }
}

export const resolveGlassDesign = (options: GlassOptions = {}): GlassDesign => {
  const info = readLynxPlatformSnapshot()
  return glassDesignFor(info.platform, info.osVersion, options)
}

export const isSystemDrawingGlass = (): boolean =>
  readLynxPlatformSnapshot().isIOS
