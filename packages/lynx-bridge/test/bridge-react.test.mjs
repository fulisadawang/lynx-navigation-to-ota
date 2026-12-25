import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  THEME_CHANGED_EVENTS,
  accessibility,
  cancelResourcePrefetch,
  getLunaThemeClass,
  loadFont,
  onThemeChanged,
  prefetchResources,
  readInitialColorScheme,
  setHostColorScheme,
  LYNX_CAPACITOR_DOMAIN_COUNT,
  LYNX_CAPACITOR_METHOD_COUNT,
} from '../dist/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = path.resolve(__dirname, '..')

function createMockEmitter() {
  const listeners = new Map()
  return {
    listeners,
    addListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set())
      listeners.get(name).add(fn)
    },
    removeListener(name, fn) {
      listeners.get(name)?.delete(fn)
    },
    emit(name, payload) {
      for (const fn of listeners.get(name) ?? []) {
        fn(payload)
      }
    },
  }
}

test('root dist/index.js is 100% React-free and preserves 40-domain / 146-method catalog', () => {
  const indexSource = fs.readFileSync(path.join(PKG_ROOT, 'dist/index.js'), 'utf8')
  assert.doesNotMatch(indexSource, /@lynx-js\/react/)
  assert.doesNotMatch(indexSource, /\.\/react\.js/)
  assert.equal(LYNX_CAPACITOR_DOMAIN_COUNT, 40)
  assert.equal(LYNX_CAPACITOR_METHOD_COUNT, 146)
})

test('package.json exposes ./react, ./resources, ./theme exports and optional @lynx-js/react peer', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.version, '1.2.2')
  assert.equal(pkg.exports['./react']?.import, './dist/react.js')
  assert.equal(pkg.exports['./resources']?.import, './dist/resources.js')
  assert.equal(pkg.exports['./theme']?.import, './dist/theme.js')
  assert.equal(pkg.peerDependencies['@lynx-js/react'], '>=0.100.0')
  assert.equal(pkg.peerDependenciesMeta['@lynx-js/react']?.optional, true)
})

test('dist/react.js exports expected hooks and re-exported helpers', () => {
  const reactDistPath = path.join(PKG_ROOT, 'dist/react.js')
  assert.equal(fs.existsSync(reactDistPath), true, 'dist/react.js should exist after build')
  const reactSource = fs.readFileSync(reactDistPath, 'utf8')
  for (const symbol of [
    'useLocale',
    'useViewport',
    'useSafeArea',
    'useTheme',
    'loadFont',
    'prefetchResources',
    'cancelResourcePrefetch',
    'accessibility',
    'getLunaThemeClass',
    'readInitialColorScheme',
    'setHostColorScheme',
    'onThemeChanged',
  ]) {
    assert.ok(reactSource.includes(symbol), `dist/react.js must export ${symbol}`)
  }
})

test('readInitialColorScheme and getLunaThemeClass resolve all globalProps shapes', () => {
  assert.equal(readInitialColorScheme({}), 'light')
  assert.equal(readInitialColorScheme({ theme: 'DARK' }), 'dark')
  assert.equal(readInitialColorScheme({ colorScheme: 'Dark' }), 'dark')
  assert.equal(readInitialColorScheme({ isDarkMode: true }), 'dark')
  assert.equal(readInitialColorScheme({ isDarkMode: false }), 'light')
  assert.equal(
    readInitialColorScheme({ __lynxShellLayout: { theme: 'dark' } }),
    'dark',
  )
  assert.equal(getLunaThemeClass('luna', 'light'), 'luna-light')
  assert.equal(getLunaThemeClass('luna', 'dark'), 'luna-dark')
  assert.equal(getLunaThemeClass('lunaris', 'light'), 'lunaris-light')
  assert.equal(getLunaThemeClass('lunaris', 'dark'), 'lunaris-dark')
  assert.deepEqual(THEME_CHANGED_EVENTS, ['lynxShellThemeChanged', 'themeChanged'])
})

test('onThemeChanged listens to theme events and layout events with theme payload', () => {
  const prevLynx = globalThis.lynx
  const emitter = createMockEmitter()
  globalThis.lynx = {
    __globalProps: {},
    getJSModule(name) {
      return name === 'GlobalEventEmitter' ? emitter : undefined
    },
  }

  try {
    const received = []
    const unsubscribe = onThemeChanged((scheme) => received.push(scheme))

    emitter.emit('lynxShellThemeChanged', [{ theme: 'dark' }])
    emitter.emit('themeChanged', { colorScheme: 'light' })
    emitter.emit('lynxShellLayoutChanged', { viewportWidth: 390, theme: 'DARK' })
    emitter.emit('lynxShellLayoutChanged', { viewportWidth: 400 }) // ignored (no theme field)

    assert.deepEqual(received, ['dark', 'light', 'dark'])

    unsubscribe()
    emitter.emit('themeChanged', { theme: 'light' })
    assert.deepEqual(received, ['dark', 'light', 'dark'])
  } finally {
    if (prevLynx === undefined) delete globalThis.lynx
    else globalThis.lynx = prevLynx
  }
})

