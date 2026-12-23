# Android Host Integration Reference (`com.aloka.lynx` `v1.2.0`)

## 1. Repository & Gradle BOM Configuration

Configure Maven repositories in `settings.gradle.kts` without committing credentials or personal access tokens:

```kotlin
// settings.gradle.kts
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        // Option A: Standard public/enterprise Maven mirror (no PAT needed)
        maven {
            url = uri(
                providers.environmentVariable("ALOKA_MAVEN_URL")
                    .orElse("https://maven.your-company.example/releases")
                    .get()
            )
        }
        // Option B: GitHub Packages via environment variables
        // maven {
        //     url = uri("https://maven.pkg.github.com/fulisadawang/lynx-navigation-to-ota")
        //     credentials {
        //         username = providers.environmentVariable("GITHUB_USERNAME").orNull
        //         password = providers.environmentVariable("GITHUB_PACKAGES_READ_TOKEN").orNull
        //     }
        // }
    }
}
```

In `app/build.gradle.kts`, ensure `minSdk = 26`, `compileSdk = 36`, and JVM target `17`:

```kotlin
android {
    compileSdk = 36
    defaultConfig {
        minSdk = 26
        // Inject third-party keys from environment or gitignored local.properties — NEVER hardcode literals!
        val amapKey = providers.environmentVariable("AMAP_API_KEY").orElse("").get()
        buildConfigField("String", "AMAP_API_KEY", "\"$amapKey\"")
        manifestPlaceholders["AMAP_API_KEY"] = amapKey
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")
    implementation("com.aloka.lynx:lynx-map-android") // Omit in Google Play flavors that do not use AMap
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
```

---

## 2. Exact `LynxHost` & `LynxHostConfig.Builder` Kotlin Signatures

Package: `com.aloka.lynx`

### `LynxPrivacyConsent`

```kotlin
data class LynxPrivacyConsent(
    val core: Boolean = true,          // Must be true to transition to ACTIVATED
    val ota: Boolean = true,           // Enables remote LynxOtaRuntime sync; false uses EmbeddedBundleRuntime
    val map: Boolean = false,          // Default false! Set true only when map/location privacy is accepted
    val capabilities: Boolean = true,  // Enables LynxCapacitorPlugin (38 AngularLynx* + 40-domain Capacitor)
    val deviceId: String? = null,      // Optional compliant anonymous ID (SDK never reads ANDROID_ID)
)
```

### `LynxHostConfig.Builder` DSL (`LynxHost.prepare(app) { ... }`)

| Property / Method | Default | Description |
| :--- | :--- | :--- |
| `autoDiscoverPlugins: Boolean` | `true` | Discovers `LynxMapPlugin` & `LynxCapacitorPlugin` via `ServiceLoader.load(LynxPlugin::class.java)` during `activate()`. |
| `lazyRuntimeInit: Boolean` | `true` | Defers Fresco + C++ `LynxEnv` init until the first `LynxHost.open(...)` or `LynxView` creation after activation. |
| `installGlobalCookieHandler: Boolean` | `false` | Keeps host JVM `CookieHandler.getDefault()` untouched unless explicitly opted in. |
| `ota(apiBaseUrl: String, hostApp: String = "capp", environment: String = "PROD", clientToken: String? = null, candidateActivationEnabled: Boolean = false)` | `null` | Configures OTA Store v3 (accepts `String` URL, `java.net.URI`, or `LynxOtaConfig`). |
| `amap(apiKey: String, enabled: Boolean = true)` | `null` | Stores redacted in-memory AMap key; applied only when `activate()` receives `consent.map == true`. |
| `okHttpClientFactory { OkHttpClient }` | `null` | Shares host connection pool, DNS, certificate pinning, or interceptors with Lynx HTTP/WebSocket/OTA. |
| `appHome { context -> ... }` | `null` | Customizes `AppHomeHandler` when Lynx stack exits to host home. |
| `sessionExit { context, result -> ... }` | `null` | Customizes `SessionExitHandler` when the root Lynx session closes. |
| `activityBundleRuntime(runtime)` | `null` | Injects a custom `ActivityBundleRuntime` override. |
| `plugin(customPlugin)` | `empty` | Registers an explicit `LynxPlugin` implementation alongside `ServiceLoader` plugins. |

---

## 3. Lifecycle & Navigation Entry Points

```kotlin
// Query current privacy stage: UNPREPARED -> PREPARED -> ACTIVATED
val stage: LynxHost.PrivacyStage = LynxHost.privacyStage
val ready: Boolean = LynxHost.isActivated()

// Incremental consent upgrade (idempotent & thread-safe):
// Step 1: Activate core + OTA + capabilities at app launch consent
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = false, capabilities = true))
// Step 2: Later when user enters a map page and agrees to map privacy
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = true, capabilities = true))

// Navigation APIs (before activate(), returns code=1403 PRIVACY_CONSENT_REQUIRED without crashing!)
val res1 = LynxHost.open(
    context = activity,
    url = "assets://bundles/main.lynx.bundle",
    params = mapOf("orderId" to "A100"),
    options = mapOf("routeType" to "wx://bottom-sheet"),
)

val res2 = LynxHost.openOta(
    context = activity,
    lynxAppId = "10000001",
    bundleName = "checkout.lynx.bundle",
    params = mapOf("sku" to "pro"),
)

val res3 = LynxHost.openWithOptionsJson(
    context = activity,
    url = "hybrid://lynxview?bundle=detail.lynx.bundle",
    optionsJson = """{"launchMode":"singleTop"}""",
)
```

### Custom Container Activity Forwarding (Only if NOT using `LynxShellActivity`)

`LynxShellActivity` automatically forwards Activity results, permission callbacks, and new intents to all active `LynxPlugin`s. If you embed `LynxView` inside your own custom `Activity`, forward these three hooks:

```kotlin
override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    LynxHost.onActivityResult(this, requestCode, resultCode, data)
}

override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    LynxHost.onRequestPermissionsResult(this, requestCode, permissions, grantResults)
}

override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    LynxHost.onNewIntent(this, intent)
}
```

---

## 4. Android Manifest & Memory Guardrails

1. **`LynxShellActivity` Export Isolation**: `LynxShellActivity` defaults to `android:exported="false"`. Never set `android:exported="true"`. Validate external App Links / Deep Links in your own gateway Activity first, then call `LynxHost.open(...)`.
2. **Automatic Fresco Cap & TrimMemory**: `LynxHost.activate()` automatically registers `ComponentCallbacks2` and caps Fresco decoded bitmap memory to `16 MB` (`frescoMaxBitmapMb = 16`) with downsampling enabled.
3. **Runtime Health Snapshot**: Call `val report: org.json.JSONObject = LynxHost.diagnose()` in debug tools or automated smoke tests to inspect `privacyStage`, `engineReady`, `xelementReady`, `webglReady`, `mapReady`, `otaReady`, and `registeredModulesCount`.
