import type { ReactNode } from '@lynx-js/react'

import { concentricRadius } from './concentric-radius.js'
import {
  readLynxPlatformSnapshot,
  resolveGlassDesign,
  type GlassMaterial,
  type GlassOptions,
  type GlassVariant,
} from './glass-design.js'
import type {} from './xelement-ext.js'

export type GlassCardProps = {
  /** UIKit blur material (`ultra-thin | thin | regular | thick | chrome`). */
  readonly blurMaterial?: GlassMaterial
  /** Blur radius for frosted/Android blur fallback (default `'24px'`). */
  readonly blurRadius?: string
  /** Liquid Glass variant (`'regular'` or `'clear'`). */
  readonly variant?: GlassVariant
  /** Outer corner radius in px; inner concentric radius is derived from `padding`. */
  readonly borderRadius?: number
  /** Inner padding in px (used to compute concentric inner radius). */
  readonly padding?: number
  /** Morphing identifier (`glass-effect-id`) for iOS 26+ Liquid Glass transitions. */
  readonly glassEffectId?: string
  /** Whether the glass reacts to finger touch on iOS 26+. */
  readonly interactive?: boolean
  /** Optional tint color passed to native glass or translucent fallback. */
  readonly tintColor?: string
  /** Explicit light/dark override; follows host theme by default. */
  readonly appearance?: 'light' | 'dark'
  /** Optional platform glass options (e.g. `{ android: 'glass' }`). */
  readonly glassOptions?: GlassOptions
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
  readonly children?: ReactNode | ((ctx: { innerRadius: number }) => ReactNode)
}

/**
 * Adaptive Liquid Glass / Frosted Material card.
 *
 * - iOS 26+: native `blur-effect="glass"` with `glass-effect-id` morphing &
 *   `ios-user-interface-style`.
 * - iOS 15–25: upgraded `<blur-view blur-material="..." blur-radius="24px">`.
 * - Android: clean translucent tonal card fallback (or blurred glass when
 *   `glassOptions={{ android: 'glass' }}`) with crisp specular rim border.
 */
export function GlassCard(props: GlassCardProps) {
  const {
    blurMaterial = 'thin',
    blurRadius = '24px',
    variant = 'regular',
    borderRadius = 22,
    padding = 14,
    glassEffectId,
    interactive = false,
    tintColor,
    appearance,
    glassOptions,
    className,
    style,
    children,
  } = props

  const snapshot = readLynxPlatformSnapshot()
  const scheme = appearance ?? snapshot.colorScheme
  const design = resolveGlassDesign(glassOptions)
  const innerRadius = concentricRadius(borderRadius, padding)
  const content =
    typeof children === 'function' ? children({ innerRadius }) : children

  const borderColor =
    scheme === 'dark'
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.55)'

  // Clean Material / tonal translucent fallback for Android (avoids janky continuous capture).
  if (design === 'material') {
    const fallbackBg =
      tintColor ??
      (scheme === 'dark'
        ? 'rgba(24, 30, 46, 0.82)'
        : 'rgba(255, 255, 255, 0.84)')
    return (
      <view
        className={className}
        style={{
          borderRadius: `${borderRadius}px`,
          padding: `${padding}px`,
          backgroundColor: fallbackBg,
          borderWidth: '1px',
          borderStyle: 'solid',
          borderColor,
          boxShadow: '0 6px 20px rgba(15, 23, 42, 0.16)',
          overflow: 'hidden',
          ...style,
        }}
      >
        {content}
      </view>
    )
  }

  const blurEffect: 'light' | 'dark' | 'glass' =
    design === 'glass'
      ? 'glass'
      : scheme === 'dark' || variant === 'clear'
        ? 'dark'
        : 'light'

  return (
    <blur-view
      className={className}
      blur-material={blurMaterial}
      blur-radius={blurRadius}
      blur-effect={blurEffect}
      glass-style={variant}
      glass-interactive={interactive}
      glass-tint-color={tintColor}
      glass-effect-id={glassEffectId}
      ios-user-interface-style={scheme}
      enable-auto-blur={true}
      style={{
        borderRadius: `${borderRadius}px`,
        padding: `${padding}px`,
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor,
        overflow: 'hidden',
        ...style,
      }}
    >
      {content}
    </blur-view>
  )
}
