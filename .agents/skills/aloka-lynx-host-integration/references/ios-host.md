# iOS Host Integration Reference (`LynxShellKit` & `LynxCapacitorKit` `v1.2.0`)

## 1. Modular CocoaPods Subspecs & Build Settings

Add the native spec source and declare **only** the subspecs required by your app:

```ruby
source 'https://github.com/fulisadawang/lynx-navigation-to-ota.git'
source 'https://github.com/lynx-family/Specs.git'
source 'https://cdn.cocoapods.org/'

platform :ios, '14.0'
use_modular_headers!
# CRITICAL: Must use static linkage! Dynamic use_frameworks! causes duplicate Lynx/PrimJS symbols and slow dyld startup.
use_frameworks! :linkage => :static

target 'MyApp' do
  # LynxShellKit subspecs:
  # - 'Core' (default): LynxHost, Lynx 4.3 runtime, all 11 XElement subspecs, Canvas 2D, OTA Store v3 (0 ANGLE, 0 AMap)
  # - 'WebGL': Adds ANGLE Metal (libEGL.xcframework + libGLESv2.xcframework) for WebGL2 / Three.js
  # - 'Map': Adds LynxMapKit (AMap 3D map, location, search, <LynxMapMarker>)
  pod 'LynxShellKit', '1.2.0', :subspecs => ['Core']

  # LynxCapacitorKit subspecs:
  # - 'Core' (default): Zero sensitive permission symbols! Includes AlokaLynxCapacitorPlugin auto-discovery,
  #   SystemUIAdapter, Crypto/WebSocket/HttpStream, Secure/Local/SessionStorage, Network, Haptics, Clipboard,
  #   Share, Linking, Shortcuts, Notifications, SQLite.
  # - Optional permission-isolated subspecs:
  #   'Media', 'Location', 'Biometrics', 'Bluetooth', 'NFC', 'ContactsCalendar', 'Accounts', 'Tracking', 'All'
  pod 'LynxCapacitorKit', '1.2.0', :subspecs => ['Core', 'Media']

  # Debug-only floating inspector with 5th Doctor Tab (excluded from Release builds)
  pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']
end
```

### Mandatory Xcode Build Settings
- `IPHONEOS_DEPLOYMENT_TARGET = 14.0` (or newer)
- `OTHER_LDFLAGS = $(inherited) -ObjC` (required so Objective-C `+load` / XElement AutoRegistry categories register `<svg>`, `<markdown>`, `<input>`, etc.)
- `ENABLE_USER_SCRIPT_SANDBOXING = NO` (when using CocoaPods script phases)

---

## 2. Subspec × `Info.plist` `NS*UsageDescription` Exact Matrix

App Store static binary analysis (`ITMS-90683`) scans every linked framework symbol (`AVCaptureDevice`, `CLLocationManager`, `CBCentralManager`, `LAContext`, `CNContactStore`, `ATTrackingManager`, etc.) even if never called at runtime.

1. **Never** use `LynxCapacitorKit/All` unless your app legitimately uses and explains all 12 permission keys below.
2. For every enabled subspec, declare non-empty descriptions in `ios/<App>/Info.plist`:

| Enabled Subspec | Linked Apple Frameworks | Mandatory `Info.plist` Keys |
| :--- | :--- | :--- |
| `LynxShellKit/Core` | `UIKit`, `Metal`, `Security`, `Network`, `WebKit` | *(None required for core container)* |
| `LynxShellKit/WebGL` | `libEGL`, `libGLESv2` (ANGLE Metal) | *(None)* |
| `LynxShellKit/Map` | `LynxMapKit` (AMap) | `NSLocationWhenInUseUsageDescription` |
| `LynxCapacitorKit/Core` | `CoreHaptics`, `Security`, `UserNotifications`, `sqlite3` | *(None — zero TCC-sensitive frameworks linked)* |
| `LynxCapacitorKit/Media` | `AVFoundation`, `Photos`, `PhotosUI`, `MediaPlayer` | `NSCameraUsageDescription`<br>`NSMicrophoneUsageDescription`<br>`NSPhotoLibraryUsageDescription`<br>`NSPhotoLibraryAddUsageDescription` |
| `LynxCapacitorKit/Location` | `CoreLocation`, `CoreMotion` | `NSLocationWhenInUseUsageDescription`<br>`NSMotionUsageDescription` |
| `LynxCapacitorKit/Biometrics` | `LocalAuthentication`, `Security` | `NSFaceIDUsageDescription` |
| `LynxCapacitorKit/Bluetooth` | `CoreBluetooth` | `NSBluetoothAlwaysUsageDescription` |
| `LynxCapacitorKit/NFC` | `CoreLocation`, weak `CoreNFC`, weak `NetworkExtension` | `NFCReaderUsageDescription` (+ Apple NFC Tag Reading Entitlement) |
| `LynxCapacitorKit/ContactsCalendar` | `Contacts`, `ContactsUI`, `EventKit`, `EventKitUI` | `NSContactsUsageDescription`<br>`NSCalendarsUsageDescription` |
| `LynxCapacitorKit/Accounts` | `AuthenticationServices`, `StoreKit` | *(Sign in with Apple / In-App Purchase Xcode Capabilities as needed)* |
| `LynxCapacitorKit/Tracking` | `AppTrackingTransparency`, `AdSupport` | `NSUserTrackingUsageDescription` |

