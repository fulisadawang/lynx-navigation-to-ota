import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  installAlokaTestHost,
  resetAlokaTestHost,
  getAlokaTestHost,
  TEST_CAPACITOR_CATALOG,
  TEST_ANGULAR_LYNX_MODULE_NAMES,
} from '../dist/index.js'
import {
  createAlokaVitestConfig,
  setupAlokaVitest,
} from '../dist/vitest.js'

afterEach(() => {
  resetAlokaTestHost()
})

function callShell(method, ...args) {
  return new Promise((resolve) => {
    globalThis.NativeModules.LynxShellModule[method](...args, (result) => resolve(result))
  })
}

function callCapacitorRaw(pluginId, methodName, options = {}) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({
      callbackId: `cb-${pluginId}-${methodName}`,
      pluginId,
      methodName,
      options,
    })
    globalThis.NativeModules.LynxCapacitorModule.handleCall(payload, (raw) => {
      resolve(JSON.parse(raw))
    })
  })
}

function callCapModule(moduleName, methodName, ...args) {
  return new Promise((resolve) => {
    globalThis.NativeModules[moduleName][methodName](...args, (res) => resolve(res))
  })
}

describe('installAlokaTestHost / resetAlokaTestHost / getAlokaTestHost', () => {
  it('installs default __globalProps and restores globals cleanly on reset', () => {
    assert.throws(() => getAlokaTestHost(), /not installed/i)

    const host = installAlokaTestHost()
    assert.strictEqual(getAlokaTestHost(), host)

    const gp = globalThis.lynx.__globalProps
    assert.equal(gp.os, 'ios')
    assert.equal(gp.screenWidth, 390)
    assert.equal(gp.screenHeight, 844)
    assert.equal(gp.viewportWidth, 390)
    assert.equal(gp.viewportHeight, 844)
    assert.deepEqual(gp.safeAreaInsets, { top: 47, right: 0, bottom: 34, left: 0 })
    assert.equal(gp.theme, 'Light')
    assert.equal(gp.locale, 'zh-CN')
    assert.equal(gp.nativeSdkVersion, '1.2.0')
    assert.equal(gp.hasNativeNavBar, false)

    resetAlokaTestHost()
    assert.equal(globalThis.lynx, undefined)
    assert.equal(globalThis.NativeModules, undefined)
    assert.throws(() => getAlokaTestHost(), /not installed/i)
  })

  it('patches an existing globalThis.lynx non-destructively (preserving PAPI & custom modules)', () => {
    const papiMarker = () => 'papi-ok'
    const customModule = { ping: () => 'pong' }
    const originalGetJSModule = (name) => (name === 'CustomPapiModule' ? customModule : undefined)
    const setNativePropsCalls = []
    class FakeNodesRef {
      setNativeProps(props) {
        setNativePropsCalls.push(props)
        return { exec: () => {} }
      }
      customProtoMethod() {
        return 'proto-ok'
      }
      invoke() {
        throw new Error('not implemented')
      }
      fields() {
        throw new Error('not implemented')
      }
      path() {
        throw new Error('not implemented')
      }
    }
    const originalCreateSelectorQuery = () => ({
      select: () => new FakeNodesRef(),
    })

    globalThis.lynx = {
      __papi: papiMarker,
      createSelectorQuery: originalCreateSelectorQuery,
      getJSModule: originalGetJSModule,
      __globalProps: { hostMarker: 'from-testing-env' },
    }
    globalThis.NativeModules = {
      CustomHostModule: { hello: () => 'world' },
    }

    const host = installAlokaTestHost({ platform: 'android' })

    // Existing PAPI properties & non-GlobalEventEmitter modules survive intact
    assert.strictEqual(globalThis.lynx.__papi, papiMarker)
    assert.equal(globalThis.lynx.__papi(), 'papi-ok')
    assert.strictEqual(globalThis.lynx.getJSModule('CustomPapiModule'), customModule)
    assert.equal(globalThis.lynx.__globalProps.hostMarker, 'from-testing-env')
    assert.equal(globalThis.lynx.__globalProps.os, 'android')
    assert.deepEqual(globalThis.lynx.__globalProps.safeAreaInsets, {
      top: 24,
      right: 0,
      bottom: 0,
      left: 0,
    })
    assert.equal(globalThis.NativeModules.CustomHostModule.hello(), 'world')

    // Host fonts, prefetch, and global events work
    let fontCallbackCalled = false
    globalThis.lynx.addFont({ 'font-family': 'Inter', src: 'url(https://cdn.test/inter.woff2)' }, () => {
      fontCallbackCalled = true
    })
    assert.equal(fontCallbackCalled, true)
    assert.equal(host.loadedFonts.length, 1)
    assert.equal(host.loadedFonts[0]['font-family'], 'Inter')

    let prefetchResult = null
    globalThis.lynx.requestResourcePrefetch(
      { data: [{ uri: 'https://cdn.test/hero.png', type: 'image' }] },
      (res) => {
        prefetchResult = res
      },
      { awaitComplete: true },
    )
    assert.equal(prefetchResult.code, 0)
    assert.equal(prefetchResult.details[0].uri, 'https://cdn.test/hero.png')
    assert.equal(host.prefetchedResources.length, 1)

    let cancelResult = null
    globalThis.lynx.cancelResourcePrefetch(
      { data: [{ uri: 'https://cdn.test/hero.png', type: 'image' }] },
      (res) => {
        cancelResult = res
      },
    )
    assert.equal(cancelResult.code, 0)
    assert.equal(host.cancelledPrefetches.length, 1)

    const received = []
    const unsub = host.addGlobalEventListener('customPing', (payload) => received.push(payload))
    host.emitGlobalEvent('customPing', { ok: true })
    unsub()
    host.emitGlobalEvent('customPing', { ok: false })
    assert.deepEqual(received, [{ ok: true }])

    // createSelectorQuery safely wraps throwing NodesRef.invoke / fields / path
    let invokeOk = null
    let fieldsRes = null
    let pathRes = null
    globalThis.lynx
      .createSelectorQuery()
      .select('#input-1')
      .invoke({ method: 'focus', success: (res) => (invokeOk = res) })
      .exec()
    globalThis.lynx
      .createSelectorQuery()
      .selectUniqueID(42)
      .fields({ rect: true, size: true }, (res) => (fieldsRes = res))
      .exec()
    globalThis.lynx
      .createSelectorQuery()
      .selectRoot()
      .path((res) => (pathRes = res))
      .exec()
    assert.deepEqual(invokeOk, {})
    assert.deepEqual(fieldsRes, { width: 390, height: 844, left: 0, top: 0, right: 390, bottom: 844 })
    assert.deepEqual(pathRes, { path: [] })

    // ES6 class prototype methods on NodesRef (setNativeProps & custom proto methods) survive Proxy
    const ref = globalThis.lynx.createSelectorQuery().select('#node-1')
    ref.setNativeProps({ opacity: 0.5 }).exec()
    assert.deepEqual(setNativePropsCalls, [{ opacity: 0.5 }])
    assert.equal(ref.customProtoMethod(), 'proto-ok')

    // Reset restores original descriptors without deleting pre-existing lynx / NativeModules
    resetAlokaTestHost()
    assert.strictEqual(globalThis.lynx.__papi, papiMarker)
    assert.strictEqual(globalThis.lynx.getJSModule, originalGetJSModule)
    assert.strictEqual(globalThis.lynx.createSelectorQuery, originalCreateSelectorQuery)
    assert.equal(globalThis.lynx.__globalProps.hostMarker, 'from-testing-env')
    assert.equal(globalThis.lynx.addFont, undefined)
    assert.equal(globalThis.NativeModules.CustomHostModule.hello(), 'world')
    assert.equal(globalThis.NativeModules.LynxShellModule, undefined)

    delete globalThis.lynx
    delete globalThis.NativeModules
  })
})

