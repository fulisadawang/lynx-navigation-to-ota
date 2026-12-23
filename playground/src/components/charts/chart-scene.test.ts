import { describe, expect, it, vi } from 'vitest'
import type { ChartGradient, SceneNode } from '@tanstack/charts/types'

import {
  chartLabelStyle,
  chartLabelStyleObject,
  collectChartLabels,
  createLynxTextMeasurer,
  renderChartSvg,
  type ChartLabel,
} from './chart-scene.js'
import {
  CHART_DARK_COLORS,
  CHART_LIGHT_COLORS,
  resolveChartPaint,
} from './chart-theme.js'

const options = {
  width: 240,
  height: 120,
  resolvePaint: (paint: string) =>
    resolveChartPaint(paint, CHART_LIGHT_COLORS),
  idPrefix: 'c1',
}

const body = (
  nodes: SceneNode[],
  extra: Partial<typeof options> & { gradients?: ChartGradient[] } = {},
) =>
  renderChartSvg(nodes, { ...options, ...extra })
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>$/, '')

describe('renderChartSvg (ServalSVG serializer)', () => {
  it('returns empty string when no shapes would be drawn', () => {
    expect(renderChartSvg([], options)).toBe('')
    expect(
      renderChartSvg(
        [
          { kind: 'label', key: 'l', x: 0, y: 0, text: 'tick' },
          { kind: 'group', key: 'g', children: [] },
        ],
        options,
      ),
    ).toBe('')
  })

  it('writes standalone SVG with xmlns, width, height, and viewBox', () => {
    expect(
      renderChartSvg(
        [{ kind: 'dot', key: 'd', x: 10, y: 20, radius: 4, style: { fill: '#2563eb' } }],
        options,
      ),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">' +
        '<circle cx="10" cy="20" r="4" fill="#2563eb"/>' +
        '</svg>',
    )
  })

  it('serializes rules as <path> instead of <line> and drops non-numeric dasharray', () => {
    const svg = body([
      {
        kind: 'rule',
        key: 'r1',
        x1: 0,
        y1: 1.006,
        x2: 100,
        y2: 1,
        style: { stroke: 'var(--primary)', strokeDasharray: 'none' },
      },
      {
        kind: 'rule',
        key: 'r2',
        x1: 0,
        y1: 10,
        x2: 100,
        y2: 10,
        style: { stroke: '#000', strokeDasharray: '4 3' },
      },
    ])
    expect(svg).not.toContain('<line')
    expect(svg).not.toContain('stroke-dasharray="none"')
    expect(svg).toContain(
      `<path d="M0 1.01L100 1" stroke="${CHART_LIGHT_COLORS.primary}"/>`,
    )
    expect(svg).toContain(
      '<path d="M0 10L100 10" stroke="#000" stroke-dasharray="4 3"/>',
    )
  })

  it('pushes inherited group paints down onto every child shape', () => {
    const svg = body([
      {
        kind: 'group',
        key: 'g',
        style: {
          fill: 'red',
          stroke: 'blue',
          strokeWidth: 2,
          opacity: 0.5,
          lineCap: 'round',
          lineJoin: 'arcs',
        },
        children: [
          {
            kind: 'rect',
            key: 'r',
            x: 0,
            y: 0,
            width: 8,
            height: 12,
            style: { fill: 'green', fillOpacity: 0.3, lineJoin: 'miter-clip' },
          },
          {
            kind: 'polyline',
            key: 'p',
            points: [
              [0, 0],
              [10, 20],
            ],
            style: { strokeDasharray: '4 2', strokeOpacity: 0.6 },
          },
        ],
      },
    ])
    expect(svg).toBe(
      '<g opacity="0.5">' +
        '<rect x="0" y="0" width="8" height="12" fill="green" fill-opacity="0.3" stroke="blue" stroke-width="2" stroke-linecap="round" stroke-linejoin="miter"/>' +
        '<path d="M0 0L10 20" fill="red" stroke="blue" stroke-opacity="0.6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 2"/>' +
        '</g>',
    )
  })

  it('scopes gradient and clipPath IDs with idPrefix inside root <defs>', () => {
    const gradients: ChartGradient[] = [
      {
        id: 'area-0',
        type: 'linear',
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 1,
        stops: [
          { offset: 0, color: 'var(--chart-1)', opacity: 0.4 },
          { offset: 1, color: 'var(--chart-1)', opacity: 0.02 },
        ],
      },
    ]
    const svg = renderChartSvg(
      [
        {
          kind: 'group',
          key: 'plot',
          clip: { x: 10, y: 5, width: 200, height: 90 },
          children: [
            {
              kind: 'area',
              key: 'a',
              points: [
                [0, 90],
                [100, 20],
                [200, 90],
              ],
              style: { fill: 'url(#area-0)' },
            },
          ],
        },
      ],
      { ...options, idPrefix: 'hero', gradients },
    )
    expect(svg).toContain(
      `<defs><linearGradient id="hero-gradient-area-0" x1="0%" y1="0%" x2="0%" y2="100%">` +
        `<stop offset="0%" stop-color="${CHART_LIGHT_COLORS['chart-1']}" stop-opacity="0.4"/>` +
        `<stop offset="100%" stop-color="${CHART_LIGHT_COLORS['chart-1']}" stop-opacity="0.02"/>` +
        `</linearGradient>` +
        `<clipPath id="hero-clip-0"><rect x="10" y="5" width="200" height="90"/></clipPath></defs>`,
    )
    expect(svg).toContain('clip-path="url(#hero-clip-0)"')
    expect(svg).toContain('fill="url(#hero-gradient-area-0)"')
  })

  it('excludes focus subtrees and label nodes from base SVG', () => {
    const svg = body([
      {
        kind: 'group',
        key: 'focus-group',
        focus: { match: 'x', points: [], placement: 'over' },
        children: [{ kind: 'dot', key: 'fd', x: 5, y: 5, radius: 4 }],
      } as unknown as SceneNode,
      { kind: 'label', key: 'lbl', x: 10, y: 10, text: '100' },
      { kind: 'dot', key: 'd', x: 15, y: 25, radius: 3, style: { fill: '#111' } },
    ])
    expect(svg).toBe('<circle cx="15" cy="25" r="3" fill="#111"/>')
  })
})

