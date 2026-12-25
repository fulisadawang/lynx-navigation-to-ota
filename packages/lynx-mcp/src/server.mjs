import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  ANDROID_PERMISSIONS_BY_FEATURE,
  ANGULAR_LYNX_CAPABILITIES,
  BUILTIN_LLMS_TXT,
  BUILTIN_QUICKSTART_MD,
  CAPABILITY_FEATURES,
  CAPACITOR_DOMAINS,
  COMPONENT_SPECS,
  FEATURE_DESCRIPTIONS,
  IOS_CAPACITOR_SUBSPEC_BY_FEATURE,
  IOS_KEYS_BY_FEATURE,
  IOS_USAGE_DESCRIPTIONS,
  MCP_PROTOCOL_VERSION,
  PEER_NATIVE_SDK_RANGE,
  PRIMJS_PITFALLS_MARKDOWN,
  SDK_VERSION,
  SUPPORTED_FEATURES,
  findComponentSpec,
  normalizeFeatures,
  searchDocsCatalog,
} from './catalog.mjs'
import { checkPrimJsCode } from './primjsLint.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PACKAGE_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..')

export const SERVER_INFO = {
  name: '@aloka-lynx/mcp',
  version: SDK_VERSION,
}

/* -------------------------------------------------------------------------- */
/* Helpers for Host Codegen (`aloka_generate_host_integration`)               */
/* -------------------------------------------------------------------------- */

function validatePackageId(packageId) {
  const value = String(packageId ?? '').trim()
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(value)) {
    throw new Error(
      `Invalid packageName "${value}". Expected reverse-DNS format such as "com.acme.app".`,
    )
  }
  return value
}

