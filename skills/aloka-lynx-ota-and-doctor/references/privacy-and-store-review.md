# Privacy Compliance, App Store `ITMS-90683` & OTA Store v3 Reference

## 1. Apple App Store `ITMS-90683` Root Cause & Zero-Rejection Checklist

### Why `ITMS-90683` Happens
Apple's App Store Connect binary scanner inspects Mach-O symbol tables across your app and all statically linked frameworks. If `CoreBluetooth`, `CoreNFC`, `AVCaptureDevice`, `PHPhotoLibrary`, `CLLocationManager`, `CMPedometer`, `LAContext`, `CNContactStore`, `EKEventStore`, or `ATTrackingManager` symbols exist in the binary while the corresponding `NS*UsageDescription` string is missing or empty in `Info.plist`, the upload is **automatically rejected** before human review.

### How Aloka Lynx Solves It by Architecture
`LynxCapacitorKit` isolates `Core` from every TCC-protected framework:
- `LynxCapacitorKit/Core` links **zero** camera, microphone, photo, location, motion, Face ID, Bluetooth, NFC, contacts, calendar, StoreKit, or ATT symbols.
- Sensitive capabilities live in dedicated opt-in subspecs (`Media`, `Location`, `Biometrics`, `Bluetooth`, `NFC`, `ContactsCalendar`, `Accounts`, `Tracking`).

### Pre-Submission iOS Checklist
1. Audit `ios/Podfile`: remove `LynxCapacitorKit/All` and retain only subspecs actively used by product features.
2. Audit `ios/<Target>/Info.plist`: every required `NS*UsageDescription` key must describe **concrete user-facing purpose** (vague placeholders like `"Need permission"` or `"Test"` trigger human review rejection under Guideline 5.1.1).
3. Audit `PrivacyInfo.xcprivacy`: ensure app target includes `PrivacyInfo.xcprivacy` declaring `NSPrivacyTracking` (`false` unless ATT is used) and accurate `NSPrivacyAccessedAPITypes` (e.g., `NSPrivacyAccessedAPICategoryUserDefaults` reason `CA92.1` when using `UserDefaults`).
4. Strip Debug Inspector: confirm `LynxShellDebugKit` is scoped strictly to `:configurations => ['Debug']`.
5. Run `npx @aloka-lynx/doctor --dir . --strict` and verify `ios-static-linkage`, `ios-usage-descriptions`, and `ios-privacy-manifest` all report `PASS`.

---

## 2. Chinese Domestic App Market Privacy Dynamic Audit (MIIT / 华为 / 小米 / OPPO / vivo)

Domestic app stores run automated Frida/Xposed dynamic hooks on cold launch **before** tapping the privacy consent modal. Any premature SDK call triggers immediate rejection.

### Guarantees of `LynxHost.prepare` (Stage 0 — Pre-Consent)

| Audited System API / Behavior | Stage 0 (`LynxHost.prepare`) Behavior | Stage 1 (`LynxHost.activate(consent)`) Behavior |
| :--- | :--- | :--- |
| `Settings.Secure.ANDROID_ID` / IMEI / MAC / IMSI | **0 calls** (never read by SDK even after activation; optional host `consent.deviceId` only) | Uses host-supplied anonymous `consent.deviceId` if provided; never reads `ANDROID_ID` |
| High-sensitivity AMap SDK (`MapsInitializer` / `AMapLocationClient` / `AMapServices.shared().apiKey`) | **0 calls** (`LynxAmapConfig` held in memory with redacted `toString()`) | Invokes AMap privacy agreement & sets API key **only** when `consent.map == true` |
| Network connections (OTA manifest fetch, HTTP DNS, WebSocket) | **0 sockets / 0 HTTP requests** | Starts `LynxOtaRuntime` sync **only** when `consent.ota == true` |
| Disk I/O (`SharedPreferences`, `CookieJar` file, SQLite, Fresco cache) | **0 disk reads/writes** | Initializes `LynxLocaleStore`, `Cookies.store`, and CAS store upon activation |
| JVM Global `CookieHandler.setDefault(...)` | **Never touched** (`installGlobalCookieHandler = false` default) | Never hijacks host network stack unless explicitly enabled |
| Clipboard read (`ClipboardManager.getPrimaryClip` / `UIPasteboard.general.string`) | **0 calls** | Read only on explicit user interaction (`clipboard.hasText()` uses non-intrusive `hasStrings`) |
| Exported Components (`AndroidManifest.xml`) | `LynxShellActivity` has `android:exported="false"` | Protected against external intent spoofing / arbitrary URL injection |

### Phased Consent Pattern (Recommended for Super-Apps)
If your main privacy dialog covers general app usage (`core + ota + capabilities`) while location/map terms are presented separately when opening a store-locator or ride-hailing map:

```kotlin
// 1. After main privacy dialog agreement:
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = false, capabilities = true))

// 2. Later, after user agrees to map/location privacy prompt:
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true))
```
Both Android and iOS `LynxHost.activate` are thread-safe and support incremental consent upgrades without re-initializing the Lynx engine.

---

## 3. OTA Store v3 Protocol & Release Guardrails

### Transport & Credential Security
- Always use **HTTPS** `apiBaseUrl` / `apiBaseURL` in production (`http://127.0.0.1` loopback is strictly for local UI smoke tests).
- Inject `clientToken` at runtime from secure host config or environment-injected `BuildConfig` — never commit tokens to Git.

### Release Metadata & Capability Gates
When publishing an OTA release manifest:
- **`hostVersionRange`**: Constrains native host app version compatibility.
- **`sdkVersionRange`**: Set to `">=1.2.0 <2.0.0"` for bundles targeting Aloka Lynx `v1.2.0` APIs.
- **`canvasCapabilityVersionRange`**: Set to `">=4.3.0"` whenever the bundle imports `@aloka-lynx/canvas` (`<Canvas>`, 2D, WebGL2, OffscreenCanvas, Three.js). Both Android and iOS `v1.2.0` hosts report `canvasCapabilityVersion = "4.3.0"`.
- **SHA-256 Integrity**: Every bundle entry in the Store v3 manifest must carry its exact SHA-256 digest; `LynxOtaRuntime` verifies digest match before writing into the local CAS object store and rejects corrupted downloads automatically.
- **Frozen Historic Fixture Rule**: Inside the SDK repository itself, never overwrite frozen regression test bundles unless explicitly migrating the OTA Store v3 test fixture suite.
