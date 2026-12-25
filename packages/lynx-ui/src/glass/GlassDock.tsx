import type { ReactNode } from '@lynx-js/react'

import { concentricRadius } from './concentric-radius.js'
import { GlassContainer } from './GlassContainer.js'
import {
  readLynxPlatformSnapshot,
  resolveGlassDesign,
  type GlassMaterial,
  type GlassOptions,
} from './glass-design.js'
import type {} from './xelement-ext.js'

export type GlassDockItem = {
  readonly id: string
  readonly label: string
  readonly icon?: ReactNode
  readonly badge?: string | number
}

export type GlassDockProps = {
  /** Tab items rendered inside the floating capsule dock. */
  readonly items: readonly GlassDockItem[]
  /** Currently active item identifier. */
  readonly activeId: string
  /** Selection handler invoked when a tab is tapped. */
  readonly onSelect: (id: string) => void
  /** Optional floating accessory rendered alongside the dock capsule (e.g. search or compose FAB). */
  readonly accessory?: ReactNode
  /** Bottom safe-area inset in px (default `0`). */
  readonly bottomInset?: number
  /** Morphing `glass-effect-id` assigned to the active dock item on iOS 26+. */
  readonly glassEffectId?: string
  readonly blurMaterial?: GlassMaterial
  readonly outerRadius?: number
  readonly inset?: number
  readonly tint?: string
  readonly appearance?: 'light' | 'dark'
  readonly glassOptions?: GlassOptions
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
}

/**
 * Floating bottom capsule navigation dock for iOS 26 Liquid Glass and Android
 * translucent Material fallback.
 *
 * Wraps the main dock capsule and optional `accessory` inside a shared
 * `<GlassContainer>` so sibling glass elements merge smoothly on iOS 26+.
 */
export function GlassDock(props: GlassDockProps) {
  const {
    items,
    activeId,
    onSelect,
    accessory,
    bottomInset = 0,
    glassEffectId = 'active-dock-tab',
    blurMaterial = 'thin',
    outerRadius = 28,
    inset = 5,
    tint,
    appearance,
    glassOptions,
    className,
    style,
  } = props

  const snapshot = readLynxPlatformSnapshot()
  const scheme = appearance ?? snapshot.colorScheme
  const design = resolveGlassDesign(glassOptions)
  const isDark = scheme === 'dark'
  const pillRadius = concentricRadius(outerRadius, inset)
  const safeBottom = Math.max(0, bottomInset)

  const capsuleBg =
    tint ??
    (isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.78)')
  const capsuleBorder = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.56)'
  const activeBgFallback = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(15, 23, 42, 0.08)'
  const activeText = isDark ? '#f8fafc' : '#0f172a'
  const inactiveText = isDark
    ? 'rgba(226, 232, 240, 0.72)'
    : 'rgba(15, 23, 42, 0.62)'

  const handleSelect = (id: string) => {
    'background only'
    if (id !== activeId) {
      onSelect(id)
    }
  }

  const dockItems = items.map((item) => {
    const active = item.id === activeId
    const itemContent = (
      <view
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '2px',
          position: 'relative',
        }}
      >
        {item.icon ? <view>{item.icon}</view> : null}
        <view
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '3px',
          }}
        >
          <text
            style={{
              fontSize: '12px',
              fontWeight: active ? '700' : '500',
              color: active ? activeText : inactiveText,
            }}
          >
            {item.label}
          </text>
          {item.badge !== undefined && item.badge !== '' ? (
            <text
              style={{
                fontSize: '10px',
                fontWeight: '700',
                color: active ? activeText : inactiveText,
                opacity: 0.85,
              }}
            >
              {String(item.badge)}
            </text>
          ) : null}
        </view>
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
            minHeight: '44px',
            borderRadius: `${pillRadius}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            paddingLeft: '10px',
            paddingRight: '10px',
            paddingTop: '4px',
            paddingBottom: '4px',
            backgroundColor:
              design === 'frosted' ? activeBgFallback : undefined,
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'rgba(255, 255, 255, 0.35)',
          }}
        >
          {itemContent}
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
          minHeight: '44px',
          borderRadius: `${pillRadius}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: '10px',
          paddingRight: '10px',
          paddingTop: '4px',
          paddingBottom: '4px',
          backgroundColor: active ? activeBgFallback : 'transparent',
        }}
      >
        {itemContent}
      </view>
    )
  })

  const capsuleStyle: Record<string, string | number | undefined> = {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '0%',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    padding: `${inset}px`,
    borderRadius: `${outerRadius}px`,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: capsuleBorder,
    gap: '4px',
    overflow: 'hidden',
  }

  const dockCapsule =
    design === 'material' ? (
      <view
        style={{
          ...capsuleStyle,
          backgroundColor: capsuleBg,
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.18)',
        }}
      >
        {dockItems}
      </view>
    ) : (
      <blur-view
        blur-material={blurMaterial}
        blur-radius="24px"
        blur-effect={design === 'glass' ? 'glass' : isDark ? 'dark' : 'light'}
        glass-style="regular"
        glass-tint-color={tint}
        ios-user-interface-style={scheme}
        enable-auto-blur={true}
        style={capsuleStyle}
      >
        {dockItems}
      </blur-view>
    )

  return (
    <view
      className={className}
      style={{
        width: '100%',
        paddingLeft: '16px',
        paddingRight: '16px',
        paddingTop: '8px',
        paddingBottom: `${safeBottom + 10}px`,
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      <GlassContainer
        spacing={10}
        glassOptions={glassOptions}
        style={{
          width: '100%',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        {dockCapsule}
        {accessory ? (
          <view
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {accessory}
          </view>
        ) : null}
      </GlassContainer>
    </view>
  )
}
