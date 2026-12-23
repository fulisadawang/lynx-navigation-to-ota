import { useMemo } from '@lynx-js/react'
import { BODIES, type Body, type BodyId } from '../sky/bodies.js'
import {
  AU_LIGHT_MINUTES,
  distance,
  distanceFromEarth,
} from '../sky/ephemeris.js'
import { fixed, grouped } from '../sky/format.js'
import { BRUSHED_BRASS } from './materials.js'

const arrow = (path: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 12"><path d="${path}" fill="none" stroke="#141210" stroke-width="1.6" stroke-linejoin="miter"/></svg>`

const ARROW_LEFT = arrow('M9 1 L2 6 L9 11')
const ARROW_RIGHT = arrow('M1 1 L8 6 L1 11')

const lightTime = (minutes: number): string => {
  if (minutes < 60) return `${fixed(minutes, 1)} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} h ${Math.round(minutes - hours * 60)} min`
}

const neighborOf = (id: BodyId, by: 1 | -1): Body => {
  const index = BODIES.findIndex((body) => body.id === id)
  return BODIES[(index + by + BODIES.length) % BODIES.length]!
}

export interface SpecPlateProps {
  body: Body
  time: number
  onStep: (by: 1 | -1) => void
}

export function SpecPlate({ body, time, onStep }: SpecPlateProps) {
  const previous = neighborOf(body.id, -1)
  const next = neighborOf(body.id, 1)

  const figures = useMemo(() => {
    const rows: { label: string; value: string }[][] = [
      [
        { label: 'DIAMETER', value: `${grouped(body.diameterKm)} km` },
        { label: 'GRAVITY', value: `${fixed(body.gravity, 1)} m/s²` },
        {
          label: body.id === 'sun' ? 'SURFACE' : 'MEAN TEMP.',
          value: body.id === 'sun' ? '5,500 °C' : body.temperature,
        },
      ],
      [
        { label: 'DAY', value: body.day },
        {
          label: body.id === 'sun' ? 'PLANETS' : 'YEAR',
          value: body.id === 'sun' ? '8' : body.year,
        },
        {
          label: body.id === 'sun' ? 'AGE' : 'MOONS',
          value: body.id === 'sun' ? '4.6 bn years' : body.moons,
        },
      ],
    ]
    if (body.id === 'sun') {
      const earth = distance('earth', time)
      rows.push([
        { label: 'FROM EARTH', value: `${fixed(earth, 3)} au` },
        {
          label: 'LIGHT TAKES',
          value: `${fixed(earth * AU_LIGHT_MINUTES, 1)} min`,
        },
        { label: 'MASS', value: '333,000 Earths' },
      ])
    } else {
      const fromSun = distance(body.id, time)
      const fromEarth = distanceFromEarth(body.id, time)
      rows.push([
        { label: 'FROM THE SUN', value: `${fixed(fromSun, 2)} au` },
        {
          label: 'FROM EARTH',
          value: body.id === 'earth' ? '—' : `${fixed(fromEarth, 2)} au`,
        },
        {
          label: 'SUNLIGHT TAKES',
          value: lightTime(fromSun * AU_LIGHT_MINUTES),
        },
      ])
    }
    return rows
  }, [body, time])

  return (
    <view className="solar-spec-wrap">
      <view className="silver solar-spec-card">
        <view className="solar-spec-header">
          <text className="engraved solar-spec-name">
            {body.name.toUpperCase()}
          </text>
          <view className="solar-spec-steps">
            <view
              className="brass solar-step-btn"
              style={{ backgroundImage: BRUSHED_BRASS }}
              bindtap={() => onStep(-1)}
              accessibility-element
              accessibility-traits="button"
              accessibility-label={`Fly to ${previous.name}`}
            >
              <svg
                style={{ width: '10px', height: '12px' }}
                content={ARROW_LEFT}
              />
            </view>
            <view
              className="brass solar-step-btn solar-step-btn--right"
              style={{ backgroundImage: BRUSHED_BRASS }}
              bindtap={() => onStep(1)}
              accessibility-element
              accessibility-traits="button"
              accessibility-label={`Fly to ${next.name}`}
            >
              <svg
                style={{ width: '10px', height: '12px' }}
                content={ARROW_RIGHT}
              />
            </view>
          </view>
        </view>

        <text className="engraved solar-spec-note" text-maxline="2">
          {body.kind}. {body.note}
        </text>

        <view className="solar-spec-rule" />

        {figures.map((row, rowIndex) => (
          <view key={rowIndex} className="solar-spec-row">
            {row.map((figure) => (
              <view key={figure.label} className="solar-spec-cell">
                <text className="engraved solar-spec-label">
                  {figure.label}
                </text>
                <text className="engraved solar-spec-value" text-maxline="1">
                  {figure.value}
                </text>
              </view>
            ))}
          </view>
        ))}
      </view>
    </view>
  )
}
