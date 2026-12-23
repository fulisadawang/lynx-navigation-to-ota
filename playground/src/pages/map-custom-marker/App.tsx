import { useCallback, useEffect, useMemo, useRef, useState } from '@lynx-js/react'

import {
  LynxMap,
  LynxMapMarker,
  type LynxMapMarkerClickDetail,
  type LynxMapMarkerHandle,
  type LynxMapMarkerRefreshResult,
  type LynxMapMarkerTapDetail,
  type LynxMapPolyline,
  type LynxMapRef,
} from '../../native-elements/map/index.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import './App.css'

type DriverBadgeStatus = 'ready' | 'dispatching' | 'surge'

interface TransferStop {
  id: string
  name: string
  shortTitle: string
  district: string
  driverName: string
  vehicle: string
  rating: string
  etaMinutes: number
  basePrice: number
  price: number
  status: DriverBadgeStatus
  position: {
    latitude: number
    longitude: number
  }
}

const STATUS_META: Record<
  DriverBadgeStatus,
  { label: string; dotColor: string; borderColor: string; pillBg: string; pillText: string }
> = {
  ready: {
    label: '已就位',
    dotColor: '#10b981',
    borderColor: '#10b981',
    pillBg: '#ecfdf5',
    pillText: '#047857',
  },
  dispatching: {
    label: '接单中',
    dotColor: '#2563eb',
    borderColor: '#3b82f6',
    pillBg: '#eff6ff',
    pillText: '#1d4ed8',
  },
  surge: {
    label: '高峰溢价',
    dotColor: '#f59e0b',
    borderColor: '#f59e0b',
    pillBg: '#fffbeb',
    pillText: '#b45309',
  },
}

const STATUS_CYCLE: readonly DriverBadgeStatus[] = ['ready', 'dispatching', 'surge']

const INITIAL_STOPS: readonly TransferStop[] = [
  {
    id: 'marker-t3',
    name: '首都机场 T3 航站楼',
    shortTitle: '首都机场 T3',
    district: '顺义 · 国际接机口',
    driverName: '张师傅',
    vehicle: '豪华商务 MPV · 京A·88219',
    rating: '4.9',
    etaMinutes: 3,
    basePrice: 288,
    price: 288,
    status: 'ready',
    position: { latitude: 39.9802, longitude: 116.5912 },
  },
  {
    id: 'marker-sanlitun',
    name: '三里屯太古里南区',
    shortTitle: '三里屯商圈',
    district: '朝阳 · 时尚礼宾点',
    driverName: '李师傅',
    vehicle: '行政礼宾轿车 · 京B·61092',
    rating: '4.8',
    etaMinutes: 6,
    basePrice: 168,
    price: 168,
    status: 'dispatching',
    position: { latitude: 39.9415, longitude: 116.4552 },
  },
  {
    id: 'marker-guomao',
    name: '国贸 CBD 核心区',
    shortTitle: '国贸 CBD',
    district: '朝阳 · 金融中心',
    driverName: '王师傅',
    vehicle: '旗舰纯电轿车 · 京A·D9021',
    rating: '5.0',
    etaMinutes: 4,
    basePrice: 198,
    price: 198,
    status: 'surge',
    position: { latitude: 39.9062, longitude: 116.4824 },
  },
  {
    id: 'marker-wangfujing',
    name: '王府井大街北口',
    shortTitle: '王府井大街',
    district: '东城 · 酒店集群',
    driverName: '赵师傅',
    vehicle: '舒适七座商务 · 京N·53180',
    rating: '4.9',
    etaMinutes: 5,
    basePrice: 156,
    price: 156,
    status: 'ready',
    position: { latitude: 39.9188, longitude: 116.4046 },
  },
  {
    id: 'marker-tiantan',
    name: '天坛公园南门广场',
    shortTitle: '天坛公园',
    district: '东城 · 文化专线',
    driverName: '刘师傅',
    vehicle: '尊享舒适轿车 · 京Q·74205',
    rating: '4.7',
    etaMinutes: 8,
    basePrice: 142,
    price: 142,
    status: 'dispatching',
    position: { latitude: 39.8748, longitude: 116.4148 },
  },
]

const ROUTE_POLYLINES: LynxMapPolyline[] = [
  {
    id: 'beijing-transfer-corridor',
    color: '#2563eb',
    width: 6,
    opacity: 0.9,
    zIndex: 10,
    points: [
      { latitude: 39.9802, longitude: 116.5912 },
      { latitude: 39.9635, longitude: 116.526 },
      { latitude: 39.9415, longitude: 116.4552 },
      { latitude: 39.924, longitude: 116.471 },
      { latitude: 39.9062, longitude: 116.4824 },
      { latitude: 39.9125, longitude: 116.442 },
      { latitude: 39.9188, longitude: 116.4046 },
      { latitude: 39.896, longitude: 116.4095 },
      { latitude: 39.8748, longitude: 116.4148 },
    ],
  },
]

