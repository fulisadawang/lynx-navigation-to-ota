import {
  runOnBackground,
  runOnMainThread,
  useCallback,
  useEffect,
  useMainThreadRef,
  useMemo,
  useRef,
  useState,
} from '@lynx-js/react'
import type { MainThread } from '@lynx-js/types'
import type { LayoutRect } from '../../native-elements/canvas/index.js'
import type {
  SolarSystemController,
  SolarSystemLabel,
} from '../../native-elements/canvas/three-main-thread.js'
import { close } from '../../lib/navigation.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import { DateDial } from './case/DateDial.js'
import { BRUSHED_BRASS, MAHOGANY } from './case/materials.js'
import { NamePlates } from './case/NamePlates.js'
import { SpecPlate } from './case/SpecPlate.js'
import { BODIES, bodyById, type BodyId } from './sky/bodies.js'
import { planSvg } from './sky-view/plan.js'
import './App.css'

const THREE_BUNDLE_URL = 'assets://bundles/three-runtime.lynx.bundle'
const DAY_MS = 86_400_000
const PLAN_SIZE = 300
const STAGE_CONSUME_SLIDE: [number, number][] = [[-180, 180]]
const BACK_ARROW_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 12"><path d="M7 1 L1.5 6 L7 11" fill="none" stroke="#141210" stroke-width="1.6"/></svg>'

const BODY_NAMES = Object.fromEntries(
  BODIES.map((body) => [body.id, body.name.toUpperCase()]),
) as Record<BodyId, string>

type ThreeRuntimeModule = {
  startSolarSystemScene?: (
    canvasElement: MainThread.Element,
    options: {
      initialLayout?: LayoutRect | null
      initialTime: number
      initialFocus: BodyId | null
      motion: boolean
      onHasGl: (hasGl: boolean) => void
      onLabels: (labels: SolarSystemLabel[], width: number) => void
    },
  ) => SolarSystemController
  default?: {
    startSolarSystemScene?: (
      canvasElement: MainThread.Element,
      options: {
        initialLayout?: LayoutRect | null
        initialTime: number
        initialFocus: BodyId | null
        motion: boolean
        onHasGl: (hasGl: boolean) => void
        onLabels: (labels: SolarSystemLabel[], width: number) => void
      },
    ) => SolarSystemController
  }
}

type Box = { left: number; top: number; right: number; bottom: number }
type Leader = { x: number; y: number; length: number; angle: number }
type Placed = {
  id: BodyId
  name: string
  left: number
  top: number
  leader: Leader | null
}

const crosses = (leader: Leader, box: Box) => {
  const radians = (leader.angle * Math.PI) / 180
  for (let step = 1; step <= 12; step++) {
    const along = (leader.length * step) / 12
    const x = leader.x + Math.cos(radians) * along
    const y = leader.y + Math.sin(radians) * along
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) {
      return true
    }
  }
  return false
}

