# `@aloka-lynx/testing`

Zero-flake unit and component testing toolkit for **Aloka Lynx SDK (`com.aloka.lynx` `v1.2.0`, `peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

Provides:

- **Non-destructive test host** (`installAlokaTestHost`, `resetAlokaTestHost`, `getAlokaTestHost`) that works in plain Node (`node --test`) as well as inside `@lynx-js/testing-environment` + Vitest without clobbering existing PAPI methods.
- **Stateful `LynxShellModule` fake** matching the real native wire protocol (`code: 0` success code, unwrapped `getAppInfo`, route stack, launch modes, navigation results, prepared routes, KV storage, locale, theme/layout events, OTA, messaging, and business events).
- **Stateful `LynxCapacitorModule` fake** covering all **40 domains / 146 methods** with out-of-the-box stateful defaults (`Preferences`, `Clipboard`, `Device`, `App`, `Network`, `Biometrics`, `Geolocation`, `ScreenReader`, `Haptics`, `SplashScreen`, `StatusBar`, `Keyboard`, `Dialog`, `Toast`, `Filesystem`, `Browser`, and more) plus per-method overrides.
- **All 38 `AngularLynx*` native module fakes** organized into 7 ergonomic controllers (`accounts`, `connectivity`, `device`, `media`, `people`, `sensors`, `sharing`) plus `storage` and `web` (`Crypto`, `WebSocket`, `HttpStream`).
- **Vitest 3 preset** (`@aloka-lynx/testing/vitest`) exporting `createAlokaVitestConfig()` and `setupAlokaVitest()`.

---

## Installation

```bash
pnpm add -D @aloka-lynx/testing
# Optional peer dependencies for ReactLynx component testing with Vitest 3:
pnpm add -D @lynx-js/react vitest@^3.2.7 jsdom
```

All peer dependencies (`@lynx-js/react`, `@lynx-js/types`, `vitest`, `jsdom`) are marked optional so pure-Node unit tests work with zero extra dependencies.

---

## Quick Start

### 1. Pure Node Unit Tests (`node --test`)

```ts
import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { installAlokaTestHost, resetAlokaTestHost } from '@aloka-lynx/testing'
import { navigate, getNavigationState, setLocale } from '@aloka-lynx/bridge'
import { networkStatus, biometrics } from '@aloka-lynx/capabilities'

afterEach(() => resetAlokaTestHost())

describe('Checkout flow', () => {
  it('navigates and responds to offline / biometric state', async () => {
    const host = installAlokaTestHost({ platform: 'ios', locale: 'zh-CN' })

    // Stateful navigation stack
    await new Promise((resolve) =>
      navigate({ path: 'checkout.lynx.bundle', options: { routeKey: 'checkout' } }, resolve),
    )
    assert.equal(host.shell.getStack().length, 2)

    // Locale updates globalProps and fires lynxShellLocaleChanged
    await setLocale('en-US')
    assert.equal(host.globalProps.locale, 'en-US')

    // Simulate network & biometrics via ergonomic device controllers
    host.devices.device.goOffline()
    assert.equal((await networkStatus.status()).connected, false)

    host.devices.sensors.setBiometricAuthorized(false)
    assert.equal((await biometrics.authenticate()).authenticated, false)
  })
})
```

### 2. Vitest 3 + ReactLynx Testing Library (`@aloka-lynx/testing/vitest`)

Create `vitest.config.ts`:

```ts
import { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'

export default createAlokaVitestConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
  },
})
```

Register the host lifecycle in `test/setup.ts` (or inside individual test files):

```ts
import { setupAlokaVitest } from '@aloka-lynx/testing/vitest'

setupAlokaVitest({
  platform: 'ios',
  locale: 'zh-CN',
  theme: 'Light',
})
```

Inside a component test, inspect or mutate the active host with `getAlokaTestHost()`:

```tsx
import { render, fireEvent } from '@lynx-js/react/testing-library'
import { getAlokaTestHost } from '@aloka-lynx/testing'
import { capacitor } from '@aloka-lynx/bridge'