const ROUTE_BOUNDS = {
  southwest: { latitude: 39.862, longitude: 116.382 },
  northeast: { latitude: 39.994, longitude: 116.612 },
}

const PRICE_DELTAS = [24, 18, 36, -12, 16] as const

export function App() {
  const rawProps = (lynx.__globalProps || {}) as unknown as Record<string, unknown>
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0' ||
    String(queryItems.showToolbar ?? '') === '1' ||
    String(queryItems.showNavigationBar ?? '') === '1'
  const isAndroid = String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  const mapRef = useRef<LynxMapRef>(null)
  const markerRefs = useRef<Record<string, LynxMapMarkerHandle | null>>({})
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [stops, setStops] = useState<TransferStop[]>(() =>
    INITIAL_STOPS.map((stop) => ({ ...stop })),
  )
  const [selectedId, setSelectedId] = useState<string>(INITIAL_STOPS[0].id)
  const [mapReady, setMapReady] = useState<boolean>(false)
  const [lastEvent, setLastEvent] = useState<string>('等待点击大头针')
  const [refreshCount, setRefreshCount] = useState<number>(0)
  const [quoteRound, setQuoteRound] = useState<number>(1)
  const [lastSnapshotSize, setLastSnapshotSize] = useState<string>('--')
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false)

  const selectedStop = useMemo(
    () => stops.find((item) => item.id === selectedId) ?? stops[0],
    [stops, selectedId],
  )

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current)
      }
    }
  }, [])

  const scheduleRefreshIds = useCallback((ids: string[], tag: string) => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current)
    }
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null
      const tasks: Promise<LynxMapMarkerRefreshResult>[] = ids.map((id) => {
        const handle = markerRefs.current[id]
        if (!handle) return Promise.resolve<LynxMapMarkerRefreshResult>({ ok: false })
        return handle.refreshMarker()
      })
      Promise.all(tasks)
        .then((results) => {
          const okResults = results.filter((res) => res.ok)
          if (okResults.length > 0) {
            setRefreshCount((count) => count + okResults.length)
            const firstWithSize = okResults.find(
              (res) => typeof res.width === 'number' && typeof res.height === 'number',
            )
            if (firstWithSize && firstWithSize.width && firstWithSize.height) {
              setLastSnapshotSize(
                `${Math.round(firstWithSize.width)}×${Math.round(firstWithSize.height)}`,
              )
            }
          }
          setLastEvent(`${tag} (ok ${okResults.length}/${ids.length})`)
          setIsRefreshing(false)
        })
        .catch(() => {
          setIsRefreshing(false)
        })
    }, 90)
  }, [])

  const focusStop = useCallback(
    (stopId: string, eventSource: string) => {
      'background only'
      const target = stops.find((item) => item.id === stopId)
      if (!target) return
      const previousId = selectedId
      setSelectedId(stopId)
      setLastEvent(`${eventSource}:${stopId}`)
      mapRef.current
        ?.moveCamera({
          center: target.position,
          zoom: 11.8,
          animated: true,
        })
        .catch(() => {
          // Ignore if map provider is still initializing.
        })
      const affected = previousId === stopId ? [stopId] : [previousId, stopId]
      scheduleRefreshIds(affected, `${eventSource}:${stopId}`)
    },
    [stops, selectedId, scheduleRefreshIds],
  )

  const handleMarkerClick = useCallback(
    (detail: LynxMapMarkerClickDetail) => {
      'background only'
      const id = detail.id || detail.markerId
      if (!id) return
      focusStop(id, 'clickmarker')
    },
    [focusStop],
  )

  const handleMapMarkerTap = useCallback(
    (detail: LynxMapMarkerTapDetail) => {
      'background only'
      if (!detail.id) return
      focusStop(detail.id, 'markertap')
    },
    [focusStop],
  )

  const handleRefreshAllQuotes = useCallback(() => {
    'background only'
    const nextRound = quoteRound + 1
    setQuoteRound(nextRound)
    setIsRefreshing(true)
    setStops((current) =>
      current.map((stop, index) => {
        const nextStatusIndex = (STATUS_CYCLE.indexOf(stop.status) + 1) % STATUS_CYCLE.length
        const nextStatus = STATUS_CYCLE[nextStatusIndex]
        const wave = ((nextRound + index) % 3) - 1
        const delta = PRICE_DELTAS[index % PRICE_DELTAS.length]
        const surgeBonus = nextStatus === 'surge' ? 28 : nextStatus === 'ready' ? 0 : 12
        const nextPrice = Math.max(98, stop.basePrice + wave * Math.abs(delta) + surgeBonus)
        return {
          ...stop,
          price: nextPrice,
          status: nextStatus,
          etaMinutes: Math.max(2, ((stop.etaMinutes + nextRound + index) % 9) + 2),
        }
      }),
    )
    scheduleRefreshIds(
      stops.map((item) => item.id),
      `refreshMarker#R${nextRound}`,
    )
  }, [quoteRound, stops, scheduleRefreshIds])

  const handleFitBounds = useCallback(() => {
    'background only'
    setLastEvent('fitBounds:5点全览')
    mapRef.current
      ?.fitBounds({
        bounds: ROUTE_BOUNDS,
        padding: [72, 48, 72, 48],
        animated: true,
      })
      .catch(() => {
        setLastEvent('fitBounds:地图未就绪')
      })
  }, [])

  const selectedMeta = STATUS_META[selectedStop.status]

  return (
    <view
      className="mcm-page"
      style={{
        paddingTop: `${topInset}px`,
        paddingBottom: `${insets.bottom}px`,
      }}
    >
      {/* Top Diagnostic Header */}
      <view className="mcm-header">
        <view className="mcm-header-row">
          <view className="mcm-title-group">
            <text className="mcm-eyebrow" flatten={false}>
              AMAP · DECLARATIVE JSX MARKER
            </text>
            <text className="mcm-title" flatten={false}>
              北京专车接送机 · 自定义气泡大头针
            </text>
          </view>
          <view className={`mcm-ready-pill ${mapReady ? 'mcm-ready-pill--ok' : ''}`}>
            <text className="mcm-ready-pill-text" flatten={false}>
              {mapReady ? 'AMap Ready' : 'Loading'}
            </text>
          </view>
        </view>

        <view className="mcm-diag-bar">
          <text className="mcm-diag-chip" flatten={false}>
            JSX Markers: {stops.length}
          </text>
          <text className="mcm-diag-chip" flatten={false}>
            Selected: {selectedId}
          </text>
          <text className="mcm-diag-chip mcm-diag-chip--accent" flatten={false}>
            refreshMarker: {refreshCount}次 ({lastSnapshotSize})
          </text>
        </view>
        <text className="mcm-event-line" flatten={false}>
          最近事件: {lastEvent} · 报价轮次 R{quoteRound}
        </text>
      </view>

      {/* Interactive AMap Canvas with 5 Pure JSX <LynxMapMarker> Children */}
      <view
        className="mcm-map-wrap"
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: '0%',
        }}
      >
        <LynxMap
          ref={mapRef}
          id="beijing-custom-marker-map"
          className="mcm-map"
          center={{ latitude: 39.926, longitude: 116.486 }}
          zoom={10.8}
          polylines={ROUTE_POLYLINES}
          showsScale={true}
          showsCompass={true}
          showsBuildings={true}
          onReady={() => {
            'background only'
            setMapReady(true)
            setLastEvent('ready:amap')
          }}
          onError={(err) => {
            'background only'
            setLastEvent(`error:${err.code}`)
          }}
          onMarkerTap={handleMapMarkerTap}
        >
          {stops.map((stop, idx) => {
            const isSelected = stop.id === selectedId
            const meta = STATUS_META[stop.status]
            return (
              <LynxMapMarker
                key={stop.id}
                ref={(handle) => {
                  markerRefs.current[stop.id] = handle
                }}
                id={stop.id}
                position={stop.position}
                anchor={[0.5, 1]}
                zIndex={isSelected ? 200 : 50 + idx}
                alpha={1}
                enableClick={true}
                selected={isSelected}
                onClickMarker={handleMarkerClick}
                style={{
                  width: '138px',
                  height: '74px',
                }}
              >
                <view className="mcm-pin-root" flatten={false}>
                  <view
                    className={`mcm-pin-card ${isSelected ? 'mcm-pin-card--selected' : ''}`}
                    flatten={false}
                    style={{
                      borderColor: isSelected ? '#38bdf8' : meta.borderColor,
                    }}
                  >
                    <view className="mcm-pin-top-row">
                      <view className="mcm-pin-status-wrap">
                        <view
                          className="mcm-pin-dot"
                          flatten={false}
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        <text
                          className={`mcm-pin-status ${isSelected ? 'mcm-pin-status--selected' : ''}`}
                          flatten={false}
                        >
                          {meta.label}
                        </text>
                      </view>
                      <view
                        className="mcm-pin-price-badge"
                        flatten={false}
                        style={{
                          backgroundColor: isSelected ? '#2563eb' : meta.pillBg,
                        }}
                      >
                        <text
                          className="mcm-pin-price-text"
                          style={{
                            color: isSelected ? '#ffffff' : meta.pillText,
                          }}
                          flatten={false}
                        >
                          ¥{stop.price}
                        </text>
                      </view>
                    </view>

                    <view className="mcm-pin-bottom-row">
                      <text
                        className={`mcm-pin-title ${isSelected ? 'mcm-pin-title--selected' : ''}`}
                        flatten={false}
                      >
                        {stop.shortTitle}
                      </text>
                      <text
                        className={`mcm-pin-rating ${isSelected ? 'mcm-pin-rating--selected' : ''}`}
                        flatten={false}
                      >
                        ★{stop.rating}
                      </text>
                    </view>
                  </view>
                  <view
                    className={`mcm-pin-anchor ${isSelected ? 'mcm-pin-anchor--selected' : ''}`}
                    flatten={false}
                    style={{
                      borderColor: isSelected ? '#38bdf8' : meta.borderColor,
                    }}
                  >
                    <view
                      className="mcm-pin-anchor-core"
                      flatten={false}
                      style={{
                        backgroundColor: isSelected ? '#38bdf8' : meta.dotColor,
                      }}
                    />
                  </view>
                </view>
              </LynxMapMarker>
            )
          })}
        </LynxMap>
      </view>

      {/* Bottom Selected Detail Card & Controls */}
      <view className="mcm-panel">
        <scroll-view className="mcm-stop-strip" scroll-orientation="horizontal">
          <view className="mcm-stop-strip-inner">
            {stops.map((stop) => {
              const active = stop.id === selectedId
              const meta = STATUS_META[stop.status]
              return (
                <view
                  key={stop.id}
                  className={`mcm-stop-chip ${active ? 'mcm-stop-chip--active' : ''}`}
                  bindtap={() => focusStop(stop.id, 'chip')}
                >
                  <view
                    className="mcm-chip-dot"
                    style={{ backgroundColor: meta.dotColor }}
                  />
                  <text
                    className={`mcm-stop-chip-text ${active ? 'mcm-stop-chip-text--active' : ''}`}
                    flatten={false}
                  >
                    {stop.shortTitle} ¥{stop.price}
                  </text>
                </view>
              )
            })}
          </view>
        </scroll-view>

        <view className="mcm-detail-card">
          <view className="mcm-detail-top">
            <view className="mcm-detail-left">
              <view className="mcm-detail-title-row">
                <text className="mcm-detail-name" flatten={false}>
                  {selectedStop.name}
                </text>
                <view
                  className="mcm-detail-badge"
                  style={{ backgroundColor: selectedMeta.pillBg }}
                >
                  <text
                    className="mcm-detail-badge-text"
                    style={{ color: selectedMeta.pillText }}
                    flatten={false}
                  >
                    {selectedMeta.label}
                  </text>
                </view>
              </view>
              <text className="mcm-detail-sub" flatten={false}>
                {selectedStop.district} · {selectedStop.driverName} · ★{selectedStop.rating}
              </text>
              <text className="mcm-detail-vehicle" flatten={false}>
                {selectedStop.vehicle} · 预计 {selectedStop.etaMinutes} 分钟到达
              </text>
            </view>

            <view className="mcm-detail-price-box">
              <text className="mcm-detail-price" flatten={false}>
                ¥{selectedStop.price}
              </text>
              <text className="mcm-detail-price-hint" flatten={false}>
                一口价含高速
              </text>
            </view>
          </view>
        </view>

        <view className="mcm-actions">
          <view
            className="mcm-btn mcm-btn--primary"
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: '0%',
            }}
            bindtap={handleRefreshAllQuotes}
          >
            <text className="mcm-btn-text" flatten={false}>
              {isRefreshing ? '重绘中...' : '动态刷新报价 (refreshMarker)'}
            </text>
          </view>
          <view className="mcm-btn mcm-btn--secondary" bindtap={handleFitBounds}>
            <text className="mcm-btn-text mcm-btn-text--secondary" flatten={false}>
              适配全览 (fitBounds)
            </text>
          </view>
        </view>
      </view>
    </view>
  )
}
