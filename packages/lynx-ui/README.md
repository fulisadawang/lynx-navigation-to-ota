# `@aloka-lynx/ui`

Pure-SVG **vector data visualization charts** (6 chart types), adaptive **Liquid Glass** UI surfaces (`GlassCard`, `GlassContainer`, `GlassPillBar`, `GlassNavBar`, `GlassDock`), **`LunaThemeProvider`** (`.luna-light` / `.luna-dark` / `.lunaris-light` / `.lunaris-dark`), and **`StickToEnd`** streaming scroll container for **Aloka Lynx SDK (`v1.2.2`, `peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

Automatically installs `installPrimJsChartCompat()` (`Object.hasOwn`, `Array/String.prototype.at`, `String.prototype.replaceAll`) so chart calculations run safely on PrimJS 4.3 across iOS and Android.

## Installation

```bash
pnpm add @aloka-lynx/ui
# or
npm install @aloka-lynx/ui
```

## Quick Usage

### 1. Pure-SVG Vector Charts

```tsx
import { AreaChart, BarChart, LineChart, createChartTheme } from '@aloka-lynx/ui'

const theme = createChartTheme('dark')
const data = [
  { x: 'Mon', y: 120 },
  { x: 'Tue', y: 185 },
  { x: 'Wed', y: 162 },
  { x: 'Thu', y: 240 },
]

export function RevenueCard() {
  return <AreaChart data={data} width={320} height={180} theme={theme} />
}
```

Supported charts: `AreaChart`, `LineChart`, `BarChart`, `CandlestickChart`, `ScatterChart`, `PieChart`.

### 2. Adaptive Liquid Glass Surfaces (`GlassNavBar`, `GlassDock`, `GlassCard`)

```tsx
import {
  GlassContainer,
  GlassCard,
  GlassNavBar,
  GlassDock,
  concentricRadius,
} from '@aloka-lynx/ui'

export function GlassChrome({ activeTab, onSelect }: { activeTab: string; onSelect: (id: string) => void }) {
  return (
    <view style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}>
      <GlassNavBar title="Aloka Studio" subtitle="Liquid Glass" topInset={44} />
      <GlassContainer style={{ borderRadius: '24px', padding: '8px' }}>
        <GlassCard style={{ borderRadius: `${concentricRadius(24, 8)}px`, padding: '12px' }}>
          <text>Adaptive iOS Liquid Glass & Android Material Blur</text>
        </GlassCard>
      </GlassContainer>
      <GlassDock
        items={[
          { id: 'home', label: 'Home' },
          { id: 'chat', label: 'AI Chat' },
          { id: 'me', label: 'Profile' },
        ]}
        activeId={activeTab}
        onSelect={onSelect}
        bottomInset={20}
      />
    </view>
  )
}
```

### 3. Luna / Lunaris Theme Provider & AI Streaming `StickToEnd`

```tsx
import { LunaThemeProvider, useLunaTheme, StickToEnd } from '@aloka-lynx/ui'

export function ChatScreen({ streamText }: { streamText: string }) {
  return (
    <LunaThemeProvider palette="luna" defaultPreference="system">
      <StickToEnd
        contentKey={streamText.length}
        renderJumpToBottom={(scrollToEnd) => (
          <view bindtap={scrollToEnd}>
            <text>Jump to bottom</text>
          </view>
        )}
      >
        <text>{streamText}</text>
      </StickToEnd>
    </LunaThemeProvider>
  )
}
```

## Subpath Exports

- `@aloka-lynx/ui` — All charts, Glass components, Luna theme provider, `StickToEnd` layout, and `installPrimJsChartCompat`
- `@aloka-lynx/ui/charts` — Pure-SVG chart components & theme helpers
- `@aloka-lynx/ui/glass` — `GlassSurface`, `GlassCard`, `GlassContainer`, `GlassPillBar`, `GlassNavBar`, `GlassDock`, `concentricRadius`
- `@aloka-lynx/ui/theme` — `LunaThemeProvider`, `LunaThemeContext`, `useLunaTheme`
- `@aloka-lynx/ui/layout` — `StickToEnd`, `StickToEndHandle`, `isNearScrollEnd`
- `@aloka-lynx/ui/primjs-compat` — Standalone ES2022 PrimJS compatibility shims

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