test('setHostColorScheme invokes AngularLynxShellModule or AngularLynxShell safely', () => {
  const prevNativeModules = globalThis.NativeModules
  try {
    // No-op when absent
    delete globalThis.NativeModules
    setHostColorScheme('dark')

    const calls = []
    globalThis.NativeModules = {
      AngularLynxShellModule: {
        setColorScheme(value) {
          calls.push(['AngularLynxShellModule', value])
        },
      },
    }
    setHostColorScheme('dark')
    setHostColorScheme('light')
    setHostColorScheme('system')
    assert.deepEqual(calls, [
      ['AngularLynxShellModule', 'dark'],
      ['AngularLynxShellModule', 'light'],
      ['AngularLynxShellModule', null],
    ])

    const fallbackCalls = []
    globalThis.NativeModules = {
      AngularLynxShell: {
        setColorScheme(value) {
          fallbackCalls.push(['AngularLynxShell', value])
        },
      },
    }
    setHostColorScheme('dark')
    assert.deepEqual(fallbackCalls, [['AngularLynxShell', 'dark']])
  } finally {
    if (prevNativeModules === undefined) delete globalThis.NativeModules
    else globalThis.NativeModules = prevNativeModules
  }
})

test('loadFont, prefetchResources, cancelResourcePrefetch handle missing & present runtime', async () => {
  const prevLynx = globalThis.lynx
  try {
    // Graceful resolution when lynx runtime is absent
    delete globalThis.lynx
    await loadFont('Inter', 'https://cdn.example.com/Inter.woff2')
    const missingPrefetch = await prefetchResources(['https://cdn.example.com/hero.png'])
    assert.equal(missingPrefetch.code, 0)
    assert.equal(missingPrefetch.msg, 'unavailable')
    const missingCancel = await cancelResourcePrefetch(['https://cdn.example.com/hero.png'])
    assert.equal(missingCancel.code, 0)

    // Present runtime
    const recorded = { font: null, prefetch: null, prefetchConfig: null, cancel: null }
    globalThis.lynx = {
      addFont(fontFace, cb) {
        recorded.font = fontFace
        cb?.()
      },
      requestResourcePrefetch(data, cb, config) {
        recorded.prefetch = data
        recorded.prefetchConfig = config
        cb({ code: 0, msg: 'ok', details: [{ code: 0, uri: data.data[0].uri }] })
      },
      cancelResourcePrefetch(data, cb) {
        recorded.cancel = data
        cb({ code: 0, msg: 'cancelled' })
      },
    }

    await loadFont('AlokaSans', 'https://cdn.example.com/AlokaSans.ttf')
    assert.deepEqual(recorded.font, {
      'font-family': 'AlokaSans',
      src: 'https://cdn.example.com/AlokaSans.ttf',
    })

    const res = await prefetchResources(
      [
        'https://cdn.example.com/banner.webp?v=1',
        'https://cdn.example.com/font.woff2',
        'https://cdn.example.com/clip.mp4',
      ],
      { awaitComplete: true },
    )
    assert.equal(res.code, 0)
    assert.equal(res.msg, 'ok')
    assert.deepEqual(recorded.prefetchConfig, { awaitComplete: true })
    assert.deepEqual(recorded.prefetch.data, [
      { uri: 'https://cdn.example.com/banner.webp?v=1', type: 'image' },
      { uri: 'https://cdn.example.com/font.woff2', type: 'font' },
      { uri: 'https://cdn.example.com/clip.mp4', type: 'video' },
    ])

    const cancelRes = await cancelResourcePrefetch(['https://cdn.example.com/clip.mp4'])
    assert.equal(cancelRes.code, 0)
    assert.equal(cancelRes.msg, 'cancelled')
    assert.deepEqual(recorded.cancel.data, [
      { uri: 'https://cdn.example.com/clip.mp4', type: 'video' },
    ])
  } finally {
    if (prevLynx === undefined) delete globalThis.lynx
    else globalThis.lynx = prevLynx
  }
})

test('accessibility.announce delegates to ScreenReader.speak and falls back cleanly', async () => {
  const prevNativeModules = globalThis.NativeModules
  try {
    // Graceful no-op when Capacitor module is absent
    delete globalThis.NativeModules
    await accessibility.announce('Hello world', { language: 'en-US' })

    const calls = []
    globalThis.NativeModules = {
      LynxCapacitorModule: {
        handleCall(payloadJSON, cb) {
          calls.push(JSON.parse(payloadJSON))
          cb(JSON.stringify({ success: true, data: {} }))
        },
        getPlatform: () => 'ios',
        getPluginHeaders: () => '[]',
        getCapabilityStatus: () => '[]',
      },
    }

    await accessibility.announce('消息已发送', { language: 'zh-CN' })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].pluginId, 'ScreenReader')
    assert.equal(calls[0].methodName, 'speak')
    assert.deepEqual(calls[0].options, { value: '消息已发送', language: 'zh-CN' })
  } finally {
    if (prevNativeModules === undefined) delete globalThis.NativeModules
    else globalThis.NativeModules = prevNativeModules
  }
})
