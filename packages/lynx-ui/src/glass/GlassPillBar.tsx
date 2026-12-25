import { concentricRadius } from './concentric-radius.js'
import { GlassContainer } from './GlassContainer.js'
import {
  readLynxPlatformSnapshot,
  resolveGlassDesign,
  type GlassMaterial,
  type GlassOptions,
} from './glass-design.js'
import type {} from './xelement-ext.js'

export type GlassPillItem = {
  readonly id: string
  readonly label: string
  readonly badge?: string
}

export type GlassPillBarProps = {
  readonly items: readonly GlassPillItem[]
  readonly activeId: string
  readonly onChange: (id: string) => void
  /** Morphing `glass-effect-id` assigned to the active pill on iOS 26+. */
  readonly glassEffectId?: string
  readonly blurMaterial?: GlassMaterial
  readonly outerRadius?: number
  readonly inset?: number
  readonly appearance?: 'light' | 'dark'
  readonly glassOptions?: GlassOptions
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
}

/**
 * Interactive segmented Liquid Glass pill bar.
 *
 * The active segment receives `glass-effect-id` (default `"active-pill"`) so
 * iOS 26+ smoothly morphs the glass capsule across tab switches, while iOS
 * 15–25 and Android render a crisp concentric frosted/tonal active pill.
 */
export function GlassPillBar(props: GlassPillBarProps) {
  const {
    items,
    activeId,
    onChange,
    glassEffectId = 'active-pill',
    blurMaterial = 'thin',
    outerRadius = 22,
    inset = 4,
    appearance,
    glassOptions,
    className,
    style,
  } = props

  const snapshot = readLynxPlatformSnapshot()
  const scheme = appearance ?? snapshot.colorScheme
  const design = resolveGlassDesign(glassOptions)
  const pillRadius = concentricRadius(outerRadius, inset)
  const isDark = scheme === 'dark'

  const trackBg = isDark
    ? 'rgba(15, 23, 42, 0.42)'
    : 'rgba(255, 255, 255, 0.24)'
  const trackBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.42)'
  const activeBgFallback = isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : 'rgba(255, 255, 255, 0.92)'
  const activeText = isDark ? '#f8fafc' : '#0f172a'
  const inactiveText = isDark
    ? 'rgba(226, 232, 240, 0.82)'
    : 'rgba(255, 255, 255, 0.88)'

  const handleSelect = (id: string) => {
    'background only'
    if (id !== activeId) {
      onChange(id)
    }
  }

  return (
    <GlassContainer
      spacing={8}
      glassOptions={glassOptions}
      className={className}
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        padding: `${inset}px`,
        borderRadius: `${outerRadius}px`,
        backgroundColor: trackBg,
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: trackBorder,
        gap: '4px',
        ...style,
      }}
    >
      {items.map((item) => {
        const active = item.id === activeId
        const itemLabel = (
          <view
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
            }}
          >
            <text
              style={{
                fontSize: '13px',
                fontWeight: active ? '700' : '500',
                color: active ? activeText : inactiveText,
              }}
            >
              {item.label}
            </text>
            {item.badge ? (
              <text
                style={{
                  fontSize: '10px',
                  fontWeight: '600',
                  color: active ? activeText : inactiveText,
                  opacity: 0.78,
                }}
              >
                {item.badge}
              </text>
            ) : null}
          </view>
        )

        if (active && design !== 'material') {
          return (
            <blur-view
              key={item.id}
              bindtap={() => handleSelect(item.id)}
              blur-material={blurMaterial}
              blur-radius="20px"
              blur-effect={
                design === 'glass' ? 'glass' : isDark ? 'dark' : 'light'
              }
              glass-style="regular"
              glass-interactive={true}
              glass-effect-id={glassEffectId}
              ios-user-interface-style={scheme}
              enable-auto-blur={true}
              style={{
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: '0%',
                height: '34px',
                borderRadius: `${pillRadius}px`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: '10px',
                paddingRight: '10px',
                backgroundColor:
                  design === 'frosted' ? activeBgFallback : undefined,
                borderWidth: '1px',
                borderStyle: 'solid',
                borderColor: 'rgba(255, 255, 255, 0.45)',
              }}
            >
              {itemLabel}
            </blur-view>
          )
        }

        return (
          <view
            key={item.id}
            bindtap={() => handleSelect(item.id)}
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: '0%',
              height: '34px',
              borderRadius: `${pillRadius}px`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: '10px',
              paddingRight: '10px',
              backgroundColor: active ? activeBgFallback : 'transparent',
              boxShadow: active
                ? '0 2px 8px rgba(15, 23, 42, 0.14)'
                : undefined,
            }}
          >
            {itemLabel}
          </view>
        )
      })}
    </GlassContainer>
  )
}
