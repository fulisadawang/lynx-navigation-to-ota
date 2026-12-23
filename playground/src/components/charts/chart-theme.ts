import type { ChartTheme } from '@tanstack/charts/types'

/**
 * Color tokens and theme helpers for ReactLynx SVG charts.
 *
 * Lynx's native `<svg>` element parses standalone SVG XML strings without
 * access to CSS custom properties, so `var(--token)` paints are resolved into
 * concrete `rgba(...)` / hex colors right before serialization.
 */

export type ChartColorTokens = Readonly<Record<string, string>>

export type ChartColorScheme = 'light' | 'dark'

export type ChartColorSchemeOption =
  | ChartColorScheme
  | 'system'
  | (() => ChartColorScheme)

export type UiChartTheme = {
  readonly light: ChartColorTokens
  readonly dark: ChartColorTokens
  readonly colorScheme?: ChartColorSchemeOption
  readonly chart: Partial<ChartTheme>
}

export const CHART_LIGHT_COLORS: ChartColorTokens = {
  background: 'rgba(255, 255, 255, 1)',
  foreground: 'rgba(15, 23, 42, 1)',
  card: 'rgba(255, 255, 255, 1)',
  'card-foreground': 'rgba(15, 23, 42, 1)',
  primary: 'rgba(37, 99, 235, 1)',
  'primary-foreground': 'rgba(255, 255, 255, 1)',
  secondary: 'rgba(241, 245, 249, 1)',
  'secondary-foreground': 'rgba(15, 23, 42, 1)',
  muted: 'rgba(241, 245, 249, 1)',
  'muted-foreground': 'rgba(100, 116, 139, 1)',
  accent: 'rgba(241, 245, 249, 1)',
  'accent-foreground': 'rgba(15, 23, 42, 1)',
  destructive: 'rgba(220, 38, 38, 1)',
  'destructive-foreground': 'rgba(250, 250, 250, 1)',
  'destructive-subtle': 'rgba(220, 38, 38, 0.08)',
  border: 'rgba(226, 232, 240, 1)',
  input: 'rgba(226, 232, 240, 1)',
  ring: 'rgba(37, 99, 235, 1)',
  'ring-subtle': 'rgba(37, 99, 235, 0.35)',
  'chart-1': 'rgba(59, 130, 246, 1)',
  'chart-2': 'rgba(16, 185, 129, 1)',
  'chart-3': 'rgba(245, 158, 11, 1)',
  'chart-4': 'rgba(139, 92, 246, 1)',
  'chart-5': 'rgba(236, 72, 153, 1)',
  'glass-tint': 'rgba(24, 24, 27, 1)',
  'glass-tint-foreground': 'rgba(250, 250, 250, 1)',
  'glass-foreground': 'rgba(9, 9, 11, 1)',
  'glass-muted-foreground': 'rgba(63, 63, 70, 1)',
  'glass-clear-foreground': 'rgba(255, 255, 255, 1)',
  'glass-dim': 'rgba(0, 0, 0, 0.35)',
}

export const CHART_DARK_COLORS: ChartColorTokens = {
  background: 'rgba(9, 9, 11, 1)',
  foreground: 'rgba(248, 250, 252, 1)',
  card: 'rgba(24, 24, 27, 1)',
  'card-foreground': 'rgba(248, 250, 252, 1)',
  primary: 'rgba(96, 165, 250, 1)',
  'primary-foreground': 'rgba(15, 23, 42, 1)',
  secondary: 'rgba(39, 39, 42, 1)',
  'secondary-foreground': 'rgba(248, 250, 252, 1)',
  muted: 'rgba(39, 39, 42, 1)',
  'muted-foreground': 'rgba(148, 163, 184, 1)',
  accent: 'rgba(39, 39, 42, 1)',
  'accent-foreground': 'rgba(248, 250, 252, 1)',
  destructive: 'rgba(248, 113, 113, 1)',
  'destructive-foreground': 'rgba(24, 24, 27, 1)',
  'destructive-subtle': 'rgba(248, 113, 113, 0.14)',
  border: 'rgba(51, 65, 85, 1)',
  input: 'rgba(39, 39, 42, 1)',
  ring: 'rgba(148, 163, 184, 1)',
  'ring-subtle': 'rgba(148, 163, 184, 0.4)',
  'chart-1': 'rgba(96, 165, 250, 1)',
  'chart-2': 'rgba(52, 211, 153, 1)',
  'chart-3': 'rgba(251, 191, 36, 1)',
  'chart-4': 'rgba(167, 139, 250, 1)',
  'chart-5': 'rgba(244, 114, 182, 1)',
  'glass-tint': 'rgba(250, 250, 250, 1)',
  'glass-tint-foreground': 'rgba(24, 24, 27, 1)',
  'glass-foreground': 'rgba(250, 250, 250, 1)',
  'glass-muted-foreground': 'rgba(212, 212, 216, 1)',
  'glass-clear-foreground': 'rgba(255, 255, 255, 1)',
  'glass-dim': 'rgba(0, 0, 0, 0.35)',
}

