import { useCallback, useState } from '@lynx-js/react'
import type { ChartPoint } from '@tanstack/charts/types'

import {
  AreaChart,
  BarChart,
  CandlestickChart,
  LineChart,
  PieChart,
  ScatterChart,
  type AreaSeries,
  type BarChartMode,
  type BarSeries,
  type CandlestickDatum,
  type LineSeries,
  type PieDatum,
  type ScatterSeries,
} from '../../components/charts/index.js'
import {
  GlassCard,
  GlassPillBar,
  concentricRadius,
  readLynxPlatformSnapshot,
  resolveGlassDesign,
  type GlassMaterial,
  type GlassPillItem,
} from '../../components/glass/index.js'
import '../../components/glass/xelement-ext.d.ts'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

type ShowcaseTab = 'overview' | 'finance' | 'native'

const TABS: readonly GlassPillItem[] = [
  { id: 'overview', label: '全览' },
  { id: 'finance', label: '金融/分布' },
  { id: 'native', label: '原生组件' },
]

const MONTH_LABELS = ['', '1月', '2月', '3月', '4月', '5月', '6月', '7月']

const AREA_SERIES: readonly AreaSeries[] = [
  {
    id: 'ios-traffic',
    name: 'iOS 渲染帧率',
    color: '#3b82f6',
    fillOpacity: 0.42,
    data: [
      { x: 1, y: 54 },
      { x: 2, y: 68 },
      { x: 3, y: 62 },
      { x: 4, y: 81 },
      { x: 5, y: 76 },
      { x: 6, y: 92 },
      { x: 7, y: 98 },
    ],
  },
  {
    id: 'android-traffic',
    name: 'Android 渲染帧率',
    color: '#10b981',
    fillOpacity: 0.34,
    data: [
      { x: 1, y: 38 },
      { x: 2, y: 49 },
      { x: 3, y: 56 },
      { x: 4, y: 64 },
      { x: 5, y: 61 },
      { x: 6, y: 74 },
      { x: 7, y: 84 },
    ],
  },
]

const LINE_SERIES: readonly LineSeries[] = [
  {
    id: 'serval-svg',
    name: 'ServalSVG',
    color: '#6366f1',
    data: [
      { x: 1, y: 120 },
      { x: 2, y: 148 },
      { x: 3, y: 164 },
      { x: 4, y: 192 },
      { x: 5, y: 218 },
      { x: 6, y: 245 },
    ],
  },
  {
    id: 'canvas-2d',
    name: 'Canvas 2D',
    color: '#f59e0b',
    data: [
      { x: 1, y: 96 },
      { x: 2, y: 112 },
      { x: 3, y: 130 },
      { x: 4, y: 142 },
      { x: 5, y: 158 },
      { x: 6, y: 176 },
    ],
  },
]

const BAR_SERIES: readonly BarSeries[] = [
  {
    id: 'q1-rev',
    name: '国内',
    color: '#3b82f6',
    data: [
      { x: '北京', y: 72 },
      { x: '上海', y: 88 },
      { x: '深圳', y: 79 },
      { x: '杭州', y: 66 },
    ],
  },
  {
    id: 'q2-rev',
    name: '海外',
    color: '#10b981',
    data: [
      { x: '北京', y: 48 },
      { x: '上海', y: 65 },
      { x: '深圳', y: 74 },
      { x: '杭州', y: 52 },
    ],
  },
]

const PIE_DATA: readonly PieDatum[] = [
  { id: 'ios', label: 'iOS Liquid Glass', value: 46, color: '#3b82f6' },
  { id: 'android', label: 'Android Material', value: 34, color: '#10b981' },
  { id: 'ota', label: 'OTA 热更直出', value: 14, color: '#8b5cf6' },
  { id: 'web', label: 'Web 预览', value: 6, color: '#f59e0b' },
]

const CANDLE_DATA: readonly CandlestickDatum[] = [
  { x: 1, open: 102, high: 112, low: 98, close: 109, label: '周一' },
  { x: 2, open: 109, high: 116, low: 104, close: 105, label: '周二' },
  { x: 3, open: 105, high: 118, low: 103, close: 115, label: '周三' },
  { x: 4, open: 115, high: 122, low: 111, close: 119, label: '周四' },
  { x: 5, open: 119, high: 121, low: 110, close: 113, label: '周五' },
  { x: 6, open: 113, high: 126, low: 112, close: 124, label: '周六' },
  { x: 7, open: 124, high: 132, low: 120, close: 129, label: '周日' },
]

