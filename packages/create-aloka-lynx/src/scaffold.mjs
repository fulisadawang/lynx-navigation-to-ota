import fs from 'node:fs'
import path from 'node:path'

export const SDK_VERSION = '1.2.0'
export const PEER_NATIVE_SDK_RANGE = '>=1.2.0 <2.0.0'

export const SUPPORTED_FEATURES = [
  'core',
  'map',
  'webgl',
  'media',
  'location',
  'biometrics',
  'bluetooth',
  'nfc',
  'contacts',
  'accounts',
  'tracking',
]

export const CAPABILITY_FEATURES = [
  'media',
  'location',
  'biometrics',
  'bluetooth',
  'nfc',
  'contacts',
  'accounts',
  'tracking',
]

export const FEATURE_DESCRIPTIONS = {
  core: 'Core Lynx Shell runtime, Router, OTA, Storage & Locale (always enabled)',
  map: 'AMap native map element, markers, search & location (@aloka-lynx/map)',
  webgl: 'Canvas 2D & WebGL2 / ANGLE Metal runtime (@aloka-lynx/canvas)',
  media: 'Camera, microphone, photo library & file picker (LynxCapacitorKit/Media)',
  location: 'Geolocation & motion/pedometer sensors (LynxCapacitorKit/Location)',
  biometrics: 'Face ID / Touch ID / BiometricPrompt (LynxCapacitorKit/Biometrics)',
  bluetooth: 'Bluetooth Low Energy scanning & GATT (LynxCapacitorKit/Bluetooth)',
  nfc: 'NFC tag reading & WiFi join (LynxCapacitorKit/NFC)',
  contacts: 'Contacts & Calendar access (LynxCapacitorKit/ContactsCalendar)',
  accounts: 'Apple/Google Sign-In & In-App Purchases (LynxCapacitorKit/Accounts)',
  tracking: 'App Tracking Transparency & Ad ID (LynxCapacitorKit/Tracking)',
}

const IOS_CAPACITOR_SUBSPEC_BY_FEATURE = {
  media: 'Media',
  location: 'Location',
  biometrics: 'Biometrics',
  bluetooth: 'Bluetooth',
  nfc: 'NFC',
  contacts: 'ContactsCalendar',
  accounts: 'Accounts',
  tracking: 'Tracking',
}

const IOS_USAGE_DESCRIPTIONS = {
  NSCameraUsageDescription: '用于拍照、扫码与上传图片/视频内容。',
  NSMicrophoneUsageDescription: '用于录制语音与视频声音。',
  NSPhotoLibraryUsageDescription: '用于从相册选择图片或视频。',
  NSPhotoLibraryAddUsageDescription: '用于将图片或视频保存到系统相册。',
  NSLocationWhenInUseUsageDescription: '用于在使用期间提供地图展示与定位服务。',
  NSMotionUsageDescription: '用于读取设备运动姿态与计步器数据。',
  NSFaceIDUsageDescription: '用于面容 ID 身份校验与快捷登录。',
  NSBluetoothAlwaysUsageDescription: '用于扫描和连接附近的蓝牙外设。',
  NFCReaderUsageDescription: '用于读取附近的 NFC 标签信息。',
  NSContactsUsageDescription: '用于选择或保存联系人信息。',
  NSCalendarsUsageDescription: '用于读取和创建日程提醒。',
  NSCalendarsWriteOnlyAccessUsageDescription: '用于将活动日程写入系统日历。',
  NSUserTrackingUsageDescription: '用于经您授权后提供归因分析与个性化体验。',
}

const IOS_KEYS_BY_FEATURE = {
  media: [
    'NSCameraUsageDescription',
    'NSMicrophoneUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSPhotoLibraryAddUsageDescription',
  ],
  location: ['NSLocationWhenInUseUsageDescription', 'NSMotionUsageDescription'],
  map: ['NSLocationWhenInUseUsageDescription'],
  biometrics: ['NSFaceIDUsageDescription'],
  bluetooth: ['NSBluetoothAlwaysUsageDescription'],
  nfc: ['NFCReaderUsageDescription'],
  contacts: [
    'NSContactsUsageDescription',
    'NSCalendarsUsageDescription',
    'NSCalendarsWriteOnlyAccessUsageDescription',
  ],
  tracking: ['NSUserTrackingUsageDescription'],
}

const ANDROID_PERMISSIONS_BY_FEATURE = {
  map: ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION'],
  location: [
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACTIVITY_RECOGNITION',
  ],
  media: [
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
  ],
  biometrics: ['android.permission.USE_BIOMETRIC'],
  bluetooth: ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT'],
  nfc: ['android.permission.NFC'],
  contacts: [
    'android.permission.READ_CONTACTS',
    'android.permission.WRITE_CONTACTS',
    'android.permission.READ_CALENDAR',
    'android.permission.WRITE_CALENDAR',
  ],
  tracking: ['com.google.android.gms.permission.AD_ID'],
}

export function normalizeFeatures(input) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : ['core']

  const result = new Set(['core'])
  const unknown = []

  for (const item of rawList) {
    const token = String(item).trim().toLowerCase()
    if (!token) continue
    if (token === 'all') {
      for (const f of SUPPORTED_FEATURES) result.add(f)
      continue
    }
    if (!SUPPORTED_FEATURES.includes(token)) {
      unknown.push(token)
      continue
    }
    result.add(token)
  }

  if (unknown.length > 0) {
    throw new Error(
      `Unsupported feature(s): ${unknown.join(', ')}. Supported: ${SUPPORTED_FEATURES.join(', ')}`,
    )
  }

  return SUPPORTED_FEATURES.filter((f) => result.has(f))
}

export function validatePackageId(packageId) {
  const value = String(packageId ?? '').trim()
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(value)) {
    throw new Error(
      `Invalid package identifier "${value}". Expected reverse-DNS format such as "com.acme.app".`,
    )
  }
  return value
}

export function deriveAppName(targetDir) {
  const base = path.basename(path.resolve(targetDir))
  const cleaned = base
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
  return cleaned || 'AlokaLynxApp'
}

export function deriveSlug(name) {
  return (
    String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'aloka-lynx-app'
  )
}

export function deriveUrlScheme(slug) {
  const normalized = String(slug ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
  return `aloka-${normalized || 'app'}`
}

export function parseCliArgs(argv) {
  const options = {
    targetDir: null,
    name: null,
    packageId: null,
    features: null,
    includeAi: true,
    yes: false,
    help: false,
    version: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      options.help = true
    } else if (arg === '-v' || arg === '--version') {
      options.version = true
    } else if (arg === '-y' || arg === '--yes') {
      options.yes = true
    } else if (arg === '--no-ai') {
      options.includeAi = false
    } else if (arg === '--ai') {
      options.includeAi = true
    } else if (arg === '--name') {
      options.name = argv[++i] ?? ''
    } else if (arg.startsWith('--name=')) {
      options.name = arg.slice('--name='.length)
    } else if (arg === '--package') {
      options.packageId = argv[++i] ?? ''
    } else if (arg.startsWith('--package=')) {
      options.packageId = arg.slice('--package='.length)
    } else if (arg === '--features') {
      options.features = argv[++i] ?? ''
    } else if (arg.startsWith('--features=')) {
      options.features = arg.slice('--features='.length)
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`)
    } else if (!options.targetDir) {
      options.targetDir = arg
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`)
    }
  }

  return options
}

function getIosShellSubspecs(features) {
  const shellSubspecs = ['Core']
  if (features.includes('webgl')) shellSubspecs.push('WebGL')
  if (features.includes('map')) shellSubspecs.push('Map')
  return shellSubspecs
}

function getIosCapacitorSubspecs(features) {
  const selected = []
  for (const f of CAPABILITY_FEATURES) {
    if (features.includes(f)) {
      selected.push(IOS_CAPACITOR_SUBSPEC_BY_FEATURE[f])
    }
  }
  return selected.length > 0 ? ['Core', ...selected] : []
}

function getIosRequiredUsageKeys(features) {
  const usageKeys = []
  const seen = new Set()
  for (const feature of features) {
    for (const key of IOS_KEYS_BY_FEATURE[feature] ?? []) {
      if (!seen.has(key)) {
        seen.add(key)
        usageKeys.push(key)
      }
    }
  }
  return usageKeys
}

function getAndroidRequiredPermissions(features) {
  const permissions = new Set(['android.permission.INTERNET'])
  for (const feature of features) {
    for (const perm of ANDROID_PERMISSIONS_BY_FEATURE[feature] ?? []) {
      permissions.add(perm)
    }
  }
  return [...permissions]
}

