# Aloka Lynx (`com.aloka.lynx` `v1.2.0`) Core Agent Rules

Follow these non-negotiable engineering guardrails whenever scaffolding, integrating, authoring, or debugging an Aloka Lynx Android, iOS, or ReactLynx (`4.3.0`) project:

## 1. Two-Phase Privacy-Compliant Host Initialization
- **Stage 0 (`LynxHost.prepare`)**: Always call `LynxHost.prepare` during cold launch (`Application.onCreate` on Android, `application(_:didFinishLaunchingWithOptions:)` on iOS) **before** the user accepts the privacy dialog. Stage 0 records pure in-memory configuration with **0 disk I/O, 0 network requests, 0 `ANDROID_ID` reads, 0 AMap initialization, and 0 global `CookieHandler` hijacking**.
- **Stage 1 (`LynxHost.activate`)**: Call `LynxHost.activate(LynxPrivacyConsent(...))` (Android) or `LynxHost.activate(consent:)` (iOS) **only after** user privacy consent is granted. Enable `map = true` only when map/location privacy terms are accepted.
- **Exact Host Signatures**:
  - Android: `implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))` (`minSdk >= 26`), `LynxHost.prepare(this) { ... }`, `LynxHost.activate(...)`, `LynxHost.open(...)`, `LynxHost.openOta(...)`. Keep `LynxShellActivity` at `android:exported="false"`.
  - iOS: `LynxHost.prepare { config in config.navigationController = ...; config.amap(apiKey: ...); config.configureOTA(...) }`, `LynxHost.activate(consent:)`, `LynxHost.attach(to:)`, `LynxHost.open(url:from:options:)`.
- **Zero Hardcoded Secrets**: Never hardcode literal AMap API keys, OTA `clientToken`s, or GitHub PATs in source files, `AndroidManifest.xml`, `build.gradle(.kts)`, or `Info.plist`.

## 2. On-Demand iOS Subspecs & App Store `ITMS-90683` Prevention
- Always use static framework linkage in `Podfile`: `use_frameworks! :linkage => :static` and preserve `OTHER_LDFLAGS = $(inherited) -ObjC`.
- Never install `LynxCapacitorKit/All` in production unless every sensitive permission is used. Select only required subspecs (`LynxShellKit`: `Core`, `WebGL`, `Map`; `LynxCapacitorKit`: `Core`, `Media`, `Location`, `Biometrics`, `Bluetooth`, `NFC`, `ContactsCalendar`, `Accounts`, `Tracking`) and declare every corresponding non-empty `NS*UsageDescription` key in `Info.plist` alongside `PrivacyInfo.xcprivacy`.
- Scope `LynxShellDebugKit` (`:configurations => ['Debug']`) and `com.aloka.lynx:lynx-debug-tool-android` (`debugImplementation`) strictly to Debug builds.

## 3. ReactLynx 4.3 & PrimJS 4.3 Runtime Pitfalls
- **No Browser `URL` Constructor**: Never call `new URL(...)` or `new URLSearchParams(...)` on PrimJS; use `parseHttpUrl()` from `@aloka-lynx/web-standards` or pure string helpers.
- **No Inline `flex: 1` Shorthand**: Use explicit inline longhand `style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}` or a `.css` class rule.
- **Safe-Area `topInset` Formula**: Read `insets = getSafeAreaInsetsFromGlobalProps()` from `@aloka-lynx/bridge` and compute `const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top` to prevent double top spacing on Android.
- **Lazy Global Lookup**: Never cache `lynx` or `NativeModules` at module top level; look them up inside functions via `globalThis` or use `@aloka-lynx/bridge` / `@aloka-lynx/capabilities`.
- **ES2022 & Web Standards**: Import `@aloka-lynx/ui` (`installPrimJsChartCompat()`) and call `installWebStandards()` from `@aloka-lynx/web-standards` before using `Object.hasOwn`, `.at()`, `.replaceAll()`, `crypto.randomUUID()`, `TextEncoder`, `streamFetch`, or `WebSocket`.
- **Android `<LynxMapMarker>` Offscreen Canvas**: Set `flatten={false}` and use a symmetric 4-border circular ring anchor (`anchor={[0.5, 1]}`) instead of `transform: rotate(45deg)` single-sided borders; call `markerRef.current?.refreshMarker()` after dynamic JSX content changes.

## 4. Mandatory Doctor Verification Gate
- After modifying any dependency, native host setup, `Podfile`, `AndroidManifest.xml`, `Info.plist`, or OTA configuration, always run:
  ```bash
  npx @aloka-lynx/doctor --dir . --strict
  ```
- Resolve every `FAIL` and `WARN` (using `--json` output for exact target files and code snippets) before completing the task.