const SCATTER_SERIES: readonly ScatterSeries[] = [
  {
    id: 'svg-cluster',
    name: 'ServalSVG 路径',
    color: '#6366f1',
    sizes: [6, 7, 5, 8, 6, 7],
    data: [
      { x: 12, y: 60 },
      { x: 18, y: 59 },
      { x: 25, y: 58 },
      { x: 34, y: 57 },
      { x: 42, y: 56 },
      { x: 54, y: 55 },
    ],
  },
  {
    id: 'hybrid-cluster',
    name: '混合管线',
    color: '#ec4899',
    sizes: [5, 6, 7, 6, 8, 5],
    data: [
      { x: 15, y: 52 },
      { x: 24, y: 50 },
      { x: 32, y: 48 },
      { x: 45, y: 45 },
      { x: 58, y: 43 },
      { x: 68, y: 41 },
    ],
  },
]

const MATERIALS: readonly GlassMaterial[] = [
  'ultra-thin',
  'thin',
  'regular',
  'thick',
  'chrome',
]

const formatMonthTick = (value: number): string =>
  MONTH_LABELS[Math.round(value)] ?? String(value)

const formatDayTick = (value: number): string => {
  const days = ['', '一', '二', '三', '四', '五', '六', '日']
  return days[Math.round(value)] ?? `D${value}`
}

