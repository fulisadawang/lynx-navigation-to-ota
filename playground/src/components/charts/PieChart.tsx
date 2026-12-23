import { useCallback, useMemo, useState } from '@lynx-js/react'

import {
  buildPieChartLayout,
  renderPieChartSvg,
  type PieChartSvgOptions,
  type PieDatum,
  type PieSliceLayout,
} from './chart-definitions.js'
import {
  DEFAULT_UI_CHART_THEME,
  resolveChartColorScheme,
  resolveChartColors,
  resolveChartPaint,
  type ChartColorSchemeOption,
  type UiChartTheme,
} from './chart-theme.js'

export {
  buildPieChartLayout,
  renderPieChartSvg,
  type PieChartSvgOptions,
  type PieDatum,
  type PieSliceLayout,
}

export type PieChartProps = {
  readonly data: readonly PieDatum[]
  readonly size?: number
  readonly innerRadiusRatio?: number
  readonly padAngle?: number
  readonly cornerRadius?: number
  readonly centerTitle?: string
  readonly centerValue?: string
  readonly showLegend?: boolean
  readonly valueFormatter?: (value: number) => string
  readonly colorScheme?: ChartColorSchemeOption
  readonly theme?: UiChartTheme
  readonly onSliceSelect?: (datum: PieDatum | null, index: number | null) => void
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
}

export function PieChart(props: PieChartProps) {
  const {
    data,
    size = 164,
    innerRadiusRatio = 0.62,
    padAngle = 0.028,
    cornerRadius = 6,
    centerTitle = '总计',
    centerValue,
    showLegend = true,
    valueFormatter = (v) => String(v),
    colorScheme,
    theme = DEFAULT_UI_CHART_THEME,
    onSliceSelect,
    className,
    style,
  } = props

  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const scheme = resolveChartColorScheme(colorScheme ?? theme.colorScheme)
  const colors = useMemo(() => resolveChartColors(scheme, theme), [scheme, theme])
  const resolvePaint = useCallback(
    (paint: string) => resolveChartPaint(paint, colors),
    [colors],
  )

  const layout = useMemo(
    () =>
      buildPieChartLayout({
        data,
        size,
        innerRadiusRatio,
        padAngle,
        cornerRadius,
        activeIndex,
        resolvePaint,
      }),
    [
      data,
      size,
      innerRadiusRatio,
      padAngle,
      cornerRadius,
      activeIndex,
      resolvePaint,
    ],
  )

  const svgContent = useMemo(
    () =>
      renderPieChartSvg({
        data,
        size,
        innerRadiusRatio,
        padAngle,
        cornerRadius,
        activeIndex,
        strokeColor: 'var(--card)',
        strokeWidth: 1.5,
        resolvePaint,
      }),
    [
      data,
      size,
      innerRadiusRatio,
      padAngle,
      cornerRadius,
      activeIndex,
      resolvePaint,
    ],
  )

  const toggleSlice = useCallback(
    (index: number) => {
      'background only'
      setActiveIndex((prev) => {
        const next = prev === index ? null : index
        onSliceSelect?.(
          next !== null ? (layout.slices[next]?.datum ?? null) : null,
          next,
        )
        return next
      })
    },
    [layout.slices, onSliceSelect],
  )

  const handleRingTap = useCallback(() => {
    'background only'
    if (layout.slices.length === 0) return
    setActiveIndex((prev) => {
      const next =
        prev === null ? 0 : prev + 1 >= layout.slices.length ? null : prev + 1
      onSliceSelect?.(
        next !== null ? (layout.slices[next]?.datum ?? null) : null,
        next,
      )
      return next
    })
  }, [layout.slices, onSliceSelect])

  const activeSlice =
    activeIndex !== null ? layout.slices[activeIndex] ?? null : null
  const kpiValue = activeSlice
    ? `${activeSlice.percentage.toFixed(1)}%`
    : centerValue ?? valueFormatter(layout.total)
  const kpiLabel = activeSlice ? activeSlice.datum.label : centerTitle

  return (
    <view
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '14px',
        width: '100%',
        ...style,
      }}
    >
      <view
        bindtap={handleRingTap}
        style={{
          position: 'relative',
          width: `${size}px`,
          height: `${size}px`,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg
          user-interaction-enabled={false}
          style={{
            position: 'absolute',
            left: '0px',
            top: '0px',
            width: `${size}px`,
            height: `${size}px`,
          }}
          content={svgContent}
        />
        {innerRadiusRatio > 0.3 ? (
          <view
            user-interaction-enabled={false}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              maxWidth: `${Math.round(size * innerRadiusRatio * 0.9)}px`,
            }}
          >
            <text
              style={{
                fontSize: '18px',
                fontWeight: '700',
                color: colors['foreground'],
              }}
            >
              {kpiValue}
            </text>
            <text
              style={{
                fontSize: '11px',
                color: colors['muted-foreground'],
                marginTop: '2px',
              }}
            >
              {kpiLabel}
            </text>
          </view>
        ) : null}
      </view>

      {showLegend ? (
        <view
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: '0%',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          {layout.slices.map((slice) => {
            const isSelected = activeIndex === slice.index
            return (
              <view
                key={slice.datum.id ?? `${slice.datum.label}-${slice.index}`}
                bindtap={() => toggleSlice(slice.index)}
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  backgroundColor: isSelected
                    ? colors['secondary']
                    : 'transparent',
                }}
              >
                <view
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: '7px',
                  }}
                >
                  <view
                    style={{
                      width: '9px',
                      height: '9px',
                      borderRadius: '4.5px',
                      backgroundColor: slice.color,
                    }}
                  />
                  <text
                    style={{
                      fontSize: '12px',
                      fontWeight: isSelected ? '700' : '500',
                      color: colors['foreground'],
                    }}
                  >
                    {slice.datum.label}
                  </text>
                </view>
                <view
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <text
                    style={{
                      fontSize: '11px',
                      color: colors['muted-foreground'],
                    }}
                  >
                    {valueFormatter(slice.datum.value)}
                  </text>
                  <text
                    style={{
                      fontSize: '11px',
                      fontWeight: '600',
                      color: colors['foreground'],
                    }}
                  >
                    {slice.percentage.toFixed(0)}%
                  </text>
                </view>
              </view>
            )
          })}
        </view>
      ) : null}
    </view>
  )
}