function getWebAlokaPackages({ hasMap, hasWebgl, hasCapabilities }) {
  const pkgs = ['@aloka-lynx/bridge', '@aloka-lynx/ui', '@aloka-lynx/web-standards']
  if (hasCapabilities) pkgs.push('@aloka-lynx/capabilities')
  if (hasWebgl) pkgs.push('@aloka-lynx/canvas')
  if (hasMap) pkgs.push('@aloka-lynx/map')
  return pkgs.sort((a, b) => a.localeCompare(b))
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function writeProjectFile(rootDir, relativePath, content) {
  const fullPath = path.join(rootDir, relativePath)
  fs.mkdirSync(path.dirname(fullPath), { recursive: true })
  fs.writeFileSync(fullPath, content, 'utf8')
  return relativePath
}

function buildAndroidSettingsGradle(appName) {
  return `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        maven {
            url = uri(
                providers.environmentVariable("ALOKA_MAVEN_URL")
                    .orElse("https://cdn.jsdelivr.net/gh/fulisadawang/lynx-navigation-to-ota@native-maven")
                    .get(),
            )
            content {
                includeGroup("com.aloka.lynx")
            }
        }
    }
}

rootProject.name = "${appName}"
include(":app")
`
}

function buildAndroidRootGradle() {
  return `plugins {
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`
}

function buildAndroidGradleProperties() {
  return `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`
}

function buildAndroidAppGradle({ packageId, hasMap, hasCapabilities }) {
  const mapPropBlock = hasMap
    ? `import java.util.Properties

val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.isFile) file.inputStream().use(::load)
}
val amapApiKey = (
    providers.environmentVariable("AMAP_API_KEY").orNull?.takeIf { it.isNotBlank() }
        ?: localProperties.getProperty("amap.apiKey").orEmpty()
).replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")

`
    : ''

  const mapBuildConfig = hasMap
    ? `        buildConfigField("String", "AMAP_API_KEY", "\\"$amapApiKey\\"")\n`
    : ''

  const optionalDeps = [
    hasMap ? `    implementation("com.aloka.lynx:lynx-map-android")` : null,
    hasCapabilities ? `    implementation("com.aloka.lynx:lynx-capacitor-android")` : null,
  ]
    .filter(Boolean)
    .join('\n')

  return `${mapPropBlock}plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${packageId}"
    compileSdk = 36

    defaultConfig {
        applicationId = "${packageId}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
${mapBuildConfig}    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:${SDK_VERSION}"))
    implementation("com.aloka.lynx:lynx-shell-android")
${optionalDeps ? `${optionalDeps}\n` : ''}    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
}
`
}

function buildAndroidMainApplication({ packageId, hasMap, hasCapabilities }) {
  const amapLine = hasMap
    ? `            if (BuildConfig.AMAP_API_KEY.isNotBlank()) amap(apiKey = BuildConfig.AMAP_API_KEY)\n`
    : ''

  return `package ${packageId}

import android.app.Application
import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxPrivacyConsent

class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // Stage 0: memory-only prepare before user privacy consent (0 I/O, 0 network).
        LynxHost.prepare(this) {
${amapLine}            autoDiscoverPlugins = true
        }
    }

    fun activateAfterPrivacyConsent() {
        // Stage 1: invoke only after user accepts your privacy policy.
        LynxHost.activate(
            LynxPrivacyConsent(
                core = true,
                ota = true,
                map = ${hasMap},
                capabilities = ${hasCapabilities},
            ),
        )
    }
}
`
}

function buildAndroidMainActivity({ packageId }) {
  return `package ${packageId}

import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.aloka.lynx.LynxHost

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        (application as MainApplication).activateAfterPrivacyConsent()
        intent?.let { LynxHost.onNewIntent(this, it) }
        LynxHost.open(this, "hybrid://lynxview_page?bundle=main.lynx.bundle")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        LynxHost.onNewIntent(this, intent)
    }
}
`
}

function buildAndroidManifest({ appName, features, urlScheme }) {
  const permissionLines = getAndroidRequiredPermissions(features)
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n')

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${permissionLines}

    <application
        android:name=".MainApplication"
        android:allowBackup="false"
        android:label="${escapeXml(appName)}"
        android:supportsRtl="true"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${escapeXml(urlScheme)}" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`
}

function buildAndroidProguardRules() {
  return `# Keep Aloka Lynx public facade & SPI plugins for ServiceLoader discovery
-keep class com.aloka.lynx.** { *; }
-keep class * implements com.aloka.lynx.LynxPlugin { *; }
`
}

function buildIosPodfile({ appName, features, hasCapabilities }) {
  const shellSubspecs = getIosShellSubspecs(features)
  const capSubspecs = getIosCapacitorSubspecs(features)

  const capLine = hasCapabilities
    ? `  pod 'LynxCapacitorKit', '~> ${SDK_VERSION}', :subspecs => [${capSubspecs.map((s) => `'${s}'`).join(', ')}]\n`
    : ''

  return `# First-time setup (once per machine, no GitHub token required):
#   pod repo add aloka-lynx-specs https://github.com/fulisadawang/lynx-navigation-to-ota.git native-specs
source 'https://github.com/fulisadawang/lynx-navigation-to-ota.git'
source 'https://github.com/lynx-family/Specs.git'
source 'https://cdn.cocoapods.org/'

platform :ios, '14.0'
use_modular_headers!
use_frameworks! :linkage => :static

target '${appName}' do
  pod 'LynxShellKit', '~> ${SDK_VERSION}', :subspecs => [${shellSubspecs.map((s) => `'${s}'`).join(', ')}]
${capLine}  pod 'LynxShellDebugKit', '~> ${SDK_VERSION}', :configurations => ['Debug']
end
`
}

function buildIosInfoPlist({ appName, packageId, features, urlScheme }) {
  const usageKeys = getIosRequiredUsageKeys(features)

  const usageBlock = usageKeys
    .map(
      (key) =>
        `\t<key>${key}</key>\n\t<string>${escapeXml(IOS_USAGE_DESCRIPTIONS[key])}</string>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CFBundleDevelopmentRegion</key>
\t<string>$(DEVELOPMENT_LANGUAGE)</string>
\t<key>CFBundleDisplayName</key>
\t<string>${escapeXml(appName)}</string>
\t<key>CFBundleExecutable</key>
\t<string>$(EXECUTABLE_NAME)</string>
\t<key>CFBundleIdentifier</key>
\t<string>${escapeXml(packageId)}</string>
\t<key>CFBundleInfoDictionaryVersion</key>
\t<string>6.0</string>
\t<key>CFBundleName</key>
\t<string>$(PRODUCT_NAME)</string>
\t<key>CFBundlePackageType</key>
\t<string>APPL</string>
\t<key>CFBundleShortVersionString</key>
\t<string>1.0.0</string>
\t<key>CFBundleURLTypes</key>
\t<array>
\t\t<dict>
\t\t\t<key>CFBundleTypeRole</key>
\t\t\t<string>Editor</string>
\t\t\t<key>CFBundleURLName</key>
\t\t\t<string>${escapeXml(packageId)}</string>
\t\t\t<key>CFBundleURLSchemes</key>
\t\t\t<array>
\t\t\t\t<string>${escapeXml(urlScheme)}</string>
\t\t\t</array>
\t\t</dict>
\t</array>
\t<key>CFBundleVersion</key>
\t<string>1</string>
${usageBlock ? `${usageBlock}\n` : ''}</dict>
</plist>
`
}

function buildIosPrivacyManifest({ hasTracking }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>NSPrivacyTracking</key>
\t<${hasTracking ? 'true' : 'false'}/>
\t<key>NSPrivacyTrackingDomains</key>
\t<array/>
\t<key>NSPrivacyCollectedDataTypes</key>
\t<array/>
\t<key>NSPrivacyAccessedAPITypes</key>
\t<array>
\t\t<dict>
\t\t\t<key>NSPrivacyAccessedAPIType</key>
\t\t\t<string>NSPrivacyAccessedAPICategoryUserDefaults</string>
\t\t\t<key>NSPrivacyAccessedAPITypeReasons</key>
\t\t\t<array>
\t\t\t\t<string>CA92.1</string>
\t\t\t</array>
\t\t</dict>
\t\t<dict>
\t\t\t<key>NSPrivacyAccessedAPIType</key>
\t\t\t<string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
\t\t\t<key>NSPrivacyAccessedAPITypeReasons</key>
\t\t\t<array>
\t\t\t\t<string>C617.1</string>
\t\t\t</array>
\t\t</dict>
\t\t<dict>
\t\t\t<key>NSPrivacyAccessedAPIType</key>
\t\t\t<string>NSPrivacyAccessedAPICategorySystemBootTime</string>
\t\t\t<key>NSPrivacyAccessedAPITypeReasons</key>
\t\t\t<array>
\t\t\t\t<string>35F9.1</string>
\t\t\t</array>
\t\t</dict>
\t\t<dict>
\t\t\t<key>NSPrivacyAccessedAPIType</key>
\t\t\t<string>NSPrivacyAccessedAPICategoryDiskSpace</string>
\t\t\t<key>NSPrivacyAccessedAPITypeReasons</key>
\t\t\t<array>
\t\t\t\t<string>E174.1</string>
\t\t\t</array>
\t\t</dict>
\t</array>
</dict>
</plist>
`
}

function buildIosAppDelegate({ hasMap, hasCapabilities }) {
  const amapLine = hasMap
    ? `            if let key = Bundle.main.object(forInfoDictionaryKey: "AMAP_API_KEY") as? String, !key.isEmpty { config.amap(apiKey: key) }\n`
    : ''

  return `import UIKit
import LynxShellKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        LynxHost.prepare { config in
${amapLine}            config.autoDiscoverPlugins = true
        }
        return true
    }

    func activateLynxAfterConsent(from navigationController: UINavigationController) {
        LynxHost.activate(consent: LynxPrivacyConsent(core: true, ota: true, map: ${hasMap}, capabilities: ${hasCapabilities}))
        LynxHost.open(url: "hybrid://lynxview_page?bundle=main.lynx.bundle", from: navigationController)
    }

    func application(
        _ app: UIApplication,
        open url: URL,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        LynxHost.handleOpenURL(url)
        return true
    }
}
`
}

function buildWebPackageJson({ slug, hasMap, hasWebgl, hasCapabilities }) {
  const dependencies = {
    '@aloka-lynx/bridge': `^${SDK_VERSION}`,
    '@aloka-lynx/ui': `^${SDK_VERSION}`,
    '@aloka-lynx/web-standards': `^${SDK_VERSION}`,
    '@lynx-js/luna-styles': '^0.2.3',
    '@lynx-js/lynx-ui': '^3.146.0',
    '@lynx-js/motion': '^0.0.10',
    '@lynx-js/react': '0.130.0',
    '@lynx-js/react-use': '^0.2.2',
    clsx: '^2.1.1',
  }
  if (hasCapabilities) dependencies['@aloka-lynx/capabilities'] = `^${SDK_VERSION}`
  if (hasWebgl) dependencies['@aloka-lynx/canvas'] = `^${SDK_VERSION}`
  if (hasMap) dependencies['@aloka-lynx/map'] = `^${SDK_VERSION}`

  const sortedDeps = Object.fromEntries(
    Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b)),
  )

  return `${JSON.stringify(
    {
      name: `${slug}-web`,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'rspeedy dev',
        build: 'rspeedy build',
        typecheck: 'tsc --noEmit',
        test: 'vitest run',
      },
      dependencies: sortedDeps,
      devDependencies: {
        '@aloka-lynx/testing': `^${SDK_VERSION}`,
        '@lynx-js/luna-tailwind': '^0.2.3',
        '@lynx-js/react-rsbuild-plugin': '0.22.9',
        '@lynx-js/rspeedy': '0.19.5',
        '@lynx-js/tailwind-preset': '^0.6.0',
        '@lynx-js/types': '4.4.2',
        '@types/react': '^18.3.28',
        jsdom: '^26.0.0',
        'rsbuild-plugin-tailwindcss': '^0.2.4',
        tailwindcss: '^3.4.17',
        typescript: '5.9.3',
        vitest: '^3.2.7',
      },
      overrides: {
        '@lynx-js/tasm': '0.0.58',
      },
      pnpm: {
        overrides: {
          '@lynx-js/tasm': '0.0.58',
        },
      },
    },
    null,
    2,
  )}\n`
}

function buildWebTsconfig() {
  return `{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@lynx-js/react",
    "module": "node18",
    "moduleResolution": "node16",
    "strict": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "src/**/*.tsx"]
}
`
}

function buildWebEnvDts() {
  return `/// <reference types="@lynx-js/rspeedy/client" />