export const DEFAULT_CHART_THEME: Partial<ChartTheme> = {
  foreground: 'var(--foreground)',
  muted: 'var(--muted-foreground)',
  grid: 'var(--foreground)',
  background: 'transparent',
  palette: [
    'var(--chart-1)',
    'var(--chart-2)',
    'var(--chart-3)',
    'var(--chart-4)',
    'var(--chart-5)',
  ],
}

export const DEFAULT_UI_CHART_THEME: UiChartTheme = {
  light: CHART_LIGHT_COLORS,
  dark: CHART_DARK_COLORS,
  colorScheme: 'system',
  chart: DEFAULT_CHART_THEME,
}

export const createChartTheme = (overrides?: {
  light?: ChartColorTokens
  dark?: ChartColorTokens
  chart?: Partial<ChartTheme>
  colorScheme?: ChartColorSchemeOption
}): UiChartTheme => ({
  light: { ...CHART_LIGHT_COLORS, ...overrides?.light },
  dark: { ...CHART_DARK_COLORS, ...overrides?.dark },
  chart: { ...DEFAULT_CHART_THEME, ...overrides?.chart },
  colorScheme: overrides?.colorScheme ?? 'system',
})

export const readSystemColorScheme = (): ChartColorScheme => {
  const lynxGlobal = (
    globalThis as { lynx?: { __globalProps?: { theme?: string } } }
  ).lynx
  const raw = String(lynxGlobal?.__globalProps?.theme ?? '').toLowerCase()
  return raw === 'dark' ? 'dark' : 'light'
}

export const resolveChartColorScheme = (
  option: ChartColorSchemeOption | undefined,
): ChartColorScheme => {
  if (option === 'light' || option === 'dark') return option
  if (typeof option === 'function') return option()
  return readSystemColorScheme()
}

export const resolveChartColors = (
  scheme: ChartColorScheme,
  theme: UiChartTheme = DEFAULT_UI_CHART_THEME,
): ChartColorTokens => (scheme === 'dark' ? theme.dark : theme.light)

/**
 * Turns a CSS-shaped paint into a concrete color an SVG parser can draw:
 * `var(--token)` (with or without a fallback) becomes the token's value,
 * `currentColor` the foreground. Anything else (`#2563eb`, `rgba(...)`,
 * `url(#id)`) passes through unchanged.
 */
export const resolveChartPaint = (
  paint: string,
  colors: ChartColorTokens,
): string => {
  const value = paint.trim()
  if (value === 'currentColor' || value === 'CanvasText') {
    return colors['foreground'] ?? value
  }
  if (value === 'Canvas') return colors['background'] ?? value
  if (!value.startsWith('var(') || !value.endsWith(')')) return value

  const inner = value.slice(4, -1)
  const comma = inner.indexOf(',')
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim()
  const token = colors[name.replace(/^--/, '')]
  if (token !== undefined) return token
  return comma < 0
    ? (colors['foreground'] ?? value)
    : resolveChartPaint(inner.slice(comma + 1), colors)
}