function deriveAppNameFromPackage(packageName, explicitAppName) {
  if (explicitAppName && String(explicitAppName).trim()) {
    return String(explicitAppName).trim()
  }
  const lastSegment = packageName.split('.').pop() || 'app'
  const pascal = lastSegment
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('')
  return pascal ? `${pascal}App` : 'AlokaLynxApp'
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function generateAndroidHostFiles({ packageName, appName, features }) {
  const hasMap = features.includes('map')
  const hasCapabilities = CAPABILITY_FEATURES.some((f) => features.includes(f))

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

  const buildGradleKts = `${mapPropBlock}plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${packageName}"
    compileSdk = 36

    defaultConfig {
        applicationId = "${packageName}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
${mapBuildConfig}    }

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
}
`

  const amapPrepareLine = hasMap
    ? `            if (BuildConfig.AMAP_API_KEY.isNotBlank()) amap(apiKey = BuildConfig.AMAP_API_KEY)\n`
    : ''

  const applicationKt = `package ${packageName}

import android.app.Activity
import android.app.Application
import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxPrivacyConsent

class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // Stage 0 (before privacy consent): memory-only prepare (0 I/O, 0 network, 0 ANDROID_ID).
        LynxHost.prepare(this) {
${amapPrepareLine}            autoDiscoverPlugins = true
            lazyRuntimeInit = true
            installGlobalCookieHandler = false
        }
    }

    fun activateAfterPrivacyConsent() {
        // Stage 1 (after user accepts privacy policy): thread-safe idempotent activation.
        LynxHost.activate(
            LynxPrivacyConsent(
                core = true,
                ota = true,
                map = ${hasMap},
                capabilities = ${hasCapabilities},
            ),
        )
    }

    fun openMainLynxPage(activity: Activity) {
        LynxHost.open(activity, "hybrid://lynxview_page?bundle=main.lynx.bundle")
    }
}
`

  const mainActivityKt = `package ${packageName}

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import com.aloka.lynx.LynxHost

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as MainApplication
        // Call activateAfterPrivacyConsent() ONLY after user accepts privacy policy.
        app.activateAfterPrivacyConsent()
        // Forward cold-start Deep Links AFTER activation (LynxHost.onNewIntent ignores pre-activate intents).
        intent?.let { LynxHost.onNewIntent(this, it) }
        app.openMainLynxPage(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        LynxHost.onNewIntent(this, intent)
    }
}
`

  const permissions = new Set(['android.permission.INTERNET'])
  for (const feature of features) {
    for (const perm of ANDROID_PERMISSIONS_BY_FEATURE[feature] ?? []) {
      permissions.add(perm)
    }
  }
  const permissionLines = [...permissions]
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n')

  const androidManifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${permissionLines}

    <application
        android:name=".MainApplication"
        android:allowBackup="false"
        android:label="${escapeXml(appName)}"
        android:supportsRtl="true">
        <!-- Security rule: NEVER set android:exported="true" on LynxShellActivity -->
    </application>
</manifest>
`

  return {
    permissions: [...permissions],
    artifacts: [
      `com.aloka.lynx:lynx-bom:${SDK_VERSION}`,
      'com.aloka.lynx:lynx-shell-android',
      ...(hasMap ? ['com.aloka.lynx:lynx-map-android'] : []),
      ...(hasCapabilities ? ['com.aloka.lynx:lynx-capacitor-android'] : []),
      'com.aloka.lynx:lynx-debug-tool-android (debugImplementation)',
    ],
    files: {
      'android/app/build.gradle.kts': buildGradleKts,
      [`android/app/src/main/java/${packageName.replace(/\./g, '/')}/MainApplication.kt`]:
        applicationKt,
      [`android/app/src/main/java/${packageName.replace(/\./g, '/')}/MainActivity.kt`]:
        mainActivityKt,
      'android/app/src/main/AndroidManifest.xml': androidManifestXml,
    },
  }
}

function generateIosHostFiles({ packageName, appName, features }) {
  const hasMap = features.includes('map')
  const hasWebgl = features.includes('webgl')
  const hasCapabilities = CAPABILITY_FEATURES.some((f) => features.includes(f))

  const shellSubspecs = ['Core']
  if (hasWebgl) shellSubspecs.push('WebGL')
  if (hasMap) shellSubspecs.push('Map')

  const capacitorSubspecs = hasCapabilities
    ? [
        'Core',
        ...CAPABILITY_FEATURES.filter((f) => features.includes(f)).map(
          (f) => IOS_CAPACITOR_SUBSPEC_BY_FEATURE[f],
        ),
      ]
    : []

  const capLine = hasCapabilities
    ? `  pod 'LynxCapacitorKit', '~> ${SDK_VERSION}', :subspecs => [${capacitorSubspecs.map((s) => `'${s}'`).join(', ')}]\n`
    : ''

  const podfile = `platform :ios, '14.0'
use_frameworks! :linkage => :static

target '${appName}' do
  pod 'LynxShellKit', '~> ${SDK_VERSION}', :subspecs => [${shellSubspecs.map((s) => `'${s}'`).join(', ')}]
${capLine}  pod 'LynxShellDebugKit', '~> ${SDK_VERSION}', :configurations => ['Debug']
end
`

  const amapSwiftLine = hasMap
    ? `            if let key = Bundle.main.object(forInfoDictionaryKey: "AMAP_API_KEY") as? String, !key.isEmpty {\n                config.amap(apiKey: key)\n            }\n`
    : ''

  const appDelegateSwift = `import UIKit
import LynxShellKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Stage 0 (before privacy consent): memory-only config (0 LynxEnv, 0 AMap, 0 OTA network).
        LynxHost.prepare { config in
${amapSwiftLine}            config.autoDiscoverPlugins = true
        }
        return true
    }

    func activateLynxAfterPrivacyConsent(from navigationController: UINavigationController) {
        // Stage 1 (after user accepts privacy policy): activate runtime & open bundle.
        LynxHost.activate(
            consent: LynxPrivacyConsent(
                core: true,
                ota: true,
                map: ${hasMap},
                capabilities: ${hasCapabilities}
            )
        )
        LynxHost.open(
            url: "hybrid://lynxview_page?bundle=main.lynx.bundle",
            from: navigationController
        )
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

  const usageXmlEntries = usageKeys
    .map(
      (key) =>
        `\t<key>${key}</key>\n\t<string>${escapeXml(IOS_USAGE_DESCRIPTIONS[key])}</string>`,
    )
    .join('\n')

  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CFBundleDisplayName</key>
\t<string>${escapeXml(appName)}</string>
\t<key>CFBundleIdentifier</key>
\t<string>${escapeXml(packageName)}</string>
${usageXmlEntries ? `${usageXmlEntries}\n` : ''}</dict>
</plist>
`

  return {
    shellSubspecs,
    capacitorSubspecs,
    requiredInfoPlistKeys: usageKeys.map((key) => ({
      key,
      description: IOS_USAGE_DESCRIPTIONS[key],
    })),
    infoPlistUsageXmlSnippet: usageXmlEntries,
    files: {
      'ios/Podfile': podfile,
      'ios/App/AppDelegate.swift': appDelegateSwift,
      'ios/App/Info.plist': infoPlist,
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Dynamic Sibling Package Loaders (`create-aloka-lynx` & `@aloka-lynx/doctor`) */
/* -------------------------------------------------------------------------- */

async function loadScaffolderModule() {
  const siblingPath = path.resolve(PACKAGE_ROOT, '..', 'create-aloka-lynx', 'src', 'scaffold.mjs')
  if (fs.existsSync(siblingPath)) {
    return import(pathToFileURL(siblingPath).href)
  }
  try {
    return await import('create-aloka-lynx')
  } catch {
    return null
  }
}

async function loadDoctorModule() {
  const siblingPath = path.resolve(PACKAGE_ROOT, '..', 'lynx-doctor', 'src', 'doctor.mjs')
  if (fs.existsSync(siblingPath)) {
    return import(pathToFileURL(siblingPath).href)
  }
  try {
    return await import('@aloka-lynx/doctor')
  } catch {
    return null
  }
}

function fallbackScaffoldProject({ targetDir, name, packageId, features }) {
  const resolvedDir = path.resolve(targetDir)
  const resolvedFeatures = normalizeFeatures(features)
  const resolvedPackage = validatePackageId(packageId || 'com.aloka.app')
  const resolvedName = deriveAppNameFromPackage(resolvedPackage, name)

  const android = generateAndroidHostFiles({
    packageName: resolvedPackage,
    appName: resolvedName,
    features: resolvedFeatures,
  })
  const ios = generateIosHostFiles({
    packageName: resolvedPackage,
    appName: resolvedName,
    features: resolvedFeatures,
  })

  const allFiles = {
    ...android.files,
    ...ios.files,
    'web/package.json': `${JSON.stringify(
      {
        name: `${resolvedName.toLowerCase()}-web`,
        version: '0.1.0',
        private: true,
        type: 'module',
        dependencies: {
          '@aloka-lynx/bridge': `^${SDK_VERSION}`,
          '@aloka-lynx/ui': `^${SDK_VERSION}`,
          '@aloka-lynx/web-standards': `^${SDK_VERSION}`,
          ...(resolvedFeatures.includes('map') ? { '@aloka-lynx/map': `^${SDK_VERSION}` } : {}),
          ...(resolvedFeatures.includes('webgl')
            ? { '@aloka-lynx/canvas': `^${SDK_VERSION}` }
            : {}),
          ...(CAPABILITY_FEATURES.some((f) => resolvedFeatures.includes(f))
            ? { '@aloka-lynx/capabilities': `^${SDK_VERSION}` }
            : {}),
          '@lynx-js/react': '0.130.0',
        },
      },
      null,
      2,
    )}\n`,
  }

  const createdFiles = []
  for (const [relPath, content] of Object.entries(allFiles)) {
    const full = path.join(resolvedDir, relPath)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content, 'utf8')
    createdFiles.push(relPath)
  }

  return {
    targetDir: resolvedDir,
    name: resolvedName,
    packageId: resolvedPackage,
    features: resolvedFeatures,
    sdkVersion: SDK_VERSION,
    files: createdFiles,
    fallbackMode: true,
    note: 'Generated using built-in @aloka-lynx/mcp fallback template (install create-aloka-lynx for full monorepo workspace files).',
  }
}

/* -------------------------------------------------------------------------- */
/* 7 MCP Tool Definitions & Handlers                                          */
/* -------------------------------------------------------------------------- */

export const MCP_TOOLS = [
  {
    name: 'aloka_search_docs',
    description:
      'Search across all @aloka-lynx/* packages, LynxHost Android/iOS APIs, CocoaPods Subspecs, components, 38 native AngularLynx* modules, CLI tools, and PrimJS pitfalls.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Keywords or API symbol to search (e.g. "LynxHost prepare", "markdown velocity", "biometrics", "ITMS-90683", "WebGL").',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          default: 8,
          description: 'Maximum number of ranked documentation hits to return (default 8).',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_list_capabilities',
    description:
      'List all 38 AngularLynx* native modules and 40 LynxCapacitor domains (146 methods), returning exact NPM imports, required iOS LynxCapacitorKit Subspecs, Info.plist NS*UsageDescription keys, and Android permissions.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description:
            'Optional category filter: "Web Standards & Host", "Storage", "Hardware", "Device", "Media", "Sharing & Links", "Accounts", or feature name (e.g. "biometrics", "location", "media").',
        },
        platform: {
          type: 'string',
          enum: ['android', 'ios', 'all'],
          default: 'all',
          description: 'Optional platform filter ("android", "ios", or "all").',
        },
        search: {
          type: 'string',
          description:
            'Optional keyword filter matching module name, export name, method name, permission, or iOS subspec.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_get_component_spec',
    description:
      'Get exact props, events, imperative UIMethods, native subspec requirements, PrimJS pitfalls, and ready-to-paste TSX examples for Aloka Lynx components (<Canvas>, <LynxMap>, <LynxMapMarker>, <markdown>, SVG Charts, GlassCard/GlassDock/GlassNavBar, LunaThemeProvider, StickToEnd), @aloka-lynx/bridge/react hooks, @aloka-lynx/testing, and routing guidance for official @lynx-js/lynx-ui standard primitives (Button, Input, Dialog, Sheet, Tabs, Switch, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        component: {
          type: 'string',
          description:
            'Component, hook, testing API, or element name (e.g. "Canvas", "LynxMap", "LynxMapMarker", "markdown", "AreaChart", "PieChart", "GlassCard", "GlassDock", "GlassNavBar", "LunaThemeProvider", "StickToEnd", "@aloka-lynx/bridge/react", "@aloka-lynx/testing", "Button", "Dialog", "Tabs").',
        },
      },
      required: ['component'],
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_generate_host_integration',
    description:
      'Deterministically generate copy-pasteable Android (build.gradle.kts BOM + MainApplication.kt LynxHost.prepare/activate + minimal AndroidManifest.xml) and/or iOS (Podfile modular Subspecs + AppDelegate.swift + exact Info.plist NS*UsageDescription XML) host integration files.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          enum: ['android', 'ios', 'both'],
          description: 'Target host platform(s) to generate.',
        },
        packageName: {
          type: 'string',
          description: 'Reverse-DNS applicationId / CFBundleIdentifier (e.g. "com.acme.shop").',
        },
        appName: {
          type: 'string',
          description: 'Optional display/target app name (e.g. "AcmeShop").',
        },
        features: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Enabled features from: ["core", "map", "webgl", "media", "location", "biometrics", "bluetooth", "nfc", "contacts", "accounts", "tracking", "all"].',
        },
      },
      required: ['platform', 'packageName', 'features'],
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_scaffold_project',
    description:
      'Scaffold a complete Aloka Lynx v1.2.0 Android + iOS + ReactLynx project in targetDir via create-aloka-lynx and return the created file manifest.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: {
          type: 'string',
          description: 'Directory path where the new project should be generated.',
        },
        appName: {
          type: 'string',
          description: 'Optional display/project name (derived from targetDir if omitted).',
        },
        packageName: {
          type: 'string',
          description: 'Optional reverse-DNS package/bundle identifier (e.g. "com.acme.demo").',
        },
        features: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional feature list (defaults to ["core"]). Supported: core, map, webgl, media, location, biometrics, bluetooth, nfc, contacts, accounts, tracking, all.',
        },
      },
      required: ['targetDir'],
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_run_doctor',
    description:
      'Run @aloka-lynx/doctor static compliance, version alignment, privacy initialization, and App Store ITMS-90683 checks against a project directory, returning structured PASS/WARN/FAIL results and fix snippets.',
    inputSchema: {
      type: 'object',
      properties: {
        projectDir: {
          type: 'string',
          description: 'Root directory of the Aloka Lynx project to inspect.',
        },
        strict: {
          type: 'boolean',
          default: false,
          description: 'Treat WARN checks as failures when true.',
        },
        checkAi: {
          type: 'boolean',
          default: false,
          description: 'Also check AI collaboration files (AGENTS.md, .mcp.json, .agents/skills) when supported.',
        },
      },
      required: ['projectDir'],
      additionalProperties: false,
    },
  },
  {
    name: 'aloka_check_primjs_code',
    description:
      'Statically lint ReactLynx TSX/TS source code for 11 high-frequency PrimJS 4.3 / Lynx 4.3 runtime landmines (new URL, inline flex: 1, unguarded Android insets.top, <markdown animation-velocity <= 10>, window/document DOM access, rotated asymmetric <LynxMapMarker>, unshimmed ES2022 Object.hasOwn/.at/.replaceAll, hardcoded API keys, disallowed @angularlynx/* or @blotch/* imports, unstyled headless @lynx-js/lynx-ui primitives, and KeyboardAwareRoot + keyboardBehavior=resize Android double-shift).',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'ReactLynx TSX or TypeScript source code to inspect.',
        },
        filename: {
          type: 'string',
          default: 'Component.tsx',
          description: 'Optional virtual filename for diagnostic reporting.',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
]

export async function callMcpTool(name, args = {}) {
  switch (name) {
    case 'aloka_search_docs': {
      if (typeof args.query !== 'string') {
        throw new Error('Parameter "query" (string) is required for aloka_search_docs.')
      }
      return {
        sdkVersion: SDK_VERSION,
        ...searchDocsCatalog(args.query, args.limit),
      }
    }

    case 'aloka_list_capabilities': {
      const categoryFilter = args.category ? String(args.category).trim().toLowerCase() : null
      const platformFilter =
        args.platform && args.platform !== 'all'
          ? String(args.platform).trim().toLowerCase()
          : null
      const searchFilter = args.search ? String(args.search).trim().toLowerCase() : null

      const filteredModules = ANGULAR_LYNX_CAPABILITIES.filter((mod) => {
        if (categoryFilter) {
          const matchesCat =
            mod.category.toLowerCase() === categoryFilter ||
            mod.category.toLowerCase().includes(categoryFilter) ||
            mod.feature.toLowerCase() === categoryFilter
          if (!matchesCat) return false
        }
        if (platformFilter && !mod.platforms.includes(platformFilter)) {
          return false
        }
        if (searchFilter) {
          const haystack = [
            mod.moduleName,
            mod.exportName,
            mod.category,
            mod.feature,
            mod.iosSubspec,
            mod.description,
            ...mod.methods,
            ...mod.androidPermissions,
            ...mod.iosInfoPlistKeys.map((k) => k.key),
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(searchFilter)) return false
        }
        return true
      })

      const filteredCapacitorDomains = CAPACITOR_DOMAINS.filter((dom) => {
        if (!searchFilter && !categoryFilter) return true
        const needle = searchFilter ?? categoryFilter
        const haystack = [
          dom.domain,
          dom.iosSubspec,
          ...dom.methods,
          ...dom.androidPermissions,
          ...dom.iosInfoPlistKeys.map((k) => k.key),
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(needle)
      })

      const totalCapacitorMethods = CAPACITOR_DOMAINS.reduce(
        (sum, d) => sum + d.methodCount,
        0,
      )

      return {
        sdkVersion: SDK_VERSION,
        peerNativeSdk: PEER_NATIVE_SDK_RANGE,
        catalogTotals: {
          totalAngularLynxModules: ANGULAR_LYNX_CAPABILITIES.length,
          totalCapacitorDomains: CAPACITOR_DOMAINS.length,
          totalCapacitorMethods,
        },
        matchedCounts: {
          angularLynxModules: filteredModules.length,
          capacitorDomains: filteredCapacitorDomains.length,
        },
        categories: [
          'Web Standards & Host',
          'Storage',
          'Hardware',
          'Device',
          'Media',
          'Sharing & Links',
          'Accounts',
        ],
        angularLynxModules: filteredModules,
        capacitorDomains: filteredCapacitorDomains,
      }
    }

    case 'aloka_get_component_spec': {
      if (!args.component || typeof args.component !== 'string') {
        throw new Error('Parameter "component" (string) is required for aloka_get_component_spec.')
      }
      const spec = findComponentSpec(args.component)
      if (!spec) {
        return {
          found: false,
          requestedComponent: args.component,
          availableComponents: COMPONENT_SPECS.map((c) => c.component),
          message: `Unknown component "${args.component}". Supported components: ${COMPONENT_SPECS.map((c) => c.component).join(', ')}.`,
        }
      }
      return {
        found: true,
        sdkVersion: SDK_VERSION,
        ...spec,
      }
    }

    case 'aloka_generate_host_integration': {
      const platform = String(args.platform ?? '').trim().toLowerCase()
      if (!['android', 'ios', 'both'].includes(platform)) {
        throw new Error('Parameter "platform" must be one of: "android", "ios", "both".')
      }
      const packageName = validatePackageId(args.packageName)
      const appName = deriveAppNameFromPackage(packageName, args.appName)
      const features = normalizeFeatures(args.features)

      const hasMap = features.includes('map')
      const hasWebgl = features.includes('webgl')
      const hasCapabilities = CAPABILITY_FEATURES.some((f) => features.includes(f))

      const webDependencies = {
        '@aloka-lynx/bridge': `^${SDK_VERSION}`,
        '@aloka-lynx/ui': `^${SDK_VERSION}`,
        '@aloka-lynx/web-standards': `^${SDK_VERSION}`,
        ...(hasCapabilities ? { '@aloka-lynx/capabilities': `^${SDK_VERSION}` } : {}),
        ...(hasWebgl ? { '@aloka-lynx/canvas': `^${SDK_VERSION}` } : {}),
        ...(hasMap ? { '@aloka-lynx/map': `^${SDK_VERSION}` } : {}),
      }

      const result = {
        sdkVersion: SDK_VERSION,
        peerNativeSdk: PEER_NATIVE_SDK_RANGE,
        platform,
        packageName,
        appName,
        features,
        featureDescriptions: Object.fromEntries(
          features.map((f) => [f, FEATURE_DESCRIPTIONS[f]]),
        ),
        webDependencies,
        doctorCommand: 'npx @aloka-lynx/doctor --dir . --strict',
      }

      if (platform === 'android' || platform === 'both') {
        result.android = generateAndroidHostFiles({ packageName, appName, features })
      }
      if (platform === 'ios' || platform === 'both') {
        result.ios = generateIosHostFiles({ packageName, appName, features })
      }

      return result
    }

    case 'aloka_scaffold_project': {
      if (!args.targetDir || typeof args.targetDir !== 'string') {
        throw new Error('Parameter "targetDir" (string) is required for aloka_scaffold_project.')
      }
      const scaffolder = await loadScaffolderModule()
      if (scaffolder && typeof scaffolder.scaffoldProject === 'function') {
        const created = scaffolder.scaffoldProject({
          targetDir: args.targetDir,
          name: args.appName ?? null,
          packageId: args.packageName ?? null,
          features: args.features ?? ['core'],
        })
        return {
          ...created,
          fileCount: Array.isArray(created.files) ? created.files.length : 0,
          nextSteps: [
            `npx @aloka-lynx/doctor --dir "${created.targetDir}" --strict`,
            `cd "${created.targetDir}/web" && pnpm install && pnpm build`,
          ],
        }
      }
      const fallback = fallbackScaffoldProject({
        targetDir: args.targetDir,
        name: args.appName ?? null,
        packageId: args.packageName ?? null,
        features: args.features ?? ['core'],
      })
      return {
        ...fallback,
        fileCount: fallback.files.length,
      }
    }

    case 'aloka_run_doctor': {
      if (!args.projectDir || typeof args.projectDir !== 'string') {
        throw new Error('Parameter "projectDir" (string) is required for aloka_run_doctor.')
      }
      const doctorMod = await loadDoctorModule()
      if (!doctorMod || typeof doctorMod.runDoctor !== 'function') {
        throw new Error(
          'Unable to locate @aloka-lynx/doctor. Run `npx @aloka-lynx/doctor --dir <projectDir> --strict --json` or install `@aloka-lynx/doctor@^1.2.0`.',
        )
      }
      const report = doctorMod.runDoctor({
        dir: args.projectDir,
        strict: Boolean(args.strict),
        checkAi: Boolean(args.checkAi),
      })
      const formattedReport =
        typeof doctorMod.formatDoctorReport === 'function'
          ? doctorMod.formatDoctorReport(report)
          : ''

      const normalizedChecks = (report.checks ?? []).map((check) => ({
        ...check,
        targetFile: check.targetFile ?? null,
        fixSnippet: check.fixSnippet ?? check.snippet ?? null,
      }))

      return {
        ...report,
        checks: normalizedChecks,
        formattedReport,
      }
    }

    case 'aloka_check_primjs_code': {
      if (typeof args.code !== 'string') {
        throw new Error('Parameter "code" (string) is required for aloka_check_primjs_code.')
      }
      return checkPrimJsCode({
        code: args.code,
        filename: args.filename || 'Component.tsx',
      })
    }

    default:
      return null
  }
}

/* -------------------------------------------------------------------------- */
/* 4 MCP Resources                                                            */
/* -------------------------------------------------------------------------- */

export const MCP_RESOURCES = [
  {
    uri: 'aloka://docs/llms-txt',
    name: 'Aloka Lynx v1.2.0 llms.txt Index',
    description:
      'High-signal LLM index covering Aloka Lynx v1.2.0 architecture, LynxHost privacy lifecycle, modular Subspecs, @aloka-lynx/* packages, and CLI/MCP tooling.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'aloka://docs/quickstart',
    name: 'Aloka Lynx v1.2.0 Quickstart Guide',
    description:
      'Dual-path Quickstart guide: Path A (1-minute tri-platform project scaffold) and Path B (5-10 line Android BOM & iOS modular Subspec host integration).',
    mimeType: 'text/markdown',
  },
  {
    uri: 'aloka://catalog/capabilities',
    name: 'Aloka Lynx 38 AngularLynx* Modules & 40-Domain Capacitor Catalog',
    description:
      'Complete machine-readable JSON matrix of all 38 AngularLynx* native modules and 40 LynxCapacitor domains (146 methods) with NPM imports, iOS Subspecs, Info.plist keys, and Android permissions.',
    mimeType: 'application/json',
  },
  {
    uri: 'aloka://catalog/primjs-pitfalls',
    name: 'PrimJS 4.3 & ReactLynx Runtime Pitfalls Specification',
    description:
      'Canonical checklist and Bad-vs-Good code patterns for avoiding the 8 most common PrimJS 4.3 and ReactLynx 4.3 runtime bugs.',
    mimeType: 'text/markdown',
  },
]

function tryReadRepoFile(relativePath) {
  const candidate = path.resolve(REPO_ROOT, relativePath)
  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return fs.readFileSync(candidate, 'utf8')
    }
  } catch {
    // Fall back to built-in content below.
  }
  return null
}

export function readMcpResource(uri) {
  switch (uri) {
    case 'aloka://docs/llms-txt': {
      const text = tryReadRepoFile('llms.txt') ?? BUILTIN_LLMS_TXT
      return {
        uri,
        mimeType: 'text/markdown',
        text,
      }
    }

    case 'aloka://docs/quickstart': {
      const text =
        tryReadRepoFile(path.join('docs', 'ALOKA_LYNX_QUICKSTART.md')) ??
        BUILTIN_QUICKSTART_MD
      return {
        uri,
        mimeType: 'text/markdown',
        text,
      }
    }

    case 'aloka://catalog/capabilities': {
      const totalCapacitorMethods = CAPACITOR_DOMAINS.reduce(
        (sum, d) => sum + d.methodCount,
        0,
      )
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify(
          {
            sdkVersion: SDK_VERSION,
            peerNativeSdk: PEER_NATIVE_SDK_RANGE,
            supportedFeatures: SUPPORTED_FEATURES,
            totalAngularLynxModules: ANGULAR_LYNX_CAPABILITIES.length,
            totalCapacitorDomains: CAPACITOR_DOMAINS.length,
            totalCapacitorMethods,
            angularLynxModules: ANGULAR_LYNX_CAPABILITIES,
            capacitorDomains: CAPACITOR_DOMAINS,
          },
          null,
          2,
        ),
      }
    }

    case 'aloka://catalog/primjs-pitfalls': {
      return {
        uri,
        mimeType: 'text/markdown',
        text: PRIMJS_PITFALLS_MARKDOWN,
      }
    }

    default:
      return null
  }
}

/* -------------------------------------------------------------------------- */
/* JSON-RPC 2.0 Request Dispatcher                                            */
/* -------------------------------------------------------------------------- */

function jsonRpcSuccess(id, result) {
  return {
    jsonrpc: '2.0',
    id,
    result,
  }
}

function jsonRpcError(id, code, message, data) {
  const err = { code, message }
  if (data !== undefined) err.data = data
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: err,
  }
}

export async function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return jsonRpcError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 Request')
  }

  const isNotification = !Object.prototype.hasOwnProperty.call(msg, 'id')
  const { id, method, params = {} } = msg

  // Notifications must never emit a response frame according to JSON-RPC 2.0 / MCP.
  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return isNotification ? null : jsonRpcSuccess(id, {})
  }

  switch (method) {
    case 'initialize': {
      return jsonRpcSuccess(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions:
          'Aloka Lynx v1.2.0 official MCP server. Use aloka_search_docs, aloka_list_capabilities, aloka_get_component_spec, aloka_generate_host_integration, aloka_scaffold_project, aloka_run_doctor, and aloka_check_primjs_code for zero-hallucination ReactLynx + Android/iOS integration.',
      })
    }

    case 'ping': {
      return jsonRpcSuccess(id, {})
    }

    case 'tools/list': {
      return jsonRpcSuccess(id, {
        tools: MCP_TOOLS,
      })
    }

    case 'tools/call': {
      const toolName = params?.name
      const toolArgs = params?.arguments ?? {}
      if (!toolName || typeof toolName !== 'string') {
        return jsonRpcError(id, -32602, 'Missing required string parameter "name" in tools/call')
      }
      const toolExists = MCP_TOOLS.some((t) => t.name === toolName)
      if (!toolExists) {
        return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`)
      }
      try {
        const result = await callMcpTool(toolName, toolArgs)
        return jsonRpcSuccess(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: result,
          isError: false,
        })
      } catch (error) {
        const errPayload = {
          error: error instanceof Error ? error.message : String(error),
          tool: toolName,
        }
        return jsonRpcSuccess(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify(errPayload, null, 2),
            },
          ],
          isError: true,
        })
      }
    }

    case 'resources/list': {
      return jsonRpcSuccess(id, {
        resources: MCP_RESOURCES,
      })
    }

    case 'resources/read': {
      const uri = params?.uri
      if (!uri || typeof uri !== 'string') {
        return jsonRpcError(id, -32602, 'Missing required string parameter "uri" in resources/read')
      }
      const resource = readMcpResource(uri)
      if (!resource) {
        return jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`)
      }
      return jsonRpcSuccess(id, {
        contents: [resource],
      })
    }

    case 'resources/templates/list': {
      return jsonRpcSuccess(id, {
        resourceTemplates: [],
      })
    }

    case 'prompts/list': {
      return jsonRpcSuccess(id, {
        prompts: [],
      })
    }

    default: {
      if (isNotification) return null
      return jsonRpcError(id, -32601, `Method not found: ${method}`)
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Dual-Framing Stdio Transport (NDJSON + LSP `Content-Length`)               */
/* -------------------------------------------------------------------------- */

function isAsciiWhitespace(byte) {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a
}

function findHeaderTerminator(buf) {
  for (let i = 0; i + 3 < buf.length; i += 1) {
    if (
      buf[i] === 0x0d &&
      buf[i + 1] === 0x0a &&
      buf[i + 2] === 0x0d &&
      buf[i + 3] === 0x0a
    ) {
      return { headerEnd: i, bodyStart: i + 4 }
    }
  }
  for (let i = 0; i + 1 < buf.length; i += 1) {
    if (buf[i] === 0x0a && buf[i + 1] === 0x0a) {
      return { headerEnd: i, bodyStart: i + 2 }
    }
  }
  return null
}

function writeFramedResponse(output, payload, framingStyle) {
  const json = JSON.stringify(payload)
  if (framingStyle === 'content-length') {
    const body = Buffer.from(json, 'utf8')
    output.write(`Content-Length: ${body.length}\r\n\r\n`)
    output.write(body)
  } else {
    output.write(`${json}\n`)
  }
}

export function startStdioMcpServer({
  input = process.stdin,
  output = process.stdout,
} = {}) {
  let buffer = Buffer.alloc(0)
  let defaultFramingStyle = null
  let processingChain = Promise.resolve()

  const enqueuePayload = (rawJsonText, frameStyle) => {
    processingChain = processingChain
      .then(async () => {
        let parsed
        try {
          parsed = JSON.parse(rawJsonText)
        } catch (err) {
          writeFramedResponse(
            output,
            jsonRpcError(null, -32700, `Parse error: ${err.message}`),
            frameStyle,
          )
          return
        }

        if (Array.isArray(parsed)) {
          const responses = []
          for (const item of parsed) {
            const res = await handleJsonRpcMessage(item)
            if (res !== null) responses.push(res)
          }
          if (responses.length > 0) {
            writeFramedResponse(output, responses, frameStyle)
          }
          return
        }

        const response = await handleJsonRpcMessage(parsed)
        if (response !== null) {
          writeFramedResponse(output, response, frameStyle)
        }
      })
      .catch((unexpectedError) => {
        process.stderr.write(
          `[@aloka-lynx/mcp] Unhandled dispatch error: ${unexpectedError?.stack ?? unexpectedError}\n`,
        )
      })
  }

  const drainBuffer = () => {
    while (buffer.length > 0) {
      let start = 0
      while (start < buffer.length && isAsciiWhitespace(buffer[start])) {
        start += 1
      }
      if (start > 0) {
        buffer = buffer.subarray(start)
      }
      if (buffer.length === 0) break

      // Detect LSP Content-Length header vs NDJSON line
      const headPreview = buffer.subarray(0, Math.min(buffer.length, 32)).toString('ascii')
      if (/^content-length\s*:/i.test(headPreview) || /^[A-Za-z-]+\s*:/.test(headPreview)) {
        const term = findHeaderTerminator(buffer)
        if (!term) {
          // Wait for complete `\r\n\r\n` header block
          break
        }
        const headerBlock = buffer.subarray(0, term.headerEnd).toString('ascii')
        const lenMatch = headerBlock.match(/Content-Length\s*:\s*(\d+)/i)
        if (!lenMatch) {
          // Malformed header; discard past header terminator
          buffer = buffer.subarray(term.bodyStart)
          continue
        }
        const byteLength = Number(lenMatch[1])
        if (buffer.length < term.bodyStart + byteLength) {
          // Wait for full UTF-8 body bytes
          break
        }
        const bodyText = buffer
          .subarray(term.bodyStart, term.bodyStart + byteLength)
          .toString('utf8')
        buffer = buffer.subarray(term.bodyStart + byteLength)
        if (!defaultFramingStyle) defaultFramingStyle = 'content-length'
        enqueuePayload(bodyText, defaultFramingStyle)
      } else {
        // Newline-delimited JSON-RPC (Claude Code / Antigravity / Cursor default)
        const newlineIdx = buffer.indexOf(0x0a)
        if (newlineIdx === -1) {
          // Wait for trailing newline
          break
        }
        const lineText = buffer.subarray(0, newlineIdx).toString('utf8').trim()
        buffer = buffer.subarray(newlineIdx + 1)
        if (!lineText) continue
        if (!defaultFramingStyle) defaultFramingStyle = 'ndjson'
        enqueuePayload(lineText, defaultFramingStyle)
      }
    }
  }

  input.on('data', (chunk) => {
    const bufChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8')
    buffer = buffer.length === 0 ? bufChunk : Buffer.concat([buffer, bufChunk])
    drainBuffer()
  })

  input.on('end', () => {
    // Flush a final unterminated NDJSON line if present on EOF
    const trailing = buffer.toString('utf8').trim()
    buffer = Buffer.alloc(0)
    if (trailing.startsWith('{') || trailing.startsWith('[')) {
      enqueuePayload(trailing, defaultFramingStyle ?? 'ndjson')
    }
  })

  if (typeof input.resume === 'function') {
    input.resume()
  }

  return {
    waitForIdle: () => processingChain,
  }
}