it('announces checkout confirmation to ScreenReader', async () => {
  const host = getAlokaTestHost()

  await capacitor.ScreenReader.speak({ value: 'Payment succeeded' })
  expect(host.capacitor.spokenMessages).toEqual(['Payment succeeded'])

  // Override any Capacitor domain/method for a single test
  host.capacitor.mockMethod('Device', 'getBatteryInfo', () => ({
    batteryLevel: 0.12,
    isCharging: false,
  }))
})
```

---

## API Reference

### Entrypoints

| Import Path | Exports |
| --- | --- |
| `@aloka-lynx/testing` | `installAlokaTestHost`, `resetAlokaTestHost`, `getAlokaTestHost`, `createFakeLynxShell`, `createFakeLynxCapacitor`, `createFakeCapabilities`, `TEST_CAPACITOR_CATALOG`, `TEST_ANGULAR_LYNX_MODULE_NAMES` |
| `@aloka-lynx/testing/vitest` | `createAlokaVitestConfig`, `createAlokaVitestConfigAsync`, `setupAlokaVitest` |

### `host.shell` Helpers

- `getStack()`, `getRouteHistory()`, `getPreparedRoutes()`
- `getStorageSnapshot()`, `getBusinessEvents()`, `getNativeEvents()`, `getBroadcastEvents()`, `getPageMessages()`
- `getOtaHealthyCount()`, `getDeletedOtaBundles()`
- `emitRouteDone(event)` — emits both `onRouteDone` and `onTransitionSettled`
- `setTheme('Light' | 'Dark' | 'Auto')` — updates `__globalProps.theme` and emits `lynxShellThemeChanged`
- `setLayout(partial)` — updates `__globalProps` / `__lynxShellLayout` and emits `lynxShellLayoutChanged`

### `host.capacitor` Helpers

- `mockMethod(domain, method, handler)` — overrides any of the 40 domains / 146 methods (returns a restore function)
- `getCalls(domain?, method?)` — inspects recorded Capacitor invocations
- `spokenMessages` — captures every `ScreenReader.speak` utterance
- `isSplashVisible()`, `getStatusBarState()`, `getKeyboardState()`, `getToastHistory()`, `getOpenedUrls()`, `getHapticsHistory()`
- `setNetworkStatus(...)`, `setGeolocation(...)`, `setBiometricsState(...)`, `setScreenReaderEnabled(...)`, `setDialogResponses(...)`, `setLaunchUrl(...)`, `emitEvent(payload)`

### `host.devices` Controllers (All 38 `AngularLynx*` Modules)

- `devices.accounts` — `WebAuth`, `AppleSignIn`, `GoogleSignIn`, `Purchases`, `StoreReview`, `Tracking`
- `devices.connectivity` — `Bluetooth`, `Nfc`, `Wifi`
- `devices.device` — `AngularLynxShell`, `Network` (`goOffline()` / `goOnline()`), `Haptics`, `Clipboard`, `Notifications`, `Push`
- `devices.media` — `AudioPlayer`, `AudioRecorder`, `BarcodeScanner`, `ImagePicker`, `PhotoLibrary`, `FilePicker`
- `devices.people` — `Contacts`, `ContactPicker`, `Calendar`
- `devices.sensors` — `Geolocation` (`setLocation()` / `pushLocation()`), `Motion`, `Pedometer`, `Biometrics` (`setBiometricAuthorized()`)
- `devices.sharing` — `Share`, `ShareTarget` (`pushSharedItem()`), `Linking` (`pushIncomingLink()`), `Shortcuts`
- `devices.storage` — `SecureStorage`, `LocalStorage`, `SessionStorage` maps
- `devices.web` — `Crypto` (backed by `globalThis.crypto` / `node:crypto`), `WebSocket` & `HttpStream` event pushers
- `devices.getCalls(moduleName?)`, `devices.mockModuleMethod(moduleName, methodName, handler)`

---

## License

Apache-2.0 — see [lynx-navigation-to-ota](https://github.com/fulisadawang/lynx-navigation-to-ota).
