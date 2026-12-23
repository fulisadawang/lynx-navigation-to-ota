# Native Capabilities Matrix (`@aloka/lynx-capabilities` & `@aloka/lynx-bridge`)

## 1. All 38 `AngularLynx*` Native Modules Reference

Every client in `@aloka/lynx-capabilities` resolves `NativeModules` lazily and returns structured `CapabilityResult<T>` (`{ error: 'unavailable' | 'timeout' | 'failed', message }` on failure — never unhandled native crashes).

| # | Native Module Name | TS Export (`@aloka/lynx-capabilities`) | Key Methods / Events | iOS Subspec (`LynxCapacitorKit/*`) | Android Permission / Host Notes |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | `AngularLynxCrypto` | `cryptoBridge` | `isAvailable`, `randomBytes(len)` (also MTS sync `getRandomValues`) | `LynxShellKit/Core` | None (`java.security.SecureRandom`) |
| 2 | `AngularLynxWebSocket` | `webSocketBridge` | `connect`, `send`, `close`, `onEvent` (`angularLynxWebSocket`) | `LynxShellKit/Core` | `INTERNET` (shares RFC 6265 `Cookies.store`) |
| 3 | `AngularLynxHttpStream` | `httpStreamBridge` | `start`, `cancel`, `onEvent` (`angularLynxHttpStream`) | `Core` | `INTERNET` (backs `streamFetch` & `LynxEventSource`) |
| 4 | `AngularLynxShell` | `angularShell` | `collectGarbage`, `hideSplashScreen`, `reportFullyDrawn`, `setBackHandlerEnabled`, `setColorScheme`, `markEvent`, `onBack`, `onBackGesture` | `Core` | None |
| 5 | `AngularLynxSecureStorage` | `secureStorage` | `getItem`, `setItem`, `removeItem`, `clear` | `Core` (Keychain) | None (Android Keystore AES-256-GCM) |
| 6 | `AngularLynxLocalStorage` | `localStorageBridge` | `getItem`, `setItem`, `removeItem`, `clear` | `Core` (`UserDefaults`) | None (`SharedPreferences`) |
| 7 | `AngularLynxSessionStorage` | `sessionStorageBridge` | `getItem`, `setItem`, `removeItem`, `clear` | `Core` (in-memory) | None (process-scoped `ConcurrentHashMap`) |
| 8 | `AngularLynxBluetooth` | `bluetooth` | `state`, `requestPermission`, `startScan`, `stopScan`, `connect`, `disconnect`, `discoverServices`, `read`, `write`, `subscribe`, `unsubscribe`, `onEvent` | `Bluetooth` (`NSBluetoothAlwaysUsageDescription`) | `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` (API 31+) |
| 9 | `AngularLynxNfc` | `nfc` | `state`, `start`, `next`, `stop` | `NFC` (`NFCReaderUsageDescription` + NFC Entitlement) | `android.permission.NFC` |
| 10 | `AngularLynxWifi` | `wifi` | `currentNetwork`, `join`, `leave` | `NFC` (`weak NetworkExtension` + WiFi/Hotspot Entitlement) | `ACCESS_FINE_LOCATION` or `NEARBY_WIFI_DEVICES` |
| 11 | `AngularLynxGeolocation` | `geolocation` | `permission`, `requestPermission`, `getCurrentPosition`, `watchPosition`, `clearWatch`, `watchRegion`, `clearRegionWatch`, `onEvent` | `Location` (`NSLocationWhenInUseUsageDescription`) | `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` |
| 12 | `AngularLynxMotion` | `motion` | `availability`, `start`, `stop`, `onEvent` (`angularLynxMotion`) | `Location` (`CoreMotion`) | Standard `SensorManager` |
| 13 | `AngularLynxPedometer` | `pedometer` | `availability`, `permission`, `requestPermission`, `steps`, `start`, `stop`, `stepsBetween`, `onEvent` | `Location` (`NSMotionUsageDescription`) | `ACTIVITY_RECOGNITION` (API 29+) |
| 14 | `AngularLynxBiometrics` | `biometrics` | `availability`, `authenticate` | `Biometrics` (`NSFaceIDUsageDescription`) | `androidx.biometric:biometric` (no GMS required) |
| 15 | `AngularLynxBarcodeScanner` | `barcodeScanner` | `scan({ formats?, prompt? })` | `Media` (`NSCameraUsageDescription`) | `CAMERA` (offline MLKit / CameraX) |
| 16 | `AngularLynxAudioPlayer` | `audioPlayer` | `load`, `play`, `pause`, `stop`, `seek`, `setRate`, `setVolume`, `setMetadata`, `state`, `onEvent` | `Media` (`AVPlayer` + `MPNowPlayingInfoCenter`) | `INTERNET` + `MediaSession` |
| 17 | `AngularLynxAudioRecorder` | `audioRecorder` | `permission`, `requestPermission`, `start`, `pause`, `resume`, `stop`, `onEvent` | `Media` (`NSMicrophoneUsageDescription`) | `RECORD_AUDIO` (AAC `.m4a` + metering) |
| 18 | `AngularLynxNetwork` | `networkStatus` | `status`, `onEvent` (`angularLynxNetwork`) | `Core` (`NWPathMonitor`) | `ACCESS_NETWORK_STATE` |
| 19 | `AngularLynxHaptics` | `haptics` | `impact`, `notification`, `selection` | `Core` (`UIImpactFeedbackGenerator`) | `VIBRATE` |
| 20 | `AngularLynxClipboard` | `clipboard` | `getText`, `setText`, `hasText` (0-banner check on iOS 16+) | `Core` | None |
| 21 | `AngularLynxNotifications` | `notifications` | `permission`, `requestPermission`, `schedule`, `cancel`, `cancelAll`, `pending`, `onTap` | `Core` (`UNUserNotificationCenter`) | `POST_NOTIFICATIONS` (API 33+) |
| 22 | `AngularLynxPush` | `pushNotifications` | `permission`, `register`, `unregister`, `takeNotifications`, `onEvent` | `Core` (forward `LynxHost.handleDeviceToken` in `AppDelegate`) | Pluggable host Push Provider SPI (no forced FCM) |
| 23 | `AngularLynxImagePicker` | `imagePicker` | `pick`, `takePhoto`, `recover` (auto EXIF orientation fix) | `Media` (`NSCamera/NSPhotoLibraryUsageDescription`) | `CAMERA` for `takePhoto`; Photo Picker for `pick` |
| 24 | `AngularLynxPhotoLibrary` | `photoLibrary` | `permission`, `save` | `Media` (`NSPhotoLibraryAddUsageDescription`) | Scoped `MediaStore` write (0 permission on API 29+) |
| 25 | `AngularLynxFilePicker` | `filePicker` | `pick`, `save`, `recover` | `Core` (`UIDocumentPickerViewController`) | System SAF (`ACTION_OPEN_DOCUMENT` / `CREATE_DOCUMENT`) |
| 26 | `AngularLynxContacts` | `contacts` | `permission`, `requestPermission`, `getAll`, `save` | `ContactsCalendar` (`NSContactsUsageDescription`) | `READ_CONTACTS` / `WRITE_CONTACTS` |
| 27 | `AngularLynxContactPicker` | `contactPicker` | `pick({ property })` (**Zero-permission system UI**) | `ContactsCalendar` (`CNContactPickerViewController`) | Zero-permission `ACTION_PICK` |
| 28 | `AngularLynxCalendar` | `calendar` | `permission`, `requestPermission`, `addEvent`, `events`, `saveEvent`, `deleteEvent` | `ContactsCalendar` (`NSCalendarsUsageDescription`) | `READ_CALENDAR` / `WRITE_CALENDAR` |
| 29 | `AngularLynxShare` | `share` | `share({ title?, text?, url?, files? })` | `Core` (`UIActivityViewController`) | Host `FileProvider` multi-file share |
| 30 | `AngularLynxShareTarget` | `shareTarget` | `take`, `onEvent` (`angularLynxShare`) | `Core` (App Group Share Extension queue) | `ACTION_SEND` / `ACTION_SEND_MULTIPLE` Intent Filter |
| 31 | `AngularLynxLinking` | `linking` | `openURL`, `openInApp`, `canOpenURL`, `openAppSettings`, `openMailApp`, `takeURLs`, `onURL` | `Core` (forward `LynxHost.handleOpenURL`) | Custom Tabs + App Links |
| 32 | `AngularLynxShortcuts` | `shortcuts` | `setDynamic`, `take`, `onShortcut` | `Core` (forward `LynxHost.handleShortcutItem`) | `ShortcutManagerCompat` |
| 33 | `AngularLynxWebAuth` | `webAuth` | `start({ url, callbackURLScheme, ephemeralSession? })` | `Accounts` (`ASWebAuthenticationSession`) | Custom Tabs + callback `scheme` Intent Filter |
| 34 | `AngularLynxAppleSignIn` | `appleSignIn` | `signIn`, `credentialState` | `Accounts` (Sign in with Apple Entitlement) | Returns `{ error: 'unsupported' }` (use `webAuth` on Android) |
| 35 | `AngularLynxGoogleSignIn` | `googleSignIn` | `available`, `signIn`, `signOut` | `Accounts` (pluggable host SPI) | Pluggable host SPI (no forced GMS) |
| 36 | `AngularLynxPurchases` | `purchases` | `products`, `purchase`, `entitlements`, `restore`, `finish`, `onEvent` | `Accounts` (StoreKit 2 on iOS 15+) | Pluggable host Billing SPI |
| 37 | `AngularLynxStoreReview` | `storeReview` | `request()` | `Accounts` (`SKStoreReviewController`) | Safe `market://` intent fallback |
| 38 | `AngularLynxTracking` | `tracking` | `status`, `requestPermission`, `advertisingId` | `Tracking` (`NSUserTrackingUsageDescription`) | Safe tracking status without GMS lock-in |