const leaderTo = (label: SolarSystemLabel, box: Box): Leader | null => {
  const nx = Math.max(box.left - 3, Math.min(label.x, box.right + 3))
  const ny = Math.max(box.top - 3, Math.min(label.y, box.bottom + 3))
  const dx = nx - label.x
  const dy = ny - label.y
  const distance = Math.hypot(dx, dy)
  if (distance < label.r + 12) return null
  const x = label.x + (dx / distance) * (label.r + 2)
  const y = label.y + (dy / distance) * (label.r + 2)
  return {
    x,
    y,
    length: distance - label.r - 4,
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  }
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

const touches = (box: Box, x: number, y: number, r: number) => {
  const nx = Math.max(box.left, Math.min(x, box.right))
  const ny = Math.max(box.top, Math.min(y, box.bottom))
  return (nx - x) ** 2 + (ny - y) ** 2 < r * r
}

let hasGlListener: ((hasGl: boolean) => void) | null = null
let labelsListener: ((labels: SolarSystemLabel[], width: number) => void) | null = null
let pickListener: ((id: BodyId) => void) | null = null
let errorListener: ((message: string) => void) | null = null

function emitHasGlToBackground(hasGl: boolean) {
  'background only'
  hasGlListener?.(hasGl)
}

function emitLabelsToBackground(labels: SolarSystemLabel[], width: number) {
  'background only'
  labelsListener?.(labels, width)
}

function emitPickToBackground(id: BodyId) {
  'background only'
  pickListener?.(id)
}

function emitErrorToBackground(message: string) {
  'background only'
  errorListener?.(message)
}

function extractLayoutRect(event: MainThread.LayoutChangeEvent): LayoutRect | null {
  'main thread'
  const raw = event as unknown as {
    detail?: Partial<LayoutRect>
    params?: Partial<LayoutRect>
  }
  const detail = raw.detail ?? raw.params
  if (!detail) return null
  const width = Number(detail.width ?? 0)
  const height = Number(detail.height ?? 0)
  if (!width || !height) return null
  return {
    left: Number(detail.left ?? 0),
    top: Number(detail.top ?? 0),
    width,
    height,
  }
}

function initSolarSystemOnMainThread(
  canvasRef: { current: MainThread.Element | null },
  controllerRef: { current: SolarSystemController | null },
  pendingLayoutRef: { current: LayoutRect | null },
  initialTime: number,
  initialFocus: BodyId | null,
) {
  'main thread'
  const canvas = canvasRef.current
  if (!canvas) {
    runOnBackground(emitHasGlToBackground)(false)
    return
  }

  let loaded: ThreeRuntimeModule | undefined
  try {
    const response = lynx.fetchBundle(THREE_BUNDLE_URL, {}).wait(5)
    if (!response || response.code !== 0) {
      runOnBackground(emitErrorToBackground)(
        `fetchBundle failed (code=${response?.code ?? 'unknown'})`,
      )
      runOnBackground(emitHasGlToBackground)(false)
      return
    }
    loaded = lynx.loadScript<ThreeRuntimeModule>('three-runtime', {
      bundleName: response.url,
    })
  } catch (loadErr) {
    console.error('[canvas-solar-system] loadScript failed:', loadErr)
    runOnBackground(emitErrorToBackground)(
      `loadScript failed: ${loadErr instanceof Error ? loadErr.message : String(loadErr)}`,
    )
    runOnBackground(emitHasGlToBackground)(false)
    return
  }

  const start = loaded?.startSolarSystemScene ?? loaded?.default?.startSolarSystemScene
  if (typeof start !== 'function') {
    runOnBackground(emitErrorToBackground)(
      'startSolarSystemScene export unavailable',
    )
    runOnBackground(emitHasGlToBackground)(false)
    return
  }

  const onHasGl = (hasGl: boolean) => {
    'main thread'
    runOnBackground(emitHasGlToBackground)(hasGl)
  }
  const onLabels = (labels: SolarSystemLabel[], width: number) => {
    'main thread'
    runOnBackground(emitLabelsToBackground)(labels, width)
  }

  try {
    controllerRef.current?.dispose()
    controllerRef.current = start(canvas, {
      initialLayout: pendingLayoutRef.current,
      initialTime,
      initialFocus,
      motion: true,
      onHasGl,
      onLabels,
    })
  } catch (startErr) {
    console.error('[canvas-solar-system] startSolarSystemScene threw:', startErr)
    runOnBackground(emitErrorToBackground)(
      startErr instanceof Error
        ? `${startErr.name}: ${startErr.message}${startErr.stack ? `\n${startErr.stack}` : ''}`
        : String(startErr),
    )
    runOnBackground(emitHasGlToBackground)(false)
  }
}

function setTimeOnMainThread(
  controllerRef: { current: SolarSystemController | null },
  time: number,
) {
  'main thread'
  controllerRef.current?.setTime(time)
}

function setFocusOnMainThread(
  controllerRef: { current: SolarSystemController | null },
  focusRef: { current: BodyId | null },
  focus: BodyId | null,
) {
  'main thread'
  focusRef.current = focus
  controllerRef.current?.setFocus(focus, true)
}

function disposeSolarSystemOnMainThread(
  controllerRef: { current: SolarSystemController | null },
) {
  'main thread'
  controllerRef.current?.dispose()
  controllerRef.current = null
}

function rendererLabel(): string {
  const platform =
    typeof SystemInfo !== 'undefined'
      ? String((SystemInfo as { platform?: string }).platform ?? '')
      : ''
  switch (platform) {
    case 'iOS':
      return 'drawn with Metal'
    case 'Android':
      return 'drawn with GL ES'
    default:
      return 'drawn with WebGL2'
  }
}

export function App() {
  const todayRef = useRef(Date.now())
  const [time, setTime] = useState(todayRef.current)
  const [focus, setFocus] = useState<BodyId | null>(null)
  const [hasGl, setHasGl] = useState<boolean | null>(null)
  const [initError, setInitError] = useState<string | null>(null)
  const [labels, setLabels] = useState<SolarSystemLabel[]>([])
  const [stageWidth, setStageWidth] = useState(402)

  const canvasRef = useMainThreadRef<MainThread.Element>(null)
  const controllerRef = useMainThreadRef<SolarSystemController | null>(null)
  const pendingLayoutRef = useMainThreadRef<LayoutRect | null>(null)
  const focusMainRef = useMainThreadRef<BodyId | null>(null)
  const touchStartRef = useMainThreadRef<{ x: number; y: number } | null>(null)
  const touchLastRef = useMainThreadRef<{ x: number; y: number } | null>(null)
  const touchMovedRef = useMainThreadRef(false)

  const insets = getSafeAreaInsetsFromGlobalProps(
    (lynx.__globalProps || {}) as unknown as Record<string, unknown>,
  )
  const renderer = useMemo(() => rendererLabel(), [])

  const offsetDays = Math.round((time - todayRef.current) / DAY_MS)
  const isToday = offsetDays === 0
  const focusedBody = focus ? bodyById(focus) : null

  useEffect(() => {
    hasGlListener = setHasGl
    labelsListener = (nextLabels, width) => {
      setStageWidth(width)
      setLabels(nextLabels)
    }
    pickListener = (id) => setFocus(id)
    errorListener = setInitError

    void runOnMainThread(initSolarSystemOnMainThread)(
      canvasRef,
      controllerRef,
      pendingLayoutRef,
      todayRef.current,
      null,
    )

    return () => {
      hasGlListener = null
      labelsListener = null
      pickListener = null
      errorListener = null
      void runOnMainThread(disposeSolarSystemOnMainThread)(controllerRef)
    }
  }, [])

  useEffect(() => {
    void runOnMainThread(setTimeOnMainThread)(controllerRef, time)
  }, [time])

  useEffect(() => {
    void runOnMainThread(setFocusOnMainThread)(
      controllerRef,
      focusMainRef,
      focus,
    )
  }, [focus])

  const handleTurn = useCallback((days: number) => {
    setTime((prev) => prev + days * DAY_MS)
  }, [])

  const handleToday = useCallback(() => {
    setTime(todayRef.current)
  }, [])

  const handleStep = useCallback((by: 1 | -1) => {
    setFocus((prev) => {
      if (!prev) return null
      const index = BODIES.findIndex((body) => body.id === prev)
      return BODIES[(index + by + BODIES.length) % BODIES.length]!.id
    })
  }, [])

  const placed = useMemo<Placed[]>(() => {
    const discs = labels.map((label) => ({
      ...label,
      r: (label.id === 'saturn' ? label.r * 2.7 : label.r) + 2,
    }))
    const boxes: Box[] = []
    const result: Placed[] = []
    const order = [...labels]
      .filter((label) => label.id !== 'sun')
      .sort((a, b) =>
        a.id === 'earth' ? -1 : b.id === 'earth' ? 1 : b.r - a.r,
      )
    const right = stageWidth - 2
    for (const label of order) {
      const name = BODY_NAMES[label.id]
      const width = name.length * 8.4 + 2
      const spots: [number, number][] = []
      for (const gap of [5, 24, 44, 64]) {
        const reach = label.r + gap
        spots.push(
          [label.x + reach, label.y - 6],
          [label.x - reach - width, label.y - 6],
          [label.x + reach * 0.7, label.y - reach * 0.7 - 12],
          [label.x - reach * 0.7 - width, label.y - reach * 0.7 - 12],
          [label.x - width / 2, label.y - reach - 12],
        )
      }
      const fits = (box: Box, strict: boolean) => {
        if (boxes.some((other) => overlaps(box, other))) return false
        const hitsDisc = discs.some(
          (disc) =>
            disc.id !== label.id && touches(box, disc.x, disc.y, disc.r),
        )
        if (hitsDisc) return false
        const leader = leaderTo(label, box)
        if (!leader || !strict) return true
        if (boxes.some((other) => crosses(leader, other))) return false
        return !discs.some(
          (disc) =>
            disc.id !== label.id &&
            crosses(leader, {
              left: disc.x - disc.r,
              right: disc.x + disc.r,
              top: disc.y - disc.r,
              bottom: disc.y + disc.r,
            }),
        )
      }
      let chosen: Box | null = null
      for (const strict of [true, false]) {
        for (const [x, top] of spots) {
          if (top < 2) continue
          const left = Math.min(Math.max(x, 2), right - width)
          const box = { left, top, right: left + width, bottom: top + 12 }
          if (fits(box, strict)) {
            chosen = box
            break
          }
        }
        if (chosen) break
      }
      if (!chosen) {
        const x =
          label.x < stageWidth / 2
            ? label.x + label.r + 5
            : label.x - label.r - 5 - width
        const left = Math.min(Math.max(x, 2), right - width)
        chosen = {
          left,
          top: label.y - 6,
          right: left + width,
          bottom: label.y + 6,
        }
      }
      boxes.push(chosen)
      result.push({
        id: label.id,
        name,
        left: chosen.left,
        top: chosen.top,
        leader: leaderTo(label, chosen),
      })
    }
    return result
  }, [labels, stageWidth])

  const leaders = useMemo(
    () =>
      placed.flatMap((label) =>
        label.leader ? [{ id: label.id, ...label.leader }] : [],
      ),
    [placed],
  )

  const plan = useMemo(
    () => (hasGl === false ? planSvg(time, PLAN_SIZE) : ''),
    [hasGl, time],
  )

  function handleCanvasLayout(event: MainThread.LayoutChangeEvent) {
    'main thread'
    const rect = extractLayoutRect(event)
    if (rect) {
      pendingLayoutRef.current = rect
    }
    controllerRef.current?.notifyLayout(event)
  }

  function handleTouchStart(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (!touch) return
    touchStartRef.current = { x: touch.x, y: touch.y }
    touchLastRef.current = { x: touch.x, y: touch.y }
    touchMovedRef.current = false
  }

  function handleTouchMove(event: MainThread.TouchEvent) {
    'main thread'
    const touch = event.touches[0] ?? event.changedTouches[0]
    const last = touchLastRef.current
    const start = touchStartRef.current
    if (!touch || !last || !start) return
    if (!touchMovedRef.current) {
      const dist = Math.hypot(touch.x - start.x, touch.y - start.y)
      if (dist >= 4) {
        touchMovedRef.current = true
      }
    }
    const dx = touch.x - last.x
    const dy = touch.y - last.y
    touchLastRef.current = { x: touch.x, y: touch.y }
    if (!touchMovedRef.current) return
    const controller = controllerRef.current
    if (!controller) return
    if (focusMainRef.current) {
      controller.spin(dx)
    } else {
      controller.orbit(dx, dy)
    }
  }

  function handleTouchEnd() {
    'main thread'
    const start = touchStartRef.current
    const moved = touchMovedRef.current
    touchStartRef.current = null
    touchLastRef.current = null
    touchMovedRef.current = false
    if (!moved && start && !focusMainRef.current) {
      const picked = controllerRef.current?.pick(start.x, start.y)
      if (picked) {
        runOnBackground(emitPickToBackground)(picked)
      }
    }
  }

  return (
    <view className="solar-root">
      <view className="solar-stage">
        <view className="solar-canvas-wrap">
          <canvas
            main-thread:ref={canvasRef}
            className="solar-canvas"
            accessibility-element={false}
            consume-slide-event={STAGE_CONSUME_SLIDE}
            main-thread:bindlayoutchange={handleCanvasLayout}
            main-thread:bindtouchstart={handleTouchStart}
            main-thread:bindtouchmove={handleTouchMove}
            main-thread:bindtouchend={handleTouchEnd}
            main-thread:bindtouchcancel={handleTouchEnd}
          />
        </view>

        {hasGl === null ? (
          <view className="solar-loading">
            <text className="solar-loading-text">Winding the orrery…</text>
          </view>
        ) : null}

        {hasGl === false ? (
          <view className="solar-fallback">
            <svg
              style={{ width: `${PLAN_SIZE}px`, height: `${PLAN_SIZE}px` }}
              content={plan}
            />
            <text className="solar-fallback-text">
              {initError
                ? `WebGL init error: ${initError}`
                : 'Lynx Explorer has no canvas, so the orrery is drawn as a plan. Build the app to see it in 3D.'}
            </text>
          </view>
        ) : null}

        {placed.map((label) => (
          <text
            key={label.id}
            className="solar-planet-label"
            style={{ left: `${label.left}px`, top: `${label.top}px` }}
            accessibility-element={false}
          >
            {label.name}
          </text>
        ))}

        {leaders.map((leader) => (
          <view
            key={leader.id}
            className="solar-planet-leader"
            style={{
              left: `${leader.x}px`,
              top: `${leader.y}px`,
              width: `${leader.length}px`,
              transform: `rotate(${leader.angle}deg)`,
            }}
          />
        ))}

        {focus ? (
          <view
            className="solar-back-wrap"
            style={{ paddingTop: `${insets.top + 8}px` }}
          >
            <view
              className="brass solar-back-btn"
              style={{ backgroundImage: BRUSHED_BRASS }}
              bindtap={() => setFocus(null)}
              accessibility-element
              accessibility-traits="button"
              accessibility-label="Back to the whole orrery"
            >
              <svg
                style={{ width: '8px', height: '12px' }}
                content={BACK_ARROW_SVG}
              />
              <text className="engraved solar-back-text">ORRERY</text>
            </view>
          </view>
        ) : (
          <view
            className="solar-back-wrap"
            style={{ paddingTop: `${insets.top + 8}px` }}
          >
            <view
              className="brass solar-back-btn"
              style={{ backgroundImage: BRUSHED_BRASS }}
              bindtap={() => close()}
              accessibility-element
              accessibility-traits="button"
              accessibility-label="Back"
            >
              <svg
                style={{ width: '8px', height: '12px' }}
                content={BACK_ARROW_SVG}
              />
              <text className="engraved solar-back-text">BACK</text>
            </view>
          </view>
        )}
      </view>

      <view
        className="mahogany"
        style={{
          backgroundImage: MAHOGANY,
          paddingBottom: `${insets.bottom + 12}px`,
        }}
      >
        <view className="lit-rule" />
        <view className="shade-rule" />

        <DateDial
          time={time}
          offsetDays={offsetDays}
          isToday={isToday}
          onTurn={handleTurn}
          onToday={handleToday}
        />

        <view className="solar-tray">
          {focusedBody ? (
            <SpecPlate body={focusedBody} time={time} onStep={handleStep} />
          ) : (
            <>
              <NamePlates focus={focus} onSelect={setFocus} />
              <view className="solar-cartouche">
                <text className="solar-cartouche-title">The Orrery</text>
                <view className="solar-cartouche-meta">
                  <text className="solar-cartouche-line">
                    Distances and sizes not to scale.
                  </text>
                  <text className="solar-cartouche-line">
                    Positions true for the date · {renderer}
                  </text>
                </view>
              </view>
            </>
          )}
        </view>
      </view>
    </view>
  )
}
