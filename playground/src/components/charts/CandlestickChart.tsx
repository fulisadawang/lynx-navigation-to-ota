import { useCallback, useMemo } from '@lynx-js/react'
import type { ChartPoint } from '@tanstack/charts/types'

import { ChartSurface } from './ChartSurface.js'
import {
  candlestickChartDefinition,
  type CandlestickChartOptions,
  type CandlestickDatum,
} from './chart-definitions.js'
import {
  pickCartesianOptions,
  type CartesianChartCommonProps,
} from './chart-presets.js'

export {
  candlestickChartDefinition,
  type CandlestickChartOptions,
  type CandlestickDatum,
}

export type CandlestickChartProps = CandlestickChartOptions &
  CartesianChartCommonProps<CandlestickDatum>

export function CandlestickChart(props: CandlestickChartProps) {
  const {
    data,
    upColor,
    downColor,
    wickWidth,
    bodyWidthRatio,
    width,
    height,
    label = 'Candlestick chart',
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
      candlestickChartDefinition({
        ...cartesian,
        data,
        upColor,
        downColor,
        wickWidth,
        bodyWidthRatio,
      }),
    [
      data,
      upColor,
      downColor,
      wickWidth,
      bodyWidthRatio,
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
      onPointSelect?.(point ? (point.datum as CandlestickDatum) : null, point)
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
