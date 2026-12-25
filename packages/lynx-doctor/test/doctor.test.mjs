import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { scaffoldProject } from '../../create-aloka-lynx/src/scaffold.mjs'
import { runDoctor } from '../src/doctor.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DOCTOR_CLI = path.resolve(__dirname, '../bin/cli.mjs')

function createSampleProject(
  features = ['core', 'map', 'media', 'biometrics'],
  { includeAi = true } = {},
) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aloka-doctor-'))
  const targetDir = path.join(workDir, 'DoctorSample')
  scaffoldProject({
    targetDir,
    name: 'DoctorSample',
    packageId: 'com.acme.doctorsample',
    features,
    includeAi,
  })
  return { workDir, targetDir }
}

function invokeDoctorCli(args) {
  return spawnSync(process.execPath, [DOCTOR_CLI, ...args], {
    encoding: 'utf8',
  })
}

test('freshly scaffolded project passes lynx-doctor --strict with 0 errors and 0 warnings', () => {
  const { workDir, targetDir } = createSampleProject()
  try {
    const res = invokeDoctorCli(['--dir', targetDir, '--strict', '--json'])
    assert.equal(res.status, 0, res.stderr || res.stdout)
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, true)
    assert.equal(report.summary.fail, 0)
    assert.equal(report.summary.warn, 0)
    assert.ok(report.summary.pass >= 8)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('detects missing NSCameraUsageDescription and exits non-zero with FAIL', () => {
  const { workDir, targetDir } = createSampleProject(['core', 'media'])
  try {
    const plistPath = path.join(targetDir, 'ios/App/Info.plist')
    const original = fs.readFileSync(plistPath, 'utf8')
    const mutated = original.replace(
      /\s*<key>NSCameraUsageDescription<\/key>\s*<string>[^<]*<\/string>/,
      '',
    )
    assert.notEqual(mutated, original)
    fs.writeFileSync(plistPath, mutated, 'utf8')

    const res = invokeDoctorCli(['--dir', targetDir, '--strict', '--json'])
    assert.notEqual(res.status, 0, 'Expected non-zero exit code when NSCameraUsageDescription is missing')

    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, false)
    const usageCheck = report.checks.find((c) => c.id === 'ios-usage-descriptions')
    assert.equal(usageCheck?.status, 'FAIL')
    assert.equal(usageCheck?.targetFile, 'ios/App/Info.plist')
    assert.match(usageCheck?.detail ?? '', /NSCameraUsageDescription/)
    assert.match(usageCheck?.snippet ?? '', /<key>NSCameraUsageDescription<\/key>/)
    assert.match(usageCheck?.fixSnippet ?? '', /<key>NSCameraUsageDescription<\/key>/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('detects missing PrivacyInfo.xcprivacy and dynamic use_frameworks!', () => {
  const { workDir, targetDir } = createSampleProject(['core'])
  try {
    fs.unlinkSync(path.join(targetDir, 'ios/App/PrivacyInfo.xcprivacy'))
    const podfilePath = path.join(targetDir, 'ios/Podfile')
    fs.writeFileSync(
      podfilePath,
      fs.readFileSync(podfilePath, 'utf8').replace('use_frameworks! :linkage => :static', 'use_frameworks!'),
      'utf8',
    )

    const report = runDoctor({ dir: targetDir, strict: true })
    assert.equal(report.ok, false)
    const privacyCheck = report.checks.find((c) => c.id === 'ios-privacy-manifest')
    const linkageCheck = report.checks.find((c) => c.id === 'ios-static-linkage')
    assert.equal(privacyCheck?.status, 'FAIL')
    assert.equal(privacyCheck?.targetFile, 'ios/App/PrivacyInfo.xcprivacy')
    assert.match(privacyCheck?.fixSnippet ?? '', /NSPrivacyAccessedAPITypes/)
    assert.equal(linkageCheck?.status, 'FAIL')
    assert.equal(linkageCheck?.targetFile, 'ios/Podfile')
    assert.match(linkageCheck?.fixSnippet ?? '', /use_frameworks! :linkage => :static/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('detects Android minSdk < 26, exported LynxShellActivity, legacy LynxRouter.install bypass, and hardcoded API key', () => {
  const { workDir, targetDir } = createSampleProject(['core', 'map'])
  try {
    // 1. Lower minSdk to 24
    const gradlePath = path.join(targetDir, 'android/app/build.gradle.kts')
    fs.writeFileSync(
      gradlePath,
      fs.readFileSync(gradlePath, 'utf8').replace('minSdk = 26', 'minSdk = 24'),
      'utf8',
    )

    // 2. Expose LynxShellActivity + hardcode AMap key in Manifest
    const manifestPath = path.join(targetDir, 'android/app/src/main/AndroidManifest.xml')
    fs.writeFileSync(
      manifestPath,
      fs.readFileSync(manifestPath, 'utf8').replace(
        '</application>',
        `        <meta-data android:name="com.amap.api.v2.apikey" android:value="abcdef1234567890abcdef1234567890" />
        <activity android:name="com.example.lynxshell.LynxShellActivity" android:exported="true" />
    </application>`,
      ),
      'utf8',
    )

    // 3. Bypass LynxHost.prepare with legacy LynxRouter.install
    const appKtPath = path.join(
      targetDir,
      'android/app/src/main/java/com/acme/doctorsample/MainApplication.kt',
    )
    fs.writeFileSync(
      appKtPath,
      `package com.acme.doctorsample
import android.app.Application
import com.example.lynxshell.LynxRouter
class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        LynxRouter.install(this)
    }
}
`,
      'utf8',
    )

    const report = runDoctor({ dir: targetDir, strict: true })
    assert.equal(report.ok, false)
    const minSdkCheck = report.checks.find((c) => c.id === 'android-min-sdk')
    const exportedCheck = report.checks.find((c) => c.id === 'android-manifest-exported')
    const privacyCheck = report.checks.find((c) => c.id === 'android-privacy-init')
    const keyCheck = report.checks.find((c) => c.id === 'android-no-hardcoded-apikey')

    assert.equal(minSdkCheck?.status, 'FAIL')
    assert.equal(minSdkCheck?.targetFile, 'android/app/build.gradle.kts')
    assert.match(minSdkCheck?.fixSnippet ?? '', /minSdk = 26/)

    assert.equal(exportedCheck?.status, 'FAIL')
    assert.equal(exportedCheck?.targetFile, 'android/app/src/main/AndroidManifest.xml')
    assert.match(exportedCheck?.fixSnippet ?? '', /android:exported="false"/)

    assert.equal(privacyCheck?.status, 'FAIL')
    assert.equal(
      privacyCheck?.targetFile,
      'android/app/src/main/java/com/acme/doctorsample/MainApplication.kt',
    )
    assert.match(privacyCheck?.fixSnippet ?? '', /LynxHost\.prepare/)

    assert.equal(keyCheck?.status, 'FAIL')
    assert.equal(keyCheck?.targetFile, 'android/app/src/main/AndroidManifest.xml')
    assert.match(keyCheck?.fixSnippet ?? '', /AMAP_API_KEY/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('detects cross-platform SDK version mismatches (<1.2.0) with targetFile and fixSnippet', () => {
  const { workDir, targetDir } = createSampleProject(['core'])
  try {
    // Web downgrade to 1.1.0
    const webPkgPath = path.join(targetDir, 'web/package.json')
    const webPkg = JSON.parse(fs.readFileSync(webPkgPath, 'utf8'))
    webPkg.dependencies['@aloka-lynx/bridge'] = '^1.1.0'
    fs.writeFileSync(webPkgPath, JSON.stringify(webPkg, null, 2), 'utf8')

    // Android BOM downgrade to 1.1.0
    const gradlePath = path.join(targetDir, 'android/app/build.gradle.kts')
    fs.writeFileSync(
      gradlePath,
      fs.readFileSync(gradlePath, 'utf8').replace('lynx-bom:1.2.0', 'lynx-bom:1.1.0'),
      'utf8',
    )

    // iOS Podfile downgrade to 1.0.0
    const podfilePath = path.join(targetDir, 'ios/Podfile')
    fs.writeFileSync(
      podfilePath,
      fs.readFileSync(podfilePath, 'utf8').replace("'~> 1.2.0'", "'~> 1.0.0'"),
      'utf8',
    )

    const res = invokeDoctorCli(['--dir', targetDir, '--strict', '--json'])
    assert.notEqual(res.status, 0)
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, false)

    const webCheck = report.checks.find((c) => c.id === 'version-web')
    const androidCheck = report.checks.find((c) => c.id === 'version-android')
    const iosCheck = report.checks.find((c) => c.id === 'version-ios')

    assert.equal(webCheck?.status, 'FAIL')
    assert.equal(webCheck?.targetFile, 'web/package.json')
    assert.match(webCheck?.fixSnippet ?? '', /"@aloka-lynx\/bridge": "\^1\.2\.\d+"/)

    assert.equal(androidCheck?.status, 'FAIL')
    assert.equal(androidCheck?.targetFile, 'android/app/build.gradle.kts')
    assert.match(androidCheck?.fixSnippet ?? '', /lynx-bom:1\.2\.0/)

    assert.equal(iosCheck?.status, 'FAIL')
    assert.equal(iosCheck?.targetFile, 'ios/Podfile')
    assert.match(iosCheck?.fixSnippet ?? '', /~> 1\.2\.0/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('--check-ai passes on AI-ready scaffolded project and is opt-in (off by default)', () => {
  const { workDir, targetDir } = createSampleProject(['core', 'map'], { includeAi: true })
  try {
    // Default (without --check-ai): no category === 'ai' checks
    const defaultRes = invokeDoctorCli(['--dir', targetDir, '--strict', '--json'])
    assert.equal(defaultRes.status, 0, defaultRes.stderr || defaultRes.stdout)
    const defaultReport = JSON.parse(defaultRes.stdout)
    assert.equal(defaultReport.checkAi, false)
    assert.equal(defaultReport.checks.some((c) => c.category === 'ai'), false)

    // With --check-ai: all 4 AI checks pass
    const aiRes = invokeDoctorCli(['--dir', targetDir, '--strict', '--check-ai', '--json'])
    assert.equal(aiRes.status, 0, aiRes.stderr || aiRes.stdout)
    const aiReport = JSON.parse(aiRes.stdout)
    assert.equal(aiReport.ok, true)
    assert.equal(aiReport.checkAi, true)
    assert.equal(aiReport.summary.fail, 0)
    assert.equal(aiReport.summary.warn, 0)
    for (const id of ['ai-agents-md', 'ai-mcp-config', 'ai-skills-dir', 'ai-sdk-version-sync']) {
      const check = aiReport.checks.find((c) => c.id === id)
      assert.equal(check?.status, 'PASS', `Expected ${id} to PASS`)
      assert.ok(check?.targetFile, `Expected targetFile on ${id}`)
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('--check-ai fails with targetFile and fixSnippet when AI files are missing or misconfigured', () => {
  const { workDir, targetDir } = createSampleProject(['core'], { includeAi: false })
  try {
    // Without --check-ai still passes (backward compatible)
    const compatRes = invokeDoctorCli(['--dir', targetDir, '--strict', '--json'])
    assert.equal(compatRes.status, 0)

    // With --check-ai fails on missing AGENTS.md, .mcp.json, .agents/skills, and SDK version sync
    const aiRes = invokeDoctorCli(['--dir', targetDir, '--strict', '--check-ai', '--json'])
    assert.notEqual(aiRes.status, 0)
    const report = JSON.parse(aiRes.stdout)
    assert.equal(report.ok, false)

    const agentsCheck = report.checks.find((c) => c.id === 'ai-agents-md')
    const mcpCheck = report.checks.find((c) => c.id === 'ai-mcp-config')
    const skillsCheck = report.checks.find((c) => c.id === 'ai-skills-dir')
    const syncCheck = report.checks.find((c) => c.id === 'ai-sdk-version-sync')

    assert.equal(agentsCheck?.status, 'FAIL')
    assert.equal(agentsCheck?.targetFile, 'AGENTS.md')
    assert.match(agentsCheck?.fixSnippet ?? '', /Aloka Lynx SDK/)

    assert.equal(mcpCheck?.status, 'FAIL')
    assert.equal(mcpCheck?.targetFile, '.mcp.json')
    assert.doesNotThrow(() => JSON.parse(mcpCheck?.fixSnippet ?? ''))
    assert.match(mcpCheck?.fixSnippet ?? '', /@aloka-lynx\/mcp/)

    assert.equal(skillsCheck?.status, 'FAIL')
    assert.equal(skillsCheck?.targetFile, '.agents/skills/aloka-lynx/SKILL.md')
    assert.match(skillsCheck?.fixSnippet ?? '', /name: aloka-lynx/)

    assert.equal(syncCheck?.status, 'FAIL')
    assert.equal(syncCheck?.targetFile, 'AGENTS.md')
    assert.match(syncCheck?.fixSnippet ?? '', /v1\.2\.0/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('--check-ai detects invalid .mcp.json and SDK version drift in AGENTS.md / SKILL.md', () => {
  const { workDir, targetDir } = createSampleProject(['core', 'map'], { includeAi: true })
  try {
    // 1. Corrupt .mcp.json to remove aloka-lynx server
    fs.writeFileSync(path.join(targetDir, '.mcp.json'), JSON.stringify({ mcpServers: {} }), 'utf8')

    // 2. Drift AGENTS.md SDK version from 1.2.0 to 1.1.0
    const agentsPath = path.join(targetDir, 'AGENTS.md')
    fs.writeFileSync(
      agentsPath,
      fs.readFileSync(agentsPath, 'utf8').replaceAll('1.2.0', '1.1.0'),
      'utf8',
    )

    const res = invokeDoctorCli(['--dir', targetDir, '--strict', '--check-ai', '--json'])
    assert.notEqual(res.status, 0)
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, false)

    const mcpCheck = report.checks.find((c) => c.id === 'ai-mcp-config')
    assert.equal(mcpCheck?.status, 'FAIL')
    assert.equal(mcpCheck?.targetFile, '.mcp.json')
    assert.match(mcpCheck?.fixSnippet ?? '', /"aloka-lynx"/)

    const syncCheck = report.checks.find((c) => c.id === 'ai-sdk-version-sync')
    assert.equal(syncCheck?.status, 'FAIL')
    assert.equal(syncCheck?.targetFile, 'AGENTS.md')
    assert.match(syncCheck?.detail ?? '', /AGENTS\.md \(1\.1\.0\)/)
    assert.match(syncCheck?.fixSnippet ?? '', /v1\.2\.0/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})
