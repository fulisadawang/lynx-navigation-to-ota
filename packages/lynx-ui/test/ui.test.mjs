import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Provide minimal Lynx runtime markers so @lynx-js/react can initialize under Node.js
globalThis.__LEPUS__ = true
globalThis.__JS__ = false
globalThis.__BACKGROUND__ = false
globalThis.__MAIN_THREAD__ = false
globalThis.__DEV__ = false
globalThis.__FIRST_SCREEN_SYNC_TIMING__ = 'immediately'
globalThis.__ENABLE_SSR__ = false
if (!globalThis.lynx) {
  globalThis.lynx = { __globalProps: {} }
}

const {
  LUNA_THEME_EVENTS,
  LunaThemeContext,
  LunaThemeProvider,
  notifyHostColorScheme,
  readInitialLunaColorScheme,
  resolveLunaThemeClass,
  subscribeHostThemeChange,
  useLunaTheme,
} = await import('../dist/theme/index.js')
const { StickToEnd, isNearScrollEnd } = await import('../dist/layout/index.js')
const {
  GlassCard,
  GlassContainer,
  GlassDock,
  GlassNavBar,
  GlassPillBar,
  concentricRadius,
  glassDesignFor,
} = await import('../dist/glass/index.js')
const rootExports = await import('../dist/index.js')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = path.resolve(__dirname, '..')

function createMockEmitter() {
  const listeners = new Map()
  return {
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

test('package.json bumps to 1.2.2, exports ./theme and ./layout, and has zero @aloka-lynx/bridge dependency', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.version, '1.2.2')
  assert.equal(pkg.exports['./theme']?.import, './dist/theme/index.js')
  assert.equal(pkg.exports['./layout']?.import, './dist/layout/index.js')
  assert.equal(pkg.exports['./glass']?.import, './dist/glass/index.js')
  assert.equal(pkg.dependencies?.['@aloka-lynx/bridge'], undefined)
  assert.equal(pkg.peerDependencies?.['@aloka-lynx/bridge'], undefined)
})

test('root index re-exports LunaThemeProvider, StickToEnd, GlassNavBar, and GlassDock', () => {
  assert.equal(rootExports.LunaThemeProvider, LunaThemeProvider)
  assert.equal(rootExports.LunaThemeContext, LunaThemeContext)
  assert.equal(rootExports.useLunaTheme, useLunaTheme)
  assert.equal(rootExports.StickToEnd, StickToEnd)
  assert.equal(rootExports.GlassNavBar, GlassNavBar)
  assert.equal(rootExports.GlassDock, GlassDock)
  assert.equal(rootExports.GlassCard, GlassCard)
  assert.equal(rootExports.GlassContainer, GlassContainer)
  assert.equal(rootExports.GlassPillBar, GlassPillBar)
})

test('LunaThemeProvider helpers resolve scheme, themeClass, events, and native setColorScheme', () => {
  assert.equal(readInitialLunaColorScheme({}), 'light')
  assert.equal(readInitialLunaColorScheme({ theme: 'dark' }), 'dark')
  assert.equal(readInitialLunaColorScheme({ colorScheme: 'DARK' }), 'dark')
  assert.equal(readInitialLunaColorScheme({ isDarkMode: true }), 'dark')
  assert.equal(
    readInitialLunaColorScheme({ __lynxShellLayout: { theme: 'dark' } }),
    'dark',
  )

  assert.equal(resolveLunaThemeClass('luna', 'light'), 'luna-light')
  assert.equal(resolveLunaThemeClass('luna', 'dark'), 'luna-dark')
  assert.equal(resolveLunaThemeClass('lunaris', 'light'), 'lunaris-light')
  assert.equal(resolveLunaThemeClass('lunaris', 'dark'), 'lunaris-dark')
  assert.deepEqual(LUNA_THEME_EVENTS, [
    'lynxShellThemeChanged',
    'themeChanged',
    'lynxShellLayoutChanged',
  ])

  const prevLynx = globalThis.lynx
  const prevNativeModules = globalThis.NativeModules
  const emitter = createMockEmitter()
  globalThis.lynx = {
    __globalProps: {},
    getJSModule(name) {
      return name === 'GlobalEventEmitter' ? emitter : undefined
    },
  }
  const calls = []
  globalThis.NativeModules = {
    AngularLynxShellModule: {
      setColorScheme(value) {
        calls.push(value)
      },
    },
  }

  try {
    const schemes = []
    const unsub = subscribeHostThemeChange((s) => schemes.push(s))
    emitter.emit('lynxShellThemeChanged', { theme: 'dark' })
    emitter.emit('themeChanged', [{ colorScheme: 'light' }])
    emitter.emit('lynxShellLayoutChanged', { theme: 'dark' })
    emitter.emit('lynxShellLayoutChanged', { viewportWidth: 414 })
    unsub()
    emitter.emit('themeChanged', { theme: 'light' })

    assert.deepEqual(schemes, ['dark', 'light', 'dark'])

    notifyHostColorScheme('dark')
    notifyHostColorScheme('light')
    notifyHostColorScheme('system')
    assert.deepEqual(calls, ['dark', 'light', null])
  } finally {
    if (prevLynx === undefined) delete globalThis.lynx
    else globalThis.lynx = prevLynx
    if (prevNativeModules === undefined) delete globalThis.NativeModules
    else globalThis.NativeModules = prevNativeModules
  }
})

