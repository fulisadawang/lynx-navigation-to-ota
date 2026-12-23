import { describe, expect, it } from 'vitest'
import { createChartRuntime } from '@tanstack/charts/runtime'

import {
  areaChartDefinition,
  barChartDefinition,
  buildPieChartLayout,
  candlestickChartDefinition,
  lineChartDefinition,
  renderPieChartSvg,
  scatterChartDefinition,
} from './chart-definitions.js'
import { adjacentFocusPoint, createChartFocusModel } from './chart-focus.js'
import {
  collectChartLabels,
  createLynxTextMeasurer,
  renderChartSvg,
} from './chart-scene.js'
import {
  CHART_DARK_COLORS,
  CHART_LIGHT_COLORS,
  DEFAULT_CHART_THEME,
  resolveChartPaint,
} from './chart-theme.js'
import { panWindow, withViewport, zoomWindow } from './chart-zoom.js'

const runtime = createChartRuntime({ defaultTheme: DEFAULT_CHART_THEME })
const measureText = createLynxTextMeasurer(undefined)

const compileToSvg = (
  definition: any,
  idPrefix: string,
  colors = CHART_LIGHT_COLORS,
) => {
  const scene = runtime.render(
    definition,
    { width: 320, height: 180 },
    { measureText },
  )
  const svg = renderChartSvg(scene.nodes, {
    width: scene.width,
    height: scene.height,
    gradients: scene.gradients,
    idPrefix,
    resolvePaint: (paint) => resolveChartPaint(paint, colors),
  })
  const labels = collectChartLabels(scene.nodes, {
    defaultColor: 'var(--foreground)',
    resolveColor: (paint) => resolveChartPaint(paint, colors),
  })
  return { scene, svg, labels }
}

