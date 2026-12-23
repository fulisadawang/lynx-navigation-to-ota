import { scaleLinear } from '@tanstack/charts/scales/linear'
import type {
  ChartPoint,
  ChartPositionScaleOptions,
} from '@tanstack/charts/types'

import type { ChartColorSchemeOption, UiChartTheme } from './chart-theme.js'
import type { ChartZoomAxes } from './chart-zoom.js'

/** A point in x/y data space, the datum the line, area and scatter presets plot. */
export type XYDatum = {
  readonly x: number
  readonly y: number
  readonly label?: string
}

/**
 * Inner inset per side, as a fraction (`0`–`1`) of the plot's width or height.
 */
export type ChartPadding = {
  readonly top?: number
  readonly right?: number
  readonly bottom?: number
  readonly left?: number
}

/** The axis, grid and tooltip options every cartesian preset takes. */
export type CartesianPresetOptions = {
  readonly tickCount?: number
  readonly showGrid?: boolean
  readonly showXGrid?: boolean
  readonly xAxisLabel?: string
  readonly yAxisLabel?: string
  readonly padding?: ChartPadding
  readonly xMin?: number
  readonly xMax?: number
  readonly yMin?: number
  readonly yMax?: number
  readonly xTickFormat?: (value: number) => string
  readonly yTickFormat?: (value: number) => string
  /** `false` turns the tooltip off. */
  readonly tooltip?: boolean
}

/** Shared props for ReactLynx cartesian chart components. */
export type CartesianChartCommonProps<TDatum = unknown> =
  CartesianPresetOptions & {
    readonly width?: number
    readonly height?: number
    readonly label?: string
    readonly colorScheme?: ChartColorSchemeOption
    readonly theme?: UiChartTheme
    readonly zoomable?: boolean
    readonly zoomAxes?: ChartZoomAxes
    readonly showZoomControls?: boolean
    readonly minZoom?: number
    readonly maxZoom?: number
    readonly zoomStep?: number
    readonly className?: string
    readonly style?: Record<string, string | number | undefined>
    readonly onFocusChange?: (point: ChartPoint | null) => void
    readonly onPointSelect?: (datum: TDatum | null, point: ChartPoint | null) => void
  }

export const pickCartesianOptions = (
  props: CartesianPresetOptions,
): CartesianPresetOptions => ({
  tickCount: props.tickCount,
  showGrid: props.showGrid,
  showXGrid: props.showXGrid,
  xAxisLabel: props.xAxisLabel,
  yAxisLabel: props.yAxisLabel,
  padding: props.padding,
  xMin: props.xMin,
  xMax: props.xMax,
  yMin: props.yMin,
  yMax: props.yMax,
  xTickFormat: props.xTickFormat,
  yTickFormat: props.yTickFormat,
  tooltip: props.tooltip,
})

export const presetAxes = (
  options: CartesianPresetOptions,
  data: {
    readonly x: readonly number[]
    readonly y: readonly number[]
    readonly xMargin?: number
    readonly yInclude?: readonly number[]
  },
) => {
  const { tickCount = 5, padding = {} } = options
  return {
    x: linearAxis({
      values: data.x,
      min: options.xMin,
      max: options.xMax,
      margin: data.xMargin,
      tickCount,
      padding: [padding.left ?? 0, padding.right ?? 0],
      format: options.xTickFormat,
      label: options.xAxisLabel,
      grid: options.showXGrid ?? false,
    }),
    y: linearAxis({
      values: data.y,
      include: data.yInclude,
      min: options.yMin,
      max: options.yMax,
      tickCount,
      padding: [padding.bottom ?? 0, padding.top ?? 0],
      format: options.yTickFormat,
      label: options.yAxisLabel,
      grid: options.showGrid ?? true,
    }),
  }
}

export type LinearAxisOptions = {
  readonly values: readonly number[]
  readonly min?: number
  readonly max?: number
  readonly include?: readonly number[]
  readonly tickCount: number
  readonly padding?: readonly [number, number]
  readonly margin?: number
  readonly format?: (value: number) => string
  readonly label?: string
  readonly grid: boolean
}

export const linearAxis = (
  options: LinearAxisOptions,
): ChartPositionScaleOptions<number> => {
  const values = [...options.values, ...(options.include ?? [])].filter(
    Number.isFinite,
  )
  let lo = options.min ?? (values.length ? Math.min(...values) : 0)
  let hi = options.max ?? (values.length ? Math.max(...values) : 1)
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.5
    lo -= pad
    hi += pad
  }
  if (lo > hi) [lo, hi] = [hi, lo]
  if (options.min === undefined || options.max === undefined) {
    const nice = scaleLinear()
      .domain([lo, hi])
      .nice(options.tickCount)
      .domain()
    lo = options.min ?? nice[0]
    hi = options.max ?? nice[1]
  }
  const margin = options.margin ?? 0
  lo -= margin
  hi += margin
  const [padLo, padHi] = options.padding ?? [0, 0]
  const keep = 1 - padLo - padHi
  if ((padLo || padHi) && keep > 0) {
    const span = (hi - lo) / keep
    lo -= padLo * span
    hi = lo + span
  }
  return {
    scale: scaleLinear().domain([lo, hi]),
    grid: options.grid,
    axis: {
      label: options.label || undefined,
      ticks: { count: options.tickCount, format: options.format },
    },
  }
}

/** Smallest gap between neighboring values, `1` for fewer than two. */
export const minSpacing = (values: readonly number[]): number => {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  let spacing = Infinity
  for (let i = 1; i < sorted.length; i += 1) {
    spacing = Math.min(spacing, sorted[i]! - sorted[i - 1]!)
  }
  return Number.isFinite(spacing) && spacing > 0 ? spacing : 1
}

export const DEFAULT_SERIES_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
] as const
