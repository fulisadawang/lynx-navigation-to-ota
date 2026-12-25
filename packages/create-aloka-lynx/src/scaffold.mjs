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
  map: 'AMap native map element, markers, search & location (@aloka/lynx-map)',
  webgl: 'Canvas 2D & WebGL2 / ANGLE Metal runtime (@aloka/lynx-canvas)',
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
  const pkgs = ['@aloka/lynx-bridge', '@aloka/lynx-ui', '@aloka/lynx-web-standards']
  if (hasCapabilities) pkgs.push('@aloka/lynx-capabilities')
  if (hasWebgl) pkgs.push('@aloka/lynx-canvas')
  if (hasMap) pkgs.push('@aloka/lynx-map')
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

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.aloka.lynx.LynxHost

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        (application as MainApplication).activateAfterPrivacyConsent()
        LynxHost.open(this, "hybrid://lynxview_page?bundle=main.lynx.bundle")
    }
}
`
}

function buildAndroidManifest({ appName, features }) {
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

function buildIosInfoPlist({ appName, packageId, features }) {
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
}
`
}

function buildWebPackageJson({ slug, hasMap, hasWebgl, hasCapabilities }) {
  const dependencies = {
    '@aloka/lynx-bridge': `^${SDK_VERSION}`,
    '@aloka/lynx-ui': `^${SDK_VERSION}`,
    '@aloka/lynx-web-standards': `^${SDK_VERSION}`,
    '@lynx-js/react': '0.130.0',
  }
  if (hasCapabilities) dependencies['@aloka/lynx-capabilities'] = `^${SDK_VERSION}`
  if (hasWebgl) dependencies['@aloka/lynx-canvas'] = `^${SDK_VERSION}`
  if (hasMap) dependencies['@aloka/lynx-map'] = `^${SDK_VERSION}`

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
      },
      dependencies: sortedDeps,
      devDependencies: {
        '@lynx-js/react-rsbuild-plugin': '0.22.7',
        '@lynx-js/rspeedy': '0.19.3',
        '@lynx-js/types': '4.4.2',
        typescript: '5.9.3',
      },
      overrides: {
        '@lynx-js/tasm': '0.0.55',
      },
      pnpm: {
        overrides: {
          '@lynx-js/tasm': '0.0.55',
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

function buildWebLynxConfig() {
  return `import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from '@lynx-js/rspeedy'
import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'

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
    },
  },
  output: {
    assetPrefix: 'asset:///bundles/',
    filename: {
      bundle: '[name].lynx.bundle',
    },
  },
  plugins: [
    pluginReactLynx({ engineVersion: '4.1.0' }),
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

function buildWebIndexTsx() {
  return `import { root } from '@lynx-js/react'
import { App } from './App.js'

root.render(<App />)
`
}

function buildWebAppTsx({ appName, packageId, features }) {
  const featureBadges = JSON.stringify(features)
  return `import { useEffect, useState } from '@lynx-js/react'
import { assertNativeSdkCompatibility, getSafeAreaInsetsFromGlobalProps } from '@aloka/lynx-bridge'

const ENABLED_FEATURES: readonly string[] = ${featureBadges}

export function App() {
  const [sdkStatus, setSdkStatus] = useState('Checking native SDK compatibility...')
  const insets = getSafeAreaInsetsFromGlobalProps()

  useEffect(() => {
    void assertNativeSdkCompatibility({ throwOnMismatch: false }).then((report) => {
      setSdkStatus(
        report.compatible
          ? \`Native SDK OK (\${report.detectedVersion ?? 'unreported'} satisfies \${report.expectedRange})\`
          : \`SDK mismatch: \${report.reason ?? report.expectedRange}\`,
      )
    })
  }, [])

  return (
    <view
      style={{
        display: 'flex',
        flexDirection: 'column',
        paddingTop: \`\${Math.max(insets.top, 24)}px\`,
        paddingLeft: '20px',
        paddingRight: '20px',
        paddingBottom: \`\${Math.max(insets.bottom, 24)}px\`,
        backgroundColor: '#0f172a',
        minHeight: '100vh',
      }}
    >
      <text style={{ color: '#f8fafc', fontSize: '24px', fontWeight: '700' }}>
        ${appName}
      </text>
      <text style={{ color: '#94a3b8', fontSize: '13px', marginTop: '6px' }}>
        ${packageId} · Aloka Lynx SDK v${SDK_VERSION}
      </text>
      <view
        style={{
          marginTop: '20px',
          padding: '14px',
          borderRadius: '14px',
          backgroundColor: '#1e293b',
        }}
      >
        <text style={{ color: '#38bdf8', fontSize: '13px' }}>{sdkStatus}</text>
        <text style={{ color: '#cbd5e1', fontSize: '12px', marginTop: '8px' }}>
          Enabled features: {ENABLED_FEATURES.join(', ')}
        </text>
      </view>
    </view>
  )
}
`
}

function buildAgentsMd({
  appName,
  packageId,
  packagePath,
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
- **Aloka Lynx SDK**: \`v${SDK_VERSION}\` (\`com.aloka.lynx\`, \`${PEER_NATIVE_SDK_RANGE}\`)
- **Enabled Features (\`--features\`)**: \`${features.join(', ')}\`

### Active Features
${featureBullets}

## Architecture & Key File Locations

### 1. Android Host (\`android/\`)
- **Privacy Stage 0 & Stage 1 Entry**: \`${mainAppPath}\`
  - \`LynxHost.prepare(this)\` runs in \`Application.onCreate()\` (memory-only: 0 I/O, 0 network, 0 SDK pre-init).
  - \`LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = ${hasMap}, capabilities = ${hasCapabilities}))\` MUST only run after user privacy consent.
- **Page Launch Entry**: \`${mainActivityPath}\` (\`LynxHost.open(this, "hybrid://lynxview_page?bundle=main.lynx.bundle")\`)
- **Gradle Config**: \`android/app/build.gradle.kts\` (\`minSdk = 26\`, Java 17)
${androidDeps}
- **Manifest**: \`android/app/src/main/AndroidManifest.xml\`
  - Declared permissions: \`${androidPermissions.join(', ')}\`
  - **Security Red Line**: NEVER set \`android:exported="true"\` on \`LynxShellActivity\`.
  - **Secret Red Line**: NEVER hardcode AMap or third-party API Keys in \`AndroidManifest.xml\`, Gradle, or Kotlin source (inject via \`AMAP_API_KEY\` env var or gitignored \`local.properties\`).

### 2. iOS Host (\`ios/\`)
- **Privacy Stage 0 & Stage 1 Entry**: \`ios/App/AppDelegate.swift\`
  - \`LynxHost.prepare { config in ... }\` (${hasMap ? 'reads `AMAP_API_KEY` from Info.plist and passes via `config.amap(apiKey: key)`' : 'pure memory-only setup, no map key needed'}).
  - \`LynxHost.activate(consent: LynxPrivacyConsent(core: true, ota: true, map: ${hasMap}, capabilities: ${hasCapabilities}))\` after user privacy consent.
  - \`LynxHost.open(url: "hybrid://lynxview_page?bundle=main.lynx.bundle", from: navigationController)\`.
- **CocoaPods**: \`ios/Podfile\` (MUST keep \`use_frameworks! :linkage => :static\`)
${iosPodLines}
- **Permissions & Privacy**:
  - \`ios/App/Info.plist\`: ${usageKeys.length > 0 ? usageKeys.map((k) => `\`${k}\``).join(', ') : 'None required (Core-only mode)'}
  - \`ios/App/PrivacyInfo.xcprivacy\`: \`NSPrivacyTracking = ${hasTracking}\`

### 3. ReactLynx Web Workspace (\`web/\`)
- **Enabled \`@aloka/lynx-*\` Packages** (\`web/package.json\`):
${webPkgLines}
- **Bundle Build & Sync**: \`web/lynx.config.ts\` builds \`[name].lynx.bundle\` and automatically syncs \`web/dist/\` to:
  - \`android/app/src/main/assets/bundles/\`
  - \`ios/App/Bundles/\`

## PrimJS & ReactLynx Iron Rules (Must Follow)

1. **No Browser DOM Assumptions**: Never access \`document\`, \`HTMLElement\`, or browser-only globals directly. Use Lynx primitives (\`<view>\`, \`<text>\`, \`<image>\`, \`<scroll-view>\`, \`<list>\`) and \`@aloka/lynx-web-standards\` polyfills (\`URL\`, \`TextEncoder\`, \`fetch\`, storage).
2. **Strict Dual-Thread Boundary**: Background Thread (BTS) runs React reconciliation and JS business logic; Main Thread Script (\`'main thread'\`) handles synchronous gestures/animations. Never pass non-serializable closures or native handles directly across thread boundaries.
3. **Explicit Styles & Units**: Lynx does not inherit text styles from parent \`<view>\` to child \`<text>\` reliably like web CSS; always put \`color\`, \`fontSize\`, and \`fontWeight\` directly on \`<text>\`, and use explicit units (\`px\`, \`rpx\`, \`%\`, \`vh\`).
4. **PrimJS Runtime Caution**: Avoid relying on V8-only regex lookbehinds, Node built-ins inside bundle code, or large synchronous JSON parsing on main thread. Always guard native module calls and keep safe-area insets via \`getSafeAreaInsetsFromGlobalProps()\`.
5. **Two-Phase Privacy Compliance**: Never bypass \`LynxHost.prepare\` / \`LynxHost.activate\` with legacy \`LynxRouter.install\` or pre-initialize AMap/tracking before user consent.

## Mandatory Verification Before Finishing Any Change

\`\`\`bash
# 1. Typecheck & build ReactLynx bundles (auto-syncs to Android & iOS)
cd web && pnpm typecheck && pnpm build

# 2. Run Aloka Lynx Doctor (strict + AI alignment check)
npx @aloka/lynx-doctor --dir . --strict --check-ai

# Machine-readable JSON output with targetFile & fixSnippet for automated remediation:
npx @aloka/lynx-doctor --dir . --strict --check-ai --json
\`\`\`

## Additional AI Resources

- Project Skill: \`.agents/skills/aloka-lynx/SKILL.md\`
- MCP Server: \`.mcp.json\` (\`aloka-lynx\` -> \`npx -y @aloka/lynx-mcp\`)
- Cursor Rules: \`.cursor/rules/aloka-lynx.mdc\`
`
}

function buildClaudeMd({ appName, packageId, features }) {
  return `# CLAUDE.md — ${appName}

This project uses **Aloka Lynx SDK v${SDK_VERSION}** (\`${packageId}\`, features: \`${features.join(', ')}\`).

## Required Reading & Tooling

1. **Read \`AGENTS.md\` first** for this repository's exact Android/iOS/Web architecture, file paths, PrimJS rules, and privacy boundaries.
2. **Consult \`.agents/skills/aloka-lynx/SKILL.md\`** whenever adding a ReactLynx page, native capability, CocoaPods subspec, Android permission, or iOS \`Info.plist\` usage description.
3. **Use the \`aloka-lynx\` MCP Server** preconfigured in \`.mcp.json\` (\`npx -y @aloka/lynx-mcp\`) to look up authoritative Aloka Lynx SDK APIs, native elements, and troubleshooting playbooks before guessing signatures.
4. **Always verify before concluding**:
   \`\`\`bash
   npx @aloka/lynx-doctor --dir . --strict --check-ai --json
   \`\`\`
   If any check fails, apply the returned \`targetFile\` and \`fixSnippet\` and re-run until \`"ok": true\`.
`
}

function buildCursorRuleMdc({
  appName,
  packageId,
  packagePath,
  features,
  hasMap,
  hasWebgl,
  hasCapabilities,
}) {
  const shellSubspecs = getIosShellSubspecs(features)
  const capSubspecs = getIosCapacitorSubspecs(features)
  const webPackages = getWebAlokaPackages({ hasMap, hasWebgl, hasCapabilities })

  return `---
description: Aloka Lynx SDK v${SDK_VERSION} architecture, PrimJS/ReactLynx constraints, native privacy compliance, and mandatory lynx-doctor checks for ${appName}.
alwaysApply: true
---

# ${appName} — Aloka Lynx SDK v${SDK_VERSION} Rules

- **Package / Bundle ID**: \`${packageId}\`
- **Aloka Lynx SDK**: \`v${SDK_VERSION}\` (\`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`)
- **Enabled Features**: \`${features.join(', ')}\`
- **Web Packages**: ${webPackages.map((p) => `\`${p}\``).join(', ')}
- **iOS Subspecs**: \`LynxShellKit\` [${shellSubspecs.map((s) => `\`${s}\``).join(', ')}]${hasCapabilities ? `; \`LynxCapacitorKit\` [${capSubspecs.map((s) => `\`${s}\``).join(', ')}]` : ''}

## Hard Constraints

1. **Two-Phase Privacy Init**:
   - Android (\`android/app/src/main/java/${packagePath}/MainApplication.kt\`): keep \`LynxHost.prepare(this)\` before consent and \`LynxHost.activate(LynxPrivacyConsent(...))\` after consent. Never bypass with legacy \`LynxRouter.install\`.
   - iOS (\`ios/App/AppDelegate.swift\`): keep \`LynxHost.prepare { config in ... }\`${hasMap ? ' (use `config.amap(apiKey: key)`)' : ''} and \`LynxHost.activate(consent:)\`.
2. **Android Compliance**:
   - Lock dependencies via \`implementation(platform("com.aloka.lynx:lynx-bom:${SDK_VERSION}"))\`.
   - Maintain \`minSdk >= 26\`.
   - Never set \`android:exported="true"\` on \`LynxShellActivity\`.
   - Never hardcode AMap or third-party API keys in source, Gradle, or \`AndroidManifest.xml\`.
3. **iOS Compliance**:
   - Keep \`use_frameworks! :linkage => :static\` in \`ios/Podfile\`.
   - Every enabled \`LynxCapacitorKit\` / \`LynxShellKit/Map\` subspec MUST have matching non-empty \`NS*UsageDescription\` keys in \`ios/App/Info.plist\` and a valid \`ios/App/PrivacyInfo.xcprivacy\`.
4. **PrimJS / ReactLynx**:
   - Use Lynx tags (\`<view>\`, \`<text>\`, \`<image>\`, \`<scroll-view>\`) instead of HTML DOM tags.
   - Put text styles directly on \`<text>\` and use \`@aloka/lynx-web-standards\` for web standard APIs.
5. **Verification & Context**:
   - Read \`AGENTS.md\` and \`.agents/skills/aloka-lynx/SKILL.md\`, and query the \`aloka-lynx\` MCP server from \`.mcp.json\`.
   - Run \`npx @aloka/lynx-doctor --dir . --strict --check-ai\` after edits and resolve all failures/warnings.
`
}