`
}

function buildWebTailwindConfig() {
  return `import type { Config } from 'tailwindcss'
import lynxPreset from '@lynx-js/tailwind-preset'
import lunaPreset from '@lynx-js/luna-tailwind'

const config: Config = {
  presets: [lynxPreset, lunaPreset],
  content: ['./src/**/*.{ts,tsx}'],
}

export default config
`
}

function buildWebLynxConfig() {
  return `import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from '@lynx-js/rspeedy'
import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'
import { pluginTailwindCSS } from 'rsbuild-plugin-tailwindcss'

function syncDirectory(source: string, destination: string) {
  if (!fs.existsSync(source)) return
  fs.mkdirSync(destination, { recursive: true })
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name.includes('.hot-update.')) continue
    const srcPath = path.join(source, entry.name)
    const dstPath = path.join(destination, entry.name)
    if (entry.isDirectory()) {
      syncDirectory(srcPath, dstPath)
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath)
    }
  }
}

export default defineConfig({
  source: {
    entry: {
      main: './src/index.tsx',
      details: './src/details.tsx',
    },
  },
  output: {
    assetPrefix: 'asset:///bundles/',
    filename: {
      bundle: '[name].lynx.bundle',
    },
  },
  plugins: [
    pluginReactLynx({
      engineVersion: '4.3.0',
      enableNewGesture: true,
    }),
    pluginTailwindCSS({
      config: './tailwind.config.ts',
    }),
    {
      name: 'sync-aloka-native-bundles',
      setup(api) {
        api.onAfterBuild(() => {
          const distDir = path.resolve(process.cwd(), 'dist')
          const androidBundles = path.resolve(
            process.cwd(),
            '../android/app/src/main/assets/bundles',
          )
          const iosBundles = path.resolve(process.cwd(), '../ios/App/Bundles')
          syncDirectory(distDir, androidBundles)
          syncDirectory(distDir, iosBundles)
        })
      },
    },
  ],
})
`
}

function buildWebVitestConfig() {
  return `import { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'

export default createAlokaVitestConfig()
`
}

function buildWebThemeCss() {
  return `@import '@lynx-js/luna-styles/index.css';

@tailwind base;
@tailwind components;
@tailwind utilities;
`
}

function buildUiButtonTsx() {
  return `import type { ReactNode } from '@lynx-js/react'
import type { CSSProperties, ViewProps } from '@lynx-js/types'
import { Button as LynxButton } from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps {
  variant?: ButtonVariant
  size?: ButtonSize
  disabled?: boolean
  onClick?: () => void
  className?: string
  textClassName?: string
  style?: CSSProperties
  testId?: string
  buttonProps?: ViewProps
  children?: ReactNode
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary ui-active:bg-primary-2',
  secondary: 'bg-secondary ui-active:bg-secondary-2',
  outline: 'bg-paper-clear border border-line ui-active:bg-paper',
  ghost: 'bg-transparent ui-active:bg-neutral-film',
}

const TEXT_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'text-primary-content',
  secondary: 'text-secondary-content',
  outline: 'text-content',
  ghost: 'text-content',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 rounded-lg',
  md: 'px-4 py-2.5 rounded-xl',
  lg: 'px-5 py-3 rounded-2xl',
}

const TEXT_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'text-sm font-medium',
  md: 'text-base font-semibold',
  lg: 'text-lg font-semibold',
}

export function Button({
  variant = 'primary',
  size = 'md',
  disabled = false,
  onClick,
  className,
  textClassName,
  style,
  testId,
  buttonProps,
  children,
}: ButtonProps) {
  const mergedButtonProps = (
    testId
      ? { ...(buttonProps ?? {}), 'data-testid': testId }
      : buttonProps
  ) as ViewProps | undefined

  const isTextOnly = typeof children === 'string' || typeof children === 'number'

  return (
    <LynxButton
      disabled={disabled}
      onClick={onClick}
      style={style}
      buttonProps={mergedButtonProps}
      className={clsx(
        'flex flex-row items-center justify-center',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        disabled && 'opacity-50',
        className,
      )}
    >
      {isTextOnly ? (
        <text
          className={clsx(
            TEXT_VARIANT_CLASSES[variant],
            TEXT_SIZE_CLASSES[size],
            textClassName,
          )}
        >
          {String(children)}
        </text>
      ) : (
        children
      )}
    </LynxButton>
  )
}
`
}

function buildUiInputTsx() {
  return `import type { CSSProperties } from '@lynx-js/types'
import { Input as LynxInput, type InputProps as LynxInputProps } from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface InputProps extends Omit<LynxInputProps, 'className' | 'style'> {
  label?: string
  helperText?: string
  error?: string
  containerClassName?: string
  className?: string
  style?: CSSProperties
}

export function Input({
  label,
  helperText,
  error,
  containerClassName,
  className,
  style,
  ...rest
}: InputProps) {
  return (
    <view className={clsx('flex flex-col gap-1.5 w-full', containerClassName)}>
      {label ? (
        <text className="text-sm font-medium text-content">{label}</text>
      ) : null}
      <LynxInput
        {...rest}
        style={style}
        className={clsx(
          'w-full rounded-xl border bg-paper px-3 py-2.5 text-base text-content',
          error ? 'border-primary' : 'border-line',
          className,
        )}
      />
      {error ? (
        <text className="text-xs text-primary">{error}</text>
      ) : helperText ? (
        <text className="text-xs text-content-muted">{helperText}</text>
      ) : null}
    </view>
  )
}
`
}

function buildUiSwitchTsx() {
  return `import type { CSSProperties, ViewProps } from '@lynx-js/types'
import { Switch as LynxSwitch, SwitchThumb, SwitchTrack } from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface SwitchProps {
  checked?: boolean
  defaultChecked?: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void
  label?: string
  description?: string
  testId?: string
  className?: string
  style?: CSSProperties
  switchProps?: ViewProps
}

export function Switch({
  checked,
  defaultChecked,
  disabled = false,
  onChange,
  label,
  description,
  testId,
  className,
  style,
  switchProps,
}: SwitchProps) {
  const mergedSwitchProps = (
    testId
      ? { ...(switchProps ?? {}), 'data-testid': testId }
      : switchProps
  ) as ViewProps | undefined

  const control = (
    <LynxSwitch
      checked={checked}
      defaultChecked={defaultChecked}
      disabled={disabled}
      onChange={onChange}
      style={style}
      switchProps={mergedSwitchProps}
      className={clsx('w-12 h-7 rounded-full', disabled && 'opacity-50', className)}
    >
      {({ checked: isOn }) => (
        <SwitchTrack
          className={clsx(
            'w-full h-full rounded-full p-0.5 flex flex-row items-center',
            isOn ? 'bg-primary justify-end' : 'bg-neutral-faint justify-start',
          )}
        >
          <SwitchThumb className="w-6 h-6 rounded-full bg-canvas" />
        </SwitchTrack>
      )}
    </LynxSwitch>
  )

  if (!label && !description) {
    return control
  }

  return (
    <view className="flex flex-row items-center justify-between gap-3 w-full">
      <view
        className="flex flex-col gap-0.5"
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
      >
        {label ? (
          <text className="text-base font-medium text-content">{label}</text>
        ) : null}
        {description ? (
          <text className="text-xs text-content-muted">{description}</text>
        ) : null}
      </view>
      {control}
    </view>
  )
}
`
}

function buildUiCardTsx() {
  return `import type { ReactNode } from '@lynx-js/react'
import type { CSSProperties } from '@lynx-js/types'
import { clsx } from 'clsx'

export interface CardProps {
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

export interface CardTextProps {
  className?: string
  children?: ReactNode
}

export function Card({ className, style, children }: CardProps) {
  return (
    <view
      style={style}
      className={clsx(
        'flex flex-col rounded-2xl border border-rule bg-paper-clear p-4',
        className,
      )}
    >
      {children}
    </view>
  )
}

export function CardHeader({ className, style, children }: CardProps) {
  return (
    <view style={style} className={clsx('flex flex-col gap-1 mb-3', className)}>
      {children}
    </view>
  )
}

export function CardTitle({ className, children }: CardTextProps) {
  return (
    <text className={clsx('text-lg font-bold text-content', className)}>
      {children}
    </text>
  )
}

export function CardDescription({ className, children }: CardTextProps) {
  return (
    <text className={clsx('text-sm text-content-muted', className)}>
      {children}
    </text>
  )
}

export function CardContent({ className, style, children }: CardProps) {
  return (
    <view style={style} className={clsx('flex flex-col gap-3', className)}>
      {children}
    </view>
  )
}

export function CardFooter({ className, style, children }: CardProps) {
  return (
    <view
      style={style}
      className={clsx('flex flex-row items-center justify-end gap-2 mt-4', className)}
    >
      {children}
    </view>
  )
}
`
}

function buildUiDialogTsx() {
  return `import type { ReactNode } from '@lynx-js/react'
import {
  DialogBackdrop,
  DialogContent,
  DialogRoot,
  DialogView,
} from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  closeOnBackdrop?: boolean
  className?: string
  footer?: ReactNode
  children?: ReactNode
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  closeOnBackdrop = true,
  className,
  footer,
  children,
}: DialogProps) {
  return (
    <DialogRoot show={open} onShowChange={onOpenChange}>
      <DialogView className="fixed inset-0 flex items-center justify-center p-6">
        <DialogBackdrop
          className="fixed inset-0 bg-backdrop"
          clickToClose={closeOnBackdrop}
        />
        <DialogContent
          className={clsx(
            'relative w-full max-w-sm rounded-2xl border border-rule bg-paper-clear p-5 flex flex-col gap-3',
            className,
          )}
        >
          {title ? (
            <text className="text-lg font-bold text-content">{title}</text>
          ) : null}
          {description ? (
            <text className="text-sm text-content-muted">{description}</text>
          ) : null}
          {children}
          {footer ? (
            <view className="flex flex-row items-center justify-end gap-2 mt-2">
              {footer}
            </view>
          ) : null}
        </DialogContent>
      </DialogView>
    </DialogRoot>
  )
}
`
}

function buildUiSheetTsx() {
  return `import type { ReactNode } from '@lynx-js/react'