describe('Fake LynxShellModule', () => {
  it('maintains real route stack, launchMode, navigation results, prepared routes, and route events', async () => {
    const host = installAlokaTestHost()

    const initial = await callShell('getNavigationState')
    assert.equal(initial.code, 0)
    assert.equal(initial.data.depth, 1)
    assert.equal(initial.data.canGoBack, false)
    assert.equal(initial.data.current.routeKey, 'main')

    const open1 = await callShell(
      'open',
      'hybrid://lynxview_page?bundle=detail.lynx.bundle&route_key=detail',
      JSON.stringify({ backGestureEnabled: true }),
    )
    assert.equal(open1.code, 0)
    assert.equal(open1.data.depth, 2)

    // singleTop does not push duplicate
    const openSingleTop = await callShell(
      'open',
      'hybrid://lynxview_page?bundle=detail.lynx.bundle&route_key=detail&id=2',
      JSON.stringify({ launchMode: 'singleTop' }),
    )
    assert.equal(openSingleTop.data.depth, 2)

    // push checkout, then closeWithResult + consumeNavigationResult
    await callShell(
      'open',
      'hybrid://lynxview_page?bundle=checkout.lynx.bundle&route_key=checkout',
      '{}',
    )
    assert.equal(host.shell.getStack().length, 3)

    const gestureRes = await callShell('setBackGestureEnabled', false)
    assert.equal(gestureRes.code, 0)
    assert.equal(gestureRes.data.backGestureEnabled, false)
    assert.equal(host.shell.getStack()[2].backGestureEnabled, false)

    const closeWithRes = await callShell('closeWithResult', JSON.stringify({ paid: true, orderId: 'ORD-9' }))
    assert.equal(closeWithRes.code, 0)
    assert.equal(host.shell.getStack().length, 2)

    const consumed1 = await callShell('consumeNavigationResult')
    assert.equal(consumed1.code, 0)
    assert.equal(consumed1.data.hasResult, true)
    assert.deepEqual(consumed1.data.result, { paid: true, orderId: 'ORD-9' })
    assert.equal(consumed1.data.sourceRouteKey, 'checkout')

    // One-shot consumption
    const consumed2 = await callShell('consumeNavigationResult')
    assert.equal(consumed2.data.hasResult, false)

    // redirect replaces top
    await callShell('redirect', 'hybrid://lynxview_page?bundle=profile.lynx.bundle&route_key=profile', '{}')
    assert.deepEqual(
      host.shell.getStack().map((e) => e.routeKey),
      ['main', 'profile'],
    )

    // open settings, popTo main
    await callShell('open', 'hybrid://lynxview_page?bundle=settings.lynx.bundle&route_key=settings', '{}')
    const popRes = await callShell('popTo', 'main')
    assert.equal(popRes.code, 0)
    assert.equal(popRes.data.affectedCount, 2)
    assert.equal(host.shell.getStack().length, 1)

    // prepareRoute + cancelPreparedRoute + transition state + emitRouteDone
    const prep = await callShell('prepareRoute', 'hybrid://lynxview_page?bundle=next.lynx.bundle', '{}')
    assert.equal(prep.code, 0)
    assert.ok(prep.data.token.startsWith('prepared-route-'))
    const cancelPrep = await callShell('cancelPreparedRoute', prep.data.token)
    assert.equal(cancelPrep.data.cancelled, true)

    await callShell('markTransitionReady', 'tx-42')
    const txState = await callShell('getTransitionState')
    assert.equal(txState.data.transactionID, 'tx-42')
    assert.equal(txState.data.status, 'running')

    const doneEvents = []
    host.addGlobalEventListener('onRouteDone', (evt) => doneEvents.push(evt))
    host.shell.emitRouteDone({ status: 'completed', direction: 'push', routeKey: 'main' })
    assert.equal(doneEvents.length, 1)
    assert.equal(doneEvents[0].status, 'completed')

    // reLaunch replaces entire stack
    const relaunchRes = await callShell(
      'reLaunch',
      JSON.stringify({ bundle: 'home.lynx.bundle', routeKey: 'home' }),
    )
    assert.equal(relaunchRes.code, 0)
    assert.deepEqual(
      host.shell.getStack().map((e) => e.routeKey),
      ['home'],
    )
    assert.ok(host.shell.getRouteHistory().length >= 7)
  })

  it('supports KV storage, locale, theme, layout, OTA, appInfo, messaging, and business events', async () => {
    const host = installAlokaTestHost({ storage: { boot: '1' } })

    // Storage (both bridge *Item and direct *Storage methods)
    globalThis.NativeModules.LynxShellModule.setStorageItem('user.token', 'abc')
    const itemVal = await new Promise((resolve) =>
      globalThis.NativeModules.LynxShellModule.getStorageItem('user.token', resolve),
    )
    assert.equal(itemVal, 'abc')

    await callShell('setStorage', 'draft', 'hello')
    const got = await callShell('getStorage', 'draft')
    assert.equal(got.code, 0)
    assert.equal(got.data.value, 'hello')

    const info = await callShell('getStorageInfo')
    assert.equal(info.code, 0)
    assert.equal(info.data.count, 3)
    assert.ok(info.data.keys.includes('draft'))

    await callShell('removeStorage', 'draft')
    const afterRemove = await callShell('getStorage', 'draft')
    assert.equal(afterRemove.data.value, null)

    await callShell('clearStorage')
    assert.deepEqual(host.shell.getStorageSnapshot(), {})

    // Locale + lynxShellLocaleChanged
    const localeEvents = []
    host.addGlobalEventListener('lynxShellLocaleChanged', (evt) => localeEvents.push(evt))
    const setLoc = await callShell('setLocale', 'en-US')
    assert.equal(setLoc.code, 0)
    assert.equal(setLoc.data.locale, 'en-US')
    assert.equal(globalThis.lynx.__globalProps.locale, 'en-US')
    assert.equal(localeEvents.length, 1)
    assert.equal(localeEvents[0].locale, 'en-US')

    const getLoc = await callShell('getLocale')
    assert.equal(getLoc.data.locale, 'en-US')

    // Theme + lynxShellThemeChanged
    const themeEvents = []
    host.addGlobalEventListener('lynxShellThemeChanged', (evt) => themeEvents.push(evt))
    host.shell.setTheme('Dark')
    assert.equal(globalThis.lynx.__globalProps.theme, 'Dark')
    assert.equal(themeEvents.length, 1)
    assert.equal(themeEvents[0].preference, 'Dark')

    // Layout + lynxShellLayoutChanged
    const layoutEvents = []
    host.addGlobalEventListener('lynxShellLayoutChanged', (evt) => layoutEvents.push(evt))
    host.shell.setLayout({
      screenWidth: 844,
      screenHeight: 390,
      orientation: 'landscape',
      safeAreaInsets: { top: 0, left: 47, right: 47, bottom: 21 },
    })
    assert.equal(globalThis.lynx.__globalProps.screenWidth, 844)
    assert.equal(globalThis.lynx.__globalProps.safeAreaInsets.left, 47)
    assert.equal(layoutEvents.length, 1)
    assert.equal(layoutEvents[0].orientation, 'landscape')

    // OTA + AppInfo
    const otaHealthy = await callShell('markOtaHealthy')
    assert.equal(otaHealthy.code, 0)
    assert.equal(otaHealthy.data.confirmed, true)
    assert.equal(host.shell.getOtaHealthyCount(), 1)

    const delApp = await callShell('deleteOtaBundles', 'aloka-demo')
    assert.equal(delApp.data.deleted, true)
    const delAll = await callShell('deleteAllOtaBundles')
    assert.equal(delAll.data.scope, 'all')
    assert.deepEqual(host.shell.getDeletedOtaBundles(), ['aloka-demo', '*'])

    const appInfo = await new Promise((resolve) =>
      globalThis.NativeModules.LynxShellModule.getAppInfo(resolve),
    )
    assert.equal(appInfo.nativeSdkVersion, '1.2.0')
    assert.equal(appInfo.appVersion, '1.0.0')
    assert.equal(appInfo.platform, 'ios')

    // Messaging & Business Events
    const broadcastSeen = []
    host.addGlobalEventListener('syncCart', (p) => broadcastSeen.push(p))
    await callShell('emitToNative', 'analyticsReady', { ok: true })
    await callShell('broadcast', 'syncCart', { count: 3 })
    await callShell('sendToPage', 'page-2', 'refresh', { force: true })
    const biz = await callShell('reportBusinessEvent', 'checkout', 'submit', JSON.stringify({ amount: 99 }))
    assert.equal(biz.code, 0)
    assert.equal(biz.data.stage, 'queued')
    assert.equal(host.shell.getBusinessEvents().length, 1)
    assert.deepEqual(host.shell.getBusinessEvents()[0].attributes, { amount: 99 })
    assert.deepEqual(broadcastSeen, [{ count: 3 }])
    assert.equal(host.shell.getNativeEvents().length, 1)
    assert.equal(host.shell.getPageMessages().length, 1)
  })
})

