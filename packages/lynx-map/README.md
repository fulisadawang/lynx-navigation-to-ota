# `@aloka-lynx/map`

Native **AMap (高德地图)** ReactLynx components and typed location/search clients for **Aloka Lynx SDK (`peerNativeSdk: ">=1.2.0 <2.0.0"`)** — featuring `<LynxMap>`, custom JSX bubble pins via `<LynxMapMarker>` (`refreshMarker()`), marker clustering, polylines, mass points, and AMap POI search & geolocation.

## Installation

```bash
pnpm add @aloka-lynx/map
# or
npm install @aloka-lynx/map
```

## Quick Usage

```tsx
import { useRef } from '@lynx-js/react'
import { LynxMap, LynxMapMarker, type LynxMapRef } from '@aloka-lynx/map'

export function StoreMap() {
  const mapRef = useRef<LynxMapRef>(null)

  return (
    <LynxMap
      ref={mapRef}
      style={{ width: '100%', height: '420px' }}
      center={{ latitude: 39.9087, longitude: 116.3975 }}
      zoom={14}
    >
      <LynxMapMarker
        id="flagship"
        position={{ latitude: 39.9087, longitude: 116.3975 }}
        anchor={{ x: 0.5, y: 1 }}
      >
        <view style={{ padding: '6px 10px', borderRadius: '12px', backgroundColor: '#0f172a' }}>
          <text style={{ color: '#ffffff', fontSize: '12px' }}>Flagship Store</text>
        </view>
      </LynxMapMarker>
    </LynxMap>
  )
}
```

## Subpath Exports

| Import Path | Contents |
| --- | --- |
| `@aloka-lynx/map` | `<LynxMap>`, `<LynxMapMarker>`, types, and helper exports |
| `@aloka-lynx/map/location` | Native AMap geolocation & coordinate helpers |
| `@aloka-lynx/map/search` | Native AMap POI / keyword / reverse-geocode search clients |
| `@aloka-lynx/map/elements` | Ambient JSX intrinsic element declarations (`<lynx-map>`, `<lynx-map-marker>`) |

## Native Host & Privacy Requirements

- **Android**: Add `implementation("com.aloka.lynx:lynx-map-android")` under `com.aloka.lynx:lynx-bom:1.2.0` (auto-discovered via SPI) and pass your AMap key via `LynxHost.prepare(this) { amap(apiKey = ...) }` (never hardcode keys in source or Manifest).
- **iOS**: Enable `pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core', 'Map']`, pass `config.amap(apiKey: key)` in `LynxHost.prepare`, and include `NSLocationWhenInUseUsageDescription` in `Info.plist`.

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
