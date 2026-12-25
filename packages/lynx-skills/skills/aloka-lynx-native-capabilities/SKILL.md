---
name: aloka-lynx-native-capabilities
description: >-
  Guides invoking native hardware, storage, account, media, navigation, and AMap
  capabilities in Aloka Lynx v1.2.0 via @aloka-lynx/capabilities, @aloka-lynx/bridge,
  and @aloka-lynx/map. Use when calling any of the 38 AngularLynx* native modules,
  LynxShellModule navigation/Skyline transitions/OTA/locale/safe-area APIs, the
  40-domain / 146-method LynxCapacitorModule, or AMap <LynxMap> and <LynxMapMarker>
  custom JSX bubble pins with refreshMarker().
---

# Aloka Lynx Native Capabilities, Bridge & Map (`v1.2.0`)

Aloka Lynx exposes native capabilities across three zero-glue TypeScript packages (`^1.2.0`, `peerNativeSdk: ">=1.2.0 <2.0.0"`):
1. **`@aloka-lynx/capabilities`** — Typed clients for all **38 `AngularLynx*` NativeModules** (Hardware, Storage, Accounts, Media, Device, Sharing & Links, Web Standards).
2. **`@aloka-lynx/bridge`** — **`LynxShellModule`** (multi-page stack, Skyline transitions, OTA health, Locale, SafeArea, observability) + **`LynxCapacitorModule`** (frozen **40 domains / 146 methods**).
3. **`@aloka-lynx/map`** — AMap **`<LynxMap>`**, declarative JSX **`<LynxMapMarker>`** (`refreshMarker()`), location, and POI/route search.

---

## 1. `@aloka-lynx/capabilities` (38 `AngularLynx*` Modules)

Always check runtime availability (`probeRegisteredModules()`) or handle structured `{ error: 'unavailable' | 'timeout' | 'failed', message }` responses gracefully when a host omits an optional iOS Subspec:

| Category (Count) | Exported TS Clients → Native Module (`AngularLynx*`) |
| :--- | :--- |
| **Web Standards & Host (4)** | `cryptoBridge` (`AngularLynxCrypto`), `webSocketBridge` (`AngularLynxWebSocket`), `httpStreamBridge` (`AngularLynxHttpStream`), `angularShell` (`AngularLynxShell`) |
| **Storage (3)** | `secureStorage` (`AngularLynxSecureStorage`, Keystore AES-GCM / Keychain), `localStorageBridge` (`AngularLynxLocalStorage`), `sessionStorageBridge` (`AngularLynxSessionStorage`) |
| **Hardware (10)** | `bluetooth` (`AngularLynxBluetooth`), `nfc` (`AngularLynxNfc`), `wifi` (`AngularLynxWifi`), `geolocation` (`AngularLynxGeolocation`), `motion` (`AngularLynxMotion`), `pedometer` (`AngularLynxPedometer`), `biometrics` (`AngularLynxBiometrics`), `barcodeScanner` (`AngularLynxBarcodeScanner`), `audioPlayer` (`AngularLynxAudioPlayer`), `audioRecorder` (`AngularLynxAudioRecorder`) |
| **Device (5)** | `networkStatus` (`AngularLynxNetwork`), `haptics` (`AngularLynxHaptics`), `clipboard` (`AngularLynxClipboard`), `notifications` (`AngularLynxNotifications`), `pushNotifications` (`AngularLynxPush`) |
| **Media (6)** | `imagePicker` (`AngularLynxImagePicker`), `photoLibrary` (`AngularLynxPhotoLibrary`), `filePicker` (`AngularLynxFilePicker`), `contacts` (`AngularLynxContacts`), `contactPicker` (`AngularLynxContactPicker`, **0-permission**), `calendar` (`AngularLynxCalendar`) |
| **Sharing & Links (4)** | `share` (`AngularLynxShare`), `shareTarget` (`AngularLynxShareTarget`), `linking` (`AngularLynxLinking`), `shortcuts` (`AngularLynxShortcuts`) |
| **Accounts (6)** | `webAuth` (`AngularLynxWebAuth`), `appleSignIn` (`AngularLynxAppleSignIn`), `googleSignIn` (`AngularLynxGoogleSignIn`), `purchases` (`AngularLynxPurchases`, StoreKit 2 / SPI), `storeReview` (`AngularLynxStoreReview`), `tracking` (`AngularLynxTracking`, ATT) |

