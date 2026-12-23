import { BODIES, type Body, type BodyId } from '../sky/bodies.js'
import { BRUSHED_BRASS } from './materials.js'

const ROWS: readonly (readonly Body[])[] = [BODIES.slice(0, 5), BODIES.slice(5)]

export interface NamePlatesProps {
  focus: BodyId | null
  onSelect: (id: BodyId) => void
}

export function NamePlates({ focus, onSelect }: NamePlatesProps) {
  return (
    <view className="solar-plates">
      {ROWS.map((row, rowIndex) => (
        <view
          key={rowIndex}
          className={
            rowIndex > 0 ? 'solar-plates-row solar-plates-row--spaced' : 'solar-plates-row'
          }
        >
          {row.map((body, bodyIndex) => {
            const pressed = body.id === focus
            const isLast = bodyIndex === row.length - 1
            return (
              <view
                key={body.id}
                className={`solar-plate-btn ${pressed ? 'brass-pressed' : 'brass'}${isLast ? '' : ' solar-plate-btn--gap'}`}
                style={pressed ? undefined : { backgroundImage: BRUSHED_BRASS }}
                bindtap={() => onSelect(body.id)}
                accessibility-element
                accessibility-traits="button"
                accessibility-label={`Fly to ${body.name}`}
              >
                <text className="engraved solar-plate-numeral">
                  {body.numeral || 'STAR'}
                </text>
                <text className="engraved solar-plate-name">
                  {body.name.toUpperCase()}
                </text>
              </view>
            )
          })}
        </view>
      ))}
    </view>
  )
}
