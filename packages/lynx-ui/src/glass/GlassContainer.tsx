import type { ReactNode } from '@lynx-js/react'

import {
  resolveGlassDesign,
  type GlassOptions,
} from './glass-design.js'
import type {} from './xelement-ext.js'

export type GlassContainerProps = {
  /** Distance in px at which sibling glass surfaces begin merging on iOS 26+. */
  readonly spacing?: number
  readonly glassOptions?: GlassOptions
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
  readonly children?: ReactNode
}

/**
 * Merges sibling `<GlassCard>` / `<GlassPillBar>` surfaces into a single
 * Liquid Glass container pass on iOS 26+ (`blur-effect="glass-container"`).
 * On iOS 15–25 and Android, renders cleanly with zero redundant blur passes.
 */
export function GlassContainer(props: GlassContainerProps) {
  const {
    spacing = 12,
    glassOptions,
    className,
    style,
    children,
  } = props

  const design = resolveGlassDesign(glassOptions)
  const isLiquidGlass = design === 'glass'

  if (!isLiquidGlass) {
    return (
      <view className={className} style={style}>
        {children}
      </view>
    )
  }

  return (
    <blur-view
      className={className}
      style={style}
      blur-effect="glass-container"
      blur-radius="0px"
      enable-auto-blur={false}
      spacing={spacing}
    >
      {children}
    </blur-view>
  )
}