```ts
import { biometrics, contactPicker, haptics, probeRegisteredModules, secureStorage } from '@aloka-lynx/capabilities'

// 1. Hardware-backed encrypted credential storage
await secureStorage.setItem('access_token', token)
const { value } = await secureStorage.getItem('access_token')

// 2. Biometric verification + haptic feedback
const bio = await biometrics.availability()
if (!('error' in bio) && bio.available) {
  const auth = await biometrics.authenticate({ reason: 'Confirm payment' })
  if (!('error' in auth) && auth.authenticated) await haptics.notification('success')
}

// 3. Zero-permission single contact picker (no NSContactsUsageDescription / READ_CONTACTS needed!)
const picked = await contactPicker.pick({ property: 'phone' })
```

---

## 2. `@aloka-lynx/bridge`: `LynxShellModule` & 40-Domain Capacitor

### A. `LynxShellModule` (Navigation, Skyline Transitions, OTA, Locale, Layout)

```ts
import {
  assertNativeSdkCompatibility,
  back,
  closeWithResult,
  consumeNavigationResult,
  getLocale,
  getSafeAreaInsetsFromGlobalProps,
  markOtaHealthy,
  navigate,
  navigateOpenContainer,
  navigateSharedElement,
  navigateWithPreset,
  onLayoutChanged,
  onLocaleChanged,
  reportBusinessEvent,
  setLocale,
} from '@aloka-lynx/bridge'

// Verify host SDK satisfies >=1.2.0 <2.0.0
await assertNativeSdkCompatibility()

// Declarative Skyline transitions (bottomSheet / heroSheet / shared / container)
navigateWithPreset({
  preset: 'bottomSheet',
  bundle: 'filter-sheet.lynx.bundle',
  params: { category: 'hotel' },
})

navigateSharedElement({
  bundle: 'detail.lynx.bundle',
  key: 'hero-cover-1',
  rectTweenType: 'materialRectArc',
})

navigateOpenContainer({
  bundle: 'card-expanded.lynx.bundle',
  source: '#trip-card-1',
})
```

### B. `LynxCapacitorModule` (Frozen 40 Domains / 146 Methods)

Invoke any of the 40 Capacitor domains through the typed `capacitor` proxy or `callCapacitor(domain, method, options)`:

```ts
import { capacitor, getCapacitorCapabilityStatus } from '@aloka-lynx/bridge'

const db = await capacitor.CapacitorSQLite.open({ database: 'offline_cache' })
const rows = await capacitor.CapacitorSQLite.query({
  database: 'offline_cache',
  statement: 'SELECT id, title FROM trips WHERE synced = ?',
  values: [1],
})
await capacitor.KeepAwake.keepAwake()
```

For the complete 38-module × iOS Subspec × Android permission table and all 40 Capacitor domains / 146 methods, read [references/capabilities-matrix.md](./references/capabilities-matrix.md).

---

## 3. `@aloka-lynx/map`: AMap `<LynxMap>` & `<LynxMapMarker>`

> **Host Prerequisite**: Android requires `com.aloka.lynx:lynx-map-android`; iOS requires `LynxShellKit/Map` + `NSLocationWhenInUseUsageDescription`; both require `LynxHost.activate` with `map = true` and a configured AMap API key.

### Custom JSX Bubble Pins & Anti-Artifact Symmetric Ring Anchor

`<LynxMapMarker>` snapshots its ReactLynx JSX children offscreen into a high-DPI bitmap on both iOS and Android (`MarkerStagingLayout` → `Bitmap.createBitmap` + `view.draw(Canvas)`).