describe('ReactLynx Chart Presets -> ServalSVG output', () => {
  it('renders multi-series AreaChart with <linearGradient> in <defs> and native labels', () => {
    const def = areaChartDefinition({
      series: [
        {
          name: 'iOS',
          color: 'var(--chart-1)',
          data: [
            { x: 1, y: 42 },
            { x: 2, y: 58 },
            { x: 3, y: 74 },
            { x: 4, y: 91 },
          ],
        },
        {
          name: 'Android',
          color: 'var(--chart-2)',
          data: [
            { x: 1, y: 30 },
            { x: 2, y: 46 },
            { x: 3, y: 63 },
            { x: 4, y: 79 },
          ],
        },
      ],
      smooth: true,
      gradient: true,
    })

    const { svg, labels, scene } = compileToSvg(def, 'area')
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('<defs>')
    expect(svg).toContain('<linearGradient id="area-gradient-area-fill-0"')
    expect(svg).toContain('<linearGradient id="area-gradient-area-fill-1"')
    expect(svg).toContain('fill="url(#area-gradient-area-fill-0)"')
    expect(svg).not.toMatch(/<line[\s>]/i)
    expect(svg).not.toContain('var(--')
    expect(labels.length).toBeGreaterThan(0)
    expect(scene.points.length).toBeGreaterThanOrEqual(8)
  })

  it('renders multi-series LineChart with focus lookup across series', () => {
    const def = lineChartDefinition({
      series: [
        {
          name: 'DAU',
          color: '#3b82f6',
          data: [
            { x: 1, y: 120 },
            { x: 2, y: 145 },
            { x: 3, y: 162 },
          ],
        },
        {
          name: 'MAU',
          color: '#10b981',
          data: [
            { x: 1, y: 210 },
            { x: 2, y: 235 },
            { x: 3, y: 268 },
          ],
        },
      ],
      smooth: true,
      showDots: true,
    })

    const { scene, svg } = compileToSvg(def, 'line')
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('<circle ')
    expect(svg).toContain('stroke="#3b82f6"')
    expect(svg).toContain('stroke="#10b981"')
    expect(svg).not.toMatch(/<line[\s>]/i)

    const model = createChartFocusModel(scene, def)
    const first = model.navigation[0]!
    expect(first).toBeDefined()
    const resolved = model.resolve(first.x, first.y)
    expect(resolved.length).toBeGreaterThanOrEqual(1)
    const next = adjacentFocusPoint(model, first, 1)
    expect(next).not.toBeNull()
  })

  it('renders grouped and stacked BarChart with rounded bars', () => {
    const groupedDef = barChartDefinition({
      mode: 'grouped',
      radius: 5,
      series: [
        {
          name: 'Q1',
          color: '#3b82f6',
          data: [
            { x: '北京', y: 64 },
            { x: '上海', y: 82 },
            { x: '深圳', y: 71 },
          ],
        },
        {
          name: 'Q2',
          color: '#10b981',
          data: [
            { x: '北京', y: 78 },
            { x: '上海', y: 95 },
            { x: '深圳', y: 88 },
          ],
        },
      ],
    })
    const { svg: groupedSvg, labels } = compileToSvg(groupedDef, 'bar-g')
    expect(groupedSvg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(groupedSvg).not.toContain('<line')
    expect(labels.some((l) => l.text === '北京')).toBe(true)

    const stackedDef = barChartDefinition({
      mode: 'stacked',
      radius: 4,
      series: [
        { name: 'Direct', data: [{ x: 'W1', y: 20 }, { x: 'W2', y: 35 }] },
        { name: 'OTA', data: [{ x: 'W1', y: 45 }, { x: 'W2', y: 50 }] },
      ],
    })
    const { svg: stackedSvg } = compileToSvg(stackedDef, 'bar-s', CHART_DARK_COLORS)
    expect(stackedSvg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(stackedSvg).not.toContain('var(--')
  })

  it('renders CandlestickChart OHLC wicks and bodies with up/down colors', () => {
    const def = candlestickChartDefinition({
      data: [
        { x: 1, open: 100, high: 112, low: 96, close: 108, label: '01' },
        { x: 2, open: 108, high: 114, low: 99, close: 102, label: '02' },
        { x: 3, open: 102, high: 118, low: 101, close: 116, label: '03' },
      ],
      upColor: '#22c55e',
      downColor: '#ef4444',
    })
    const { svg } = compileToSvg(def, 'candle')
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('#22c55e')
    expect(svg).toContain('#ef4444')
    expect(svg).not.toMatch(/<line[\s>]/i)
  })

  it('renders multi-series ScatterChart circles with concrete paints', () => {
    const def = scatterChartDefinition({
      series: [
        {
          name: 'ServalSVG',
          color: '#6366f1',
          data: [
            { x: 12, y: 60 },
            { x: 24, y: 59 },
          ],
        },
        {
          name: 'Canvas2D',
          color: '#f59e0b',
          data: [
            { x: 18, y: 55 },
            { x: 36, y: 52 },
          ],
        },
      ],
    })
    const { svg } = compileToSvg(def, 'scatter')
    expect(svg).toContain('<circle ')
    expect(svg).toContain('#6366f1')
    expect(svg).toContain('#f59e0b')
    expect(svg).not.toMatch(/<line[\s>]/i)
  })

  it('renders PieChart donut arcs using d3-shape in ServalSVG-safe format', () => {
    const data = [
      { label: 'iOS', value: 48, color: 'var(--chart-1)' },
      { label: 'Android', value: 37, color: 'var(--chart-2)' },
      { label: 'Harmony', value: 15, color: 'var(--chart-4)' },
    ]
    const layout = buildPieChartLayout({
      data,
      size: 160,
      innerRadiusRatio: 0.6,
      resolvePaint: (p) => resolveChartPaint(p, CHART_LIGHT_COLORS),
    })
    expect(layout.total).toBe(100)
    expect(layout.slices).toHaveLength(3)
    expect(layout.slices[0]!.percentage).toBeCloseTo(48, 2)

    const svg = renderPieChartSvg({
      data,
      size: 160,
      innerRadiusRatio: 0.6,
      activeIndex: 0,
      strokeColor: 'var(--card)',
      strokeWidth: 1.5,
      resolvePaint: (p) => resolveChartPaint(p, CHART_LIGHT_COLORS),
    })
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">')
    expect(svg.match(/<path /g)?.length).toBe(3)
    expect(svg).toContain(`fill="${CHART_LIGHT_COLORS['chart-1']}"`)
    expect(svg).toContain('fill-opacity="0.55"')
    expect(svg).not.toMatch(/<line[\s>]/i)
    expect(svg).not.toContain('var(--')
  })

  it('supports zoomWindow, panWindow, and withViewport windowing', () => {
    const base = [0, 100] as const
    const zoomed = zoomWindow(base, base, 2, 50, 8, 1)
    expect(zoomed[1] - zoomed[0]).toBeCloseTo(50, 5)
    expect(zoomed[0]).toBeCloseTo(25, 5)

    const panned = panWindow(base, zoomed, 10)
    expect(panned).toEqual([35, 85])

    const def = lineChartDefinition({
      data: [
        { x: 0, y: 10 },
        { x: 50, y: 40 },
        { x: 100, y: 20 },
      ],
    })
    const windowed = withViewport(def, { x: [20, 80] })
    const { scene } = compileToSvg(windowed, 'zoomed')
    expect(scene.scales.x?.viewport?.domain).toEqual([20, 80])
  })
})