### `PrivacyInfo.xcprivacy` Requirement
Include `PrivacyInfo.xcprivacy` in your iOS App Target's **Copy Bundle Resources** phase (`LynxShellKit/Core` and `LynxCapacitorKit/Core` already ship their own `LynxShellKitPrivacy.bundle` and `LynxCapacitorKitPrivacy.bundle`, and `@aloka/lynx-doctor` verifies the app-level `PrivacyInfo.xcprivacy` exists).

---

## 3. Swift Package Manager (`Package.swift`) Setup

`Package.swift` (`AlokaLynx`, `.iOS(.v14)`) exports:
- `AlokaLynxOTA` (`OtaIOSSDK` pure-Swift Store v3 source target — works out of the box).
- Binary XCFramework products `AlokaLynxShellKit`, `AlokaLynxCapacitorKit`, and `AlokaLynxMapKit` resolved via `ALOKA_LYNX_XCFRAMEWORK_MANIFEST` (JSON manifest with remote `url` + `checksum` or local `path`) or `ALOKA_LYNX_XCFRAMEWORKS_DIR` (defaults to `dist/native/ios/xcframeworks`; set `ALOKA_LYNX_ENABLE_WEBGL=1` to link `libEGL` + `libGLESv2`).

To build precompiled XCFrameworks and generate `xcframework-manifest.json` on macOS:

```bash
python3 scripts/build_ios_xcframeworks.py --dry-run
python3 scripts/build_ios_xcframeworks.py
```

In your app's `Package.swift` or Xcode Swift Packages dependency list:

```swift
dependencies: [
    .package(url: "https://github.com/fulisadawang/lynx-navigation-to-ota.git", from: "1.2.0")
]
```

---

## 4. Exact `LynxHost` & `LynxHostConfig` Swift / Objective-C Signatures

Module: `LynxShellKit` (`public typealias AlokaLynxHost = LynxHost`, Objective-C `@objc(AlokaLynxHost)`).

### `LynxHostConfig` (`@objc(AlokaLynxHostConfig)`)
- `config.navigationController: UINavigationController?` (weak reference; can also be attached later in `SceneDelegate` via `LynxHost.attach(to: nav)`)
- `config.configureOTA(apiBaseURL: URL, hostApp: String, defaultLynxAppId: String, environment: String = "PROD", clientToken: String)`
- `config.ota(_ configuration: LynxOtaConfiguration?)` (Swift-only `@nonobjc`, supports custom `canvasCapabilityVersion: String? = "4.3.0"`)
- `config.amap(apiKey: String?)` (or `config.amapAPIKey = ...`; `config.autoReadInfoPlistAMapKey = true` by default)
- `config.appHome { ... }`
- `config.hostManagedBackGesture: Bool` (default `false`)
- `config.autoDiscoverPlugins: Bool` (default `true`, discovers `AlokaLynxCapacitorPlugin` via `NSClassFromString`)
- `config.autoAttachDebugTool: Bool` (default `true` in `#if DEBUG`)
- `config.launchURL: URL?`
- `config.registerPlugin(_ plugin: LynxHostPlugin)`

### `LynxPrivacyConsent` (`@objc(AlokaLynxPrivacyConsent)`)
- Presets: `.all` (`core=true, ota=true, map=true, capabilities=true`), `.standard` (`map=false`), `.coreOnly` (`ota=false, map=false, capabilities=false`), `.none`
- Custom init: `LynxPrivacyConsent(core: true, ota: true, map: false, capabilities: true, deviceId: nil)`

### `LynxHost` Lifecycle, Forwarding & Diagnostics

```swift
// Stage 0 & Stage 1
LynxHost.prepare { config in
    config.navigationController = rootNav
    config.amap(apiKey: amapKeyFromInfoPlist)
}
LynxHost.activate(consent: .standard)

// Later incremental consent upgrade when user accepts map privacy:
LynxHost.activate(consent: .all)

// Or single-step install when consent is already granted:
LynxHost.install(consent: .all) { config in
    config.navigationController = rootNav
}

// SceneDelegate navigation binding & page open
LynxHost.attach(to: rootNav)
let result = LynxHost.open(
    url: "main.lynx.bundle",
    from: rootNav,
    options: ["params": ["tab": "overview"]]
)
// OTA page open via options["lynxAppId"]:
LynxHost.open(
    url: "dashboard.lynx.bundle",
    from: rootNav,
    options: ["lynxAppId": "10000001", "params": ["region": "cn"]]
)

// AppDelegate / SceneDelegate forwarding (buffered safely in memory if called before activate!)
LynxHost.handleOpenURL(url)
LynxHost.handleDeviceToken(deviceTokenData)
LynxHost.handlePushRegistrationError(error)
LynxHost.handleRemoteNotification(userInfo)
LynxHost.handleShortcutItem(shortcutItem)

// Redacted runtime diagnostics dictionary (never exposes API keys or tokens)
let diag: [String: Any] = LynxHost.diagnose()
```

### Objective-C Interop (`@objc(AlokaLynxHost)`)

```objc
#import <LynxShellKit/LynxShellKit-Swift.h>

[AlokaLynxHost prepare:^(AlokaLynxHostConfig *config) {
    [config amapWithApiKey:amapKey];
}];
[AlokaLynxHost activateAll];
[AlokaLynxHost attachToNavigationController:navController];
NSDictionary *res = [AlokaLynxHost openURL:@"main.lynx.bundle"
                  fromNavigationController:navController
                                   options:@{}];
```