describe('Fake LynxCapacitorModule (40 domains / 146 methods)', () => {
  it('exposes exact 40 domains / 146 methods, stateful defaults, ScreenReader.speak, and mockMethod', async () => {
    const host = installAlokaTestHost()

    const domainCount = Object.keys(TEST_CAPACITOR_CATALOG).length
    const methodCount = Object.values(TEST_CAPACITOR_CATALOG).reduce((sum, list) => sum + list.length, 0)
    assert.equal(domainCount, 40)
    assert.equal(methodCount, 146)

    const headers = JSON.parse(globalThis.NativeModules.LynxCapacitorModule.getPluginHeaders())
    const status = JSON.parse(globalThis.NativeModules.LynxCapacitorModule.getCapabilityStatus())
    assert.equal(headers.length, 40)
    assert.equal(status.length, 40)
    assert.equal(globalThis.NativeModules.LynxCapacitorModule.getPlatform(), 'ios')

    // Preferences
    await callCapacitorRaw('Preferences', 'set', { key: 'theme', value: 'dark' })
    const prefGet = await callCapacitorRaw('Preferences', 'get', { key: 'theme' })
    assert.equal(prefGet.success, true)
    assert.equal(prefGet.data.value, 'dark')

    // Clipboard
    await callCapacitorRaw('Clipboard', 'write', { string: 'aloka-copy' })
    const clip = await callCapacitorRaw('Clipboard', 'read')
    assert.equal(clip.data.value, 'aloka-copy')

    // ScreenReader
    const speakRes = await callCapacitorRaw('ScreenReader', 'speak', { value: 'Order confirmed' })
    assert.equal(speakRes.success, true)
    assert.deepEqual(host.capacitor.spokenMessages, ['Order confirmed'])

    // SplashScreen & StatusBar
    assert.equal(host.capacitor.isSplashVisible(), true)
    await callCapacitorRaw('SplashScreen', 'hide')
    assert.equal(host.capacitor.isSplashVisible(), false)
    await callCapacitorRaw('StatusBar', 'setStyle', { style: 'DARK' })
    assert.equal(host.capacitor.getStatusBarState().style, 'DARK')

    // Filesystem
    await callCapacitorRaw('Filesystem', 'writeFile', { path: '/notes/a.txt', data: 'hello' })
    const readRes = await callCapacitorRaw('Filesystem', 'readFile', { path: '/notes/a.txt' })
    assert.equal(readRes.data.data, 'hello')

    // Network & Biometrics & Geolocation & Browser & Toast
    host.capacitor.setNetworkStatus({ connected: false, connectionType: 'none' })
    const netRes = await callCapacitorRaw('Network', 'getStatus')
    assert.equal(netRes.data.connected, false)

    host.capacitor.setBiometricsState({ authorized: false })
    const bioFail = await callCapacitorRaw('Biometrics', 'authenticate')
    assert.equal(bioFail.success, false)

    await callCapacitorRaw('Toast', 'show', { text: 'Saved!' })
    assert.equal(host.capacitor.getToastHistory().length, 1)

    await callCapacitorRaw('Browser', 'open', { url: 'https://aloka.dev' })
    assert.deepEqual(host.capacitor.getOpenedUrls(), ['https://aloka.dev'])

    // mockMethod override & restore
    const restore = host.capacitor.mockMethod('Device', 'getInfo', () => ({
      model: 'CustomMockPhone',
      platform: 'ios',
    }))
    const mockedInfo = await callCapacitorRaw('Device', 'getInfo')
    assert.equal(mockedInfo.data.model, 'CustomMockPhone')
    restore()
    const defaultInfo = await callCapacitorRaw('Device', 'getInfo')
    assert.equal(defaultInfo.data.model, 'iPhone16,1')

    assert.ok(host.capacitor.getCalls().length >= 12)
    assert.equal(host.capacitor.getCalls('ScreenReader', 'speak').length, 1)
  })
})

