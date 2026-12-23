import './primjs-compat.js'
import { useCallback, useEffect, useMemo, useRef, useState } from '@lynx-js/react'
import type { ReactNode } from '@lynx-js/react'
import {
  resolveFocusPresentation,
  resolveMarkStateScene,
} from '@tanstack/charts/cursor/host'
import { createChartRuntime } from '@tanstack/charts/runtime'
import {
  createChartTooltipContent,
  orderChartTooltipPoints,
  resolveChartTooltipAnchor,
  resolveChartTooltipPlacement,
} from '@tanstack/charts/tooltip/model'
import type {
  ChartDefinition,
  ChartFocusSource,
  ChartFocusState,
  ChartPoint,
  ChartScene,
  ChartTooltipContent,
  ChartTooltipExtensionToken,
  ChartTooltipOptions,
  ChartTooltipPosition,
  ChartValue,
} from '@tanstack/charts/types'

import { adjacentFocusPoint, createChartFocusModel } from './chart-focus.js'
import { tooltip } from './chart-definitions.js'
import {
  chartLabelStyleObject,
  collectChartLabels,
  getLynxTextMeasurer,
  renderChartSvg,
} from './chart-scene.js'
import {
  DEFAULT_UI_CHART_THEME,
  resolveChartColorScheme,
  resolveChartColors,
  resolveChartPaint,
  type ChartColorSchemeOption,
  type UiChartTheme,
} from './chart-theme.js'
import {
  axisContentWindow,
  axisVisibleWindow,
  isFullWindow,
  toViewportDomain,
  withViewport,
  zoomWindow,
  type ChartViewport,
  type ChartWindow,
  type ChartZoomAxes,
} from './chart-zoom.js'

export { tooltip }

export type ChartTooltipContext = {
  readonly points: readonly ChartPoint[]
  readonly primaryPoint: ChartPoint
  readonly content: ChartTooltipContent | string
  readonly pinned: boolean
  readonly dismiss: () => void
}

export type ChartSurfaceProps = {
  readonly definition: ChartDefinition<any, any, any>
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
  readonly onPointSelect?: (point: ChartPoint | null) => void
  readonly renderTooltip?: (context: ChartTooltipContext) => ReactNode
}

const DEFAULT_HEIGHT = 200
const TAP_SLOP = 8
const EMPTY_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"></svg>'
const HORIZONTAL_SCRUB_ANGLES: [number, number][] = [
  [-45, 45],
  [135, 180],
  [-180, -135],
]
const NEXT_POINT = 'Next point'
const PREVIOUS_POINT = 'Previous point'
const EMPTY_POINTS: readonly ChartPoint[] = []

let nextSurfaceId = 0

type TouchPoint = { readonly x: number; readonly y: number }

const extractLayoutSize = (
  event: unknown,
): { width: number; height: number } | null => {
  const source = event as {
    detail?: { width?: number; height?: number }
    params?: { width?: number; height?: number }
  }
  const box = source?.detail ?? source?.params
  const width = box?.width
  const height = box?.height
  return typeof width === 'number' && typeof height === 'number'
    ? { width, height }
    : null
}

const extractTouchPoint = (event: unknown): TouchPoint | null => {
  const source = event as {
    touches?: readonly { x?: number; y?: number }[]
    changedTouches?: readonly { x?: number; y?: number }[]
    detail?: { x?: number; y?: number }
  }
  const touch =
    source?.touches?.[0] ?? source?.changedTouches?.[0] ?? source?.detail
  return typeof touch?.x === 'number' && typeof touch?.y === 'number'
    ? { x: touch.x, y: touch.y }
    : null
}

const formatValue = (value: ChartValue): string =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value)

const describePoint = (point: ChartPoint): string =>
  [point.groupLabel, formatValue(point.xValue), formatValue(point.yValue)]
    .filter((part) => part !== undefined && part !== '')
    .join(', ')

/**
 * Core ReactLynx SVG chart host. Measures its container via `bindlayoutchange`,
 * renders ServalSVG-safe base/focus `<svg>` layers, positions native `<text>`
 * axis/value labels, and supports horizontal touch scrubbing with a floating
 * tooltip card that never fights vertical `<scroll-view>` scrolling.
 */