import {
  SheetBackdrop,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHandle,
  SheetRoot,
  SheetView,
  type SheetSnapPoint,
} from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  snapPoints?: SheetSnapPoint[]
  closeOnBackdrop?: boolean
  className?: string
  footer?: ReactNode
  children?: ReactNode
}

export function Sheet({
  open,
  onOpenChange,
  title,
  snapPoints = ['55%'],
  closeOnBackdrop = true,
  className,
  footer,
  children,
}: SheetProps) {
  return (
    <SheetRoot
      show={open}
      onShowChange={onOpenChange}
      side="bottom"
      snapPoints={snapPoints}
      enableDragToClose
    >
      <SheetView className="fixed inset-0">
        <SheetBackdrop
          className="fixed inset-0 bg-backdrop"
          clickToClose={closeOnBackdrop}
        />
        <SheetContent
          className={clsx(
            'rounded-t-2xl border-t border-rule bg-paper-clear px-5 pt-3 pb-6 flex flex-col',
            className,
          )}
        >
          <view className="flex flex-row justify-center mb-3">
            <SheetHandle className="w-10 h-1 rounded-full bg-neutral-subtle" />
          </view>
          {title ? (
            <text className="text-lg font-bold text-content mb-3">{title}</text>
          ) : null}
          <SheetBody className="flex flex-col gap-3">{children}</SheetBody>
          {footer ? (
            <SheetFooter className="flex flex-row items-center justify-end gap-2 pt-3">
              {footer}
            </SheetFooter>
          ) : null}
        </SheetContent>
      </SheetView>
    </SheetRoot>
  )
}
`
}

function buildUiTabsTsx() {
  return `import { useState, type ReactNode } from '@lynx-js/react'
import {
  TabsBar,
  TabsIndicator,
  TabsItem,
  TabsRoot,
} from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface TabItemOption {
  key: string
  label: string
  content?: ReactNode
}

export interface TabsProps {
  items: readonly TabItemOption[]
  initialIndex?: number
  onTabChange?: (index: number) => void
  className?: string
}

export function Tabs({
  items,
  initialIndex = 0,
  onTabChange,
  className,
}: TabsProps) {
  const [activeIndex, setActiveIndex] = useState(initialIndex)
  const tabList = [...items]

  const handleSelect = (index: number) => {
    setActiveIndex(index)
    onTabChange?.(index)
  }

  const activeItem = tabList[activeIndex] ?? tabList[0]

  return (
    <view className={clsx('flex flex-col gap-3 w-full', className)}>
      <TabsRoot
        initialSelectIndex={initialIndex}
        onClickItem={handleSelect}
        onTabChanged={handleSelect}
      >
        <TabsBar
          data={tabList}
          getTabKey={(item) => item.key}
          className="w-full border-b border-rule"
          renderTabItem={(item, index) => (
            <TabsItem tabKey={item.key} className="px-4 py-2.5">
              <text
                className={clsx(
                  'text-sm',
                  index === activeIndex
                    ? 'font-bold text-content'
                    : 'font-medium text-content-muted',
                )}
              >
                {item.label}
              </text>
            </TabsItem>
          )}
        >
          <TabsIndicator className="h-0.5 rounded-full bg-primary" />
        </TabsBar>
      </TabsRoot>
      {activeItem?.content ? (
        <view className="flex flex-col">{activeItem.content}</view>
      ) : null}
    </view>
  )
}
`
}

function buildUiToastTsx() {
  return `import {
  ToastContent,
  ToastMountPoint,
  ToastPositioner,
  ToastRoot,
  toast,
} from '@lynx-js/lynx-ui'
import { clsx } from 'clsx'

export interface ToastProps {
  open: boolean
  message: string
  tone?: 'neutral' | 'primary'
  onClose?: () => void
  className?: string
}

export function Toast({
  open,
  message,
  tone = 'neutral',
  onClose,
  className,
}: ToastProps) {
  return (
    <ToastRoot show={open} onClose={onClose}>
      <ToastPositioner className="fixed inset-x-0 bottom-12 flex items-center justify-center px-6">
        <ToastContent
          className={clsx(
            'rounded-full px-4 py-2.5',
            tone === 'primary' ? 'bg-primary' : 'bg-neutral',
            className,
          )}
        >
          <text
            className={clsx(
              'text-sm font-medium',
              tone === 'primary' ? 'text-primary-content' : 'text-neutral-content',
            )}
          >
            {message}
          </text>
        </ToastContent>
      </ToastPositioner>
    </ToastRoot>
  )
}

export { toast, ToastMountPoint }
`
}

function buildUiIndexTs() {
  return `export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button.js'
export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  type CardProps,
  type CardTextProps,
} from './Card.js'
export { Dialog, type DialogProps } from './Dialog.js'
export { Input, type InputProps } from './Input.js'
export { Sheet, type SheetProps } from './Sheet.js'
export { Switch, type SwitchProps } from './Switch.js'
export { Tabs, type TabItemOption, type TabsProps } from './Tabs.js'
export { Toast, ToastMountPoint, toast, type ToastProps } from './Toast.js'
`
}

function buildWebIndexTsx() {
  return `import './styles/theme.css'
import { installWebStandards } from '@aloka-lynx/web-standards'
import { LunaThemeProvider } from '@aloka-lynx/ui'
import { root, useEffect } from '@lynx-js/react'
import { App } from './App.js'

installWebStandards()

interface AngularShellBridge {
  hideSplashScreen?: () => void
  reportFullyDrawn?: () => void
}

function notifyNativeFirstFrame() {
  const nativeModules = (
    globalThis as unknown as {
      NativeModules?: { AngularLynxShell?: AngularShellBridge }
    }
  ).NativeModules
  nativeModules?.AngularLynxShell?.hideSplashScreen?.()
  nativeModules?.AngularLynxShell?.reportFullyDrawn?.()
}

function Bootstrap() {
  useEffect(() => {
    notifyNativeFirstFrame()
  }, [])

  return (
    <LunaThemeProvider palette="luna">
      <App />
    </LunaThemeProvider>
  )
}

root.render(<Bootstrap />)
`
}

function buildWebAppTsx({ appName, packageId, features, urlScheme }) {
  const featureBadges = JSON.stringify(features)
  return `import { useEffect, useState } from '@lynx-js/react'
import {
  KeyboardAwareResponder,
  KeyboardAwareRoot,
  KeyboardAwareTrigger,
} from '@lynx-js/lynx-ui'
import { assertNativeSdkCompatibility, navigate } from '@aloka-lynx/bridge'
import { useSafeArea } from '@aloka-lynx/bridge/react'
import { useLunaTheme } from '@aloka-lynx/ui'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  Input,
  Switch,
  Tabs,
} from './components/ui/index.js'

const ENABLED_FEATURES: readonly string[] = ${featureBadges}

