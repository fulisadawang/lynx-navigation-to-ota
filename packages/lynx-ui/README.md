# `@aloka-lynx/ui`

Pure-SVG **vector data visualization charts** (6 chart types) and adaptive **Liquid Glass** UI surfaces for **Aloka Lynx SDK (`peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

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

### 2. Adaptive Liquid Glass Surfaces

```tsx
import { GlassContainer, GlassCard, GlassPillBar, concentricRadius } from '@aloka-lynx/ui'

export function GlassToolbar() {
  return (
    <GlassContainer style={{ borderRadius: '24px', padding: '8px' }}>
      <GlassCard style={{ borderRadius: `${concentricRadius(24, 8)}px`, padding: '12px' }}>
        <text>Adaptive iOS Liquid Glass & Android Material Blur</text>
      </GlassCard>
    </GlassContainer>
  )
}
```

## Subpath Exports

- `@aloka-lynx/ui` — All charts, Glass components, theme helpers, and `installPrimJsChartCompat`
- `@aloka-lynx/ui/charts` — Pure-SVG chart components & theme helpers
- `@aloka-lynx/ui/glass` — `GlassSurface`, `GlassCard`, `GlassContainer`, `GlassPillBar`, `concentricRadius`
- `@aloka-lynx/ui/primjs-compat` — Standalone ES2022 PrimJS compatibility shims

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