function buildMcpJson() {
  return `${JSON.stringify(
    {
      mcpServers: {
        'aloka-lynx': {
          command: 'npx',
          args: ['-y', '@aloka/lynx-mcp'],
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
description: Project-specific Aloka Lynx SDK v${SDK_VERSION} skill for ${appName} (${packageId}). Use when adding ReactLynx pages, wiring native capabilities, updating CocoaPods subspecs or Android permissions, or running lynx-doctor self-healing checks.
---

# ${appName} — Aloka Lynx Project Skill (v${SDK_VERSION})

- **SDK Version**: \`Aloka Lynx SDK v${SDK_VERSION}\` (\`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`)
- **Package / Bundle ID**: \`${packageId}\`
- **Enabled Features**: \`${features.join(', ')}\`

## 1. Enabled Features & Current Project Inventory

| Layer | Configuration |
| --- | --- |
| Web (\`web/package.json\`) | ${webPackages.map((p) => `\`${p}@^${SDK_VERSION}\``).join(', ')} |
| Android (\`android/app/build.gradle.kts\`) | \`com.aloka.lynx:lynx-bom:${SDK_VERSION}\`, \`lynx-shell-android\`${hasMap ? ', `lynx-map-android`' : ''}${hasCapabilities ? ', `lynx-capacitor-android`' : ''} |
| Android (\`AndroidManifest.xml\`) | ${androidPermissions.map((p) => `\`${p}\``).join(', ')} |
| iOS (\`ios/Podfile\`) | \`LynxShellKit\` [\`${shellSubspecs.join('`, `')}\`]${hasCapabilities ? `; \`LynxCapacitorKit\` [\`${capSubspecs.join('`, `')}\`]` : ''} |
| iOS (\`ios/App/Info.plist\`) | ${usageKeys.length > 0 ? usageKeys.map((k) => `\`${k}\``).join(', ') : 'Zero sensitive usage descriptions'} |
| iOS (\`PrivacyInfo.xcprivacy\`) | \`NSPrivacyTracking = ${hasTracking}\` |

### Feature -> Native Subspec & Permission Quick Reference

| Feature | Status | iOS Subspec | Required iOS \`Info.plist\` Keys | Android Permissions |
| --- | --- | --- | --- | --- |
${featureMatrixRows}

## 2. Adding a New ReactLynx Page (\`web/\`)

1. Create a new entry directory, e.g. \`web/src/pages/detail/index.tsx\`:
   \`\`\`tsx
   import { root } from '@lynx-js/react'
   import { getSafeAreaInsetsFromGlobalProps } from '@aloka/lynx-bridge'

   function DetailPage() {
     const insets = getSafeAreaInsetsFromGlobalProps()
     return (
       <view style={{ paddingTop: \`\${Math.max(insets.top, 24)}px\`, paddingLeft: '16px', paddingRight: '16px' }}>
         <text style={{ fontSize: '20px', fontWeight: '700', color: '#0f172a' }}>Detail</text>
       </view>
     )
   }

   root.render(<DetailPage />)
   \`\`\`
2. Register the entry in \`web/lynx.config.ts\` under \`source.entry\`:
   \`\`\`ts
   source: {
     entry: {
       main: './src/index.tsx',
       detail: './src/pages/detail/index.tsx',
     },
   }
   \`\`\`
3. Run \`cd web && pnpm typecheck && pnpm build\`. The built \`detail.lynx.bundle\` is automatically synced into \`android/app/src/main/assets/bundles/\` and \`ios/App/Bundles/\`.
4. Navigate to the new page via \`hybrid://lynxview_page?bundle=detail.lynx.bundle\` (from JS via \`@aloka/lynx-bridge\` or native via \`LynxHost.open\`).

## 3. Adding a New Native Capability / Subspec / Permission

When enabling a feature that is currently \`Available\` in the table above, update **all four layers** atomically:

1. **Web (\`web/package.json\`)**:
   - For \`map\`: add \`"@aloka/lynx-map": "^${SDK_VERSION}"\`.
   - For \`webgl\`: add \`"@aloka/lynx-canvas": "^${SDK_VERSION}"\`.
   - For any capability (\`media\`, \`location\`, \`biometrics\`, \`bluetooth\`, \`nfc\`, \`contacts\`, \`accounts\`, \`tracking\`): add \`"@aloka/lynx-capabilities": "^${SDK_VERSION}"\`.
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

## 4. Self-Healing Doctor Loop

Always finish by running:

\`\`\`bash
npx @aloka/lynx-doctor --dir . --strict --check-ai --json
\`\`\`

For each \`FAIL\` or \`WARN\` check in the JSON output, inspect \`targetFile\` and apply \`fixSnippet\`, then re-run until \`"ok": true\`.
`
}

