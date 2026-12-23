import { useCallback, useMemo } from '@lynx-js/react'
import type { ChartPoint } from '@tanstack/charts/types'

import { ChartSurface } from './ChartSurface.js'
import {
  areaChartDefinition,
  type AreaChartOptions,
  type AreaSeries,
} from './chart-definitions.js'
import {
  pickCartesianOptions,
  type CartesianChartCommonProps,
  type XYDatum,
} from './chart-presets.js'

export { areaChartDefinition, type AreaChartOptions, type AreaSeries }

export type AreaChartProps = AreaChartOptions &
  CartesianChartCommonProps<XYDatum>

export function AreaChart(props: AreaChartProps) {
  const {
    data,
    series,
    color,
    strokeWidth,
    dotRadius,
    showDots,
    fillOpacity,
    gradient,
    baseline,
    smooth,
    width,
    height,
    label = 'Area chart',
    colorScheme,
    theme,
    zoomable,
    zoomAxes,
    showZoomControls,
    minZoom,
    maxZoom,
    zoomStep,
    className,
    style,
    onFocusChange,
    onPointSelect,
    ...rest
  } = props

  const cartesian = pickCartesianOptions(rest)

  const definition = useMemo(
    () =>
      areaChartDefinition({
        ...cartesian,
        data,
        series,
        color,
        strokeWidth,
        dotRadius,
        showDots,
        fillOpacity,
        gradient,
        baseline,
        smooth,
      }),
    [
      data,
      series,
      color,
      strokeWidth,
      dotRadius,
      showDots,
      fillOpacity,
      gradient,
      baseline,
      smooth,
      cartesian.tickCount,
      cartesian.showGrid,
      cartesian.showXGrid,
      cartesian.xAxisLabel,
      cartesian.yAxisLabel,
      cartesian.padding,
      cartesian.xMin,
      cartesian.xMax,
      cartesian.yMin,
      cartesian.yMax,
      cartesian.xTickFormat,
      cartesian.yTickFormat,
      cartesian.tooltip,
    ],
  )

  const handleSelect = useCallback(
    (point: ChartPoint | null) => {
      onPointSelect?.(point ? (point.datum as XYDatum) : null, point)
    },
    [onPointSelect],
  )

  return (
    <ChartSurface
      definition={definition}
      width={width}
      height={height}
      label={label}
      colorScheme={colorScheme}
      theme={theme}
      zoomable={zoomable}
      zoomAxes={zoomAxes}
      showZoomControls={showZoomControls}
      minZoom={minZoom}
      maxZoom={maxZoom}
      zoomStep={zoomStep}
      className={className}
      style={style}
      onFocusChange={onFocusChange}
      onPointSelect={handleSelect}
    />
  )
}