export function App() {
  const [sdkStatus, setSdkStatus] = useState('Checking native SDK compatibility...')
  const [note, setNote] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const insets = useSafeArea()
  const { isDark, themeClass, setPreference } = useLunaTheme()

  useEffect(() => {
    void assertNativeSdkCompatibility({ throwOnMismatch: false }).then((report) => {
      setSdkStatus(
        report.compatible
          ? \`Native SDK OK (\${report.detectedVersion ?? 'unreported'} satisfies \${report.expectedRange})\`
          : \`SDK mismatch: \${report.reason ?? report.expectedRange}\`,
      )
    })
  }, [])

  const openDetails = () => {
    navigate({
      path: 'details.lynx.bundle',
      options: {
        params: { from: 'home' },
      },
    })
  }

  return (
    <view
      className="bg-canvas flex flex-col w-full"
      style={{
        minHeight: '100vh',
        paddingTop: \`\${Math.max(insets.top, 24)}px\`,
        paddingBottom: \`\${Math.max(insets.bottom, 24)}px\`,
      }}
    >
      <KeyboardAwareRoot>
        <KeyboardAwareResponder
          as="ScrollView"
          className="w-full"
          style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
        >
          <view className="flex flex-col gap-4 px-5 pb-6">
            <view className="flex flex-col gap-1">
              <text className="text-2xl font-bold text-content">${appName}</text>
              <text className="text-sm text-content-muted">
                ${packageId} · Aloka Lynx SDK v${SDK_VERSION}
              </text>
              <text className="text-xs text-content-subtle">
                {\`Theme: \${isDark ? 'Dark' : 'Light'} (\${themeClass}) · Deep Link: ${urlScheme}://\`}
              </text>
            </view>

            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>
                  Luna CSS tokens + Tailwind v3 synced with native host color scheme.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Switch
                  testId="theme-switch"
                  checked={isDark}
                  onChange={(next) => setPreference(next ? 'dark' : 'light')}
                  label="Dark Mode"
                  description={isDark ? 'Active palette: luna-dark' : 'Active palette: luna-light'}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Runtime & Components</CardTitle>
                <CardDescription>{sdkStatus}</CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs
                  items={[
                    {
                      key: 'overview',
                      label: 'Overview',
                      content: (
                        <view className="flex flex-col gap-2">
                          <text className="text-sm text-content">
                            {\`Enabled features: \${ENABLED_FEATURES.join(', ')}\`}
                          </text>
                          <text className="text-xs text-content-muted">
                            UI primitives powered by @lynx-js/lynx-ui + @aloka-lynx/ui.
                          </text>
                        </view>
                      ),
                    },
                    {
                      key: 'interactive',
                      label: 'Interactive',
                      content: (
                        <view className="flex flex-col gap-3">
                          <KeyboardAwareTrigger>
                            <Input
                              label="Quick Note"
                              placeholder="Type something..."
                              value={note}
                              onInput={(value) => setNote(value)}
                              helperText={note ? \`Typed: \${note}\` : 'Wrapped in KeyboardAwareRoot'}
                            />
                          </KeyboardAwareTrigger>
                          <Button
                            testId="open-dialog-btn"
                            variant="outline"
                            onClick={() => setDialogOpen(true)}
                          >
                            Open Preview Dialog
                          </Button>
                        </view>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>

            <Button testId="open-details-btn" variant="primary" size="lg" onClick={openDetails}>
              Open Details Page
            </Button>
          </view>
        </KeyboardAwareResponder>
      </KeyboardAwareRoot>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Aloka Lynx Dialog"
        description="Headless @lynx-js/lynx-ui dialog styled with local Luna tokens."
        footer={
          <Button variant="primary" size="sm" onClick={() => setDialogOpen(false)}>
            Done
          </Button>
        }
      />
    </view>
  )
}
`
}

function buildWebDetailsTsx({ appName }) {
  return `import './styles/theme.css'
import { installWebStandards } from '@aloka-lynx/web-standards'
import { back } from '@aloka-lynx/bridge'
import { useSafeArea } from '@aloka-lynx/bridge/react'
import { LunaThemeProvider, useLunaTheme } from '@aloka-lynx/ui'
import { root } from '@lynx-js/react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from './components/ui/index.js'

installWebStandards()

function DetailsPage() {
  const insets = useSafeArea()
  const { themeClass } = useLunaTheme()

  return (
    <view
      className="bg-canvas flex flex-col gap-4 px-5 w-full"
      style={{
        minHeight: '100vh',
        paddingTop: \`\${Math.max(insets.top, 24)}px\`,
        paddingBottom: \`\${Math.max(insets.bottom, 24)}px\`,
      }}
    >
      <view className="flex flex-col gap-1">
        <text className="text-2xl font-bold text-content">Details</text>
        <text className="text-sm text-content-muted">
          {\`${appName} secondary bundle (\${themeClass})\`}
        </text>
      </view>

      <Card>
        <CardHeader>
          <CardTitle>Native Multi-Page Navigation</CardTitle>
          <CardDescription>
            This screen was pushed from main.lynx.bundle via @aloka-lynx/bridge navigate().
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button testId="back-btn" variant="primary" onClick={() => back()}>
            Back to Home
          </Button>
        </CardContent>
      </Card>
    </view>
  )
}

root.render(
  <LunaThemeProvider palette="luna">
    <DetailsPage />
  </LunaThemeProvider>,
)
`
}

function buildWebAppTestTsx({ appName }) {
  return `import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@lynx-js/react/testing-library'
import {
  installAlokaTestHost,
  resetAlokaTestHost,
  type AlokaTestHost,
} from '@aloka-lynx/testing'
import { LunaThemeProvider } from '@aloka-lynx/ui'
import { App } from '../App.js'

describe('${appName} App', () => {
  let host: AlokaTestHost

  beforeEach(() => {
    host = installAlokaTestHost({
      platform: 'ios',
      theme: 'Light',
      nativeSdkVersion: '${SDK_VERSION}',
    })
  })

  afterEach(() => {
    cleanup()
    resetAlokaTestHost()
  })

  it('renders the home showcase, toggles dark mode, and navigates to details.lynx.bundle', () => {
    const { getByText, getByTestId } = render(
      <LunaThemeProvider palette="luna">
        <App />
      </LunaThemeProvider>,
    )

    expect(getByText('${appName}')).toBeTruthy()
    expect(getByText(/Theme: Light/)).toBeTruthy()

    fireEvent.tap(getByTestId('theme-switch'))
    expect(getByText(/Theme: Dark/)).toBeTruthy()

    fireEvent.tap(getByTestId('open-details-btn'))
    const opens = host.shell
      .getRouteHistory()
      .filter((entry) => entry.action === 'open')
    expect(opens.length).toBeGreaterThan(0)
    expect(opens[opens.length - 1]?.url).toContain('details.lynx.bundle')
  })
})
`
}

function buildAgentsMd({
  appName,
  packageId,
  packagePath,
  urlScheme,
  features,
  hasMap,
  hasWebgl,
  hasCapabilities,
  hasTracking,
}) {
  const shellSubspecs = getIosShellSubspecs(features)
  const capSubspecs = getIosCapacitorSubspecs(features)
  const webPackages = getWebAlokaPackages({ hasMap, hasWebgl, hasCapabilities })
  const usageKeys = getIosRequiredUsageKeys(features)
  const androidPermissions = getAndroidRequiredPermissions(features)
  const mainAppPath = `android/app/src/main/java/${packagePath}/MainApplication.kt`
  const mainActivityPath = `android/app/src/main/java/${packagePath}/MainActivity.kt`

  const featureBullets = features
    .map((f) => `- \`${f}\`: ${FEATURE_DESCRIPTIONS[f]}`)
    .join('\n')

  const androidDeps = [
    `- \`com.aloka.lynx:lynx-bom:${SDK_VERSION}\` (BOM platform)`,
    `- \`com.aloka.lynx:lynx-shell-android\``,
    hasMap ? `- \`com.aloka.lynx:lynx-map-android\`` : null,
    hasCapabilities ? `- \`com.aloka.lynx:lynx-capacitor-android\`` : null,
    `- \`com.aloka.lynx:lynx-debug-tool-android\` (\`debugImplementation\`)`,
  ]
    .filter(Boolean)
    .join('\n')

  const iosPodLines = [
    `- \`LynxShellKit\` (\`~> ${SDK_VERSION}\`): subspecs \`[${shellSubspecs.map((s) => `'${s}'`).join(', ')}]\``,
    hasCapabilities
      ? `- \`LynxCapacitorKit\` (\`~> ${SDK_VERSION}\`): subspecs \`[${capSubspecs.map((s) => `'${s}'`).join(', ')}]\``
      : `- \`LynxCapacitorKit\`: not enabled (core-only zero sensitive permissions)`,
    `- \`LynxShellDebugKit\` (\`~> ${SDK_VERSION}\`, \`Debug\` only)`,
  ].join('\n')

  const webPkgLines = webPackages.map((pkg) => `- \`${pkg}\` (\`^${SDK_VERSION}\`)`).join('\n')

  return `# AGENTS.md — ${appName}

> Generated by \`create-aloka-lynx\` for **Aloka Lynx SDK v${SDK_VERSION}** (\`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`).

## Project Identity

- **App Name**: \`${appName}\`
- **Package / Bundle ID**: \`${packageId}\`
- **Deep Link URL Scheme**: \`${urlScheme}://\`
- **Aloka Lynx SDK**: \`v${SDK_VERSION}\` (\`com.aloka.lynx\`, \`${PEER_NATIVE_SDK_RANGE}\`)
- **Enabled Features (\`--features\`)**: \`${features.join(', ')}\`

### Active Features
${featureBullets}

## Architecture & Key File Locations

### 1. Android Host (\`android/\`)
- **Privacy Stage 0 & Stage 1 Entry**: \`${mainAppPath}\`
  - \`LynxHost.prepare(this)\` runs in \`Application.onCreate()\` (memory-only: 0 I/O, 0 network, 0 SDK pre-init).
  - \`LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = ${hasMap}, capabilities = ${hasCapabilities}))\` MUST only run after user privacy consent.
- **Page Launch & Deep Link Entry**: \`${mainActivityPath}\`
  - Activates host, forwards initial/new intents via \`LynxHost.onNewIntent(this, intent)\`, and opens \`hybrid://lynxview_page?bundle=main.lynx.bundle\`.
- **Gradle Config**: \`android/app/build.gradle.kts\` (\`minSdk = 26\`, Java 17)
${androidDeps}
- **Manifest**: \`android/app/src/main/AndroidManifest.xml\`
  - Declared permissions: \`${androidPermissions.join(', ')}\`
  - Deep Link scheme registered on \`MainActivity\`: \`${urlScheme}://\` (\`ACTION_VIEW\`, \`DEFAULT\`, \`BROWSABLE\`).
  - **Keyboard Rule**: NEVER add \`android:windowSoftInputMode="adjustResize"\` to \`MainActivity\` (it is a trampoline activity).
  - **Security Red Line**: NEVER set \`android:exported="true"\` on \`LynxShellActivity\`.
  - **Secret Red Line**: NEVER hardcode AMap or third-party API Keys in \`AndroidManifest.xml\`, Gradle, or Kotlin source (inject via \`AMAP_API_KEY\` env var or gitignored \`local.properties\`).

### 2. iOS Host (\`ios/\`)
- **Privacy Stage 0 & Stage 1 Entry**: \`ios/App/AppDelegate.swift\`
  - \`LynxHost.prepare { config in ... }\` (${hasMap ? 'reads `AMAP_API_KEY` from Info.plist and passes via `config.amap(apiKey: key)`' : 'pure memory-only setup, no map key needed'}).
  - \`LynxHost.activate(consent: LynxPrivacyConsent(core: true, ota: true, map: ${hasMap}, capabilities: ${hasCapabilities}))\` after user privacy consent.
  - \`LynxHost.open(url: "hybrid://lynxview_page?bundle=main.lynx.bundle", from: navigationController)\`.
  - Deep Link forwarding in \`application(_:open:options:)\` calling \`LynxHost.handleOpenURL(url)\` (\`Void\`).
- **CocoaPods**: \`ios/Podfile\` (MUST keep \`use_frameworks! :linkage => :static\`)
${iosPodLines}
- **Permissions, Deep Link & Privacy**:
  - \`ios/App/Info.plist\`: \`CFBundleURLTypes\` registers \`${urlScheme}\`; usage keys: ${usageKeys.length > 0 ? usageKeys.map((k) => `\`${k}\``).join(', ') : 'None required (Core-only mode)'}
  - \`ios/App/PrivacyInfo.xcprivacy\`: \`NSPrivacyTracking = ${hasTracking}\`

### 3. ReactLynx Web Workspace (\`web/\`)
- **Enabled \`@aloka-lynx/*\` Packages** (\`web/package.json\`):
${webPkgLines}
- **2-Layer UI Architecture**:
  1. **General UI Layer**: Official \`@lynx-js/lynx-ui\` (headless primitives) + \`@lynx-js/luna-styles\` (Luna CSS variables) + Tailwind CSS **v3** (\`tailwindcss@^3.4.17\`, \`@lynx-js/tailwind-preset\`, \`@lynx-js/luna-tailwind\`, \`rsbuild-plugin-tailwindcss\`) wrapped in local copy-paste components under \`web/src/components/ui/\` (\`Button\`, \`Input\`, \`Switch\`, \`Card\`, \`Dialog\`, \`Sheet\`, \`Tabs\`, \`Toast\`). Pair with \`@lynx-js/react-use\` and \`@lynx-js/motion\`. NEVER upgrade to Tailwind v4 and NEVER import non-existent \`@angularlynx/*\` packages.
  2. **Aloka Value-Add Layer**: \`@aloka-lynx/ui\` provides pure-SVG Charts, Liquid Glass surfaces (\`GlassCard\`, \`GlassNavBar\`, \`GlassDock\`, \`GlassPillBar\`), \`LunaThemeProvider\` / \`useLunaTheme\`, and \`StickToEnd\` (AI streaming chat). \`@aloka-lynx/bridge/react\` provides thin runtime hooks (\`useTheme\`, \`useLocale\`, \`useViewport\`, \`useSafeArea\`, \`loadFont\`, \`prefetchResources\`, \`accessibility.announce\`).
- **Bundle Build & Sync**: \`web/lynx.config.ts\` uses \`pluginReactLynx({ engineVersion: '4.3.0', enableNewGesture: true })\` + \`pluginTailwindCSS({ config: './tailwind.config.ts' })\`, builds \`main.lynx.bundle\` & \`details.lynx.bundle\`, and automatically syncs \`web/dist/\` to:
  - \`android/app/src/main/assets/bundles/\`
  - \`ios/App/Bundles/\`
- **Unit Testing**: \`web/vitest.config.ts\` uses \`createAlokaVitestConfig()\` from \`@aloka-lynx/testing/vitest\` pinned to **\`vitest@^3.2.7\`** (do NOT upgrade to Vitest v4/v5) + \`@lynx-js/react/testing-library\` + \`installAlokaTestHost\` / \`resetAlokaTestHost\`.

## PrimJS, Keyboard & ReactLynx Iron Rules (Must Follow)

1. **No Browser DOM Assumptions**: Never access \`document\`, \`HTMLElement\`, or browser-only globals directly. Call \`installWebStandards()\` from \`@aloka-lynx/web-standards\` in entry files and use Lynx primitives (\`<view>\`, \`<text>\`, \`<image>\`, \`<scroll-view>\`, \`<list>\`).
2. **Android \`KeyboardAwareRoot\` vs \`?keyboardBehavior=resize\` Double-Shift Rule**: NEVER combine \`KeyboardAwareRoot\` with \`?keyboardBehavior=resize\` on fullscreen Android pages (causes 2x double-shifting). Use \`KeyboardAwareRoot\` for \`@lynx-js/lynx-ui\` input screens, and reserve \`?keyboardBehavior=resize\` strictly for plain pages without \`KeyboardAwareRoot\`.
3. **Strict Dual-Thread Boundary**: Background Thread (BTS) runs React reconciliation and JS business logic; Main Thread Script (\`'main thread'\`) handles synchronous gestures/animations. Never pass non-serializable closures or native handles directly across thread boundaries.
4. **Explicit Styles & PrimJS Safety**: Always put text color/size/weight directly on \`<text>\`, avoid inline \`flex: 1\` shorthand (use \`flexGrow: 1, flexShrink: 1, flexBasis: '0%'\`), never call \`new URL(...)\` before \`installWebStandards()\`, and keep safe-area insets via \`useSafeArea()\`.
5. **Two-Phase Privacy Compliance**: Never bypass \`LynxHost.prepare\` / \`LynxHost.activate\` with legacy \`LynxRouter.install\` or pre-initialize AMap/tracking before user consent.

## Mandatory Verification Before Finishing Any Change

\`\`\`bash
# 1. Typecheck, run Vitest suite, and build ReactLynx bundles (auto-syncs to Android & iOS)
cd web && pnpm typecheck && pnpm test && pnpm build

# 2. Run Aloka Lynx Doctor (strict + AI alignment check)
npx @aloka-lynx/doctor --dir . --strict --check-ai

# Machine-readable JSON output with targetFile & fixSnippet for automated remediation:
npx @aloka-lynx/doctor --dir . --strict --check-ai --json
\`\`\`

## Additional AI Resources

- Project Skill: \`.agents/skills/aloka-lynx/SKILL.md\`
- MCP Server: \`.mcp.json\` (\`aloka-lynx\` -> \`npx -y @aloka-lynx/mcp\`)
- Cursor Rules: \`.cursor/rules/aloka-lynx.mdc\`
`
}

function buildClaudeMd({ appName, packageId, urlScheme, features }) {
  return `# CLAUDE.md — ${appName}

This project uses **Aloka Lynx SDK v${SDK_VERSION}** (\`${packageId}\`, deep link: \`${urlScheme}://\`, features: \`${features.join(', ')}\`).

## Required Reading & Tooling

1. **Read \`AGENTS.md\` first** for this repository's exact Android/iOS/Web architecture, 2-layer UI system (\`@lynx-js/lynx-ui\` + Luna + Tailwind v3 in \`web/src/components/ui/\`; \`@aloka-lynx/ui\` for Charts, Liquid Glass, \`LunaThemeProvider\`, \`StickToEnd\`), Android keyboard double-shift rule, and privacy boundaries.
2. **Consult \`.agents/skills/aloka-lynx/SKILL.md\`** whenever adding a ReactLynx page, UI wrapper, native capability, CocoaPods subspec, Android permission, or iOS \`Info.plist\` usage description.
3. **Use the \`aloka-lynx\` MCP Server** preconfigured in \`.mcp.json\` (\`npx -y @aloka-lynx/mcp\`) to look up authoritative Aloka Lynx SDK APIs, native elements, and troubleshooting playbooks before guessing signatures.
4. **Always test and verify before concluding**:
   \`\`\`bash
   cd web && pnpm typecheck && pnpm test && pnpm build
   npx @aloka-lynx/doctor --dir . --strict --check-ai --json
   \`\`\`
   Keep \`tailwindcss@^3.4.17\` and \`vitest@^3.2.7\` pinned. If any doctor check fails, apply \`targetFile\` / \`fixSnippet\` and re-run until \`"ok": true\`.
`
}

function buildCursorRuleMdc({
  appName,
  packageId,
  packagePath,
  urlScheme,
  features,
  hasMap,
  hasWebgl,
  hasCapabilities,
}) {
  const shellSubspecs = getIosShellSubspecs(features)
  const capSubspecs = getIosCapacitorSubspecs(features)
  const webPackages = getWebAlokaPackages({ hasMap, hasWebgl, hasCapabilities })

  return `---
description: Aloka Lynx SDK v${SDK_VERSION} architecture, 2-layer UI (lynx-ui + Luna + Tailwind v3), PrimJS/ReactLynx constraints, Deep Link, native privacy compliance, Vitest 3 testing, and mandatory lynx-doctor checks for ${appName}.
alwaysApply: true
---

# ${appName} — Aloka Lynx SDK v${SDK_VERSION} Rules

- **Package / Bundle ID**: \`${packageId}\`
- **Deep Link URL Scheme**: \`${urlScheme}://\`
- **Aloka Lynx SDK**: \`v${SDK_VERSION}\` (\`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`)
- **Enabled Features**: \`${features.join(', ')}\`
- **Web Packages**: ${webPackages.map((p) => `\`${p}\``).join(', ')}
- **iOS Subspecs**: \`LynxShellKit\` [${shellSubspecs.map((s) => `\`${s}\``).join(', ')}]${hasCapabilities ? `; \`LynxCapacitorKit\` [${capSubspecs.map((s) => `\`${s}\``).join(', ')}]` : ''}

## Hard Constraints

1. **2-Layer UI Architecture**:
   - Use local Luna-styled wrappers in \`web/src/components/ui/\` built over official headless \`@lynx-js/lynx-ui\` + \`@lynx-js/luna-styles\` + Tailwind CSS **v3** (\`tailwindcss@^3.4.17\`, \`@lynx-js/tailwind-preset\`, \`@lynx-js/luna-tailwind\`). NEVER upgrade to Tailwind v4 and NEVER leave \`@lynx-js/lynx-ui\` primitives unstyled.
   - Use \`@aloka-lynx/ui\` for SVG Charts, Liquid Glass (\`GlassCard\`, \`GlassNavBar\`, \`GlassDock\`), \`LunaThemeProvider\`, and \`StickToEnd\`, and \`@aloka-lynx/bridge/react\` for \`useTheme\`, \`useLocale\`, \`useViewport\`, \`useSafeArea\`, \`loadFont\`, \`prefetchResources\`, \`accessibility.announce\`.
   - Keep \`enableNewGesture: true\` in \`web/lynx.config.ts\` and \`@types/react\` installed. Never import \`@angularlynx/*\`.
2. **Android Keyboard & Deep Link Rules**:
   - NEVER add \`android:windowSoftInputMode="adjustResize"\` to \`MainActivity\`, and NEVER combine \`KeyboardAwareRoot\` with \`?keyboardBehavior=resize\` (causes 2x double-shift on Android fullscreen pages).
   - Keep \`${urlScheme}://\` intent-filter in \`AndroidManifest.xml\` and forward \`LynxHost.onNewIntent(this, intent)\` in \`MainActivity.kt\` AFTER \`activateAfterPrivacyConsent()\`.
   - Lock Gradle via \`implementation(platform("com.aloka.lynx:lynx-bom:${SDK_VERSION}"))\`, maintain \`minSdk >= 26\`, NEVER export \`LynxShellActivity\`, and NEVER hardcode API keys.
3. **iOS Compliance & Deep Link**:
   - Keep \`use_frameworks! :linkage => :static\` in \`ios/Podfile\`, \`CFBundleURLTypes\` (\`${urlScheme}\`) in \`ios/App/Info.plist\`, and \`LynxHost.handleOpenURL(url)\` in \`ios/App/AppDelegate.swift\`.
   - Every enabled \`LynxCapacitorKit\` / \`LynxShellKit/Map\` subspec MUST have matching non-empty \`NS*UsageDescription\` keys in \`ios/App/Info.plist\` and a valid \`ios/App/PrivacyInfo.xcprivacy\`.
4. **Two-Phase Privacy Init**:
   - Android (\`android/app/src/main/java/${packagePath}/MainApplication.kt\`): \`LynxHost.prepare(this)\` before consent, \`LynxHost.activate(LynxPrivacyConsent(...))\` after consent.
   - iOS (\`ios/App/AppDelegate.swift\`): \`LynxHost.prepare { config in ... }\`${hasMap ? ' (use `config.amap(apiKey: key)`)' : ''} and \`LynxHost.activate(consent:)\`.
5. **Testing & Verification**:
   - Keep \`vitest@^3.2.7\` (do NOT upgrade to Vitest v4/v5) with \`@aloka-lynx/testing\` (\`createAlokaVitestConfig\`, \`installAlokaTestHost\`, \`resetAlokaTestHost\`).
   - Run \`cd web && pnpm typecheck && pnpm test && pnpm build\` and \`npx @aloka-lynx/doctor --dir . --strict --check-ai\` after edits.
`
}

