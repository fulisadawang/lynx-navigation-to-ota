import { focusGroupX } from '@tanstack/charts/focus'
import { group } from '@tanstack/charts/group'
import { scaleBand } from '@tanstack/charts/scales/band'
import { stack } from '@tanstack/charts/stack'
import {
  areaY,
  barY,
  d3Curve,
  defineChart,
  dot,
  lineY,
  link,
  rect,
} from '@tanstack/charts/universal'
import type {
  ChartGradient,
  ChartMark,
  ChartPoint,
  ChartTooltipContent,
  ChartTooltipContentContext,
  ChartTooltipExtensionToken,
} from '@tanstack/charts/types'
import {
  arc as d3Arc,
  curveMonotoneX,
  pie as d3Pie,
  type PieArcDatum,
} from 'd3-shape'

import {
  DEFAULT_SERIES_COLORS,
  minSpacing,
  presetAxes,
  type CartesianPresetOptions,
  type XYDatum,
} from './chart-presets.js'
import { escapeSvgAttribute } from './chart-scene.js'

/**
 * Marker tooltip extension for ReactLynx charts. Passing `tooltip` in
 * `defineChart({ marks, tooltip })` enables the native floating tooltip card.
 */
export const tooltip: ChartTooltipExtensionToken<'lynx'> = {
  id: 'lynx-tooltip',
  create: () => undefined,
  __chartExtensionType: 'tooltip',
  __chartTooltipHost: 'lynx',
}

// ---------------------------------------------------------------------------
// LineChart definition
// ---------------------------------------------------------------------------

export type LineSeries = {
  readonly id?: string
  readonly name: string
  readonly data: readonly XYDatum[]
  readonly color?: string
  readonly strokeWidth?: number
  readonly showDots?: boolean
  readonly dotRadius?: number
}

export type LineChartOptions = {
  readonly data?: readonly XYDatum[]
  readonly series?: readonly LineSeries[]
  readonly color?: string
  readonly strokeWidth?: number
  readonly dotRadius?: number
  readonly showDots?: boolean
  readonly smooth?: boolean
} & CartesianPresetOptions

type TaggedXYDatum = XYDatum & { readonly seriesName: string }

export const lineChartDefinition = (options: LineChartOptions) => {
  const {
    data = [],
    series,
    color = 'var(--chart-1)',
    strokeWidth = 2,
    dotRadius = 3,
    showDots = true,
    smooth = false,
  } = options

  const resolvedSeries: readonly LineSeries[] =
    series && series.length > 0
      ? series
      : [{ id: 'series-0', name: 'Series', data, color }]

  const curve = smooth ? d3Curve(curveMonotoneX) : undefined
  const marks: ChartMark<any, any, any, any, any, any, any>[] = []
  const allX: number[] = []
  const allY: number[] = []

  resolvedSeries.forEach((item, index) => {
    const seriesColor =
      item.color ??
      DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!
    const sw = item.strokeWidth ?? strokeWidth
    const dr = item.dotRadius ?? dotRadius
    const dotsVisible = item.showDots ?? showDots

    const tagged: TaggedXYDatum[] = item.data.map((pt) => {
      allX.push(pt.x)
      allY.push(pt.y)
      return { ...pt, seriesName: item.name }
    })

    marks.push(
      lineY(tagged, {
        id: item.id ?? `line-${index}`,
        x: 'x',
        y: 'y',
        z: 'seriesName',
        stroke: seriesColor,
        strokeWidth: sw,
        curve,
      }),
    )

    if (dotsVisible && dr > 0) {
      marks.push(
        dot(tagged, {
          id: `${item.id ?? `line-${index}`}-dots`,
          x: 'x',
          y: 'y',
          z: 'seriesName',
          r: dr,
          fill: seriesColor,
          stroke: 'var(--card)',
          strokeWidth: 1.5,
        }),
      )
    }
  })

  return defineChart({
    marks,
    scales: presetAxes(options, { x: allX, y: allY }),
    focus: resolvedSeries.length > 1 ? focusGroupX : undefined,
    tooltip: options.tooltip === false ? false : tooltip,
  })
}

// ---------------------------------------------------------------------------
// BarChart definition
// ---------------------------------------------------------------------------

export type BarDatum = {
  readonly x: number | string
  readonly y: number
}

export type BarSeries = {
  readonly id?: string
  readonly name: string
  readonly data: readonly BarDatum[]
  readonly color?: string
}

export type BarChartMode = 'grouped' | 'stacked'