---

## 2. Frozen 40-Domain / 146-Method `LynxCapacitorModule` Catalog

> **Contract Guardrail**: The 40 domains and 146 methods in `LYNX_CAPACITOR_CATALOG` (`@aloka/lynx-bridge`) are frozen across Android (`lynx-capacitor-android`) and iOS (`LynxCapacitorKit`). Never rename, reorder, or remove any domain or method.

| Domain | Methods |
| :--- | :--- |
| `Device` (5) | `getInfo`, `getId`, `getBatteryInfo`, `getLanguageCode`, `getLanguageTag` |
| `Biometrics` (3) | `isAvailable`, `getBiometryType`, `authenticate` |
| `App` (3) | `getInfo`, `getState`, `getLaunchUrl` |
| `AppLauncher` (2) | `canOpenUrl`, `openUrl` |
| `Contacts` (5) | `checkPermissions`, `requestPermissions`, `save`, `find`, `remove` |
| `Preferences` (4) | `set`, `get`, `keys`, `remove` |
| `Dialog` (3) | `alert`, `confirm`, `prompt` |
| `ActionSheet` (1) | `showActions` |
| `Toast` (3) | `show`, `getCapabilities`, `cancel` |
| `Haptics` (10) | `impact`, `notification`, `selection`, `vibrate`, `vibrateLong`, `vibrateWaveform`, `vibratePredefined`, `vibrateComposition`, `getCapabilities`, `cancel` |
| `Share` (2) | `canShare`, `share` |
| `Clipboard` (2) | `write`, `read` |
| `Filesystem` (6) | `writeFile`, `readFile`, `readdir`, `stat`, `mkdir`, `getUri` |
| `Camera` (8) | `checkPermissions`, `requestPermissions`, `getPhoto`, `pickImages`, `chooseFromGallery`, `takePhoto`, `recordVideo`, `playVideo` |
| `Audio` (7) | `checkPermissions`, `requestPermissions`, `record`, `stopRecording`, `play`, `stopPlayback`, `getState` |
| `FileTransfer` (3) | `downloadFile`, `getStatus`, `cancel` |
| `FileViewer` (1) | `openDocumentFromLocalPath` |
| `Network` (1) | `getStatus` |
| `CapacitorHttp` (3) | `request`, `get`, `post` |
| `CapacitorCookies` (3) | `setCookie`, `getCookies`, `clearAllCookies` |
| `Browser` (2) | `open`, `close` |
| `InAppBrowser` (2) | `openInWebView`, `close` |
| `Geolocation` (3) | `checkPermissions`, `requestPermissions`, `getCurrentPosition` |
| `Motion` (5) | `addListener`, `removeListener`, `removeAllListeners`, `start`, `stop` |
| `StatusBar` (4) | `getInfo`, `setStyle`, `hide`, `show` |
| `SystemBars` (1) | `setStyle` |
| `ScreenOrientation` (3) | `orientation`, `lock`, `unlock` |
| `ScreenReader` (2) | `isEnabled`, `speak` |
| `TextZoom` (3) | `getPreferred`, `get`, `set` |
| `Keyboard` (3) | `getResizeMode`, `setStyle`, `hide` |
| `SplashScreen` (2) | `hide`, `show` |
| `PrivacyScreen` (3) | `isEnabled`, `enable`, `disable` |
| `Calendar` (8) | `createCalendar`, `createEvent`, `findEvents`, `deleteEvent`, `deleteCalendar`, `checkPermissions`, `requestPermissions`, `listCalendars` |
| `LocalNotifications` (8) | `checkPermissions`, `requestPermissions`, `schedule`, `getPending`, `cancel`, `getDeliveredNotifications`, `createChannel`, `listChannels` |
| `PushNotifications` (3) | `checkPermissions`, `requestPermissions`, `register` |
| `CapacitorBarcodeScanner` (1) | `scanBarcode` |
| `BackgroundRunner` (3) | `checkPermissions`, `requestPermissions`, `dispatchEvent` |
| `KeepAwake` (4) | `isSupported`, `isKeptAwake`, `keepAwake`, `allowSleep` |
| `SafeArea` (3) | `setSystemBarsStyle`, `hideSystemBars`, `showSystemBars` |
| `CapacitorSQLite` (8) | `echo`, `createConnection`, `open`, `execute`, `run`, `query`, `close`, `isAvailable` |

---

## 3. `LynxShellModule` Navigation & Transition Quick Reference (`@aloka/lynx-bridge`)

- **Stack Navigation**: `navigate({ path, options })`, `open({ scheme, options })`, `back()`, `close()`, `popTo(routeKey)`, `closeAll()`, `redirect(req)`, `reLaunch(req)`, `getNavigationState(cb)`.
- **Page Return Values**: `closeWithResult({ confirmed: true })` in child page → `consumeNavigationResult((payload) => ...)` in parent page on resume.
- **Skyline Presets (`navigateWithPreset`)**: `'fade' | 'slide' | 'up' | 'upwards' | 'zoom' | 'modal' | 'bottomSheet' | 'heroSheet' | 'cupertinoModal' | 'cupertinoModalInside' | 'modalNavigation' | 'shared' | 'container' | 'none'`.
- **Pre-warming & Observability**: `prepareRoute(req, cb)`, `cancelPreparedRoute(token)`, `onRouteDone(cb)`, `reportBusinessEvent(name, props)`.