function buildMcpJson() {
  return `${JSON.stringify(
    {
      mcpServers: {
        'aloka-lynx': {
          command: 'npx',
          args: ['-y', '@aloka-lynx/mcp'],
        },
      },
    },
    null,
    2,
  )}\n`
}

function buildProjectSkillMd({
  appName,
  packageId,
  packagePath,
  urlScheme,
  features,
  hasMap,
  hasWebgl,
  hasCapabilities,
  hasTracking,
}) {
  const shellSubspecs = getIosShellSubspecs(features)
  const capSubspecs = getIosCapacitorSubspecs(features)
  const webPackages = getWebAlokaPackages({ hasMap, hasWebgl, hasCapabilities })
  const usageKeys = getIosRequiredUsageKeys(features)
  const androidPermissions = getAndroidRequiredPermissions(features)

  const featureMatrixRows = SUPPORTED_FEATURES.map((f) => {
    const enabled = features.includes(f) ? 'Enabled' : 'Available'
    const iosSubspec =
      f === 'core'
        ? 'LynxShellKit/Core'
        : f === 'map'
          ? 'LynxShellKit/Map'
          : f === 'webgl'
            ? 'LynxShellKit/WebGL'
            : `LynxCapacitorKit/${IOS_CAPACITOR_SUBSPEC_BY_FEATURE[f]}`
    const plistKeys = (IOS_KEYS_BY_FEATURE[f] ?? []).join(', ') || 'None'
    const androidPerms = (ANDROID_PERMISSIONS_BY_FEATURE[f] ?? []).join(', ') || 'INTERNET'
    return `| \`${f}\` | ${enabled} | \`${iosSubspec}\` | ${plistKeys} | ${androidPerms} |`
  }).join('\n')

  return `---
name: aloka-lynx
description: Project-specific Aloka Lynx SDK v${SDK_VERSION} skill for ${appName} (${packageId}). Use when adding ReactLynx pages, Luna UI components, Vitest tests, Deep Links, native capabilities, CocoaPods subspecs, Android permissions, or running lynx-doctor checks.
---

# ${appName} — Aloka Lynx Project Skill (v${SDK_VERSION})

- **SDK Version**: \`Aloka Lynx SDK v${SDK_VERSION}\` (\`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`)
- **Package / Bundle ID**: \`${packageId}\`
- **Deep Link URL Scheme**: \`${urlScheme}://\`
- **Enabled Features**: \`${features.join(', ')}\`

## 1. Enabled Features & Current Project Inventory

| Layer | Configuration |
| --- | --- |
| Web (\`web/package.json\`) | ${webPackages.map((p) => `\`${p}@^${SDK_VERSION}\``).join(', ')}, \`@lynx-js/lynx-ui\`, \`@lynx-js/luna-styles\`, \`tailwindcss@^3.4.17\`, \`vitest@^3.2.7\`, \`@aloka-lynx/testing@^${SDK_VERSION}\` |
| Android (\`android/app/build.gradle.kts\`) | \`com.aloka.lynx:lynx-bom:${SDK_VERSION}\`, \`lynx-shell-android\`${hasMap ? ', `lynx-map-android`' : ''}${hasCapabilities ? ', `lynx-capacitor-android`' : ''} |
| Android (\`AndroidManifest.xml\`) | ${androidPermissions.map((p) => `\`${p}\``).join(', ')}; Deep Link \`${urlScheme}://\` |
| iOS (\`ios/Podfile\`) | \`LynxShellKit\` [\`${shellSubspecs.join('`, `')}\`]${hasCapabilities ? `; \`LynxCapacitorKit\` [\`${capSubspecs.join('`, `')}\`]` : ''} |
| iOS (\`ios/App/Info.plist\`) | Deep Link \`${urlScheme}://\`; ${usageKeys.length > 0 ? usageKeys.map((k) => `\`${k}\``).join(', ') : 'Zero sensitive usage descriptions'} |
| iOS (\`PrivacyInfo.xcprivacy\`) | \`NSPrivacyTracking = ${hasTracking}\` |

### 2-Layer UI Architecture & Keyboard Rule

- **Layer 1 (General UI)**: \`@lynx-js/lynx-ui\` headless primitives + \`@lynx-js/luna-styles\` + Tailwind v3 (\`@lynx-js/tailwind-preset\`, \`@lynx-js/luna-tailwind\`) wrapped locally in \`web/src/components/ui/\` (\`Button\`, \`Input\`, \`Switch\`, \`Card\`, \`Dialog\`, \`Sheet\`, \`Tabs\`, \`Toast\`).
- **Layer 2 (Aloka Value-Add)**: \`@aloka-lynx/ui\` (SVG Charts, Liquid Glass, \`LunaThemeProvider\`, \`StickToEnd\`) + \`@aloka-lynx/bridge/react\` (\`useTheme\`, \`useLocale\`, \`useViewport\`, \`useSafeArea\`, \`loadFont\`, \`prefetchResources\`, \`accessibility.announce\`).
- **Android Keyboard Double-Shift Rule**: NEVER combine \`KeyboardAwareRoot\` with \`?keyboardBehavior=resize\` (causes 2x double-shifting on Android fullscreen pages), and NEVER add \`android:windowSoftInputMode="adjustResize"\` to \`MainActivity\`.

### Feature -> Native Subspec & Permission Quick Reference

| Feature | Status | iOS Subspec | Required iOS \`Info.plist\` Keys | Android Permissions |
| --- | --- | --- | --- | --- |
${featureMatrixRows}

## 2. Adding a New ReactLynx Page (\`web/\`)

1. Create a new entry file, e.g. \`web/src/profile.tsx\`:
   \`\`\`tsx
   import './styles/theme.css'
   import { installWebStandards } from '@aloka-lynx/web-standards'
   import { back } from '@aloka-lynx/bridge'
   import { useSafeArea } from '@aloka-lynx/bridge/react'
   import { LunaThemeProvider } from '@aloka-lynx/ui'
   import { root } from '@lynx-js/react'
   import { Button } from './components/ui/index.js'

   installWebStandards()

   function ProfilePage() {
     const insets = useSafeArea()
     return (
       <view
         className="bg-canvas flex flex-col gap-4 px-5"
         style={{ minHeight: '100vh', paddingTop: \`\${Math.max(insets.top, 24)}px\` }}
       >
         <text className="text-2xl font-bold text-content">Profile</text>
         <Button onClick={() => back()}>Back</Button>
       </view>
     )
   }

   root.render(
     <LunaThemeProvider palette="luna">
       <ProfilePage />
     </LunaThemeProvider>,
   )
   \`\`\`
2. Register the entry in \`web/lynx.config.ts\` under \`source.entry\`:
   \`\`\`ts
   source: {
     entry: {
       main: './src/index.tsx',
       details: './src/details.tsx',
       profile: './src/profile.tsx',
     },
   }
   \`\`\`
3. Run \`cd web && pnpm typecheck && pnpm test && pnpm build\`. The built \`profile.lynx.bundle\` is automatically synced into \`android/app/src/main/assets/bundles/\` and \`ios/App/Bundles/\`.
4. Navigate via \`navigate({ path: 'profile.lynx.bundle' })\` from \`@aloka-lynx/bridge\` or deep link \`${urlScheme}://\`.

## 3. Adding a New Native Capability / Subspec / Permission

When enabling a feature that is currently \`Available\` in the table above, update **all four layers** atomically:

1. **Web (\`web/package.json\`)**:
   - For \`map\`: add \`"@aloka-lynx/map": "^${SDK_VERSION}"\`.
   - For \`webgl\`: add \`"@aloka-lynx/canvas": "^${SDK_VERSION}"\`.
   - For any capability (\`media\`, \`location\`, \`biometrics\`, \`bluetooth\`, \`nfc\`, \`contacts\`, \`accounts\`, \`tracking\`): add \`"@aloka-lynx/capabilities": "^${SDK_VERSION}"\`.
2. **Android**:
   - \`android/app/build.gradle.kts\`: add \`implementation("com.aloka.lynx:lynx-map-android")\` or \`implementation("com.aloka.lynx:lynx-capacitor-android")\` (version inherited from \`lynx-bom:${SDK_VERSION}\`).
   - \`android/app/src/main/AndroidManifest.xml\`: add the required \`<uses-permission>\` lines from the table above.
   - \`android/app/src/main/java/${packagePath}/MainApplication.kt\`: enable \`map = true\` / \`capabilities = true\` in \`LynxPrivacyConsent(...)\` (only after user consent).
3. **iOS**:
   - \`ios/Podfile\`: append the subspec to \`LynxShellKit\` or \`LynxCapacitorKit\` (keep \`use_frameworks! :linkage => :static\` and \`~> ${SDK_VERSION}\`).
   - \`ios/App/Info.plist\`: add every required non-empty \`NS*UsageDescription\` key from the table above (missing keys cause App Store ITMS-90683 rejection).
   - \`ios/App/PrivacyInfo.xcprivacy\`: set \`NSPrivacyTracking\` to \`<true/>\` if enabling \`tracking\`.
   - \`ios/App/AppDelegate.swift\`: pass \`config.amap(apiKey: key)\` inside \`LynxHost.prepare\` if enabling \`map\`, and update \`LynxPrivacyConsent(core: true, ota: true, map: ..., capabilities: ...)\`.
4. **Keep AI Docs Synced**: update the enabled features and inventory in \`AGENTS.md\`, \`CLAUDE.md\`, \`.cursor/rules/aloka-lynx.mdc\`, and this \`SKILL.md\`.

## 4. Unit Testing & Self-Healing Doctor Loop

\`\`\`bash
cd web && pnpm test
npx @aloka-lynx/doctor --dir . --strict --check-ai --json
\`\`\`

Keep \`vitest@^3.2.7\` (compatible with \`@lynx-js/react/testing-library\`) and \`@aloka-lynx/testing\`. For each \`FAIL\` or \`WARN\` check in the JSON output, inspect \`targetFile\` and apply \`fixSnippet\`, then re-run until \`"ok": true\`.
`
}