export type BarChartOptions = {
  readonly data?: readonly BarDatum[]
  readonly series?: readonly BarSeries[]
  readonly mode?: BarChartMode
  readonly color?: string
  readonly colors?: readonly string[]
  readonly barWidthRatio?: number
  readonly baseline?: number
  readonly radius?: number
} & CartesianPresetOptions

type MultiBarRow = {
  readonly x: string
  readonly y: number
  readonly series: string
}

export const barChartDefinition = (options: BarChartOptions) => {
  const {
    data = [],
    series,
    mode = 'grouped',
    color = 'var(--chart-1)',
    colors = [],
    barWidthRatio = 0.7,
    baseline = 0,
    radius = 4,
  } = options

  const ratio = Math.min(1, Math.max(0.05, barWidthRatio))
  const tooltipOption = options.tooltip === false ? false : tooltip

  if (series && series.length > 0) {
    const rows: MultiBarRow[] = []
    const seriesNames: string[] = []
    const seriesColors: string[] = []
    const totalsByX = new Map<string, number>()

    series.forEach((s, index) => {
      seriesNames.push(s.name)
      seriesColors.push(
        s.color ?? DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!,
      )
      for (const d of s.data) {
        const key = String(d.x)
        rows.push({ x: key, y: d.y, series: s.name })
        totalsByX.set(key, (totalsByX.get(key) ?? 0) + Math.max(0, d.y))
      }
    })

    const yValues =
      mode === 'stacked'
        ? Array.from(totalsByX.values())
        : rows.map((r) => r.y)
    const axes = presetAxes(options, {
      x: [],
      y: yValues,
      yInclude: [baseline],
    })

    return defineChart({
      marks: [
        barY(rows, {
          x: 'x',
          y: 'y',
          ...(mode === 'stacked' ? {} : { y1: baseline }),
          z: 'series',
          color: 'series',
          layout: mode === 'stacked' ? stack() : group({ padding: 0.14 }),
          radius:
            radius > 0
              ? { end: radius, stack: mode === 'stacked' ? 'outer' : 'each' }
              : 0,
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand().padding(1 - ratio),
          grid: options.showXGrid ?? false,
          axis: { label: options.xAxisLabel || undefined },
        },
        y: axes.y,
      },
      color: {
        domain: seriesNames,
        range: seriesColors,
      },
      focus: focusGroupX,
      tooltip: tooltipOption,
    })
  }

  const categorical = data.some((d) => typeof d.x === 'string')
  const xs = categorical ? [] : data.map((d) => d.x as number)
  const spacing = minSpacing(xs)
  const axes = presetAxes(options, {
    x: xs,
    y: data.map((d) => d.y),
    yInclude: [baseline],
    xMargin: spacing / 2,
  })

  if (categorical) {
    return defineChart({
      marks: [
        barY(data, {
          x: (d) => String(d.x),
          y: 'y',
          y1: baseline,
          fill: colors.length
            ? (_d, { index }) => colors[index % colors.length]!
            : color,
          radius: radius > 0 ? { end: radius } : 0,
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand().padding(1 - ratio),
          grid: options.showXGrid ?? false,
          axis: { label: options.xAxisLabel || undefined },
        },
        y: axes.y,
      },
      tooltip: tooltipOption,
    })
  }

  const half = (ratio * spacing) / 2
  return defineChart({
    marks: [
      rect(data, {
        x1: (d) => (d.x as number) - half,
        x2: (d) => (d.x as number) + half,
        y1: () => baseline,
        y2: 'y',
        ...(colors.length
          ? { color: (_d: BarDatum, { index }: { index: number }) => index }
          : { fill: color }),
        radius,
      }),
    ],
    scales: axes,
    ...(colors.length
      ? {
          color: {
            domain: data.map((_d, index) => index),
            range: data.map((_d, index) => colors[index % colors.length]!),
          },
        }
      : {}),
    tooltip: tooltipOption,
  })
}

// ---------------------------------------------------------------------------
// AreaChart definition
// ---------------------------------------------------------------------------

export type AreaSeries = {
  readonly id?: string
  readonly name: string
  readonly data: readonly XYDatum[]
  readonly color?: string
  readonly strokeWidth?: number
  readonly fillOpacity?: number
  readonly showDots?: boolean
  readonly dotRadius?: number
}

export type AreaChartOptions = {
  readonly data?: readonly XYDatum[]
  readonly series?: readonly AreaSeries[]
  readonly color?: string
  readonly strokeWidth?: number
  readonly dotRadius?: number
  readonly showDots?: boolean
  readonly fillOpacity?: number
  readonly gradient?: boolean
  readonly baseline?: number
  readonly smooth?: boolean
} & CartesianPresetOptions

export const areaChartDefinition = (options: AreaChartOptions) => {
  const {
    data = [],
    series,
    color = 'var(--chart-1)',
    strokeWidth = 2,
    dotRadius = 3,
    showDots = false,
    fillOpacity = 0.36,
    gradient = true,
    baseline = 0,
    smooth = true,
  } = options

  const resolvedSeries: readonly AreaSeries[] =
    series && series.length > 0
      ? series
      : [{ id: 'area-0', name: 'Series', data, color }]

  const curve = smooth ? d3Curve(curveMonotoneX) : undefined
  const marks: ChartMark<any, any, any, any, any, any, any>[] = []
  const gradients: ChartGradient[] = []
  const allX: number[] = []
  const allY: number[] = []

  resolvedSeries.forEach((item, index) => {
    const seriesColor =
      item.color ??
      DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!
    const sw = item.strokeWidth ?? strokeWidth
    const dr = item.dotRadius ?? dotRadius
    const dotsVisible = item.showDots ?? showDots
    const topOpacity = item.fillOpacity ?? fillOpacity

    const tagged: TaggedXYDatum[] = item.data.map((pt) => {
      allX.push(pt.x)
      allY.push(pt.y)
      return { ...pt, seriesName: item.name }
    })

    const gradientId = `area-fill-${index}`
    if (gradient) {
      gradients.push({
        id: gradientId,
        type: 'linear',
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 1,
        stops: [
          { offset: 0, color: seriesColor, opacity: topOpacity },
          { offset: 1, color: seriesColor, opacity: 0.02 },
        ],
      })
    }

    marks.push(
      areaY(tagged, {
        id: `${item.id ?? `area-${index}`}-fill`,
        x: 'x',
        y: 'y',
        y1: baseline,
        z: 'seriesName',
        fill: gradient ? `url(#${gradientId})` : seriesColor,
        fillOpacity: gradient ? 1 : topOpacity,
        curve,
      }),
      lineY(tagged, {
        id: `${item.id ?? `area-${index}`}-line`,
        x: 'x',
        y: 'y',
        z: 'seriesName',
        stroke: seriesColor,
        strokeWidth: sw,
        curve,
      }),
    )

    if (dotsVisible && dr > 0) {
      marks.push(
        dot(tagged, {
          id: `${item.id ?? `area-${index}`}-dots`,
          x: 'x',
          y: 'y',
          z: 'seriesName',
          r: dr,
          fill: seriesColor,
          stroke: 'var(--card)',
          strokeWidth: 1.5,
        }),
      )
    }
  })

  return defineChart({
    marks,
    gradients: gradients.length > 0 ? gradients : undefined,
    scales: presetAxes(options, {
      x: allX,
      y: allY,
      yInclude: [baseline],
    }),
    focus: resolvedSeries.length > 1 ? focusGroupX : undefined,
    tooltip: options.tooltip === false ? false : tooltip,
  })
}

// ---------------------------------------------------------------------------
// ScatterChart definition
// ---------------------------------------------------------------------------

export type ScatterSeries = {
  readonly id?: string
  readonly name: string
  readonly data: readonly XYDatum[]
  readonly color?: string
  readonly radius?: number
  readonly sizes?: readonly number[]
}

export type ScatterChartOptions = {
  readonly data?: readonly XYDatum[]
  readonly series?: readonly ScatterSeries[]
  readonly color?: string
  readonly colors?: readonly string[]
  readonly radius?: number
  readonly sizes?: readonly number[]
} & CartesianPresetOptions

const SCATTER_INSET = 0.05

export const scatterChartDefinition = (options: ScatterChartOptions) => {
  const {
    data = [],
    series,
    color = 'var(--chart-1)',
    colors = [],
    radius = 5,
    sizes = [],
  } = options

  const padding = options.padding ?? {}
  const paddedOptions: CartesianPresetOptions = {
    ...options,
    padding: {
      top: padding.top ?? SCATTER_INSET,
      right: padding.right ?? SCATTER_INSET,
      bottom: padding.bottom ?? SCATTER_INSET,
      left: padding.left ?? SCATTER_INSET,
    },
  }

  if (series && series.length > 0) {
    const marks: ChartMark<any, any, any, any, any, any, any>[] = []
    const allX: number[] = []
    const allY: number[] = []

    series.forEach((item, index) => {
      const seriesColor =
        item.color ??
        DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!
      const r = item.radius ?? radius
      const sSizes = item.sizes ?? []
      const tagged: TaggedXYDatum[] = item.data.map((pt) => {
        allX.push(pt.x)
        allY.push(pt.y)
        return { ...pt, seriesName: item.name }
      })
      marks.push(
        dot(tagged, {
          id: item.id ?? `scatter-${index}`,
          x: 'x',
          y: 'y',
          z: 'seriesName',
          r: sSizes.length
            ? (_d, { index: ptIdx }) => sSizes[ptIdx] ?? r
            : r,
          fill: seriesColor,
          fillOpacity: 0.85,
          stroke: seriesColor,
          strokeWidth: 1.5,
        }),
      )
    })

    return defineChart({
      marks,
      scales: presetAxes(paddedOptions, { x: allX, y: allY }),
      tooltip: options.tooltip === false ? false : tooltip,
    })
  }

  return defineChart({
    marks: [
      dot(data, {
        x: 'x',
        y: 'y',
        r: sizes.length ? (_d, { index }) => sizes[index] ?? radius : radius,
        ...(colors.length
          ? { color: (_d: XYDatum, { index }: { index: number }) => index }
          : { fill: color }),
        fillOpacity: 0.85,
      }),
    ],
    scales: presetAxes(paddedOptions, {
      x: data.map((d) => d.x),
      y: data.map((d) => d.y),
    }),
    ...(colors.length
      ? {
          color: {
            domain: data.map((_d, index) => index),
            range: data.map((_d, index) => colors[index % colors.length]!),
          },
        }
      : {}),
    tooltip: options.tooltip === false ? false : tooltip,
  })
}

// ---------------------------------------------------------------------------
// CandlestickChart definition
// ---------------------------------------------------------------------------

export type CandlestickDatum = {
  readonly x: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly label?: string
}

export type CandlestickChartOptions = {
  readonly data: readonly CandlestickDatum[]
  readonly upColor?: string
  readonly downColor?: string
  readonly wickWidth?: number
  readonly bodyWidthRatio?: number
} & CartesianPresetOptions

const isUp = (d: CandlestickDatum): boolean => d.close >= d.open

const isCandle = (datum: unknown): datum is CandlestickDatum =>
  typeof datum === 'object' &&
  datum !== null &&
  'open' in datum &&
  'close' in datum

export const candlestickChartDefinition = (
  options: CandlestickChartOptions,
) => {
  const {
    data,
    upColor = 'rgba(34, 197, 94, 1)',
    downColor = 'rgba(239, 68, 68, 1)',
    wickWidth = 1.5,
    bodyWidthRatio = 0.6,
  } = options

  const xs = data.map((d) => d.x)
  const spacing = minSpacing(xs)
  const half = (Math.min(1, Math.max(0.1, bodyWidthRatio)) * spacing) / 2

  return defineChart({
    marks: [
      link(data, {
        x1: 'x',
        y1: 'low',
        x2: 'x',
        y2: 'high',
        stroke: (d) => (isUp(d) ? upColor : downColor),
        strokeWidth: wickWidth,
      }),
      rect(data, {
        x1: (d) => d.x - half,
        x2: (d) => d.x + half,
        y1: 'open',
        y2: 'close',
        color: (d) => (isUp(d) ? 'up' : 'down'),
        radius: 1.5,
      }),
    ],
    scales: presetAxes(options, {
      x: xs,
      y: data.flatMap((d) => [d.low, d.high]),
      xMargin: spacing / 2,
    }),
    color: { domain: ['up', 'down'], range: [upColor, downColor] },
    tooltip:
      options.tooltip === false
        ? false
        : {
            use: tooltip,
            content: (
              points: readonly ChartPoint[],
              context: ChartTooltipContentContext,
            ): ChartTooltipContent => {
              const point = points[0]
              const d = point?.datum
              if (!point || !isCandle(d)) {
                return {
                  title: point ? context.formatX(point.xValue) : undefined,
                  rows: points.map((p) => ({
                    label: context.yLabel,
                    value: context.formatY(p.yValue),
                  })),
                }
              }
              return {
                title: d.label ?? `D${d.x}`,
                color: isUp(d) ? upColor : downColor,
                rows: [
                  { label: '开盘', value: d.open.toFixed(2) },
                  { label: '最高', value: d.high.toFixed(2) },
                  { label: '最低', value: d.low.toFixed(2) },
                  { label: '收盘', value: d.close.toFixed(2) },
                ],
              }
            },
          },
  })
}

// ---------------------------------------------------------------------------
// PieChart layout & ServalSVG serializer
// ---------------------------------------------------------------------------

export type PieDatum = {
  readonly id?: string
  readonly label: string
  readonly value: number
  readonly color?: string
}

export type PieSliceLayout = {
  readonly datum: PieDatum
  readonly index: number
  readonly color: string
  readonly percentage: number
  readonly startAngle: number
  readonly endAngle: number
  readonly path: string
  readonly centroidX: number
  readonly centroidY: number
}

export type PieChartSvgOptions = {
  readonly data: readonly PieDatum[]
  readonly size?: number
  readonly innerRadiusRatio?: number
  readonly padAngle?: number
  readonly cornerRadius?: number
  readonly activeIndex?: number | null
  readonly strokeColor?: string
  readonly strokeWidth?: number
  readonly resolvePaint?: (paint: string) => string
}

const num = (value: number): string =>
  Number.isFinite(value) ? String(+value.toFixed(2) || 0) : '0'

export const buildPieChartLayout = (
  options: PieChartSvgOptions,
): {
  readonly total: number
  readonly size: number
  readonly cx: number
  readonly cy: number
  readonly outerRadius: number
  readonly innerRadius: number
  readonly slices: readonly PieSliceLayout[]
} => {
  const {
    data,
    size = 168,
    innerRadiusRatio = 0.6,
    padAngle = 0.025,
    cornerRadius = 5,
    activeIndex = null,
    resolvePaint = (p) => p,
  } = options

  const valid = data.filter((d) => Number.isFinite(d.value) && d.value > 0)
  const total = valid.reduce((acc, d) => acc + d.value, 0)
  const cx = size / 2
  const cy = size / 2
  const baseOuter = Math.max(8, size / 2 - 8)
  const clampedRatio = Math.min(0.88, Math.max(0, innerRadiusRatio))
  const innerRadius = baseOuter * clampedRatio

  if (valid.length === 0 || total <= 0) {
    return {
      total: 0,
      size,
      cx,
      cy,
      outerRadius: baseOuter,
      innerRadius,
      slices: [],
    }
  }

  const pieGen = d3Pie<PieDatum>()
    .value((d) => d.value)
    .sort(null)
    .padAngle(valid.length > 1 ? padAngle : 0)

  const arcs: PieArcDatum<PieDatum>[] = pieGen(valid)

  const slices: PieSliceLayout[] = arcs.map((arcDatum, index) => {
    const isActive = activeIndex === index
    const outerRadius = isActive ? baseOuter + 4 : baseOuter
    const generator = d3Arc<PieArcDatum<PieDatum>>()
      .innerRadius(innerRadius)
      .outerRadius(outerRadius)
      .cornerRadius(cornerRadius)

    const rawColor =
      arcDatum.data.color ??
      DEFAULT_SERIES_COLORS[index % DEFAULT_SERIES_COLORS.length]!
    const color = resolvePaint(rawColor)
    const [centX, centY] = generator.centroid(arcDatum)

    return {
      datum: arcDatum.data,
      index,
      color,
      percentage: (arcDatum.data.value / total) * 100,
      startAngle: arcDatum.startAngle,
      endAngle: arcDatum.endAngle,
      path: generator(arcDatum) ?? '',
      centroidX: cx + centX,
      centroidY: cy + centY,
    }
  })

  return {
    total,
    size,
    cx,
    cy,
    outerRadius: baseOuter,
    innerRadius,
    slices,
  }
}

export const renderPieChartSvg = (options: PieChartSvgOptions): string => {
  const layout = buildPieChartLayout(options)
  const { size, cx, cy, slices } = layout
  if (slices.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(size)}" height="${num(size)}" viewBox="0 0 ${num(size)} ${num(size)}"></svg>`
  }
  const strokeColor = options.strokeColor
    ? (options.resolvePaint ?? ((p) => p))(options.strokeColor)
    : undefined
  const strokeWidth = options.strokeWidth ?? (strokeColor ? 1.5 : 0)

  const paths = slices
    .map((slice) => {
      const strokeAttr =
        strokeColor && strokeWidth > 0
          ? ` stroke="${escapeSvgAttribute(strokeColor)}" stroke-width="${num(strokeWidth)}"`
          : ''
      const opacityAttr =
        options.activeIndex !== null &&
        options.activeIndex !== undefined &&
        options.activeIndex !== slice.index
          ? ' fill-opacity="0.55"'
          : ' fill-opacity="1"'
      return `<path d="${escapeSvgAttribute(slice.path)}" fill="${escapeSvgAttribute(slice.color)}"${opacityAttr}${strokeAttr}/>`
    })
    .join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(size)}" height="${num(size)}" viewBox="0 0 ${num(size)} ${num(size)}">` +
    `<g transform="translate(${num(cx)} ${num(cy)})">${paths}</g>` +
    '</svg>'
  )
}