describe('All 38 AngularLynx* Capability Fakes & Ergonomic Controllers', () => {
  it('registers and exercises all 38 AngularLynx* modules and controllers', async () => {
    const host = installAlokaTestHost()

    assert.equal(TEST_ANGULAR_LYNX_MODULE_NAMES.length, 38)
    for (const moduleName of TEST_ANGULAR_LYNX_MODULE_NAMES) {
      assert.ok(
        globalThis.NativeModules[moduleName],
        `Expected NativeModules.${moduleName} to be registered`,
      )
    }

    // 1. Web Standards & Host: Crypto, WebSocket, HttpStream, Shell
    const rand = await callCapModule('AngularLynxCrypto', 'randomBytes', 16)
    assert.equal(rand.bytes.length, 16)
    assert.equal(typeof rand.base64, 'string')
    const words = globalThis.NativeModules.AngularLynxCrypto.getRandomValues(10)
    assert.equal(words[words.length - 1], 10)
    assert.equal(words.length, Math.ceil(10 / 4) + 1)

    const wsEvents = []
    host.addGlobalEventListener('angularLynxWebSocket', (e) => wsEvents.push(e))
    globalThis.NativeModules.AngularLynxWebSocket.connect(1, 'wss://echo.test', ['v1'])
    globalThis.NativeModules.AngularLynxWebSocket.sendText(1, 'hello-ws')
    host.devices.web.pushWebSocketOpen(1, 'v1')
    host.devices.web.pushWebSocketMessage(1, 'world-ws')
    host.devices.web.pushWebSocketClose(1, 1000, 'bye')
    assert.equal(host.devices.web.getSentWebSocketMessages(1)[0].data, 'hello-ws')
    assert.equal(wsEvents.length, 3)

    const httpEvents = []
    host.addGlobalEventListener('angularLynxHttpStream', (e) => httpEvents.push(e))
    globalThis.NativeModules.AngularLynxHttpStream.start(7, { url: 'https://api.test/sse', method: 'GET' })
    host.devices.web.pushHttpStreamHead(7, 200, { 'content-type': 'text/event-stream' })
    host.devices.web.pushHttpStreamChunk(7, 'data: hi\n\n')
    host.devices.web.pushHttpStreamEnd(7)
    assert.equal(host.devices.web.getHttpStreams()[0].url, 'https://api.test/sse')
    assert.equal(httpEvents.length, 3)
    assert.equal(httpEvents[1].type, 'chunk')

    globalThis.NativeModules.AngularLynxShell.hideSplashScreen()
    globalThis.NativeModules.AngularLynxShell.reportFullyDrawn()
    globalThis.NativeModules.AngularLynxShell.markEvent('tti')
    assert.equal(host.devices.device.isSplashHidden(), true)
    assert.equal(host.devices.device.isFullyDrawn(), true)
    assert.deepEqual(host.devices.device.getMarkedEvents(), ['tti'])

    // 2. Storage (Secure, Local, Session)
    await callCapModule('AngularLynxSecureStorage', 'setItem', 'jwt', 'secret-1')
    assert.equal((await callCapModule('AngularLynxSecureStorage', 'getItem', 'jwt')).value, 'secret-1')
    await callCapModule('AngularLynxLocalStorage', 'setItem', 'k', 'v')
    assert.equal((await callCapModule('AngularLynxLocalStorage', 'getItem', 'k')).value, 'v')
    await callCapModule('AngularLynxSessionStorage', 'setItem', 's', '1')
    assert.equal((await callCapModule('AngularLynxSessionStorage', 'getItem', 's')).value, '1')

    // 3. Connectivity (Bluetooth, Nfc, Wifi)
    host.devices.connectivity.setBluetoothState('poweredOn')
    assert.equal((await callCapModule('AngularLynxBluetooth', 'state')).state, 'poweredOn')
    host.devices.connectivity.queueNfcTag({ id: 'tag-99', payload: 'ok' })
    assert.equal((await callCapModule('AngularLynxNfc', 'next')).id, 'tag-99')
    host.devices.connectivity.setCurrentWifi({ ssid: 'Office5G' })
    assert.equal((await callCapModule('AngularLynxWifi', 'currentNetwork')).ssid, 'Office5G')

    // 4. Sensors (Geolocation, Motion, Pedometer, Biometrics)
    host.devices.sensors.setLocation({ latitude: 31.2304, longitude: 121.4737, accuracy: 3 })
    const pos = await callCapModule('AngularLynxGeolocation', 'getCurrentPosition', {})
    assert.equal(pos.latitude, 31.2304)
    assert.equal((await callCapModule('AngularLynxMotion', 'availability')).accelerometer, true)
    host.devices.sensors.setSteps(4567)
    assert.equal((await callCapModule('AngularLynxPedometer', 'steps')).steps, 4567)
    host.devices.sensors.setBiometricAuthorized(false)
    assert.equal((await callCapModule('AngularLynxBiometrics', 'authenticate', {})).authenticated, false)
    host.devices.sensors.setBiometricAuthorized(true)
    assert.equal((await callCapModule('AngularLynxBiometrics', 'authenticate', {})).authenticated, true)

    // 5. Media (BarcodeScanner, AudioPlayer, AudioRecorder, ImagePicker, PhotoLibrary, FilePicker)
    host.devices.media.setBarcodeScanResult({ value: 'ISBN-978', format: 'ean13', canceled: false })
    assert.equal((await callCapModule('AngularLynxBarcodeScanner', 'scan', {})).value, 'ISBN-978')
    await callCapModule('AngularLynxAudioPlayer', 'load', { url: 'https://cdn.test/a.mp3', autoplay: true })
    await callCapModule('AngularLynxAudioPlayer', 'seek', { position: 42 })
    assert.equal(host.devices.media.getAudioPlayerState().position, 42)
    await callCapModule('AngularLynxAudioRecorder', 'start', {})
    const recStop = await callCapModule('AngularLynxAudioRecorder', 'stop')
    assert.ok(recStop.durationMs > 0)
    assert.equal((await callCapModule('AngularLynxImagePicker', 'pick', {})).canceled, false)
    await callCapModule('AngularLynxPhotoLibrary', 'save', { uri: 'file:///tmp/x.png' })
    assert.equal(host.devices.media.getSavedPhotos().length, 1)
    assert.equal((await callCapModule('AngularLynxFilePicker', 'pick', {})).files.length, 1)

    // 6. Device (Network, Haptics, Clipboard, Notifications, Push)
    const netEvents = []
    host.addGlobalEventListener('angularLynxNetwork', (e) => netEvents.push(e))
    host.devices.device.goOffline()
    assert.equal((await callCapModule('AngularLynxNetwork', 'status')).connected, false)
    host.devices.device.goOnline('cellular', true)
    assert.equal((await callCapModule('AngularLynxNetwork', 'status')).type, 'cellular')
    assert.equal(netEvents.length, 2)

    await callCapModule('AngularLynxHaptics', 'impact', 'heavy')
    assert.equal(host.devices.device.getHapticsHistory()[0].value, 'heavy')
    await callCapModule('AngularLynxClipboard', 'setText', 'copied!')
    assert.equal((await callCapModule('AngularLynxClipboard', 'getText')).text, 'copied!')
    await callCapModule('AngularLynxNotifications', 'schedule', { id: 'n1', title: 'Hi' })
    assert.equal((await callCapModule('AngularLynxNotifications', 'pending')).notifications.length, 1)
    assert.equal((await callCapModule('AngularLynxPush', 'register')).token, 'aloka-test-push-token')

    // 7. People (Contacts, ContactPicker, Calendar)
    assert.equal((await callCapModule('AngularLynxContacts', 'getAll', {})).contacts.length, 1)
    assert.equal((await callCapModule('AngularLynxContactPicker', 'pick', {})).canceled, false)
    const calAdd = await callCapModule('AngularLynxCalendar', 'addEvent', {
      title: 'Standup',
      startDate: 1000,
      endDate: 2000,
    })
    assert.equal(calAdd.ok, true)
    assert.equal(host.devices.people.getCalendarEvents().length, 1)

    // 8. Sharing & Links (Share, ShareTarget, Linking, Shortcuts)
    await callCapModule('AngularLynxShare', 'share', { title: 'Look', url: 'https://aloka.dev' })
    assert.equal(host.devices.sharing.getShareHistory().length, 1)
    host.devices.sharing.pushSharedItem({ text: 'shared-from-other-app' })
    assert.equal((await callCapModule('AngularLynxShareTarget', 'take')).items.length, 1)

    const linkEvents = []
    host.addGlobalEventListener('angularLynxURL', (e) => linkEvents.push(e))
    host.devices.sharing.pushIncomingLink('aloka://product/42')
    assert.deepEqual((await callCapModule('AngularLynxLinking', 'takeURLs')).urls, ['aloka://product/42'])
    assert.equal(linkEvents[0].url, 'aloka://product/42')

    await callCapModule('AngularLynxShortcuts', 'setDynamic', [{ id: 'scan', title: 'Scan' }])
    host.devices.sharing.pushShortcutActivation({ id: 'scan', route: '/scan' })
    assert.equal((await callCapModule('AngularLynxShortcuts', 'take')).shortcuts[0].id, 'scan')

    // 9. Accounts (WebAuth, AppleSignIn, GoogleSignIn, Purchases, StoreReview, Tracking)
    assert.equal((await callCapModule('AngularLynxWebAuth', 'start', {})).canceled, false)
    host.devices.accounts.setAppleSignInResult({ user: 'apple-custom', email: 'a@b.com' })
    assert.equal((await callCapModule('AngularLynxAppleSignIn', 'signIn', {})).user, 'apple-custom')
    assert.equal((await callCapModule('AngularLynxGoogleSignIn', 'available')).available, true)
    assert.equal((await callCapModule('AngularLynxPurchases', 'products', { ids: ['pro_monthly'] })).products.length, 1)
    await callCapModule('AngularLynxStoreReview', 'request')
    assert.equal(host.devices.accounts.getReviewRequestCount(), 1)
    assert.equal((await callCapModule('AngularLynxTracking', 'status')).status, 'authorized')

    // Verify all 38 modules were invoked and recorded by devices.getCalls()
    const invokedModules = new Set(host.devices.getCalls().map((c) => c.module))
    assert.equal(invokedModules.size, 38)
  })
})