function buildRootReadme({ appName, packageId, urlScheme, features, includeAi }) {
  const aiSection = includeAi
    ? `
## AI / Agent Collaboration (Enabled by Default)

- \`AGENTS.md\` — Project-tailored architecture, 2-layer UI system, PrimJS & keyboard rules, and verification commands
- \`CLAUDE.md\` — Claude Code quick-entry guide
- \`.cursor/rules/aloka-lynx.mdc\` — Always-applied Cursor project rules
- \`.mcp.json\` — Preconfigured \`aloka-lynx\` MCP Server (\`@aloka-lynx/mcp\`)
- \`.agents/skills/aloka-lynx/SKILL.md\` — Project-level Agent Skill for pages, UI wrappers & native capabilities
`
    : ''

  return `# ${appName}

Scaffolded with \`create-aloka-lynx\` (Aloka Lynx SDK \`v${SDK_VERSION}\`, \`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`).

- **Application / Bundle ID**: \`${packageId}\`
- **Deep Link URL Scheme**: \`${urlScheme}://\`
- **Enabled Features**: \`${features.join(', ')}\`

## Directory Structure

- \`web/\` — ReactLynx TypeScript bundle project (\`@lynx-js/lynx-ui\` + Luna + Tailwind v3 in \`src/components/ui/\`, multi-entry \`main\` + \`details\` bundles, Vitest 3 + \`@aloka-lynx/testing\`)
- \`android/\` — Kotlin Android host consuming \`com.aloka.lynx:lynx-bom:${SDK_VERSION}\`, \`LynxHost.prepare/activate\`, and \`${urlScheme}://\` Deep Link forwarding
- \`ios/\` — Swift iOS host consuming modular \`LynxShellKit\` / \`LynxCapacitorKit\` CocoaPods subspecs and \`${urlScheme}://\` \`LynxHost.handleOpenURL\`
${aiSection}
## Quick Start

\`\`\`bash
# 1. Install, typecheck, run unit tests, and build web bundles (auto-syncs to android/ + ios/)
cd web && pnpm install && pnpm typecheck && pnpm test && pnpm build

# 2. Run static compliance & version doctor
npx @aloka-lynx/doctor --dir . --strict${includeAi ? ' --check-ai' : ''}
\`\`\`
`
}

