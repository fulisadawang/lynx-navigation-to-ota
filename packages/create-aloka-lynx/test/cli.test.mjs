import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { deriveUrlScheme, parseCliArgs } from '../src/scaffold.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CREATE_CLI = path.resolve(__dirname, '../bin/cli.mjs')
const DOCTOR_CLI = path.resolve(__dirname, '../../lynx-doctor/bin/cli.mjs')

const AI_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.cursor/rules/aloka-lynx.mdc',
  '.mcp.json',
  '.agents/skills/aloka-lynx/SKILL.md',
]

const UI_COMPONENT_FILES = [
  'web/src/components/ui/Button.tsx',
  'web/src/components/ui/Input.tsx',
  'web/src/components/ui/Switch.tsx',
  'web/src/components/ui/Card.tsx',
  'web/src/components/ui/Dialog.tsx',
  'web/src/components/ui/Sheet.tsx',
  'web/src/components/ui/Tabs.tsx',
  'web/src/components/ui/Toast.tsx',
  'web/src/components/ui/index.ts',
]

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

test('scaffolds minimal core-only project with zero redundant dependencies or sensitive permissions', () => {
  const workDir = makeTempDir('aloka-core-')
  const targetDir = path.join(workDir, 'CoreDemo')

  try {
    execFileSync(
      process.execPath,
      [
        CREATE_CLI,
        targetDir,
        '--name',
        'CoreDemo',
        '--package',
        'com.acme.coredemo',
        '--features',
        'core',
        '--yes',
      ],
      { encoding: 'utf8' },
    )

    // Android assertions: BOM + shell + debug only, no map/capacitor, no sensitive perms
    const appGradle = fs.readFileSync(path.join(targetDir, 'android/app/build.gradle.kts'), 'utf8')
    assert.match(appGradle, /implementation\(platform\("com\.aloka\.lynx:lynx-bom:1\.2\.0"\)\)/)
    assert.match(appGradle, /implementation\("com\.aloka\.lynx:lynx-shell-android"\)/)
    assert.match(appGradle, /debugImplementation\("com\.aloka\.lynx:lynx-debug-tool-android"\)/)
    assert.doesNotMatch(appGradle, /lynx-map-android/)
    assert.doesNotMatch(appGradle, /lynx-capacitor-android/)

    const manifest = fs.readFileSync(
      path.join(targetDir, 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    )
    assert.match(manifest, /android\.permission\.INTERNET/)
    assert.match(manifest, /android\.intent\.action\.VIEW/)
    assert.match(manifest, /android\.intent\.category\.DEFAULT/)
    assert.match(manifest, /android\.intent\.category\.BROWSABLE/)
    assert.match(manifest, /<data android:scheme="aloka-coredemo" \/>/)
    assert.doesNotMatch(manifest, /windowSoftInputMode/)
    assert.doesNotMatch(manifest, /CAMERA|ACCESS_FINE_LOCATION|USE_BIOMETRIC|BLUETOOTH|NFC|CONTACTS/)
    assert.doesNotMatch(manifest, /LynxShellActivity/)

    const mainApp = fs.readFileSync(
      path.join(targetDir, 'android/app/src/main/java/com/acme/coredemo/MainApplication.kt'),
      'utf8',
    )
    assert.match(mainApp, /com\.aloka\.lynx\.LynxHost/)
    assert.match(mainApp, /LynxHost\.prepare\(this\)/)
    assert.match(mainApp, /LynxHost\.activate/)

    const mainActivity = fs.readFileSync(
      path.join(targetDir, 'android/app/src/main/java/com/acme/coredemo/MainActivity.kt'),
      'utf8',
    )
    assert.match(mainActivity, /import android\.content\.Intent/)
    assert.match(mainActivity, /activateAfterPrivacyConsent\(\)/)
    assert.match(mainActivity, /intent\?\.let \{ LynxHost\.onNewIntent\(this, it\) \}/)
    assert.match(mainActivity, /override fun onNewIntent\(intent: Intent\)/)
    assert.match(mainActivity, /LynxHost\.onNewIntent\(this, intent\)/)
    assert.match(mainActivity, /main\.lynx\.bundle/)

    // iOS assertions: Core only, static linkage, Deep Link scheme, zero NS*UsageDescription keys
    const podfile = fs.readFileSync(path.join(targetDir, 'ios/Podfile'), 'utf8')
    assert.match(podfile, /use_frameworks! :linkage => :static/)
    assert.match(podfile, /pod 'LynxShellKit', '~> 1\.2\.0', :subspecs => \['Core'\]/)
    assert.doesNotMatch(podfile, /LynxCapacitorKit/)
    assert.doesNotMatch(podfile, /'Map'|'WebGL'/)

    const infoPlist = fs.readFileSync(path.join(targetDir, 'ios/App/Info.plist'), 'utf8')
    assert.match(infoPlist, /<key>CFBundleURLTypes<\/key>/)
    assert.match(infoPlist, /<string>aloka-coredemo<\/string>/)
    assert.doesNotMatch(infoPlist, /UsageDescription/)
    assert.ok(fs.existsSync(path.join(targetDir, 'ios/App/PrivacyInfo.xcprivacy')))

    const appDelegate = fs.readFileSync(path.join(targetDir, 'ios/App/AppDelegate.swift'), 'utf8')
    assert.match(appDelegate, /LynxHost\.prepare\s*\{/)
    assert.match(
      appDelegate,
      /LynxHost\.activate\(consent: LynxPrivacyConsent\(core: true, ota: true, map: false, capabilities: false\)\)/,
    )
    assert.match(
      appDelegate,
      /func application\([\s\S]*open url: URL[\s\S]*LynxHost\.handleOpenURL\(url\)/,
    )
    assert.doesNotMatch(appDelegate, /amapApiKey|config\.amap/)

    // Web assertions: core + lynx-ui + Luna + Tailwind v3 + Vitest 3 packages, multi-entry bundle sync
    const webPkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'web/package.json'), 'utf8'))
    assert.equal(webPkg.dependencies['@aloka-lynx/bridge'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka-lynx/web-standards'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka-lynx/ui'], '^1.2.0')
    assert.equal(webPkg.dependencies['@lynx-js/lynx-ui'], '^3.146.0')
    assert.equal(webPkg.dependencies['@lynx-js/luna-styles'], '^0.2.3')
    assert.equal(webPkg.dependencies['@lynx-js/motion'], '^0.0.10')
    assert.equal(webPkg.dependencies['@lynx-js/react'], '0.130.0')
    assert.equal(webPkg.dependencies['@lynx-js/react-use'], '^0.2.2')
    assert.equal(webPkg.dependencies.clsx, '^2.1.1')
    assert.equal(webPkg.dependencies['@aloka-lynx/map'], undefined)
    assert.equal(webPkg.dependencies['@aloka-lynx/canvas'], undefined)
    assert.equal(webPkg.dependencies['@aloka-lynx/capabilities'], undefined)
    assert.equal(webPkg.devDependencies['@aloka-lynx/testing'], '^1.2.0')
    assert.equal(webPkg.devDependencies['@lynx-js/luna-tailwind'], '^0.2.3')
    assert.equal(webPkg.devDependencies['@lynx-js/tailwind-preset'], '^0.6.0')
    assert.equal(webPkg.devDependencies['rsbuild-plugin-tailwindcss'], '^0.2.4')
    assert.equal(webPkg.devDependencies.tailwindcss, '^3.4.17')
    assert.equal(webPkg.devDependencies['@types/react'], '^18.3.28')
    assert.equal(webPkg.devDependencies.jsdom, '^26.0.0')
    assert.equal(webPkg.devDependencies.vitest, '^3.2.7')
    assert.equal(webPkg.scripts.test, 'vitest run')
    assert.ok(webPkg.overrides['@lynx-js/tasm'])
    assert.ok(webPkg.pnpm.overrides['@lynx-js/tasm'])

    const lynxConfig = fs.readFileSync(path.join(targetDir, 'web/lynx.config.ts'), 'utf8')
    assert.match(lynxConfig, /main:\s*'\.\/src\/index\.tsx'/)
    assert.match(lynxConfig, /details:\s*'\.\/src\/details\.tsx'/)
    assert.match(lynxConfig, /engineVersion:\s*'4\.3\.0'/)
    assert.match(lynxConfig, /enableNewGesture:\s*true/)
    assert.match(lynxConfig, /pluginTailwindCSS/)
    assert.match(lynxConfig, /\.\.\/android\/app\/src\/main\/assets\/bundles/)
    assert.match(lynxConfig, /\.\.\/ios\/App\/Bundles/)

    const tailwindConfig = fs.readFileSync(path.join(targetDir, 'web/tailwind.config.ts'), 'utf8')
    assert.match(tailwindConfig, /@lynx-js\/tailwind-preset/)
    assert.match(tailwindConfig, /@lynx-js\/luna-tailwind/)

    const themeCss = fs.readFileSync(path.join(targetDir, 'web/src/styles/theme.css'), 'utf8')
    assert.match(themeCss, /@import '@lynx-js\/luna-styles\/index\.css'/)
    assert.match(themeCss, /@tailwind utilities/)

    const vitestConfig = fs.readFileSync(path.join(targetDir, 'web/vitest.config.ts'), 'utf8')
    assert.match(vitestConfig, /createAlokaVitestConfig/)
    assert.match(vitestConfig, /@aloka-lynx\/testing\/vitest/)

    // All 8 local Luna UI wrappers + index exist and follow PrimJS rules
    for (const relPath of UI_COMPONENT_FILES) {
      const fullPath = path.join(targetDir, relPath)
      assert.ok(fs.existsSync(fullPath), `Expected UI component file ${relPath}`)
      const src = fs.readFileSync(fullPath, 'utf8')
      assert.doesNotMatch(src, /\bnew URL\s*\(/)
      assert.doesNotMatch(src, /\bflex:\s*1\b/)
      assert.doesNotMatch(src, /@angularlynx\/|@blotch\//)
      assert.doesNotMatch(src, /keyboardBehavior=resize/)
    }

    const indexTsx = fs.readFileSync(path.join(targetDir, 'web/src/index.tsx'), 'utf8')
    assert.match(indexTsx, /installWebStandards\(\)/)
    assert.match(indexTsx, /<LunaThemeProvider palette="luna">/)
    assert.match(indexTsx, /hideSplashScreen/)
    assert.match(indexTsx, /reportFullyDrawn/)

    const appTsx = fs.readFileSync(path.join(targetDir, 'web/src/App.tsx'), 'utf8')
    assert.match(appTsx, /useLunaTheme/)
    assert.match(appTsx, /useSafeArea/)
    assert.match(appTsx, /KeyboardAwareRoot/)
    assert.match(appTsx, /details\.lynx\.bundle/)
    assert.doesNotMatch(appTsx, /keyboardBehavior=resize/)
    assert.doesNotMatch(appTsx, /\bflex:\s*1\b/)

    const detailsTsx = fs.readFileSync(path.join(targetDir, 'web/src/details.tsx'), 'utf8')
    assert.match(detailsTsx, /<LunaThemeProvider palette="luna">/)
    assert.match(detailsTsx, /back\(\)/)

    const appTestTsx = fs.readFileSync(path.join(targetDir, 'web/src/__tests__/App.test.tsx'), 'utf8')
    assert.match(appTestTsx, /installAlokaTestHost/)
    assert.match(appTestTsx, /resetAlokaTestHost/)
    assert.match(appTestTsx, /@lynx-js\/react\/testing-library/)
    assert.match(appTestTsx, /details\.lynx\.bundle/)

    // AI collaboration files exist by default and are tailored to core-only features
    for (const relPath of AI_FILES) {
      assert.ok(fs.existsSync(path.join(targetDir, relPath)), `Expected AI file ${relPath}`)
    }

    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8')
    assert.match(agentsMd, /com\.acme\.coredemo/)
    assert.match(agentsMd, /aloka-coredemo:\/\//)
    assert.match(agentsMd, /Aloka Lynx SDK v1\.2\.0/)
    assert.match(agentsMd, /android\/app\/src\/main\/java\/com\/acme\/coredemo\/MainApplication\.kt/)
    assert.match(agentsMd, /LynxHost\.prepare\(this\)/)
    assert.match(agentsMd, /LynxHost\.activate/)
    assert.match(agentsMd, /\['Core'\]/)
    assert.match(agentsMd, /@aloka-lynx\/bridge/)
    assert.match(agentsMd, /@lynx-js\/lynx-ui/)
    assert.match(agentsMd, /LunaThemeProvider/)
    assert.match(agentsMd, /StickToEnd/)
    assert.match(agentsMd, /KeyboardAwareRoot/)
    assert.match(agentsMd, /keyboardBehavior=resize/)
    assert.match(agentsMd, /vitest@\^3\.2\.7/)
    assert.match(agentsMd, /@aloka-lynx\/testing/)
    assert.match(agentsMd, /PrimJS/)
    assert.match(agentsMd, /npx @aloka-lynx\/doctor --dir \. --strict/)
    assert.doesNotMatch(agentsMd, /com\.aloka\.lynx:lynx-map-android/)
    assert.doesNotMatch(agentsMd, /@aloka-lynx\/map/)

    const claudeMd = fs.readFileSync(path.join(targetDir, 'CLAUDE.md'), 'utf8')
    assert.match(claudeMd, /AGENTS\.md/)
    assert.match(claudeMd, /\.agents\/skills\/aloka-lynx\/SKILL\.md/)
    assert.match(claudeMd, /\.mcp\.json/)
    assert.match(claudeMd, /aloka-lynx/)

    const cursorRule = fs.readFileSync(path.join(targetDir, '.cursor/rules/aloka-lynx.mdc'), 'utf8')
    assert.match(cursorRule, /^---\n[\s\S]*description:\s+.+\n[\s\S]*alwaysApply:\s*true\n---/)
    assert.match(cursorRule, /com\.acme\.coredemo/)

    const mcpJson = JSON.parse(fs.readFileSync(path.join(targetDir, '.mcp.json'), 'utf8'))
    assert.deepEqual(mcpJson, {
      mcpServers: {
        'aloka-lynx': {
          command: 'npx',
          args: ['-y', '@aloka-lynx/mcp'],
        },
      },
    })

    const skillMd = fs.readFileSync(
      path.join(targetDir, '.agents/skills/aloka-lynx/SKILL.md'),
      'utf8',
    )
    assert.match(skillMd, /^---\nname:\s*aloka-lynx\n/)
    assert.match(skillMd, /Aloka Lynx SDK v1\.2\.0/)
    assert.match(skillMd, /`core` \| Enabled/)
    assert.match(skillMd, /`map` \| Available/)

    // Must pass lynx-doctor --strict --check-ai with 0 errors and 0 warnings
    const doctorOut = execFileSync(
      process.execPath,
      [DOCTOR_CLI, '--dir', targetDir, '--strict', '--check-ai', '--json'],
      { encoding: 'utf8' },
    )
    const report = JSON.parse(doctorOut)
    assert.equal(report.ok, true)
    assert.equal(report.checkAi, true)
    assert.equal(report.summary.fail, 0)
    assert.equal(report.summary.warn, 0)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('scaffolds full multi-feature project with exact subspecs, 1-to-1 Info.plist usage descriptions, and passes lynx-doctor --strict', () => {
  const workDir = makeTempDir('aloka-full-')
  const targetDir = path.join(workDir, 'FullApp')
  const allFeatures =
    'core,map,webgl,media,location,biometrics,bluetooth,nfc,contacts,accounts,tracking'

  try {
    execFileSync(
      process.execPath,
      [
        CREATE_CLI,
        targetDir,
        '--name',
        'FullApp',
        '--package',
        'com.acme.fullapp',
        '--features',
        allFeatures,
        '--yes',
      ],
      { encoding: 'utf8' },
    )

    const appGradle = fs.readFileSync(path.join(targetDir, 'android/app/build.gradle.kts'), 'utf8')
    assert.match(appGradle, /com\.aloka\.lynx:lynx-map-android/)
    assert.match(appGradle, /com\.aloka\.lynx:lynx-capacitor-android/)

    const podfile = fs.readFileSync(path.join(targetDir, 'ios/Podfile'), 'utf8')
    assert.match(
      podfile,
      /pod 'LynxShellKit', '~> 1\.2\.0', :subspecs => \['Core', 'WebGL', 'Map'\]/,
    )
    assert.match(
      podfile,
      /pod 'LynxCapacitorKit', '~> 1\.2\.0', :subspecs => \['Core', 'Media', 'Location', 'Biometrics', 'Bluetooth', 'NFC', 'ContactsCalendar', 'Accounts', 'Tracking'\]/,
    )

    const infoPlist = fs.readFileSync(path.join(targetDir, 'ios/App/Info.plist'), 'utf8')
    for (const key of [
      'NSCameraUsageDescription',
      'NSMicrophoneUsageDescription',
      'NSPhotoLibraryUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
      'NSLocationWhenInUseUsageDescription',
      'NSMotionUsageDescription',
      'NSFaceIDUsageDescription',
      'NSBluetoothAlwaysUsageDescription',
      'NFCReaderUsageDescription',
      'NSContactsUsageDescription',
      'NSCalendarsUsageDescription',
      'NSUserTrackingUsageDescription',
    ]) {
      assert.ok(infoPlist.includes(`<key>${key}</key>`), `Expected ${key} in Info.plist`)
    }

    const privacyPlist = fs.readFileSync(
      path.join(targetDir, 'ios/App/PrivacyInfo.xcprivacy'),
      'utf8',
    )
    assert.match(privacyPlist, /<key>NSPrivacyTracking<\/key>\s*<true\/>/)

    // Verify iOS AppDelegate.swift matches real LynxHost.swift signatures (config.amap(apiKey:), LynxHost.prepare, LynxHost.activate(consent:))
    const appDelegate = fs.readFileSync(path.join(targetDir, 'ios/App/AppDelegate.swift'), 'utf8')
    assert.match(appDelegate, /LynxHost\.prepare\s*\{\s*config in/)
    assert.match(appDelegate, /config\.amap\(apiKey: key\)/)
    assert.doesNotMatch(appDelegate, /config\.amapApiKey/)
    assert.match(
      appDelegate,
      /LynxHost\.activate\(consent: LynxPrivacyConsent\(core: true, ota: true, map: true, capabilities: true\)\)/,
    )

    const webPkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'web/package.json'), 'utf8'))
    assert.equal(webPkg.dependencies['@aloka-lynx/map'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka-lynx/canvas'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka-lynx/capabilities'], '^1.2.0')

    // AI files reflect full enabled feature set
    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8')
    assert.match(agentsMd, /com\.aloka\.lynx:lynx-map-android/)
    assert.match(agentsMd, /com\.aloka\.lynx:lynx-capacitor-android/)
    assert.match(agentsMd, /'Core', 'WebGL', 'Map'/)
    assert.match(agentsMd, /'ContactsCalendar'/)
    assert.match(agentsMd, /@aloka-lynx\/map/)
    assert.match(agentsMd, /@aloka-lynx\/canvas/)
    assert.match(agentsMd, /@aloka-lynx\/capabilities/)
    assert.match(agentsMd, /config\.amap\(apiKey: key\)/)

    const skillMd = fs.readFileSync(
      path.join(targetDir, '.agents/skills/aloka-lynx/SKILL.md'),
      'utf8',
    )
    assert.match(skillMd, /`map` \| Enabled/)
    assert.match(skillMd, /`webgl` \| Enabled/)
    assert.match(skillMd, /`tracking` \| Enabled/)

    const doctorOut = execFileSync(
      process.execPath,
      [DOCTOR_CLI, '--dir', targetDir, '--strict', '--check-ai', '--json'],
      { encoding: 'utf8' },
    )
    const report = JSON.parse(doctorOut)
    assert.equal(report.ok, true)
    assert.equal(report.checkAi, true)
    assert.equal(report.summary.fail, 0)
    assert.equal(report.summary.warn, 0)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('--no-ai skips generating all 5 AI collaboration files and CLI help documents --no-ai', () => {
  assert.equal(parseCliArgs(['MyApp']).includeAi, true)
  assert.equal(parseCliArgs(['MyApp', '--no-ai']).includeAi, false)

  const helpOut = execFileSync(process.execPath, [CREATE_CLI, '--help'], { encoding: 'utf8' })
  assert.match(helpOut, /--no-ai/)

  const workDir = makeTempDir('aloka-no-ai-')
  const targetDir = path.join(workDir, 'NoAiApp')

  try {
    execFileSync(
      process.execPath,
      [
        CREATE_CLI,
        targetDir,
        '--name',
        'NoAiApp',
        '--package',
        'com.acme.noaiapp',
        '--features',
        'core,map',
        '--no-ai',
        '--yes',
      ],
      { encoding: 'utf8' },
    )

    for (const relPath of AI_FILES) {
      assert.equal(
        fs.existsSync(path.join(targetDir, relPath)),
        false,
        `Did not expect AI file ${relPath} when --no-ai is set`,
      )
    }

    // Still passes standard lynx-doctor --strict (backward compatible)
    const doctorOut = execFileSync(
      process.execPath,
      [DOCTOR_CLI, '--dir', targetDir, '--strict', '--json'],
      { encoding: 'utf8' },
    )
    const report = JSON.parse(doctorOut)
    assert.equal(report.ok, true)
    assert.equal(report.summary.fail, 0)
    assert.equal(report.summary.warn, 0)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('deriveUrlScheme always produces a clean DNS-safe scheme starting with a letter', () => {
  assert.equal(deriveUrlScheme('my-app'), 'aloka-my-app')
  assert.equal(deriveUrlScheme('123_Demo!'), 'aloka-123demo')
  assert.equal(deriveUrlScheme('---'), 'aloka-app')
})

test('rejects unknown feature names with non-zero exit code', () => {
  const workDir = makeTempDir('aloka-bad-')
  const targetDir = path.join(workDir, 'BadApp')
  try {
    assert.throws(() => {
      execFileSync(
        process.execPath,
        [CREATE_CLI, targetDir, '--features', 'core,nonexistent', '--yes'],
        { encoding: 'utf8', stdio: 'pipe' },
      )
    })
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})
