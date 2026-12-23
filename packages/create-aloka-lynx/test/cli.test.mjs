import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseCliArgs } from '../src/scaffold.mjs'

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
    assert.doesNotMatch(manifest, /CAMERA|ACCESS_FINE_LOCATION|USE_BIOMETRIC|BLUETOOTH|NFC|CONTACTS/)
    assert.doesNotMatch(manifest, /LynxShellActivity/)

    const mainApp = fs.readFileSync(
      path.join(targetDir, 'android/app/src/main/java/com/acme/coredemo/MainApplication.kt'),
      'utf8',
    )
    assert.match(mainApp, /com\.aloka\.lynx\.LynxHost/)
    assert.match(mainApp, /LynxHost\.prepare\(this\)/)
    assert.match(mainApp, /LynxHost\.activate/)

    // iOS assertions: Core only, static linkage, zero NS*UsageDescription keys
    const podfile = fs.readFileSync(path.join(targetDir, 'ios/Podfile'), 'utf8')
    assert.match(podfile, /use_frameworks! :linkage => :static/)
    assert.match(podfile, /pod 'LynxShellKit', '~> 1\.2\.0', :subspecs => \['Core'\]/)
    assert.doesNotMatch(podfile, /LynxCapacitorKit/)
    assert.doesNotMatch(podfile, /'Map'|'WebGL'/)

    const infoPlist = fs.readFileSync(path.join(targetDir, 'ios/App/Info.plist'), 'utf8')
    assert.doesNotMatch(infoPlist, /UsageDescription/)
    assert.ok(fs.existsSync(path.join(targetDir, 'ios/App/PrivacyInfo.xcprivacy')))

    const appDelegate = fs.readFileSync(path.join(targetDir, 'ios/App/AppDelegate.swift'), 'utf8')
    assert.match(appDelegate, /LynxHost\.prepare\s*\{/)
    assert.match(
      appDelegate,
      /LynxHost\.activate\(consent: LynxPrivacyConsent\(core: true, ota: true, map: false, capabilities: false\)\)/,
    )
    assert.doesNotMatch(appDelegate, /amapApiKey|config\.amap/)

    // Web assertions: core packages only, bundle sync configured
    const webPkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'web/package.json'), 'utf8'))
    assert.equal(webPkg.dependencies['@aloka/lynx-bridge'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka/lynx-web-standards'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka/lynx-ui'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka/lynx-map'], undefined)
    assert.equal(webPkg.dependencies['@aloka/lynx-canvas'], undefined)
    assert.equal(webPkg.dependencies['@aloka/lynx-capabilities'], undefined)

    const lynxConfig = fs.readFileSync(path.join(targetDir, 'web/lynx.config.ts'), 'utf8')
    assert.match(lynxConfig, /\.\.\/android\/app\/src\/main\/assets\/bundles/)
    assert.match(lynxConfig, /\.\.\/ios\/App\/Bundles/)

    // AI collaboration files exist by default and are tailored to core-only features
    for (const relPath of AI_FILES) {
      assert.ok(fs.existsSync(path.join(targetDir, relPath)), `Expected AI file ${relPath}`)
    }

    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8')
    assert.match(agentsMd, /com\.acme\.coredemo/)
    assert.match(agentsMd, /Aloka Lynx SDK v1\.2\.0/)
    assert.match(agentsMd, /android\/app\/src\/main\/java\/com\/acme\/coredemo\/MainApplication\.kt/)
    assert.match(agentsMd, /LynxHost\.prepare\(this\)/)
    assert.match(agentsMd, /LynxHost\.activate/)
    assert.match(agentsMd, /\['Core'\]/)
    assert.match(agentsMd, /@aloka\/lynx-bridge/)
    assert.match(agentsMd, /PrimJS/)
    assert.match(agentsMd, /npx @aloka\/lynx-doctor --dir \. --strict/)
    assert.doesNotMatch(agentsMd, /com\.aloka\.lynx:lynx-map-android/)
    assert.doesNotMatch(agentsMd, /@aloka\/lynx-map/)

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
          args: ['-y', '@aloka/lynx-mcp'],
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
    assert.equal(webPkg.dependencies['@aloka/lynx-map'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka/lynx-canvas'], '^1.2.0')
    assert.equal(webPkg.dependencies['@aloka/lynx-capabilities'], '^1.2.0')

    // AI files reflect full enabled feature set
    const agentsMd = fs.readFileSync(path.join(targetDir, 'AGENTS.md'), 'utf8')
    assert.match(agentsMd, /com\.aloka\.lynx:lynx-map-android/)
    assert.match(agentsMd, /com\.aloka\.lynx:lynx-capacitor-android/)
    assert.match(agentsMd, /'Core', 'WebGL', 'Map'/)
    assert.match(agentsMd, /'ContactsCalendar'/)
    assert.match(agentsMd, /@aloka\/lynx-map/)
    assert.match(agentsMd, /@aloka\/lynx-canvas/)
    assert.match(agentsMd, /@aloka\/lynx-capabilities/)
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