export function scaffoldProject({ targetDir, name, packageId, features, includeAi = true }) {
  if (!targetDir || !String(targetDir).trim()) {
    throw new Error('Target directory is required.')
  }

  const resolvedDir = path.resolve(targetDir)
  const resolvedName = (name && String(name).trim()) || deriveAppName(resolvedDir)
  const slug = deriveSlug(resolvedName)
  const urlScheme = deriveUrlScheme(slug)
  const resolvedPackage = validatePackageId(packageId || `com.aloka.${slug.replace(/-/g, '')}`)
  const resolvedFeatures = normalizeFeatures(features)
  const resolvedIncludeAi = includeAi !== false

  const hasMap = resolvedFeatures.includes('map')
  const hasWebgl = resolvedFeatures.includes('webgl')
  const hasTracking = resolvedFeatures.includes('tracking')
  const hasCapabilities = CAPABILITY_FEATURES.some((f) => resolvedFeatures.includes(f))
  const packagePath = resolvedPackage.replace(/\./g, '/')

  fs.mkdirSync(resolvedDir, { recursive: true })

  const files = []
  // Android
  files.push(
    writeProjectFile(
      resolvedDir,
      'android/settings.gradle.kts',
      buildAndroidSettingsGradle(resolvedName),
    ),
  )
  files.push(writeProjectFile(resolvedDir, 'android/build.gradle.kts', buildAndroidRootGradle()))
  files.push(
    writeProjectFile(resolvedDir, 'android/gradle.properties', buildAndroidGradleProperties()),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'android/app/build.gradle.kts',
      buildAndroidAppGradle({ packageId: resolvedPackage, hasMap, hasCapabilities }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      `android/app/src/main/java/${packagePath}/MainApplication.kt`,
      buildAndroidMainApplication({ packageId: resolvedPackage, hasMap, hasCapabilities }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      `android/app/src/main/java/${packagePath}/MainActivity.kt`,
      buildAndroidMainActivity({ packageId: resolvedPackage }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'android/app/src/main/AndroidManifest.xml',
      buildAndroidManifest({ appName: resolvedName, features: resolvedFeatures, urlScheme }),
    ),
  )
  files.push(
    writeProjectFile(resolvedDir, 'android/app/proguard-rules.pro', buildAndroidProguardRules()),
  )
  fs.mkdirSync(path.join(resolvedDir, 'android/app/src/main/assets/bundles'), { recursive: true })

  // iOS
  files.push(
    writeProjectFile(
      resolvedDir,
      'ios/Podfile',
      buildIosPodfile({ appName: resolvedName, features: resolvedFeatures, hasCapabilities }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'ios/App/Info.plist',
      buildIosInfoPlist({
        appName: resolvedName,
        packageId: resolvedPackage,
        features: resolvedFeatures,
        urlScheme,
      }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'ios/App/PrivacyInfo.xcprivacy',
      buildIosPrivacyManifest({ hasTracking }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'ios/App/AppDelegate.swift',
      buildIosAppDelegate({ hasMap, hasCapabilities }),
    ),
  )
  fs.mkdirSync(path.join(resolvedDir, 'ios/App/Bundles'), { recursive: true })

  // Web
  files.push(
    writeProjectFile(
      resolvedDir,
      'web/package.json',
      buildWebPackageJson({ slug, hasMap, hasWebgl, hasCapabilities }),
    ),
  )
  files.push(writeProjectFile(resolvedDir, 'web/tsconfig.json', buildWebTsconfig()))
  files.push(writeProjectFile(resolvedDir, 'web/tailwind.config.ts', buildWebTailwindConfig()))
  files.push(writeProjectFile(resolvedDir, 'web/lynx.config.ts', buildWebLynxConfig()))
  files.push(writeProjectFile(resolvedDir, 'web/vitest.config.ts', buildWebVitestConfig()))
  files.push(writeProjectFile(resolvedDir, 'web/src/env.d.ts', buildWebEnvDts()))
  files.push(writeProjectFile(resolvedDir, 'web/src/styles/theme.css', buildWebThemeCss()))

  // Local Luna-styled UI component wrappers over @lynx-js/lynx-ui
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Button.tsx', buildUiButtonTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Input.tsx', buildUiInputTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Switch.tsx', buildUiSwitchTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Card.tsx', buildUiCardTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Dialog.tsx', buildUiDialogTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Sheet.tsx', buildUiSheetTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Tabs.tsx', buildUiTabsTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/Toast.tsx', buildUiToastTsx()))
  files.push(writeProjectFile(resolvedDir, 'web/src/components/ui/index.ts', buildUiIndexTs()))

  // Web entries & starter Vitest suite
  files.push(writeProjectFile(resolvedDir, 'web/src/index.tsx', buildWebIndexTsx()))
  files.push(
    writeProjectFile(
      resolvedDir,
      'web/src/App.tsx',
      buildWebAppTsx({
        appName: resolvedName,
        packageId: resolvedPackage,
        features: resolvedFeatures,
        urlScheme,
      }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'web/src/details.tsx',
      buildWebDetailsTsx({ appName: resolvedName }),
    ),
  )
  files.push(
    writeProjectFile(
      resolvedDir,
      'web/src/__tests__/App.test.tsx',
      buildWebAppTestTsx({ appName: resolvedName }),
    ),
  )

  // AI / Agent collaboration files (default enabled, disable via --no-ai)
  if (resolvedIncludeAi) {
    files.push(
      writeProjectFile(
        resolvedDir,
        'AGENTS.md',
        buildAgentsMd({
          appName: resolvedName,
          packageId: resolvedPackage,
          packagePath,
          urlScheme,
          features: resolvedFeatures,
          hasMap,
          hasWebgl,
          hasCapabilities,
          hasTracking,
        }),
      ),
    )
    files.push(
      writeProjectFile(
        resolvedDir,
        'CLAUDE.md',
        buildClaudeMd({
          appName: resolvedName,
          packageId: resolvedPackage,
          urlScheme,
          features: resolvedFeatures,
        }),
      ),
    )
    files.push(
      writeProjectFile(
        resolvedDir,
        '.cursor/rules/aloka-lynx.mdc',
        buildCursorRuleMdc({
          appName: resolvedName,
          packageId: resolvedPackage,
          packagePath,
          urlScheme,
          features: resolvedFeatures,
          hasMap,
          hasWebgl,
          hasCapabilities,
        }),
      ),
    )
    files.push(writeProjectFile(resolvedDir, '.mcp.json', buildMcpJson()))
    files.push(
      writeProjectFile(
        resolvedDir,
        '.agents/skills/aloka-lynx/SKILL.md',
        buildProjectSkillMd({
          appName: resolvedName,
          packageId: resolvedPackage,
          packagePath,
          urlScheme,
          features: resolvedFeatures,
          hasMap,
          hasWebgl,
          hasCapabilities,
          hasTracking,
        }),
      ),
    )
  }

  // Root README
  files.push(
    writeProjectFile(
      resolvedDir,
      'README.md',
      buildRootReadme({
        appName: resolvedName,
        packageId: resolvedPackage,
        urlScheme,
        features: resolvedFeatures,
        includeAi: resolvedIncludeAi,
      }),
    ),
  )

  return {
    targetDir: resolvedDir,
    name: resolvedName,
    packageId: resolvedPackage,
    urlScheme,
    features: resolvedFeatures,
    includeAi: resolvedIncludeAi,
    sdkVersion: SDK_VERSION,
    files,
  }
}
