import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'mcp.mjs')

/**
 * Helper client that spawns `bin/mcp.mjs` as a real child process and speaks
 * either NDJSON (`framing = 'ndjson'`) or LSP Content-Length (`framing = 'content-length'`).
 */
function createStdioMcpClient({ framing = 'ndjson' } = {}) {
  const startNs = process.hrtime.bigint()
  const child = spawn(process.execPath, [BIN_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  let nextId = 1
  let buffer = Buffer.alloc(0)
  const pending = new Map()
  let stderrLog = ''
  let firstResponseMs = null

  child.stderr.on('data', (chunk) => {
    stderrLog += chunk.toString('utf8')
  })

  const resolveMessage = (msg) => {
    if (firstResponseMs === null) {
      firstResponseMs = Number(process.hrtime.bigint() - startNs) / 1e6
    }
    if (msg && Object.prototype.hasOwnProperty.call(msg, 'id') && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id)
      pending.delete(msg.id)
      resolve(msg)
    }
  }

  child.stdout.on('data', (chunk) => {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk])
    while (buffer.length > 0) {
      if (framing === 'content-length') {
        const sepIdx = buffer.indexOf('\r\n\r\n')
        if (sepIdx === -1) break
        const header = buffer.subarray(0, sepIdx).toString('ascii')
        const m = header.match(/Content-Length:\s*(\d+)/i)
        assert.ok(m, `Expected Content-Length header, got: ${header}`)
        const len = Number(m[1])
        const bodyStart = sepIdx + 4
        if (buffer.length < bodyStart + len) break
        const jsonText = buffer.subarray(bodyStart, bodyStart + len).toString('utf8')
        buffer = buffer.subarray(bodyStart + len)
        resolveMessage(JSON.parse(jsonText))
      } else {
        const nl = buffer.indexOf(0x0a)
        if (nl === -1) break
        const line = buffer.subarray(0, nl).toString('utf8').trim()
        buffer = buffer.subarray(nl + 1)
        if (!line) continue
        resolveMessage(JSON.parse(line))
      }
    }
  })

  const sendRaw = (payload) => {
    const json = JSON.stringify(payload)
    if (framing === 'content-length') {
      const body = Buffer.from(json, 'utf8')
      child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`)
      child.stdin.write(body)
    } else {
      child.stdin.write(`${json}\n`)
    }
  }

  const request = (method, params = {}) => {
    const id = nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`MCP request "${method}" (id=${id}) timed out. stderr=${stderrLog}`))
      }, 8000)

      pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer)
          resolve(msg)
        },
      })
      sendRaw({ jsonrpc: '2.0', id, method, params })
    })
  }

  const notify = (method, params = {}) => {
    sendRaw({ jsonrpc: '2.0', method, params })
  }

  const close = async () => {
    child.stdin.end()
    await new Promise((resolve) => {
      child.once('close', resolve)
      setTimeout(() => {
        child.kill()
        resolve()
      }, 1500)
    })
  }

  return {
    request,
    notify,
    close,
    getFirstResponseMs: () => firstResponseMs,
    getStderr: () => stderrLog,
  }
}

test('E2E NDJSON Stdio MCP flow: initialize -> 7 tools -> 4 resources', async () => {
  const client = createStdioMcpClient({ framing: 'ndjson' })
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aloka-lynx-mcp-test-'))

  try {
    // 1. initialize + notifications/initialized + ping
    const initRes = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'mcp-e2e-test', version: '1.0.0' },
    })
    assert.equal(initRes.result.protocolVersion, '2024-11-05')
    assert.equal(initRes.result.serverInfo.name, '@aloka-lynx/mcp')
    assert.equal(initRes.result.serverInfo.version, '1.2.0')

    client.notify('notifications/initialized', {})
    const pingRes = await client.request('ping')
    assert.deepEqual(pingRes.result, {})

    // 2. tools/list -> verify all 7 required tools exist with JSON Schemas
    const listToolsRes = await client.request('tools/list')
    const toolNames = listToolsRes.result.tools.map((t) => t.name)
    assert.deepEqual(toolNames, [
      'aloka_search_docs',
      'aloka_list_capabilities',
      'aloka_get_component_spec',
      'aloka_generate_host_integration',
      'aloka_scaffold_project',
      'aloka_run_doctor',
      'aloka_check_primjs_code',
    ])
    for (const tool of listToolsRes.result.tools) {
      assert.equal(tool.inputSchema.type, 'object')
    }

    // 3. Tool 1: aloka_search_docs
    const searchRes = await client.request('tools/call', {
      name: 'aloka_search_docs',
      arguments: { query: 'LynxHost prepare ITMS-90683', limit: 5 },
    })
    assert.equal(searchRes.result.isError, false)
    const searchData = JSON.parse(searchRes.result.content[0].text)
    assert.ok(searchData.totalMatches >= 2)
    assert.ok(searchData.results.length >= 2)

    // 4. Tool 2: aloka_list_capabilities (verify 38 AngularLynx* + 40 Capacitor domains / 146 methods)
    const capAllRes = await client.request('tools/call', {
      name: 'aloka_list_capabilities',
      arguments: {},
    })
    const capAllData = JSON.parse(capAllRes.result.content[0].text)
    assert.equal(capAllData.catalogTotals.totalAngularLynxModules, 38)
    assert.equal(capAllData.catalogTotals.totalCapacitorDomains, 40)
    assert.equal(capAllData.catalogTotals.totalCapacitorMethods, 146)
    assert.equal(capAllData.angularLynxModules.length, 38)

    const capBioRes = await client.request('tools/call', {
      name: 'aloka_list_capabilities',
      arguments: { search: 'biometrics' },
    })
    const capBioData = JSON.parse(capBioRes.result.content[0].text)
    const bioMod = capBioData.angularLynxModules.find(
      (m) => m.moduleName === 'AngularLynxBiometrics',
    )
    assert.ok(bioMod)
    assert.equal(bioMod.iosSubspec, 'LynxCapacitorKit/Biometrics')
    assert.ok(bioMod.iosInfoPlistKeys.some((k) => k.key === 'NSFaceIDUsageDescription'))
    assert.ok(bioMod.androidPermissions.includes('android.permission.USE_BIOMETRIC'))

    // 5. Tool 3: aloka_get_component_spec (Canvas, LynxMapMarker, markdown, AreaChart, GlassSurface)
    for (const comp of ['<Canvas>', 'LynxMap', 'LynxMapMarker', '<markdown>', 'PieChart', 'GlassSurface']) {
      const compRes = await client.request('tools/call', {
        name: 'aloka_get_component_spec',
        arguments: { component: comp },
      })
      const compData = JSON.parse(compRes.result.content[0].text)
      assert.equal(compData.found, true, `Expected component spec for ${comp}`)
      assert.ok(Array.isArray(compData.props) && compData.props.length > 0)
      assert.ok(typeof compData.tsxExample === 'string' && compData.tsxExample.length > 30)
    }

    // 6. Tool 4: aloka_generate_host_integration
    const hostRes = await client.request('tools/call', {
      name: 'aloka_generate_host_integration',
      arguments: {
        platform: 'both',
        packageName: 'com.acme.travel',
        appName: 'AcmeTravel',
        features: ['core', 'map', 'biometrics', 'media'],
      },
    })
    const hostData = JSON.parse(hostRes.result.content[0].text)
    assert.ok(
      hostData.android.files['android/app/build.gradle.kts'].includes(
        'com.aloka.lynx:lynx-bom:1.2.0',
      ),
    )
    assert.ok(
      hostData.android.files['android/app/src/main/AndroidManifest.xml'].includes(
        'android.permission.USE_BIOMETRIC',
      ),
    )
    assert.deepEqual(hostData.ios.shellSubspecs, ['Core', 'Map'])
    assert.deepEqual(hostData.ios.capacitorSubspecs, ['Core', 'Media', 'Biometrics'])
    assert.ok(hostData.ios.files['ios/App/AppDelegate.swift'].includes('config.amap(apiKey: key)'))
    assert.ok(hostData.ios.files['ios/App/Info.plist'].includes('NSFaceIDUsageDescription'))

    // 7. Tool 5 & Tool 6: aloka_scaffold_project -> aloka_run_doctor (strict green check!)
    const scaffoldTarget = path.join(tmpRoot, 'demo-app')
    const scaffoldRes = await client.request('tools/call', {
      name: 'aloka_scaffold_project',
      arguments: {
        targetDir: scaffoldTarget,
        appName: 'DemoApp',
        packageName: 'com.acme.demoapp',
        features: ['core', 'map', 'biometrics'],
      },
    })
    assert.equal(scaffoldRes.result.isError, false)
    const scaffoldData = JSON.parse(scaffoldRes.result.content[0].text)
    assert.ok(scaffoldData.fileCount >= 14)
    assert.ok(fs.existsSync(path.join(scaffoldTarget, 'ios', 'Podfile')))
    assert.ok(fs.existsSync(path.join(scaffoldTarget, 'android', 'app', 'build.gradle.kts')))

    const doctorRes = await client.request('tools/call', {
      name: 'aloka_run_doctor',
      arguments: {
        projectDir: scaffoldTarget,
        strict: true,
        checkAi: true,
      },
    })
    assert.equal(doctorRes.result.isError, false)
    const doctorData = JSON.parse(doctorRes.result.content[0].text)
    assert.equal(doctorData.summary.fail, 0, `Doctor failed: ${doctorData.formattedReport}`)
    assert.equal(doctorData.ok, true)

    // 8. Tool 7: aloka_check_primjs_code (detect all 8 PrimJS / ReactLynx pitfall classes!)
    const syntheticMockHex = Array.from({ length: 32 }, (_, i) => (i % 16).toString(16)).join('')
    const badTsx = [
      "import { getSafeAreaInsetsFromGlobalProps } from '@aloka-lynx/bridge'",
      "import { LynxMapMarker } from '@aloka-lynx/map'",
      `const amapApiKey = "${syntheticMockHex}"`,
      'export function BrokenScreen({ items, rawUrl }: { items: string[]; rawUrl: string }) {',
      '  const insets = getSafeAreaInsetsFromGlobalProps()',
      '  const parsed = new URL(rawUrl)',
      '  const last = items.at(-1)?.replaceAll("-", "_")',
      '  const hasKey = Object.hasOwn(parsed, "host")',
      '  const ua = window.navigator.userAgent + document.title',
      '  return (',
      '    <view style={{ flex: 1, paddingTop: `${insets.top}px` }}>',
      '      <markdown content={String(last ?? hasKey ?? ua)} animation-type="typewriter" animation-velocity={2} />',
      '      <LynxMapMarker id="m1" position={{ latitude: 31.2, longitude: 121.4 }}>',
      '        <view style={{ width: "24px", height: "24px", borderBottomRightRadius: "0px", transform: "rotate(45deg)" }} />',
      '      </LynxMapMarker>',
      '    </view>',
      '  )',
      '}',
    ].join('\n')

    const lintBadRes = await client.request('tools/call', {
      name: 'aloka_check_primjs_code',
      arguments: { code: badTsx, filename: 'BrokenScreen.tsx' },
    })
    const lintBadData = JSON.parse(lintBadRes.result.content[0].text)
    assert.equal(lintBadData.ok, false)
    const triggeredRules = new Set(lintBadData.diagnostics.map((d) => d.ruleId))
    for (const expectedRule of [
      'primjs-no-new-url',
      'lynx-no-flex-shorthand',
      'lynx-android-safe-area-top',
      'lynx-markdown-velocity-unit',
      'lynx-no-browser-dom',
      'lynx-map-marker-rotated-asymmetric',
      'primjs-unshimmed-es2022',
      'security-hardcoded-api-key',
    ]) {
      assert.ok(
        triggeredRules.has(expectedRule),
        `Expected PrimJS linter to detect ${expectedRule}, got: ${[...triggeredRules].join(', ')}`,
      )
    }

    // Verify clean ReactLynx TSX passes with 0 diagnostics
    const cleanTsx = [
      "import { parseHttpUrl } from '@aloka-lynx/web-standards'",
      "import { getSafeAreaInsetsFromGlobalProps } from '@aloka-lynx/bridge'",
      'export function CleanScreen({ url }: { url: string }) {',
      '  const gp = lynx.__globalProps ?? {}',
      '  const isAndroid = String(gp.os ?? "").toLowerCase() === "android"',
      '  const hasNativeNavBar = Boolean(gp.hasNativeNavBar)',
      '  const insets = getSafeAreaInsetsFromGlobalProps()',
      '  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top',
      '  const host = parseHttpUrl(url)?.host ?? ""',
      '  return (',
      '    <view style={{ flexGrow: 1, flexShrink: 1, flexBasis: "0%", paddingTop: `${topInset}px` }}>',
      '      <markdown content={host} animation-type="typewriter" animation-velocity={160} />',
      '    </view>',
      '  )',
      '}',
    ].join('\n')

    const lintCleanRes = await client.request('tools/call', {
      name: 'aloka_check_primjs_code',
      arguments: { code: cleanTsx, filename: 'CleanScreen.tsx' },
    })
    const lintCleanData = JSON.parse(lintCleanRes.result.content[0].text)
    assert.equal(lintCleanData.ok, true)
    assert.equal(lintCleanData.clean, true)
    assert.equal(lintCleanData.diagnostics.length, 0)

    // 9. resources/list & resources/read (verify all 4 MCP resources)
    const resList = await client.request('resources/list')
    const uris = resList.result.resources.map((r) => r.uri)
    assert.deepEqual(uris, [
      'aloka://docs/llms-txt',
      'aloka://docs/quickstart',
      'aloka://catalog/capabilities',
      'aloka://catalog/primjs-pitfalls',
    ])

    for (const uri of uris) {
      const readRes = await client.request('resources/read', { uri })
      assert.equal(readRes.result.contents.length, 1)
      assert.equal(readRes.result.contents[0].uri, uri)
      assert.ok(readRes.result.contents[0].text.length > 100)
    }

    assert.equal(client.getStderr(), '')
  } finally {
    await client.close()
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test('E2E LSP Content-Length framing compatibility (multi-byte UTF-8 safe)', async () => {
  const client = createStdioMcpClient({ framing: 'content-length' })
  try {
    const initRes = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'lsp-framed-client', version: '1.0.0' },
    })
    assert.equal(initRes.result.protocolVersion, '2024-11-05')

    // Send UTF-8 CJK characters inside Content-Length frame to verify byte-length framing accuracy
    const searchRes = await client.request('tools/call', {
      name: 'aloka_search_docs',
      arguments: { query: '高德 LynxMapMarker markdown', limit: 3 },
    })
    assert.equal(searchRes.result.isError, false)
    const payload = JSON.parse(searchRes.result.content[0].text)
    assert.ok(payload.results.length >= 1)

    // Verify JSON-RPC error handling for unknown tool, unknown resource, and unknown method
    const badTool = await client.request('tools/call', {
      name: 'non_existent_tool',
      arguments: {},
    })
    assert.equal(badTool.error.code, -32602)

    const badResource = await client.request('resources/read', {
      uri: 'aloka://unknown/resource',
    })
    assert.equal(badResource.error.code, -32602)

    const badMethod = await client.request('unknown/method', {})
    assert.equal(badMethod.error.code, -32601)
  } finally {
    await client.close()
  }
})

test('v1.2.2 MCP specs, routing aliases, 3 new PrimJS lint rules, and Android Deep Link forwarding', async () => {
  const client = createStdioMcpClient({ framing: 'ndjson' })
  try {
    await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'mcp-v122-test', version: '1.0.0' },
    })
    client.notify('notifications/initialized', {})

    // 1. New COMPONENT_SPECS entries
    for (const comp of [
      'LunaThemeProvider',
      'StickToEnd',
      'GlassDock',
      'GlassNavBar',
      '@aloka-lynx/bridge/react',
      'useTheme',
      'accessibility.announce',
      '@aloka-lynx/testing',
      'installAlokaTestHost',
    ]) {
      const res = await client.request('tools/call', {
        name: 'aloka_get_component_spec',
        arguments: { component: comp },
      })
      const data = JSON.parse(res.result.content[0].text)
      assert.equal(data.found, true, `Expected spec for ${comp}`)
      assert.ok(Array.isArray(data.props) && data.props.length > 0)
      assert.ok(typeof data.tsxExample === 'string' && data.tsxExample.length > 30)
    }

    // 2. Standard UI component routing aliases -> official @lynx-js/lynx-ui + Luna + Tailwind v3
    for (const uiComp of [
      'Button',
      'Input',
      'TextArea',
      'Dialog',
      'Sheet',
      'Popover',
      'Tooltip',
      'Toast',
      'Switch',
      'Checkbox',
      'RadioGroup',
      'Slider',
      'Tabs',
      'TabGroup',
      'Form',
      'FeedList',
      'ScrollCoordinator',
      'Swiper',
      'ViewPager',
    ]) {
      const res = await client.request('tools/call', {
        name: 'aloka_get_component_spec',
        arguments: { component: uiComp },
      })
      const data = JSON.parse(res.result.content[0].text)
      assert.equal(data.found, true, `Expected routing spec for ${uiComp}`)
      assert.equal(data.npmPackage, '@lynx-js/lynx-ui')
      assert.equal(data.recommendedSkill, '@lynx-js/skill-lynx-ui')
      assert.match(data.primjsNotes.join(' '), /@lynx-js\/luna-styles/)
      assert.match(data.primjsNotes.join(' '), /@lynx-js\/tailwind-preset/)
      assert.match(data.primjsNotes.join(' '), /web\/src\/components\/ui\//)
    }

    // 3. New PrimJS lint rules: no-angularlynx-imports, lynx-ui-headless-unstyled, keyboard-aware-double-shift
    const badUiTsx = [
      "import { Button as OldBtn } from '@angularlynx/ui'",
      "import { Card } from '@blotch/dolan'",
      "import { Button, Switch, KeyboardAwareRoot } from '@lynx-js/lynx-ui'",
      "import { navigate } from '@aloka-lynx/bridge'",
      'export function BrokenUi() {',
      '  const go = () => navigate({ path: "chat.lynx.bundle?keyboardBehavior=resize" })',
      '  return (',
      '    <KeyboardAwareRoot>',
      '      <Button bindtap={go}><text>Go</text></Button>',
      '      <Switch checked={true} />',
      '      <Button className="bg-primary px-4 py-2"><text>Styled OK</text></Button>',
      '    </KeyboardAwareRoot>',
      '  )',
      '}',
    ].join('\n')

    const lintRes = await client.request('tools/call', {
      name: 'aloka_check_primjs_code',
      arguments: { code: badUiTsx, filename: 'BrokenUi.tsx' },
    })
    const lintData = JSON.parse(lintRes.result.content[0].text)
    assert.equal(lintData.ok, false)

    const angularImports = lintData.diagnostics.filter((d) => d.ruleId === 'no-angularlynx-imports')
    assert.equal(angularImports.length, 2)
    assert.equal(angularImports[0].severity, 'error')

    const unstyled = lintData.diagnostics.filter((d) => d.ruleId === 'lynx-ui-headless-unstyled')
    assert.equal(unstyled.length, 2, 'Expected only unstyled <Button> and <Switch> to warn, not styled <Button>')
    assert.equal(unstyled[0].severity, 'warning')

    const doubleShift = lintData.diagnostics.filter((d) => d.ruleId === 'keyboard-aware-double-shift')
    assert.equal(doubleShift.length, 1)
    assert.equal(doubleShift[0].severity, 'warning')

    // 4. Android host codegen includes post-activation LynxHost.onNewIntent(this, intent) alongside iOS handleOpenURL
    const hostRes = await client.request('tools/call', {
      name: 'aloka_generate_host_integration',
      arguments: {
        platform: 'both',
        packageName: 'com.acme.deeplink',
        appName: 'AcmeDeepLink',
        features: ['core'],
      },
    })
    const hostData = JSON.parse(hostRes.result.content[0].text)
    const mainActivity =
      hostData.android.files['android/app/src/main/java/com/acme/deeplink/MainActivity.kt']
    assert.ok(mainActivity, 'Expected Android MainActivity.kt in host integration output')
    assert.match(mainActivity, /activateAfterPrivacyConsent\(\)/)
    assert.match(mainActivity, /LynxHost\.onNewIntent\(this, intent\)/)
    assert.match(mainActivity, /override fun onNewIntent\(intent: Intent\)/)
    assert.match(
      hostData.ios.files['ios/App/AppDelegate.swift'],
      /LynxHost\.handleOpenURL\(url\)/,
    )
  } finally {
    await client.close()
  }
})
