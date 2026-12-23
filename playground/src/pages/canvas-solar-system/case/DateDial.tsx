import {
  runOnBackground,
  useEffect,
  useMainThreadRef,
  useMemo,
  useRef,
  useState,
} from '@lynx-js/react'
import type { MainThread } from '@lynx-js/types'
import { fromToday, longDate } from '../sky/format.js'
import { BRUSHED_BRASS } from './materials.js'

const R = 330
const BAND = 28
const SLOT_HEIGHT = 58
const TOP_MARGIN = 14
const DEGREES_PER_DAY = 2
const DAYS_PER_PIXEL = 1
const RUN_DAYS_PER_SECOND = 45
const MONDAY = Date.UTC(2000, 0, 3)
const SIDEWAYS: [number, number][] = [
  [-45, 45],
  [135, 180],
  [-180, -135],
]

/**
 * Renders only the visible top arc of the R=330 brass ring inside the
 * `width × 58` slot so Android API 26's SVGImageView stays far below its
 * software-layer byte cap (~0.6 MB vs 12.4 MB for a full 672×672 circle),
 * while remaining pixel-identical to the upstream engraved dial.
 */
const dialArcSvg = (width: number, days: number): string => {
  const w = Math.max(200, Math.round(width))
  const cx = w / 2
  const cy = TOP_MARGIN + R
  const parts: string[] = [
    `<circle cx="${cx}" cy="${cy}" r="${R - BAND / 2}" fill="none" stroke="#b68b3e" stroke-width="${BAND}"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${R - 1}" fill="none" stroke="#ecd08a" stroke-width="1"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${R - BAND + 1}" fill="none" stroke="#6e4f1c" stroke-width="1"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${R - 4}" fill="none" stroke="#3a2a10" stroke-width="0.6"/>`,
  ]
  const halfSpanDays = Math.ceil(45 / DEGREES_PER_DAY)
  const startDay = Math.floor(days) - halfSpanDays
  const endDay = Math.ceil(days) + halfSpanDays
  for (let day = startDay; day <= endDay; day++) {
    const degrees = (day - days) * DEGREES_PER_DAY
    if (Math.abs(degrees) > 45) continue
    const rad = (degrees * Math.PI) / 180
    const long = ((day % 7) + 7) % 7 === 0
    const inner = R - (long ? BAND - 4 : 13)
    const outer = R - 4
    const s = Math.sin(rad)
    const k = -Math.cos(rad)
    parts.push(
      `<line x1="${(cx + s * inner).toFixed(2)}" y1="${(cy + k * inner).toFixed(2)}" x2="${(cx + s * outer).toFixed(2)}" y2="${(cy + k * outer).toFixed(2)}" stroke="#2e2110" stroke-width="${long ? 1.4 : 0.8}"/>`,
    )
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${SLOT_HEIGHT}">${parts.join('')}</svg>`
}

const indexSvg = (fill: string, edge: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14"><path d="M1 1 L13 1 L7 13 Z" fill="${fill}" stroke="${edge}" stroke-width="1"/></svg>`

const INDEX_SVG = indexSvg('#c49a4a', '#7a5a22')
const INDEX_TODAY_SVG = indexSvg('#5aa08d', '#2f5a4f')

let dialTurnListener: ((days: number) => void) | null = null
let dialStopListener: (() => void) | null = null

function emitDialTurnToBackground(days: number) {
  'background only'
  dialTurnListener?.(days)
}

function emitDialStopToBackground() {
  'background only'
  dialStopListener?.()
}

export interface DateDialProps {
  time: number
  offsetDays: number
  isToday: boolean
  onTurn: (days: number) => void
  onToday: () => void
}

export function DateDial({
  time,
  offsetDays,
  isToday,
  onTurn,
  onToday,
}: DateDialProps) {
  const [running, setRunning] = useState(false)
  const [dialWidth, setDialWidth] = useState(() => {
    const sys = typeof SystemInfo !== 'undefined' ? (SystemInfo as { pixelWidth?: number; pixelRatio?: number }) : null
    if (sys?.pixelWidth && sys?.pixelRatio) {
      return Math.round(sys.pixelWidth / sys.pixelRatio)
    }
    return 402
  })

  const lastXRef = useMainThreadRef<number | null>(null)
  const onTurnRef = useRef(onTurn)
  onTurnRef.current = onTurn

  useEffect(() => {
    dialTurnListener = (days) => onTurnRef.current(days)
    dialStopListener = () => setRunning(false)
    return () => {
      dialTurnListener = null
      dialStopListener = null
    }
  }, [])

  useEffect(() => {
    if (!running) return
    let last = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      const dt = (now - last) / 1000
      last = now
      if (dt > 0) {
        onTurnRef.current(dt * RUN_DAYS_PER_SECOND)
      }
    }, 33)
    return () => clearInterval(timer)
  }, [running])

  const days = (time - MONDAY) / 86_400_000
  const ticksSvg = useMemo(
    () => dialArcSvg(dialWidth, days),
    [dialWidth, days],
  )
  const dateText = useMemo(() => longDate(time), [time])
  const relativeText = useMemo(() => fromToday(offsetDays), [offsetDays])

  function handleTouchStart(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    lastXRef.current = touch.x
    runOnBackground(emitDialStopToBackground)()
  }

  function handleTouchMove(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch || lastXRef.current === null) return
    const dx = touch.x - lastXRef.current
    lastXRef.current = touch.x
    if (dx !== 0) {
      runOnBackground(emitDialTurnToBackground)(-dx * DAYS_PER_PIXEL)
    }
  }

  function handleTouchEnd() {
    'main thread'
    lastXRef.current = null
  }

  const handleLayoutChange = (event: { detail?: { width?: number }; params?: { width?: number } }) => {
    'background only'
    const w = event.detail?.width ?? event.params?.width
    if (typeof w === 'number' && w > 0) {
      setDialWidth(w)
    }
  }

  const handleToggleRun = () => {
    'background only'
    setRunning((prev) => !prev)
  }

  const handleToday = () => {
    'background only'
    setRunning(false)
    onToday()
  }

  return (
    <view className="solar-date-dial">
      <view
        className="solar-dial-slot"
        consume-slide-event={SIDEWAYS}
        bindlayoutchange={handleLayoutChange}
        main-thread:bindtouchstart={handleTouchStart}
        main-thread:bindtouchmove={handleTouchMove}
        main-thread:bindtouchend={handleTouchEnd}
        main-thread:bindtouchcancel={handleTouchEnd}
        accessibility-element
        accessibility-label={`Date dial. ${dateText}`}
      >
        <svg
          className="solar-dial-ring"
          style={{
            left: '0px',
            top: '0px',
            width: `${dialWidth}px`,
            height: `${SLOT_HEIGHT}px`,
          }}
          content={ticksSvg}
        />
        <svg
          className="solar-dial-index"
          style={{
            left: `${dialWidth / 2 - 7}px`,
            top: '0px',
            width: '14px',
            height: '14px',
          }}
          content={isToday ? INDEX_TODAY_SVG : INDEX_SVG}
        />
      </view>

      <view className="solar-dial-controls">
        <view
          className="brass solar-dial-button solar-dial-button--left"
          style={{ backgroundImage: BRUSHED_BRASS }}
          bindtap={handleToggleRun}
          accessibility-element
          accessibility-traits="button"
          accessibility-label={
            running ? 'Stop the orrery' : 'Run the orrery: time turns by itself'
          }
        >
          <text className="engraved solar-engraved-btn">
            {running ? 'STOP' : 'RUN'}
          </text>
        </view>

        <view className="silver solar-date-plate">
          <text className="engraved solar-date-text" text-maxline="1">
            {dateText}
          </text>
          <text className="engraved solar-relative-text">{relativeText}</text>
        </view>

        <view
          className="brass solar-dial-button solar-dial-button--right"
          style={{
            backgroundImage: BRUSHED_BRASS,
            opacity: isToday ? 0.5 : 1,
          }}
          bindtap={handleToday}
          accessibility-element
          accessibility-traits="button"
          accessibility-label="Back to today"
        >
          <text className="engraved solar-engraved-btn">TODAY</text>
        </view>
      </view>
    </view>
  )
}