function buildRootReadme({ appName, packageId, features, includeAi }) {
  const aiSection = includeAi
    ? `
## AI / Agent Collaboration (Enabled by Default)

- \`AGENTS.md\` — Project-tailored architecture, PrimJS rules, and mandatory verification commands
- \`CLAUDE.md\` — Claude Code quick-entry guide
- \`.cursor/rules/aloka-lynx.mdc\` — Always-applied Cursor project rules
- \`.mcp.json\` — Preconfigured \`aloka-lynx\` MCP Server (\`@aloka/lynx-mcp\`)
- \`.agents/skills/aloka-lynx/SKILL.md\` — Project-level Agent Skill for pages & native capabilities
`
    : ''

  return `# ${appName}

Scaffolded with \`create-aloka-lynx\` (Aloka Lynx SDK \`v${SDK_VERSION}\`, \`peerNativeSdk: "${PEER_NATIVE_SDK_RANGE}"\`).

- **Application / Bundle ID**: \`${packageId}\`
- **Enabled Features**: \`${features.join(', ')}\`

## Directory Structure

- \`web/\` — ReactLynx TypeScript bundle project (\`lynx.config.ts\` syncs builds to Android assets & iOS Bundles)
- \`android/\` — Kotlin Android host consuming \`com.aloka.lynx:lynx-bom:${SDK_VERSION}\` and \`com.aloka.lynx.LynxHost\`
- \`ios/\` — Swift iOS host consuming modular \`LynxShellKit\` / \`LynxCapacitorKit\` CocoaPods subspecs
${aiSection}
## Quick Start

\`\`\`bash
# 1. Build web bundles & sync to android/ + ios/
cd web && pnpm install && pnpm build

# 2. Run static compliance & version doctor
npx @aloka/lynx-doctor --dir . --strict${includeAi ? ' --check-ai' : ''}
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
      buildAndroidManifest({ appName: resolvedName, features: resolvedFeatures }),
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
  files.push(writeProjectFile(resolvedDir, 'web/lynx.config.ts', buildWebLynxConfig()))
  files.push(writeProjectFile(resolvedDir, 'web/src/index.tsx', buildWebIndexTsx()))
  files.push(
    writeProjectFile(
      resolvedDir,
      'web/src/App.tsx',
      buildWebAppTsx({
        appName: resolvedName,
        packageId: resolvedPackage,
        features: resolvedFeatures,
      }),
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
        features: resolvedFeatures,
        includeAi: resolvedIncludeAi,
      }),
    ),
  )

  return {
    targetDir: resolvedDir,
    name: resolvedName,
    packageId: resolvedPackage,
    features: resolvedFeatures,
    includeAi: resolvedIncludeAi,
    sdkVersion: SDK_VERSION,
    files,
  }
}
