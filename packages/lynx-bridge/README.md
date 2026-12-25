# `@aloka-lynx/bridge`

Unified TypeScript bridge for **Aloka Lynx SDK (`com.aloka.lynx` `v1.2.0`, `peerNativeSdk: ">=1.2.0 <2.0.0"`)** — typed clients for `LynxShellModule`, `LynxCapacitorModule` (40 domains / 146 methods), safe-area insets, storage, media, locale, OTA health reporting, and runtime SDK compatibility checks.

## Installation

```bash
pnpm add @aloka-lynx/bridge
# or
npm install @aloka-lynx/bridge
```

## Quick Usage

### 1. Native SDK Compatibility & Safe-Area Layout

```tsx
import {
  assertNativeSdkCompatibility,
  getSafeAreaInsetsFromGlobalProps,
  openPage,
  markOtaHealthy,
} from '@aloka-lynx/bridge'

// Check native host SDK version against >=1.2.0 <2.0.0
const report = await assertNativeSdkCompatibility({ throwOnMismatch: false })

// Dual-platform safe-area insets (avoid double top inset on Android with native nav bar)
const insets = getSafeAreaInsetsFromGlobalProps()

// Navigate with native stack & Skyline/shared-element transitions
await openPage({ url: 'hybrid://lynxview_page?bundle=detail.lynx.bundle' })

// Confirm OTA bundle health after first screen + business readiness
await markOtaHealthy()
```

### 2. Invoke the 40-Domain / 146-Method `LynxCapacitorModule`

```ts
import { capacitor, getCapacitorCapabilityStatus } from '@aloka-lynx/bridge'

const status = await getCapacitorCapabilityStatus()
const info = await capacitor.invoke('device', 'getInfo')
```

## Subpath Exports

| Import Path | Contents |
| --- | --- |
| `@aloka-lynx/bridge` | Full re-export of all bridge helpers and types |
| `@aloka-lynx/bridge/shell` | Navigation, transitions, OTA, messaging & page lifecycle |
| `@aloka-lynx/bridge/capacitor` | 40-domain / 146-method `LynxCapacitorModule` client |
| `@aloka-lynx/bridge/layout` | Safe-area & layout snapshot helpers |
| `@aloka-lynx/bridge/storage` | Persistent key-value storage helpers |
| `@aloka-lynx/bridge/media` | Media picker, upload/download & `saveDataURL` |
| `@aloka-lynx/bridge/locale` | App locale read/write helpers |
| `@aloka-lynx/bridge/compatibility` | `assertNativeSdkCompatibility()` version gate |
| `@aloka-lynx/bridge/types` | Complete TypeScript protocol declarations |

## Native Host Requirements

- **Android**: `com.aloka.lynx:lynx-bom:1.2.0` + `com.aloka.lynx:lynx-shell-android` (and `lynx-capacitor-android` for Capacitor domains)
- **iOS**: `pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']` (and `LynxCapacitorKit` for Capacitor domains)

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
