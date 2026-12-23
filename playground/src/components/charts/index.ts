import './primjs-compat.js'

export {
  chartLabelStyle,
  chartLabelStyleObject,
  collectChartLabels,
  createLynxTextMeasurer,
  escapeSvgAttribute,
  getLynxTextMeasurer,
  renderChartSvg,
  type ChartLabel,
  type ChartLabelOptions,
  type ChartPaintResolver,
  type ChartSvgOptions,
  type LynxGetTextInfo,
} from './chart-scene.js'

export {
  CHART_DARK_COLORS,
  CHART_LIGHT_COLORS,
  DEFAULT_CHART_THEME,
  DEFAULT_UI_CHART_THEME,
  createChartTheme,
  readSystemColorScheme,
  resolveChartColorScheme,
  resolveChartColors,
  resolveChartPaint,
  type ChartColorScheme,
  type ChartColorSchemeOption,
  type ChartColorTokens,
  type UiChartTheme,
} from './chart-theme.js'

export {
  adjacentFocusPoint,
  createChartFocusModel,
  type ChartFocusModel,
} from './chart-focus.js'

export {
  axisContentWindow,
  axisVisibleWindow,
  clampWindow,
  isFullWindow,
  panWindow,
  toViewportDomain,
  withViewport,
  zoomWindow,
  type ChartViewport,
  type ChartViewportDomain,
  type ChartWindow,
  type ChartZoomAxes,
} from './chart-zoom.js'

export {
  DEFAULT_SERIES_COLORS,
  linearAxis,
  minSpacing,
  pickCartesianOptions,
  presetAxes,
  type CartesianChartCommonProps,
  type CartesianPresetOptions,
  type ChartPadding,
  type LinearAxisOptions,
  type XYDatum,
} from './chart-presets.js'

export {
  ChartSurface,
  tooltip,
  type ChartSurfaceProps,
  type ChartTooltipContext,
} from './ChartSurface.js'

export {
  LineChart,
  lineChartDefinition,
  type LineChartOptions,
  type LineChartProps,
  type LineSeries,
} from './LineChart.js'

export {
  BarChart,
  barChartDefinition,
  type BarChartMode,
  type BarChartOptions,
  type BarChartProps,
  type BarDatum,
  type BarSeries,
} from './BarChart.js'

export {
  AreaChart,
  areaChartDefinition,
  type AreaChartOptions,
  type AreaChartProps,
  type AreaSeries,
} from './AreaChart.js'

export {
  ScatterChart,
  scatterChartDefinition,
  type ScatterChartOptions,
  type ScatterChartProps,
  type ScatterSeries,
} from './ScatterChart.js'

export {
  CandlestickChart,
  candlestickChartDefinition,
  type CandlestickChartOptions,
  type CandlestickChartProps,
  type CandlestickDatum,
} from './CandlestickChart.js'

export {
  PieChart,
  buildPieChartLayout,
  renderPieChartSvg,
  type PieChartProps,
  type PieChartSvgOptions,
  type PieDatum,
  type PieSliceLayout,
} from './PieChart.js'