export function ChartSurface(props: ChartSurfaceProps) {
  const {
    definition,
    width: widthProp,
    height: heightProp,
    label = 'Chart',
    colorScheme,
    theme = DEFAULT_UI_CHART_THEME,
    zoomable = false,
    zoomAxes = 'xy',
    showZoomControls = true,
    minZoom = 1,
    maxZoom = 8,
    zoomStep = 1.4,
    className,
    style,
    onFocusChange,
    onPointSelect,
    renderTooltip,
  } = props

  const idPrefixRef = useRef<string | null>(null)
  if (idPrefixRef.current === null) {
    idPrefixRef.current = `rchart${nextSurfaceId++}`
  }

  const runtimeRef = useRef<ReturnType<typeof createChartRuntime> | null>(null)
  if (runtimeRef.current === null) {
    runtimeRef.current = createChartRuntime({ defaultTheme: theme.chart })
  }

  const measureTextRef = useRef<ReturnType<typeof getLynxTextMeasurer> | null>(
    null,
  )
  if (measureTextRef.current === null) {
    measureTextRef.current = getLynxTextMeasurer()
  }

  const [layout, setLayout] = useState<{ width: number; height: number } | null>(
    null,
  )
  const [viewport, setViewport] = useState<ChartViewport>({})
  const [focused, setFocused] = useState<readonly ChartPoint[]>(EMPTY_POINTS)
  const [pinned, setPinned] = useState(false)
  const [pointer, setPointer] = useState<ChartTooltipPosition | null>(null)
  const [focusSource, setFocusSource] = useState<ChartFocusSource>('pointer')
  const [tooltipSize, setTooltipSize] = useState<{
    width: number
    height: number
  } | null>(null)

  const touchStartRef = useRef<TouchPoint | null>(null)
  const focusedRef = useRef<readonly ChartPoint[]>(EMPTY_POINTS)
  focusedRef.current = focused

  const resolvedSize = useMemo(() => {
    const w = widthProp ?? layout?.width
    const h = heightProp ?? layout?.height ?? DEFAULT_HEIGHT
    return w && w > 0 && h > 0 ? { width: w, height: h } : null
  }, [widthProp, heightProp, layout])

  const scene = useMemo<ChartScene<any, any, any> | null>(() => {
    if (!resolvedSize) return null
    const windowed = withViewport(definition, viewport)
    return runtimeRef.current!.render(windowed, resolvedSize, {
      measureText: measureTextRef.current!,
    })
  }, [definition, viewport, resolvedSize])

  const focusModel = useMemo(
    () => (scene ? createChartFocusModel(scene, definition) : null),
    [scene, definition],
  )

  useEffect(() => {
    const prev = focusedRef.current
    if (!focusModel || prev.length === 0) return
    const restored = focusModel.restore(prev[0]!)
    setFocused(restored ? focusModel.group(restored) : EMPTY_POINTS)
    if (!restored) setPinned(false)
  }, [focusModel])

  const focusState = useMemo<ChartFocusState | null>(() => {
    const primary = focused[0]
    return primary
      ? { primary, group: focused, source: focusSource, pinned }
      : null
  }, [focused, focusSource, pinned])

  const presented = useMemo(() => {
    if (!scene) return null
    return resolveMarkStateScene(scene, focusState, pointer).scene
  }, [scene, focusState, pointer])

  const focusPresentation = useMemo(() => {
    if (!presented) return null
    return resolveFocusPresentation(presented, focusState, pointer, null)
  }, [presented, focusState, pointer])

  const scheme = resolveChartColorScheme(colorScheme ?? theme.colorScheme)
  const colors = useMemo(() => resolveChartColors(scheme, theme), [scheme, theme])

  const svgBundle = useMemo(() => {
    if (!presented || !focusPresentation) {
      return { underSvg: EMPTY_SVG, marksSvg: EMPTY_SVG, overSvg: EMPTY_SVG }
    }
    const opts = {
      width: presented.width,
      height: presented.height,
      gradients: presented.gradients,
      idPrefix: idPrefixRef.current!,
      resolvePaint: (paint: string) => resolveChartPaint(paint, colors),
    }
    return {
      underSvg: renderChartSvg(focusPresentation.under, opts) || EMPTY_SVG,
      marksSvg: renderChartSvg(presented.nodes, opts) || EMPTY_SVG,
      overSvg: renderChartSvg(focusPresentation.over, opts) || EMPTY_SVG,
    }
  }, [presented, focusPresentation, colors])

  const labels = useMemo(() => {
    if (!presented || !focusPresentation) return []
    return collectChartLabels(
      [
        ...focusPresentation.under,
        ...presented.nodes,
        ...focusPresentation.over,
      ],
      {
        defaultColor: theme.chart.foreground ?? 'var(--foreground)',
        resolveColor: (paint) => resolveChartPaint(paint, colors),
        focus: focusState,
        pointer,
      },
    )
  }, [presented, focusPresentation, theme.chart.foreground, colors, focusState, pointer])

  const tooltipOptions = useMemo<ChartTooltipOptions | null>(() => {
    const input = definition.tooltip
    if (!input) return null
    return 'create' in input ? {} : (input as ChartTooltipOptions)
  }, [definition])

  const sticky = tooltipOptions !== null && tooltipOptions.sticky !== false

  const applyFocus = useCallback(
    (points: readonly ChartPoint[], source: ChartFocusSource) => {
      setFocusSource(source)
      const prev = focusedRef.current
      if (
        prev.length === points.length &&
        prev.every((pt, idx) => pt === points[idx])
      ) {
        return
      }
      setFocused(points)
      onFocusChange?.(points[0] ?? null)
    },
    [onFocusChange],
  )

  const dismiss = useCallback(() => {
    setPinned(false)
    setPointer(null)
    applyFocus(EMPTY_POINTS, 'pointer')
  }, [applyFocus])

  const tooltipView = useMemo(() => {
    if (!scene || !focusState || !tooltipOptions) return null
    if (tooltipOptions.visibility === 'pinned' && !focusState.pinned) {
      return null
    }
    const points = orderChartTooltipPoints(
      focusState.group,
      scene,
      tooltipOptions.sort,
    )
    const content = createChartTooltipContent(
      points,
      scene,
      focusState.pinned,
      tooltipOptions,
      focusState.primary,
    )
    const anchor = resolveChartTooltipAnchor(
      focusState.primary,
      points,
      scene,
      pointer,
      tooltipOptions,
      focusState,
    )
    const placed = resolveChartTooltipPlacement(
      anchor,
      tooltipSize ?? { width: 120, height: 48 },
      { left: 4, top: 4, right: scene.width - 4, bottom: scene.height - 4 },
      tooltipOptions.placement,
      tooltipOptions.offset,
    )
    const context: ChartTooltipContext = {
      points,
      primaryPoint: focusState.primary,
      content,
      pinned: focusState.pinned,
      dismiss,
    }
    const structured = typeof content === 'string' ? null : content
    const title: string | null =
      typeof content === 'string' ? content : (content.title ?? null)
    return {
      left: placed.left,
      top: placed.top,
      context,
      title,
      titleColor: structured?.color
        ? resolveChartPaint(structured.color, colors)
        : undefined,
      rows: (structured?.rows ?? []).map((row) => ({
        ...row,
        color: row.color ? resolveChartPaint(row.color, colors) : undefined,
      })),
    }
  }, [scene, focusState, tooltipOptions, pointer, tooltipSize, dismiss, colors])

  const handleLayout = useCallback((event: unknown) => {
    'background only'
    const next = extractLayoutSize(event)
    if (!next || next.width <= 0 || next.height <= 0) return
    setLayout((prev) =>
      prev && prev.width === next.width && prev.height === next.height
        ? prev
        : next,
    )
  }, [])

  const handleTooltipLayout = useCallback((event: unknown) => {
    'background only'
    const next = extractLayoutSize(event)
    if (!next) return
    setTooltipSize((prev) =>
      prev && prev.width === next.width && prev.height === next.height
        ? prev
        : next,
    )
  }, [])

  const focusAt = useCallback(
    (touch: TouchPoint) => {
      if (!focusModel) return
      setPointer(touch)
      applyFocus(focusModel.resolve(touch.x, touch.y), 'pointer')
    },
    [focusModel, applyFocus],
  )

  const handleTouchStart = useCallback(
    (event: unknown) => {
      'background only'
      const touch = extractTouchPoint(event)
      touchStartRef.current = touch
      if (!touch || pinned) return
      focusAt(touch)
    },
    [pinned, focusAt],
  )

  const handleTouchMove = useCallback(
    (event: unknown) => {
      'background only'
      const touch = extractTouchPoint(event)
      if (!touch || pinned) return
      focusAt(touch)
    },
    [pinned, focusAt],
  )

  const handleTouchEnd = useCallback(
    (event: unknown) => {
      'background only'
      const touch = extractTouchPoint(event) ?? touchStartRef.current
      const start = touchStartRef.current
      touchStartRef.current = null
      if (!touch || !focusModel) return
      if (start && Math.hypot(touch.x - start.x, touch.y - start.y) > TAP_SLOP) {
        if (!pinned) dismiss()
        return
      }
      const points = focusModel.resolve(touch.x, touch.y)
      const point = points[0] ?? null
      definition.selection?.change(point, 'pointer')
      onPointSelect?.(point)
      if (sticky) {
        if (pinned) {
          dismiss()
          return
        }
        setPinned(point !== null)
      }
      setPointer(touch)
      applyFocus(points, 'pointer')
    },
    [focusModel, pinned, dismiss, definition, onPointSelect, sticky, applyFocus],
  )

  const handleTouchCancel = useCallback(() => {
    'background only'
    touchStartRef.current = null
    if (pinned) return
    setPointer(null)
    applyFocus(EMPTY_POINTS, 'pointer')
  }, [pinned, applyFocus])

  const handleAccessibilityAction = useCallback(
    (event: unknown) => {
      'background only'
      const name = (event as { detail?: { name?: string } })?.detail?.name
      if (!focusModel || (name !== NEXT_POINT && name !== PREVIOUS_POINT)) return
      const next = adjacentFocusPoint(
        focusModel,
        focusedRef.current[0] ?? null,
        name === NEXT_POINT ? 1 : -1,
      )
      setPointer(null)
      applyFocus(next ? focusModel.group(next) : EMPTY_POINTS, 'keyboard')
    },
    [focusModel, applyFocus],
  )

  const zoomBy = useCallback(
    (factor: number) => {
      if (!scene) return
      setViewport((prev) => {
        const next: { x?: ChartViewport['x']; y?: ChartViewport['y'] } = {
          ...prev,
        }
        for (const axis of ['x', 'y'] as const) {
          if (!zoomAxes.includes(axis)) continue
          const scale = scene.scales[axis]
          const base = axisContentWindow(scale)
          const current = axisVisibleWindow(scale)
          if (!scale || !base || !current) continue
          const win: ChartWindow = zoomWindow(
            base,
            current,
            factor,
            (current[0] + current[1]) / 2,
            maxZoom,
            minZoom,
          )
          next[axis] = isFullWindow(base, win)
            ? undefined
            : toViewportDomain(win, scale)
        }
        return next
      })
    },
    [scene, zoomAxes, maxZoom, minZoom],
  )

  const handleZoomIn = useCallback(() => {
    'background only'
    zoomBy(zoomStep)
  }, [zoomBy, zoomStep])

  const handleZoomOut = useCallback(() => {
    'background only'
    zoomBy(1 / zoomStep)
  }, [zoomBy, zoomStep])

  const handleResetZoom = useCallback(() => {
    'background only'
    setViewport({})
  }, [])

  const containerStyle: Record<string, string | number | undefined> = {
    position: 'relative',
    width: widthProp !== undefined ? `${widthProp}px` : '100%',
    height: `${heightProp ?? DEFAULT_HEIGHT}px`,
    flexShrink: 0,
    ...style,
  }

  const layerStyle: Record<string, string | number> | undefined = scene
    ? {
        position: 'absolute',
        left: '0px',
        top: '0px',
        width: `${scene.width}px`,
        height: `${scene.height}px`,
      }
    : undefined

  const a11yValue = focused[0] ? describePoint(focused[0]) : ''

  return (
    <view
      className={className}
      style={containerStyle}
      consume-slide-event={HORIZONTAL_SCRUB_ANGLES}
      accessibility-element={true}
      accessibility-label={label}
      accessibility-value={a11yValue}
      accessibility-actions={[NEXT_POINT, PREVIOUS_POINT]}
      bindaccessibilityaction={handleAccessibilityAction}
      bindlayoutchange={handleLayout}
      bindtouchstart={handleTouchStart}
      bindtouchmove={handleTouchMove}
      bindtouchend={handleTouchEnd}
      bindtouchcancel={handleTouchCancel}
    >
      {scene && layerStyle ? (
        <>
          <svg
            user-interaction-enabled={false}
            style={layerStyle}
            content={svgBundle.underSvg}
          />
          <svg
            user-interaction-enabled={false}
            style={layerStyle}
            content={svgBundle.marksSvg}
          />
          <svg
            user-interaction-enabled={false}
            style={layerStyle}
            content={svgBundle.overSvg}
          />
          {labels.map((item, idx) => (
            <text
              key={`${item.key}-${idx}`}
              user-interaction-enabled={false}
              style={chartLabelStyleObject(item)}
            >
              {item.text}
            </text>
          ))}
          {tooltipView ? (
            <view
              user-interaction-enabled={tooltipView.context.pinned}
              bindlayoutchange={handleTooltipLayout}
              style={{
                position: 'absolute',
                left: `${tooltipView.left}px`,
                top: `${tooltipView.top}px`,
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                padding: '6px 9px',
                borderRadius: '8px',
                borderWidth: '1px',
                borderStyle: 'solid',
                borderColor: colors['border'],
                backgroundColor: colors['card'],
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)',
              }}
            >
              {renderTooltip ? (
                renderTooltip(tooltipView.context)
              ) : (
                <>
                  {tooltipView.title ? (
                    <view
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      {tooltipView.titleColor ? (
                        <view
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '3.5px',
                            backgroundColor: tooltipView.titleColor,
                          }}
                        />
                      ) : null}
                      <text
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          color: colors['card-foreground'],
                        }}
                      >
                        {tooltipView.title}
                      </text>
                    </view>
                  ) : null}
                  {tooltipView.rows.map((row, rIdx) => (
                    <view
                      key={`${row.label}-${rIdx}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      {row.color ? (
                        <view
                          style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '3px',
                            backgroundColor: row.color,
                          }}
                        />
                      ) : null}
                      <text
                        style={{
                          fontSize: '10px',
                          color: colors['muted-foreground'],
                        }}
                      >
                        {row.label}
                      </text>
                      <text
                        style={{
                          fontSize: '10px',
                          fontWeight: '600',
                          color: colors['card-foreground'],
                        }}
                      >
                        {row.value}
                      </text>
                    </view>
                  ))}
                </>
              )}
            </view>
          ) : null}
          {zoomable && showZoomControls ? (
            <view
              style={{
                position: 'absolute',
                right: '6px',
                top: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <view
                bindtap={handleZoomIn}
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: colors['border'],
                  backgroundColor: colors['card'],
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <text
                  style={{
                    fontSize: '14px',
                    fontWeight: '600',
                    color: colors['foreground'],
                  }}
                >
                  +
                </text>
              </view>
              <view
                bindtap={handleZoomOut}
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: colors['border'],
                  backgroundColor: colors['card'],
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <text
                  style={{
                    fontSize: '14px',
                    fontWeight: '600',
                    color: colors['foreground'],
                  }}
                >
                  −
                </text>
              </view>
              <view
                bindtap={handleResetZoom}
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: colors['border'],
                  backgroundColor: colors['card'],
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <text
                  style={{
                    fontSize: '9px',
                    fontWeight: '600',
                    color: colors['foreground'],
                  }}
                >
                  1:1
                </text>
              </view>
            </view>
          ) : null}
        </>
      ) : null}
    </view>
  )
}
