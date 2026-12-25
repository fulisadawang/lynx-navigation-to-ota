---
name: aloka-lynx-ota-and-doctor
description: >-
  Guides running @aloka-lynx/doctor static diagnostics and Agent self-healing
  loops, interpreting in-app Debug Doctor Tab runtime snapshots, managing OTA
  Store v3 releases with canvasCapabilityVersion gating, and preventing App Store
  ITMS-90683 or domestic privacy compliance rejections. Use when diagnosing
  Aloka Lynx build/version/permission issues, configuring OTA Store v3 or
  markOtaHealthy, auditing privacy compliance, or preparing App Store submission.
---

# Aloka Lynx OTA Store v3, Doctor Diagnostics & Store Compliance (`v1.2.0`)

Use this workflow whenever auditing an Aloka Lynx project, running automated self-healing fixes, shipping OTA Store v3 bundles, or preparing Android and iOS builds for App Store / domestic app market review.

---

## 1. `@aloka-lynx/doctor` Agent Self-Healing Loop

`@aloka-lynx/doctor` is a zero-dependency static diagnostics CLI that inspects `web/`, `android/`, and `ios/` in < 1 second.

### Step-by-Step Self-Healing Protocol
1. **Emit Structured JSON**:
   ```bash
   npx @aloka-lynx/doctor --dir . --json --strict
   ```
   *(Add `--check-ai` when also auditing `AGENTS.md`, `.mcp.json`, and `.agents/skills` version alignment.)*
2. **Parse Non-Passing Checks**:
   Inspect `report.checks.filter(c => c.status !== 'PASS')`. Each failing/warning check provides:
   - `id`: Stable check identifier (see table below)
   - `status`: `"FAIL"` | `"WARN"` | `"PASS"`
   - `detail`: Exact offending file(s), missing plist keys, or mismatched versions
   - `fix` & `snippet` (plus `targetFile` / `fixSnippet` when present): Ready-to-apply code/XML/Gradle/Podfile patch
3. **Apply Minimal Fix & Re-Verify**:
   Patch only the reported target file(s), then re-run `npx @aloka-lynx/doctor --dir . --strict` until `ok: true` (`0 FAIL, 0 WARN`, exit code `0`).

### Static Check ID Catalog

| Check ID | Enforced Invariant | Auto-Fix Action |
| :--- | :--- | :--- |
| `version-web` | All `@aloka-lynx/*` in `web/package.json` satisfy `>=1.2.0 <2.0.0` | Upgrade `@aloka-lynx/*` dependencies to `"^1.2.0"` |
| `web-lynx-ui-styling` | When `@lynx-js/lynx-ui` is installed: `tailwindcss` is NOT v4+ (`FAIL`) and `@lynx-js/luna-styles` + `tailwindcss` + `@lynx-js/tailwind-preset` are present (`WARN`) | Pin `"tailwindcss": "^3.4.17"` and install `@lynx-js/luna-styles`, `@lynx-js/tailwind-preset`, `@lynx-js/luna-tailwind` |
| `web-lynx-ui-gesture` | When `@lynx-js/lynx-ui` is installed: `web/lynx.config.{ts,mjs,js}` enables `enableNewGesture: true` (`WARN`) | Add `enableNewGesture: true` inside `pluginReactLynx({ ... })` |
| `web-lynx-ui-types` | When `@lynx-js/lynx-ui` is installed: `@types/react` is present in `web/package.json` (`WARN`) | Add `"@types/react": "^18.3.28"` to `devDependencies` |
| `web-vitest-version` | When both `vitest` and `@lynx-js/react` are installed: `vitest` major version `< 4` (`FAIL`) | Pin `"vitest": "^3.2.7"` for `@lynx-js/react/testing-library` + `@aloka-lynx/testing` |
| `android-keyboard-double-shift` | `web/src/**` does NOT combine `KeyboardAwareRoot` with `keyboardBehavior=resize` (`WARN`) | Remove `?keyboardBehavior=resize` from `KeyboardAwareRoot` pages (keep default `system` or `nothing`) |
| `android-min-sdk` | Android `defaultConfig.minSdk >= 26` | Set `minSdk = 26` in `android/app/build.gradle(.kts)` |
| `version-android` | Uses `platform("com.aloka.lynx:lynx-bom:1.2.0")` & aligned coords | Add `lynx-bom:1.2.0` platform dependency |
| `android-manifest-exported` | `LynxShellActivity` is **never** `android:exported="true"` | Remove override or set `android:exported="false"` |
| `android-privacy-init` | Calls `LynxHost.prepare(...)`, never legacy pre-consent `LynxRouter.install` | Switch `Application.onCreate` to `LynxHost.prepare` + post-consent `activate` |
| `android-no-hardcoded-apikey` | Zero literal AMap/third-party keys in Manifest, Gradle, or Kotlin | Read from `providers.environmentVariable("AMAP_API_KEY")` into `BuildConfig` |
| `version-ios` | `LynxShellKit` / `LynxCapacitorKit` / SwiftPM `AlokaLynx` satisfy `>=1.2.0 <2.0.0` | Lock Podfile / `Package.swift` version to `'~> 1.2.0'` / `from: "1.2.0"` |
| `ios-static-linkage` | Podfile never uses dynamic `use_frameworks!` without `:linkage => :static` | Set `use_frameworks! :linkage => :static` |
| `ios-usage-descriptions` | Every enabled `LynxCapacitorKit/*` & `LynxShellKit/Map` subspec has non-empty `NS*UsageDescription` in `Info.plist` | Insert missing `<key>NS*UsageDescription</key><string>...</string>` or drop unused subspec |
| `ios-privacy-manifest` | Valid `PrivacyInfo.xcprivacy` exists under `ios/` | Add `PrivacyInfo.xcprivacy` to Xcode App Target Resources |