export function App() {
  const rawProps = (lynx.__globalProps || {}) as unknown as Record<
    string,
    unknown
  >
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0' ||
    String(queryItems.showToolbar ?? '') === '1' ||
    String(queryItems.showNavigationBar ?? '') === '1'
  const isAndroid =
    String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  const platformInfo = readLynxPlatformSnapshot()
  const isDark = platformInfo.colorScheme === 'dark'
  const glassDesign = resolveGlassDesign()

  const [activeTab, setActiveTab] = useState<ShowcaseTab>('overview')
  const [barMode, setBarMode] = useState<BarChartMode>('grouped')
  const [activeMaterial, setActiveMaterial] = useState<GlassMaterial>('thin')
  const [scrubReadout, setScrubReadout] = useState<string>(
    '左右滑动图表可实时查看数据提示框',
  )
  const [pieSelected, setPieSelected] = useState<string>('点击环形或图例查看占比')

  // XElement form states
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [notes, setNotes] = useState('')
  const [appleSignInStatus, setAppleSignInStatus] = useState(
    '点击原生 Sign in with Apple 按钮触发回调',
  )

  const handleTabChange = useCallback((id: string) => {
    'background only'
    setActiveTab(id as ShowcaseTab)
  }, [])

  const handleAreaFocus = useCallback((point: ChartPoint | null) => {
    'background only'
    if (!point) return
    const month = formatMonthTick(Number(point.xValue))
    setScrubReadout(`当前聚焦: ${month} · 数值 ${String(point.yValue)}`)
  }, [])

  const handleAppleTap = useCallback(() => {
    'background only'
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    const ss = String(now.getSeconds()).padStart(2, '0')
    setAppleSignInStatus(
      `已触发原生 Apple Sign-In 按钮 (${hh}:${mm}:${ss})`,
    )
  }, [])

  const handleUsernameInput = useCallback((e: { detail?: { value?: string } }) => {
    'background only'
    setUsername(e?.detail?.value ?? '')
  }, [])

  const handlePasswordInput = useCallback((e: { detail?: { value?: string } }) => {
    'background only'
    setPassword(e?.detail?.value ?? '')
  }, [])

  const handleNotesInput = useCallback((e: { detail?: { value?: string } }) => {
    'background only'
    setNotes(e?.detail?.value ?? '')
  }, [])

  const heroInnerChipRadius = concentricRadius(22, 14)

  return (
    <scroll-view
      className={`sc-scroll ${isDark ? 'sc-dark' : 'sc-light'}`}
      scroll-orientation="vertical"
    >
      <view
        className="sc-page"
        style={{
          paddingTop: `${topInset + 14}px`,
          paddingBottom: `${insets.bottom + 28}px`,
        }}
      >
        {/* 1. Liquid Glass Hero & Morphing Segmented Control */}
        <view className="sc-hero">
          <view className="sc-hero-orb sc-hero-orb-1" />
          <view className="sc-hero-orb sc-hero-orb-2" />

          <GlassCard
            blurMaterial="thin"
            borderRadius={22}
            padding={14}
            appearance={isDark ? 'dark' : 'light'}
            className="sc-hero-glass"
          >
            <view className="sc-hero-head">
              <view className="sc-hero-title-group">
                <text className="sc-hero-eyebrow" flatten={false}>
                  SERVALSVG · LIQUID GLASS · XELEMENT
                </text>
                <text className="sc-hero-title" flatten={false}>
                  矢量图表与液态玻璃
                </text>
              </view>
              <view
                className="sc-hero-pill-tag"
                style={{ borderRadius: `${Math.max(8, heroInnerChipRadius)}px` }}
              >
                <text className="sc-hero-pill-text" flatten={false}>
                  {glassDesign.toUpperCase()}
                </text>
              </view>
            </view>

            <text className="sc-hero-desc" flatten={false}>
              TanStack Charts + d3-shape 纯矢量 ServalSVG 序列化，原生 text 坐标轴与水平触摸滑选，叠加 iOS/Android 自适应玻璃材质。
            </text>

            <view className="sc-hero-metrics">
              <view
                className="sc-hero-metric"
                style={{ borderRadius: `${Math.max(8, heroInnerChipRadius)}px` }}
              >
                <text className="sc-hero-metric-val">6</text>
                <text className="sc-hero-metric-lbl">矢量图表</text>
              </view>
              <view
                className="sc-hero-metric"
                style={{ borderRadius: `${Math.max(8, heroInnerChipRadius)}px` }}
              >
                <text className="sc-hero-metric-val">Serval</text>
                <text className="sc-hero-metric-lbl">SVG 引擎</text>
              </view>
              <view
                className="sc-hero-metric"
                style={{ borderRadius: `${Math.max(8, heroInnerChipRadius)}px` }}
              >
                <text className="sc-hero-metric-val">
                  {platformInfo.isIOS ? 'iOS' : isAndroid ? 'Android' : 'Lynx'}
                </text>
                <text className="sc-hero-metric-lbl">
                  {platformInfo.osVersion || 'Runtime'}
                </text>
              </view>
            </view>
          </GlassCard>

          <view className="sc-tab-bar-wrap">
            <GlassPillBar
              items={TABS}
              activeId={activeTab}
              onChange={handleTabChange}
              glassEffectId="active-pill"
              blurMaterial="thin"
              appearance={isDark ? 'dark' : 'light'}
            />
          </view>
        </view>

        {/* 2. Overview Tab: Area + Line + Bar + Pie simultaneously */}
        {activeTab === 'overview' ? (
          <view className="sc-section-stack">
            {/* AreaChart with <linearGradient> */}
            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    多系列渐变面积图 · AreaChart
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    {scrubReadout}
                  </text>
                </view>
                <view className="sc-legend-inline">
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#3b82f6' }}
                    />
                    <text className="sc-legend-text">iOS</text>
                  </view>
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#10b981' }}
                    />
                    <text className="sc-legend-text">Android</text>
                  </view>
                </view>
              </view>
              <AreaChart
                series={AREA_SERIES}
                height={186}
                smooth={true}
                gradient={true}
                showDots={true}
                dotRadius={3}
                tickCount={4}
                xTickFormat={formatMonthTick}
                colorScheme={isDark ? 'dark' : 'light'}
                onFocusChange={handleAreaFocus}
              />
            </view>

            {/* Multi-series LineChart */}
            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    多曲线趋势图 · LineChart
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    Monotone 平滑插值 · 原生 text 刻度 · 横向滑选提示
                  </text>
                </view>
                <view className="sc-legend-inline">
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#6366f1' }}
                    />
                    <text className="sc-legend-text">SVG</text>
                  </view>
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#f59e0b' }}
                    />
                    <text className="sc-legend-text">Canvas</text>
                  </view>
                </view>
              </view>
              <LineChart
                series={LINE_SERIES}
                height={176}
                smooth={true}
                showDots={true}
                dotRadius={3.5}
                tickCount={4}
                xTickFormat={formatMonthTick}
                colorScheme={isDark ? 'dark' : 'light'}
              />
            </view>

            {/* Grouped / Stacked BarChart */}
            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    分组 / 堆叠柱状图 · BarChart
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    TanStack Band Scale + 圆角柱体
                  </text>
                </view>
                <view className="sc-mode-switch">
                  <view
                    bindtap={() => {
                      'background only'
                      setBarMode('grouped')
                    }}
                    className={`sc-mode-btn ${barMode === 'grouped' ? 'sc-mode-btn-active' : ''}`}
                  >
                    <text
                      className={`sc-mode-text ${barMode === 'grouped' ? 'sc-mode-text-active' : ''}`}
                    >
                      分组
                    </text>
                  </view>
                  <view
                    bindtap={() => {
                      'background only'
                      setBarMode('stacked')
                    }}
                    className={`sc-mode-btn ${barMode === 'stacked' ? 'sc-mode-btn-active' : ''}`}
                  >
                    <text
                      className={`sc-mode-text ${barMode === 'stacked' ? 'sc-mode-text-active' : ''}`}
                    >
                      堆叠
                    </text>
                  </view>
                </view>
              </view>
              <BarChart
                series={BAR_SERIES}
                mode={barMode}
                radius={5}
                height={176}
                tickCount={4}
                colorScheme={isDark ? 'dark' : 'light'}
              />
            </view>

            {/* Donut PieChart */}
            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    环形分布图 · PieChart (d3-shape)
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    {pieSelected}
                  </text>
                </view>
              </view>
              <PieChart
                data={PIE_DATA}
                size={156}
                innerRadiusRatio={0.62}
                centerTitle="端分布"
                centerValue="100%"
                valueFormatter={(v) => `${v}%`}
                colorScheme={isDark ? 'dark' : 'light'}
                onSliceSelect={(datum) => {
                  'background only'
                  setPieSelected(
                    datum
                      ? `已选中: ${datum.label} (${datum.value}%)`
                      : '点击环形或图例查看占比',
                  )
                }}
              />
            </view>
          </view>
        ) : null}

        {/* 3. Finance & Distribution Tab: CandlestickChart + ScatterChart */}
        {activeTab === 'finance' ? (
          <view className="sc-section-stack">
            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    金融 K 线图 · CandlestickChart
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    OHLC 影线与实体 · 支持缩放 (+ / − / 1:1) 与触控浮窗
                  </text>
                </view>
              </view>
              <CandlestickChart
                data={CANDLE_DATA}
                height={210}
                tickCount={5}
                xTickFormat={formatDayTick}
                zoomable={true}
                zoomAxes="x"
                showZoomControls={true}
                colorScheme={isDark ? 'dark' : 'light'}
              />
            </view>

            <view className="sc-card">
              <view className="sc-card-header">
                <view>
                  <text className="sc-card-title" flatten={false}>
                    多组散点分布 · ScatterChart
                  </text>
                  <text className="sc-card-subtitle" flatten={false}>
                    节点规模 (X) vs 帧率表现 (Y) · 多半径气泡点
                  </text>
                </view>
                <view className="sc-legend-inline">
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#6366f1' }}
                    />
                    <text className="sc-legend-text">SVG</text>
                  </view>
                  <view className="sc-legend-chip">
                    <view
                      className="sc-legend-dot"
                      style={{ backgroundColor: '#ec4899' }}
                    />
                    <text className="sc-legend-text">混合</text>
                  </view>
                </view>
              </view>
              <ScatterChart
                series={SCATTER_SERIES}
                height={200}
                tickCount={5}
                showXGrid={true}
                colorScheme={isDark ? 'dark' : 'light'}
              />
            </view>
          </view>
        ) : null}

        {/* 4. Native XElement Enhancements Tab */}
        {activeTab === 'native' ? (
          <view className="sc-section-stack">
            {/* Blur Material Preview Card */}
            <view className="sc-card">
              <text className="sc-card-title" flatten={false}>
                Liquid Glass / Blur Material 实时预览
              </text>
              <text className="sc-card-subtitle" flatten={false}>
                切换 blur-material 属性验证 UIKit 材质与同心圆角 (concentricRadius)
              </text>
              <view className="sc-material-stage">
                <view className="sc-material-blob sc-material-blob-a" />
                <view className="sc-material-blob sc-material-blob-b" />
                <GlassCard
                  blurMaterial={activeMaterial}
                  blurRadius="24px"
                  borderRadius={20}
                  padding={12}
                  glassEffectId="material-preview"
                  appearance={isDark ? 'dark' : 'light'}
                >
                  {({ innerRadius }) => (
                    <view
                      className="sc-material-inner"
                      style={{ borderRadius: `${innerRadius}px` }}
                    >
                      <text className="sc-material-label" flatten={false}>
                        blur-material=&quot;{activeMaterial}&quot;
                      </text>
                      <text className="sc-material-meta" flatten={false}>
                        outer=20px · inset=12px · concentric inner={innerRadius}px
                      </text>
                    </view>
                  )}
                </GlassCard>
              </view>
              <view className="sc-chip-row">
                {MATERIALS.map((mat) => (
                  <view
                    key={mat}
                    bindtap={() => {
                      'background only'
                      setActiveMaterial(mat)
                    }}
                    className={`sc-mat-chip ${activeMaterial === mat ? 'sc-mat-chip-active' : ''}`}
                  >
                    <text
                      className={`sc-mat-chip-text ${activeMaterial === mat ? 'sc-mat-chip-text-active' : ''}`}
                    >
                      {mat}
                    </text>
                  </view>
                ))}
              </view>
            </view>

            {/* Enhanced Input & TextArea Form Card */}
            <view className="sc-card">
              <text className="sc-card-title" flatten={false}>
                XElement 表单增强 · Autocomplete / Autocapitalize
              </text>
              <text className="sc-card-subtitle" flatten={false}>
                原生 input / textarea 支持自动填充、大小写策略与 Android 隐私键盘
              </text>

              <view className="sc-form-field">
                <text className="sc-field-label">
                  用户名 (autocomplete=&quot;username&quot;, autocapitalize=&quot;none&quot;)
                </text>
                <input
                  className="sc-input"
                  autocomplete="username"
                  autocapitalize="none"
                  android-incognito={false}
                  placeholder="用户名 (autocomplete=username)"
                  value={username}
                  bindinput={handleUsernameInput}
                />
              </view>

              <view className="sc-form-field">
                <text className="sc-field-label">
                  密码 (autocomplete=&quot;current-password&quot;, android-incognito=true)
                </text>
                <input
                  className="sc-input"
                  type="password"
                  autocomplete="current-password"
                  android-incognito={true}
                  placeholder="密码 (current-password)"
                  value={password}
                  bindinput={handlePasswordInput}
                />
              </view>

              <view className="sc-form-field">
                <text className="sc-field-label">
                  多行备注 (autocapitalize=&quot;sentences&quot;)
                </text>
                <textarea
                  className="sc-textarea"
                  autocapitalize="sentences"
                  placeholder="多行备注 (autocapitalize=sentences)"
                  bindinput={handleNotesInput}
                />
              </view>

              <view className="sc-status-box">
                <text className="sc-status-text" flatten={false}>
                  输入状态: 用户名={username ? `${username.length}字` : '空'} · 密码=
                  {password ? `${password.length}位` : '空'} · 备注=
                  {notes ? `${notes.length}字` : '空'}
                </text>
              </view>
            </view>

            {/* Native Apple Sign-In Button Card */}
            <view className="sc-card">
              <text className="sc-card-title" flatten={false}>
                原生 Apple 登录按钮 · apple-sign-in-button
              </text>
              <text className="sc-card-subtitle" flatten={false}>
                iOS 渲染 ASAuthorizationAppleIDButton，Android 显示平台说明徽章
              </text>

              {isAndroid ? (
                <view className="sc-android-badge">
                  <text className="sc-android-badge-title" flatten={false}>
                    Android 平台降级提示
                  </text>
                  <text className="sc-android-badge-desc" flatten={false}>
                    &lt;apple-sign-in-button&gt; 为 iOS 原生 AuthenticationServices 控件（type=&quot;signIn&quot;, button-style=&quot;black&quot;, corner-radius=12），当前运行在 Android 宿主，建议使用 OAuth / Passkey 登录方案。
                  </text>
                </view>
              ) : (
                <view className="sc-apple-btn-wrap">
                  <apple-sign-in-button
                    type="signIn"
                    button-style={isDark ? 'white' : 'black'}
                    corner-radius={12}
                    bindtap={handleAppleTap}
                    style={{ width: '100%', height: '46px' }}
                  />
                  <view className="sc-status-box">
                    <text className="sc-status-text" flatten={false}>
                      {appleSignInStatus}
                    </text>
                  </view>
                </view>
              )}
            </view>
          </view>
        ) : null}
      </view>
    </scroll-view>
  )
}