describe('collectChartLabels & chartLabelStyle', () => {
  it('collects translated labels, drops clipped labels, and resolves theme colors', () => {
    const labels = collectChartLabels(
      [
        {
          kind: 'group',
          key: 'axis',
          translateX: 20,
          translateY: 10,
          style: { fill: 'var(--muted-foreground)' },
          children: [
            { kind: 'label', key: 't1', x: 5, y: 15, text: 'Mon', anchor: 'middle' },
          ],
        },
        {
          kind: 'group',
          key: 'clipped',
          clip: { x: 0, y: 0, width: 50, height: 50 },
          children: [
            { kind: 'label', key: 'out', x: 80, y: 10, text: 'Hidden' },
          ],
        },
      ],
      {
        defaultColor: 'var(--foreground)',
        resolveColor: (p) => resolveChartPaint(p, CHART_DARK_COLORS),
      },
    )

    expect(labels).toHaveLength(1)
    expect(labels[0]).toMatchObject({
      text: 'Mon',
      x: 25,
      y: 25,
      anchor: 'middle',
      color: CHART_DARK_COLORS['muted-foreground'],
    })

    const css = chartLabelStyle(labels[0] as ChartLabel)
    expect(css).toContain('left: 25px;')
    expect(css).toContain('translate(-50%, -80%)')

    const obj = chartLabelStyleObject(labels[0] as ChartLabel)
    expect(obj.left).toBe('25px')
    expect(obj.color).toBe(CHART_DARK_COLORS['muted-foreground'])
  })
})

describe('createLynxTextMeasurer', () => {
  const baseMeasureOpts = {
    fontSize: 12,
    fontScale: 1,
    fontFamily: 'sans-serif',
    fontWeight: 400,
    fontStyle: 'normal' as const,
    fontStretch: 'normal',
    letterSpacing: 0,
    direction: 'ltr' as const,
    baseline: 'auto' as const,
  }

  it('caches lynx.getTextInfo measurements and falls back cleanly when absent', () => {
    const getTextInfo = vi.fn(() => ({ width: 32 }))
    const measure = createLynxTextMeasurer(getTextInfo)

    const a = measure('100k', { ...baseMeasureOpts, anchor: 'end' })
    const b = measure('100k', { ...baseMeasureOpts, anchor: 'end' })

    expect(getTextInfo).toHaveBeenCalledTimes(1)
    expect(a.width).toBe(32)
    expect(a.x).toBe(-32)
    expect(b).toEqual(a)

    const fallback = createLynxTextMeasurer(undefined)
    const c = fallback('Revenue', { ...baseMeasureOpts, anchor: 'middle' })
    expect(c.width).toBeGreaterThan(20)
    expect(c.x).toBeCloseTo(-c.width / 2, 5)
  })
})