---

## 2. Runtime In-App `Doctor` Tab & `LynxHost.diagnose()`

In Debug builds (`debugImplementation("com.aloka.lynx:lynx-debug-tool-android")` on Android, `pod 'LynxShellDebugKit', '1.2.0', :configurations => ['Debug']` on iOS), tap the floating **Lynx Debug** button → **5th `Doctor` Tab** (backed by `LynxHost.diagnose()`, with zero API key/token leakage):

| Android Check ID / iOS Check ID | Expected Green State | Troubleshooting `WARN` / `FAIL` |
| :--- | :--- | :--- |
| `sdk` / `sdk_version` | `PASS` (`com.aloka.lynx` `v1.2.0`, Lynx `4.3.0`) | Verify BOM / Podfile lockfile matches `1.2.0`. |
| `privacy` / `privacy_stage` | `PASS` (`privacyStage == "ACTIVATED"`) | Host has only called `LynxHost.prepare` (`PREPARED`) or neither (`UNPREPARED`). Call `LynxHost.activate(consent)` after user accepts privacy dialog. Opening a page before activation returns `code = 1403` (`PRIVACY_CONSENT_REQUIRED`). |
| `engine` / `lynx_engine` | `PASS` (`engineReady`, `xelementReady`, NativeModules registered) | On iOS, if XElement views fail to render, ensure `OTHER_LDFLAGS = $(inherited) -ObjC`. |
| `fresco` (Android) | `PASS` (`Bitmap <= 16MB`, `downsample=true`) | Managed automatically by `LynxRuntimeInitializer`. |
| `webgl_angle` (iOS) / `webglReady` (Android) | `PASS` when WebGL2 enabled; `INFO` on iOS `Core`-only | Add `LynxShellKit/WebGL` subspec on iOS if `<Canvas>` `getContext('webgl2')` returns `null`. |
| `ota` / `ota_runtime` | `PASS` (OTA Store v3 active, or Embedded-only fallback) | Ensure `consent.ota == true` and valid HTTPS `ota(...)` / `configureOTA(...)` config. |
| `map` / `amap_sdk` | `PASS` when map plugin linked & `consent.map == true` | Install `lynx-map-android` / `LynxShellKit/Map`, pass `amap(apiKey:)`, and upgrade consent with `map = true`. |
| `plugins` / `capacitor_plugins` | `PASS` (`registeredModulesCount` reflects Core + SPI plugins) | Ensure `autoDiscoverPlugins = true` and `consent.capabilities == true`. |

---

## 3. OTA Store v3 Release, `markOtaHealthy()` & `canvasCapabilityVersion` Gate

Aloka Lynx OTA Store v3 uses Content-Addressed Storage (CAS) with SHA-256 verification, atomic manifest switching, and two-signal health promotion:

1. **Incremental CAS Sync**: Only modified `.lynx.bundle` objects are downloaded; unchanged bundles in a 100-bundle manifest hit local CAS with `0` redundant downloads.
2. **Candidate Trial & Auto-Rollback (`markOtaHealthy`)**:
   - New OTA releases enter `candidate_trial` state on first launch.
   - A release is promoted to `current` stable **only** after both native `onFirstScreen` AND JS business readiness (`await markOtaHealthy()` from `@aloka-lynx/bridge`) succeed.
   - Repeated startup crashes or JS fatal errors automatically roll back to `previous` or `embedded` bundle.
   ```tsx
   import { useEffect } from '@lynx-js/react'
   import { markOtaHealthy } from '@aloka-lynx/bridge'

   export function HomeRoot({ initialDataLoaded }: { initialDataLoaded: boolean }) {
     useEffect(() => {
       if (initialDataLoaded) {
         void markOtaHealthy()
       }
     }, [initialDataLoaded])
     return <view>{/* Page content */}</view>
   }
   ```
3. **`canvasCapabilityVersion` (`4.3.0`) Capability Gate**:
   - Android and iOS `v1.2.0` hosts report `canvasCapabilityVersion = "4.3.0"` in OTA check requests.
   - Any OTA bundle using `@aloka-lynx/canvas` (Canvas 2D, WebGL2, OffscreenCanvas, or Three.js external bundles) **must** publish with `canvasCapabilityVersionRange: ">=4.3.0"` in the OTA Store v3 release metadata so older hosts without the synchronous `AngularLynxWebGL` MTS bridge never pull an incompatible bundle.

---

## 4. App Store `ITMS-90683` & Domestic Privacy Audit Redlines

- **Apple App Store (`ITMS-90683`)**: Never link `LynxCapacitorKit/All` in production unless all 12 permission keys are used and declared. Match Podfile subspecs 1:1 with `Info.plist` `NS*UsageDescription` keys and include `PrivacyInfo.xcprivacy`.
- **Domestic App Markets (MIIT / Huawei / Xiaomi / OPPO / vivo)**: Call **only** `LynxHost.prepare` before the user taps "Agree" on the privacy dialog; defer `LynxHost.activate(consent)` until after consent. Never pass `map = true` until map/location terms are accepted, and never read `ANDROID_ID` or hardcode AMap/OTA secrets.

For full store submission checklists, MIIT dynamic hook inspection items, and OTA Store v3 manifest fields, read [references/privacy-and-store-review.md](./references/privacy-and-store-review.md).
