import type { ReactNode } from '@lynx-js/react'

import {
  readLynxPlatformSnapshot,
  resolveGlassDesign,
  type GlassMaterial,
  type GlassOptions,
  type GlassVariant,
} from './glass-design.js'
import type {} from './xelement-ext.js'

export type GlassNavBarProps = {
  /** Primary navigation title. */
  readonly title: string
  /** Optional secondary subtitle rendered beneath the title. */
  readonly subtitle?: string
  /** Optional leading action slot (e.g. back button). */
  readonly leading?: ReactNode
  /** Optional trailing action slot (e.g. share or menu button). */
  readonly trailing?: ReactNode
  /** Top safe-area inset in px (default `0`). */
  readonly topInset?: number
  /** Optional tint color passed to native glass or translucent fallback. */
  readonly tint?: string
  /** Outer corner radius in px (default `0` for edge-to-edge top bar). */
  readonly borderRadius?: number
  /** UIKit blur material (`ultra-thin | thin | regular | thick | chrome`). */
  readonly blurMaterial?: GlassMaterial
  /** Blur radius for frosted/Android blur fallback (default `'24px'`). */
  readonly blurRadius?: string
  /** Liquid Glass variant (`'regular'` or `'clear'`). */
  readonly variant?: GlassVariant
  /** Morphing identifier (`glass-effect-id`) for iOS 26+ Liquid Glass transitions. */
  readonly glassEffectId?: string
  /** Explicit light/dark override; follows host theme by default. */
  readonly appearance?: 'light' | 'dark'
  /** Optional platform glass options (e.g. `{ android: 'glass' }`). */
  readonly glassOptions?: GlassOptions
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
}

/**
 * Top adaptive Liquid Glass navigation bar.
 *
 * - iOS 26+: native `blur-effect="glass"` with `ios-user-interface-style`.
 * - iOS 15–25: UIKit frosted `<blur-view blur-material="chrome">`.
 * - Android: crisp tonal translucent bar fallback (or glass when opted in).
 */
export function GlassNavBar(props: GlassNavBarProps) {
  const {
    title,
    subtitle,
    leading,
    trailing,
    topInset = 0,
    tint,
    borderRadius = 0,
    blurMaterial = 'chrome',
    blurRadius = '24px',
    variant = 'regular',
    glassEffectId,
    appearance,
    glassOptions,
    className,
    style,
  } = props

  const snapshot = readLynxPlatformSnapshot()
  const scheme = appearance ?? snapshot.colorScheme
  const design = resolveGlassDesign(glassOptions)
  const isDark = scheme === 'dark'

  const titleColor = isDark ? '#f8fafc' : '#0f172a'
  const subtitleColor = isDark
    ? 'rgba(226, 232, 240, 0.72)'
    : 'rgba(15, 23, 42, 0.62)'
  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 23, 42, 0.10)'

  const safeTop = Math.max(0, topInset)
  const radius = Math.max(0, borderRadius)

  const content = (
    <view
      style={{
        width: '100%',
        paddingTop: `${safeTop}px`,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <view
        style={{
          width: '100%',
          minHeight: '48px',
          paddingLeft: '14px',
          paddingRight: '14px',
          paddingTop: '6px',
          paddingBottom: '6px',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <view
          style={{
            minWidth: '36px',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-start',
          }}
        >
          {leading ?? null}
        </view>

        <view
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: '0%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <text
            style={{
              fontSize: '16px',
              fontWeight: '700',
              color: titleColor,
              textAlign: 'center',
            }}
          >
            {title}
          </text>
          {subtitle ? (
            <text
              style={{
                fontSize: '11px',
                fontWeight: '500',
                color: subtitleColor,
                textAlign: 'center',
                marginTop: '1px',
              }}
            >
              {subtitle}
            </text>
          ) : null}
        </view>

        <view
          style={{
            minWidth: '36px',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
          }}
        >
          {trailing ?? null}
        </view>
      </view>
    </view>
  )

  const baseStyle: Record<string, string | number | undefined> = {
    width: '100%',
    borderRadius: `${radius}px`,
    borderBottomWidth: '1px',
    borderBottomStyle: 'solid',
    borderBottomColor: borderColor,
    overflow: 'hidden',
    ...style,
  }

  if (design === 'material') {
    const fallbackBg =
      tint ??
      (isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.90)')
    return (
      <view
        className={className}
        style={{
          backgroundColor: fallbackBg,
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.12)',
          ...baseStyle,
        }}
      >
        {content}
      </view>
    )
  }

  const blurEffect: 'light' | 'dark' | 'glass' =
    design === 'glass'
      ? 'glass'
      : isDark || variant === 'clear'
        ? 'dark'
        : 'light'

  return (
    <blur-view
      className={className}
      blur-material={blurMaterial}
      blur-radius={blurRadius}
      blur-effect={blurEffect}
      glass-style={variant}
      glass-tint-color={tint}
      glass-effect-id={glassEffectId}
      ios-user-interface-style={scheme}
      enable-auto-blur={true}
      style={baseStyle}
    >
      {content}
    </blur-view>
  )
}