- **CRITICAL Android Offscreen Canvas Rule**: Never draw a bottom speech-bubble pointer using `transform: rotate(45deg)` combined with single-sided borders (e.g., `borderRightWidth` + `borderBottomWidth`). On Lynx Android's offscreen software `Canvas(Bitmap)`, flattened single-sided rotated borders produce oblique polygon rendering artifacts!
- **Required Fix**: Always keep `flatten={false}` on the pin container and anchor node, and use a **symmetric 4-sided circular ring anchor** (`borderRadius: '7px'`, equal `borderWidth: '3px'` on all 4 sides) with `anchor={[0.5, 1]}`.
- **Dynamic Updates (`refreshMarker()`)**: Whenever reactive text (price/quote/selection) or an async `<image>` inside `<LynxMapMarker>` updates, call `await markerRef.current?.refreshMarker()` to re-snapshot the bitmap in place.

```tsx
import { useEffect, useRef } from '@lynx-js/react'
import {
  getCurrentLocation,
  LynxMap,
  LynxMapMarker,
  searchPOI,
  type LynxMapMarkerHandle,
  type LynxMapRef,
} from '@aloka-lynx/map'

export function HotelQuoteMap({ price, selected }: { price: string; selected: boolean }) {
  const mapRef = useRef<LynxMapRef>(null)
  const pinRef = useRef<LynxMapMarkerHandle>(null)

  useEffect(() => {
    // Re-snapshot offscreen marker bitmap whenever dynamic price or selection changes
    void pinRef.current?.refreshMarker()
  }, [price, selected])

  return (
    <LynxMap
      ref={mapRef}
      style={{ width: '100%', height: '420px' }}
      center={{ latitude: 31.2304, longitude: 121.4737 }}
      zoom={14}
      touchBlockTopRatio={0.68}
    >
      <LynxMapMarker
        ref={pinRef}
        id="hotel-sh-01"
        position={{ latitude: 31.2304, longitude: 121.4737 }}
        anchor={[0.5, 1]}
        zIndex={selected ? 20 : 10}
        selected={selected}
        onClickMarker={(detail) => console.log('Tapped marker:', detail.markerId)}
      >
        <view flatten={false} style={{ alignItems: 'center', flexDirection: 'column' }}>
          <view
            flatten={false}
            style={{
              padding: '6px 12px',
              borderRadius: '14px',
              backgroundColor: selected ? '#0F172A' : '#FFFFFF',
              borderWidth: '1.5px',
              borderColor: '#0284C7',
            }}
          >
            <text style={{ color: selected ? '#FFFFFF' : '#0F172A', fontWeight: '700' }}>
              ¥{price}
            </text>
          </view>
          {/* Symmetric 4-border circular ring anchor — prevents Android offscreen Canvas polygon artifacts */}
          <view
            flatten={false}
            style={{
              width: '14px',
              height: '14px',
              marginTop: '-3px',
              borderRadius: '7px',
              backgroundColor: '#0284C7',
              borderWidth: '3px',
              borderColor: '#FFFFFF',
            }}
          />
        </view>
      </LynxMapMarker>
    </LynxMap>
  )
}
```

### Imperative Map, Location & Search Helpers
- **`LynxMapRef` (`mapRef.current`)**: `moveCamera`, `getCamera`, `getCameraState`, `projectCoordinate`, `fitBounds`, `selectMarker`, `deselectMarker`, `showMarkers`, `getCapabilities`, `getPerformanceSnapshot`.
- **AMap Location**: `getCurrentLocation({ withReGeocode: true })`, `startLocation()`, `stopLocation()`, `getAuthorizationStatus()`, `onLocation()`, `onLocationError()`.
- **AMap Search**: `searchPOI({ keyword, city })`, `geocode({ address })`, `reverseGeocode({ coordinate })`, `searchRoute({ mode: 'driving' | 'walking' | 'riding', origin, destination })`, `searchTransit({ origin, destination, city })`, `cancelSearch()`.