test('StickToEnd isNearScrollEnd handles pinned, unpinned, short content, and boundary cases', () => {
  assert.equal(isNearScrollEnd(0, 300, 500), true)
  assert.equal(isNearScrollEnd(500, 1000, 500, 48), true)
  assert.equal(isNearScrollEnd(460, 1000, 500, 48), true)
  assert.equal(isNearScrollEnd(452, 1000, 500, 48), true)
  assert.equal(isNearScrollEnd(451, 1000, 500, 48), false)
  assert.equal(isNearScrollEnd(0, 0, 500), true)
  assert.equal(isNearScrollEnd(100, 1000, 0), true)
})

test('GlassNavBar and GlassDock render clean ReactLynx elements across platforms', () => {
  const prevSystemInfo = globalThis.SystemInfo
  const prevLynx = globalThis.lynx
  try {
    globalThis.SystemInfo = { platform: 'android', osVersion: '14' }
    globalThis.lynx = { __globalProps: { theme: 'dark' } }
    assert.equal(glassDesignFor('android', '14'), 'material')
    assert.equal(concentricRadius(28, 5), 23)

    const navEl = GlassNavBar({
      title: 'Assistant',
      subtitle: 'Online',
      topInset: 24,
      borderRadius: 16,
    })
    assert.equal(navEl.type, 'view')

    const dockEl = GlassDock({
      items: [
        { id: 'home', label: 'Home' },
        { id: 'chat', label: 'Chat', badge: 2 },
      ],
      activeId: 'chat',
      onSelect: () => {},
      bottomInset: 16,
    })
    assert.equal(dockEl.type, 'view')

    globalThis.SystemInfo = { platform: 'ios', osVersion: '26.0' }
    const iosNavEl = GlassNavBar({
      title: 'Assistant',
      topInset: 44,
    })
    assert.equal(iosNavEl.type, 'blur-view')
    assert.equal(iosNavEl.props['blur-effect'], 'glass')
  } finally {
    if (prevSystemInfo === undefined) delete globalThis.SystemInfo
    else globalThis.SystemInfo = prevSystemInfo
    if (prevLynx === undefined) delete globalThis.lynx
    else globalThis.lynx = prevLynx
  }
})

test('new UI source files adhere to PrimJS safety rules (no new URL, no inline flex: 1 shorthand)', () => {
  const files = [
    'src/theme/LunaThemeProvider.tsx',
    'src/layout/StickToEnd.tsx',
    'src/glass/GlassNavBar.tsx',
    'src/glass/GlassDock.tsx',
  ]
  for (const rel of files) {
    const content = fs.readFileSync(path.join(PKG_ROOT, rel), 'utf8')
    assert.doesNotMatch(content, /\bnew\s+URL\s*\(/, `${rel} must not use new URL()`)
    assert.doesNotMatch(content, /\bflex\s*:\s*['"]?1['"]?/, `${rel} must not use inline flex: 1 shorthand`)
  }
})
