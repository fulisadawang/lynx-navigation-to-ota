import { useCallback, useMemo } from '@lynx-js/react'
import type { ChartPoint } from '@tanstack/charts/types'

import { ChartSurface } from './ChartSurface.js'
import {
  barChartDefinition,
  type BarChartMode,
  type BarChartOptions,
  type BarDatum,
  type BarSeries,
} from './chart-definitions.js'
import {
  pickCartesianOptions,
  type CartesianChartCommonProps,
} from './chart-presets.js'

export {
  barChartDefinition,
  type BarChartMode,
  type BarChartOptions,
  type BarDatum,
  type BarSeries,
}

export type BarChartProps = BarChartOptions &
  CartesianChartCommonProps<BarDatum>

export function BarChart(props: BarChartProps) {
  const {
    data,
    series,
    mode,
    color,
    colors,
    barWidthRatio,
    baseline,
    radius,
    width,
    height,
    label = 'Bar chart',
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
      barChartDefinition({
        ...cartesian,
        data,
        series,
        mode,
        color,
        colors,
        barWidthRatio,
        baseline,
        radius,
      }),
    [
      data,
      series,
      mode,
      color,
      colors,
      barWidthRatio,
      baseline,
      radius,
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
      onPointSelect?.(point ? (point.datum as BarDatum) : null, point)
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