describe('@aloka-lynx/testing/vitest', () => {
  it('wires setupAlokaVitest into beforeEach/afterEach hooks cleanly', () => {
    const beforeCallbacks = []
    const afterCallbacks = []

    const handle = setupAlokaVitest({
      platform: 'android',
      beforeEach: (fn) => beforeCallbacks.push(fn),
      afterEach: (fn) => afterCallbacks.push(fn),
    })

    assert.equal(beforeCallbacks.length, 1)
    assert.equal(afterCallbacks.length, 1)

    // Simulate test start
    beforeCallbacks[0]()
    assert.equal(handle.getHost().globalProps.os, 'android')

    // Simulate test teardown
    afterCallbacks[0]()
    assert.throws(() => handle.getHost(), /not installed/i)
  })

  it('builds Vitest 3 config with vitestTestingLibraryPlugin', () => {
    const fakePluginCalls = []
    const config = createAlokaVitestConfig({
      testingLibrary: { engineVersion: '3.1' },
      testingLibraryPlugin: (opts) => {
        fakePluginCalls.push(opts)
        return [{ name: 'mockTransformReactLynxPlugin' }]
      },
      plugins: [{ name: 'extraPlugin' }],
      test: { include: ['src/**/*.test.tsx'] },
    })

    assert.deepEqual(fakePluginCalls, [{ engineVersion: '3.1' }])
    assert.equal(config.plugins.length, 2)
    assert.equal(config.test.globals, true)
    assert.deepEqual(config.test.include, ['src/**/*.test.tsx'])
    assert.ok(Array.isArray(config.test.server.deps.inline))
    assert.equal(config.test.server.deps.inline.length, 3)
    assert.ok(config.test.server.deps.inline.some((r) => r instanceof RegExp && r.test('@lynx-js/lynx-ui')))
    assert.ok(config.test.server.deps.inline.some((r) => r instanceof RegExp && r.test('@aloka-lynx/ui')))
  })
})
