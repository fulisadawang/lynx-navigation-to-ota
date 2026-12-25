# `@aloka-lynx/capabilities`

Typed TypeScript clients for all **38 `AngularLynx*` native hardware, device, media, storage, sharing, and account modules** in **Aloka Lynx SDK (`peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

## Installation

```bash
pnpm add @aloka-lynx/capabilities
# or
npm install @aloka-lynx/capabilities
```

## Quick Usage

```ts
import {
  biometrics,
  geolocation,
  haptics,
  imagePicker,
  probeRegisteredModules,
  secureStorage,
} from '@aloka-lynx/capabilities'

// Check which native modules are registered in the current host build
const registered = probeRegisteredModules()

// Biometric unlock & hardware-backed Keychain/Keystore storage
const auth = await biometrics.authenticate({ reason: 'Verify your identity' })
if (auth.success) {
  await secureStorage.setItem('session_token', 'opaque-token')
}

// Haptic feedback & media capture
await haptics.impact('medium')
const photo = await imagePicker.pickImage({ source: 'library', quality: 0.85 })
```

## Included Module Categories (38 Native Modules)

| Category | Exports |
| --- | --- |
| **Hardware & Sensors** | `bluetooth`, `nfc`, `wifi`, `geolocation`, `motion`, `pedometer`, `biometrics`, `barcodeScanner`, `audioPlayer`, `audioRecorder` |
| **Device & System** | `networkStatus`, `haptics`, `clipboard`, `notifications`, `pushNotifications` |
| **Media, Files & PIM** | `imagePicker`, `photoLibrary`, `filePicker`, `contacts`, `contactPicker`, `calendar` |
| **Sharing & Deep Links** | `share`, `shareTarget`, `linking`, `shortcuts` |
| **Accounts & Commerce** | `appleSignIn`, `googleSignIn`, `webAuth`, `purchases`, `storeReview`, `tracking` |
| **Storage & Host** | `secureStorage`, `localStorageBridge`, `sessionStorageBridge`, `angularShell` |
| **Web Runtime Bridges** | `cryptoBridge`, `webSocketBridge`, `httpStreamBridge` |

## Native Host & App Store Compliance

- **Android**: Include `com.aloka.lynx:lynx-capacitor-android` under `com.aloka.lynx:lynx-bom:1.2.0` and declare only the permissions you use.
- **iOS**: Select only the `LynxCapacitorKit` subspecs you need (`Core`, `Media`, `Location`, `Biometrics`, `Bluetooth`, `NFC`, `ContactsCalendar`, `Accounts`, `Tracking`) and provide matching `NS*UsageDescription` entries in `Info.plist` (verify with `npx @aloka-lynx/doctor --dir . --strict`).

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Capability Integration Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/CAPACITOR_DEMO_INTEGRATION.md
