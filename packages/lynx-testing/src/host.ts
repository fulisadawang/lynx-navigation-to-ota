/**
 * Non-destructive Aloka Lynx test host installer (`installAlokaTestHost`,
 * `resetAlokaTestHost`, `getAlokaTestHost`).
 *
 * When running inside `@lynx-js/testing-environment`, `globalThis.lynx`
 * already exists with PAPI methods and runtime bindings. This module patches
 * ONLY Aloka-relevant fields (`__globalProps`, `getJSModule`, `addFont`,
 * `requestResourcePrefetch`, `cancelResourcePrefetch`) and restores the exact
 * pre-install property descriptors on `resetAlokaTestHost()`.
 */

import {
  createFakeCapabilities,
  type FakeCapabilitiesController,
} from './fakes/capabilities.js'
import {
  createFakeLynxCapacitor,
  type FakeLynxCapacitorController,
} from './fakes/capacitor.js'
import {
  createFakeLynxShell,
  type FakeLynxShellController,
  type FakeSafeAreaInsets,
  type SupportedLocale,
  type ThemeScheme,
} from './fakes/shell.js'

export type AlokaTestPlatform = 'ios' | 'android' | 'harmony'

export interface AlokaTestGlobalProps {
  os: AlokaTestPlatform | string
  platform: AlokaTestPlatform | string
  screenWidth: number
  screenHeight: number
  viewportWidth: number
  viewportHeight: number
  safeAreaInsets: FakeSafeAreaInsets
  theme: ThemeScheme | string
  locale: SupportedLocale | string
  nativeSdkVersion: string
  hasNativeNavBar: boolean
  __lynxShellLayout?: Record<string, unknown>
  __lynxShellLocale?: Record<string, unknown>
  [key: string]: unknown
}

export interface RecordedFontFace {
  'font-family'?: string
  src?: string
  [key: string]: unknown
  loadedAt: number
}

export interface RecordedPrefetchRequest {
  data: {
    data?: Array<{ uri: string; type?: string; param?: Record<string, unknown> }>
    [key: string]: unknown
  }
  config?: Record<string, unknown>
  timestamp: number
}

export interface RecordedGlobalEvent {
  name: string
  payload: unknown
  timestamp: number
}

export interface AlokaTestHostOptions {
  platform?: AlokaTestPlatform
  globalProps?: Partial<AlokaTestGlobalProps>
  initialRoute?: string
  initialRouteKey?: string
  appVersion?: string
  buildNumber?: string
  systemVersion?: string
  nativeSdkVersion?: string
  locale?: SupportedLocale
  theme?: ThemeScheme
  storage?: Record<string, string>
  otaReleaseId?: string
}

export interface TestGlobalEventEmitter {
  addListener(eventName: string, listener: (payload: unknown) => void): void
  removeListener(eventName: string, listener: (payload: unknown) => void): void
  removeAllListeners(eventName?: string): void
  emit(eventName: string, payload?: unknown): void
  trigger(eventName: string, params?: unknown): void
  listenerCount(eventName: string): number
}

export interface AlokaTestHost {
  readonly shell: FakeLynxShellController
  readonly capacitor: FakeLynxCapacitorController
  readonly devices: FakeCapabilitiesController
  readonly globalProps: AlokaTestGlobalProps
  readonly loadedFonts: RecordedFontFace[]
  readonly prefetchedResources: RecordedPrefetchRequest[]
  readonly cancelledPrefetches: RecordedPrefetchRequest[]
  readonly eventEmitter: TestGlobalEventEmitter
  emitGlobalEvent(name: string, payload?: unknown): void
  addGlobalEventListener(name: string, listener: (payload: unknown) => void): () => void
  getGlobalEventHistory(name?: string): RecordedGlobalEvent[]
  updateGlobalProps(partial: Record<string, unknown>): AlokaTestGlobalProps
  reset(): void
  uninstall(): void
}

interface SavedDescriptor {
  hadOwn: boolean
  descriptor?: PropertyDescriptor
}

function captureDescriptor(target: object, key: string): SavedDescriptor {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  return {
    hadOwn: descriptor !== undefined,
    descriptor,
  }
}

function restoreDescriptor(target: Record<string, unknown>, key: string, saved: SavedDescriptor): void {
  if (saved.hadOwn && saved.descriptor) {
    Object.defineProperty(target, key, saved.descriptor)
  } else {
    delete target[key]
  }
}

function defaultSafeAreaForPlatform(platform: AlokaTestPlatform): FakeSafeAreaInsets {
  if (platform === 'android') {
    return { top: 24, right: 0, bottom: 0, left: 0 }
  }
  if (platform === 'harmony') {
    return { top: 38, right: 0, bottom: 28, left: 0 }
  }
  return { top: 47, right: 0, bottom: 34, left: 0 }
}

function createEventEmitter(): {
  emitter: TestGlobalEventEmitter
  history: RecordedGlobalEvent[]
  clear(): void
} {
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const history: RecordedGlobalEvent[] = []

  const dispatch = (eventName: string, payload: unknown): void => {
    history.push({ name: eventName, payload, timestamp: Date.now() })
    const set = listeners.get(eventName)
    if (!set || set.size === 0) return
    for (const fn of Array.from(set)) {
      fn(payload)
    }
  }

  const emitter: TestGlobalEventEmitter = {
    addListener(eventName, listener) {
      let set = listeners.get(eventName)
      if (!set) {
        set = new Set()
        listeners.set(eventName, set)
      }
      set.add(listener)
    },
    removeListener(eventName, listener) {
      const set = listeners.get(eventName)
      if (!set) return
      set.delete(listener)
      if (set.size === 0) listeners.delete(eventName)
    },
    removeAllListeners(eventName) {
      if (eventName === undefined) {
        listeners.clear()
      } else {
        listeners.delete(eventName)
      }
    },
    emit(eventName, payload) {
      dispatch(eventName, payload)
    },
    trigger(eventName, params) {
      const normalized = Array.isArray(params) && params.length === 1 ? params[0] : params
      dispatch(eventName, normalized)
    },
    listenerCount(eventName) {
      return listeners.get(eventName)?.size ?? 0
    },
  }

  return {
    emitter,
    history,
    clear() {
      listeners.clear()
      history.length = 0
    },
  }
}

let activeHost: AlokaTestHost | null = null
let activeCleanup: (() => void) | null = null

export function installAlokaTestHost(options: AlokaTestHostOptions = {}): AlokaTestHost {
  if (activeCleanup) {
    activeCleanup()
  }

  const globalRecord = globalThis as unknown as Record<string, unknown>
  const platform: AlokaTestPlatform =
    options.platform ??
    ((options.globalProps?.os === 'android' ||
    options.globalProps?.os === 'ios' ||
    options.globalProps?.os === 'harmony'
      ? options.globalProps.os
      : 'ios') as AlokaTestPlatform)
  const nativeSdkVersion =
    options.nativeSdkVersion ??
    (typeof options.globalProps?.nativeSdkVersion === 'string'
      ? options.globalProps.nativeSdkVersion
      : '1.2.0')
  const locale: SupportedLocale =
    options.locale ??
    (options.globalProps?.locale === 'en-US' ? 'en-US' : 'zh-CN')
  const theme: ThemeScheme =
    options.theme ??
    (options.globalProps?.theme === 'Dark'
      ? 'Dark'
      : options.globalProps?.theme === 'Auto'
        ? 'Auto'
        : 'Light')

  const defaultInsets = defaultSafeAreaForPlatform(platform)
  const mergedInsets: FakeSafeAreaInsets = {
    top: options.globalProps?.safeAreaInsets?.top ?? defaultInsets.top,
    right: options.globalProps?.safeAreaInsets?.right ?? defaultInsets.right,
    bottom: options.globalProps?.safeAreaInsets?.bottom ?? defaultInsets.bottom,
    left: options.globalProps?.safeAreaInsets?.left ?? defaultInsets.left,
  }

  // Capture existing globalThis.lynx & globalThis.NativeModules for clean restoration
  const hadLynxOnGlobal = Object.prototype.hasOwnProperty.call(globalRecord, 'lynx')
  const savedLynxGlobalDesc = captureDescriptor(globalRecord, 'lynx')
  const existingLynxObj =
    globalRecord.lynx && typeof globalRecord.lynx === 'object'
      ? (globalRecord.lynx as Record<string, unknown>)
      : null

  const lynxTarget: Record<string, unknown> = existingLynxObj ?? {}
  if (!existingLynxObj) {
    globalRecord.lynx = lynxTarget
  }

  const patchedLynxKeys = [
    '__globalProps',
    'getJSModule',
    'addFont',
    'requestResourcePrefetch',
    'cancelResourcePrefetch',
    'createSelectorQuery',
  ] as const

  const savedLynxPropDescs = new Map<string, SavedDescriptor>()
  for (const key of patchedLynxKeys) {
    savedLynxPropDescs.set(key, captureDescriptor(lynxTarget, key))
  }

  const existingGlobalProps =
    lynxTarget.__globalProps &&
    typeof lynxTarget.__globalProps === 'object' &&
    !Array.isArray(lynxTarget.__globalProps)
      ? (lynxTarget.__globalProps as Record<string, unknown>)
      : {}

  const originalGetJSModule =
    typeof lynxTarget.getJSModule === 'function'
      ? (lynxTarget.getJSModule as (name: string) => unknown)
      : null

  const originalCreateSelectorQuery =
    typeof lynxTarget.createSelectorQuery === 'function'
      ? (lynxTarget.createSelectorQuery as () => Record<string, unknown>)
      : null

  const buildInitialGlobalProps = (): AlokaTestGlobalProps => {
    const base: AlokaTestGlobalProps = {
      ...existingGlobalProps,
      os: platform,
      platform,
      screenWidth: 390,
      screenHeight: 844,
      viewportWidth: 390,
      viewportHeight: 844,
      safeAreaInsets: { ...mergedInsets },
      theme,
      locale,
      nativeSdkVersion,
      hasNativeNavBar: false,
      ...(options.globalProps ?? {}),
    }
    base.safeAreaInsets = {
      top: options.globalProps?.safeAreaInsets?.top ?? mergedInsets.top,
      right: options.globalProps?.safeAreaInsets?.right ?? mergedInsets.right,
      bottom: options.globalProps?.safeAreaInsets?.bottom ?? mergedInsets.bottom,
      left: options.globalProps?.safeAreaInsets?.left ?? mergedInsets.left,
    }
    base.__lynxShellLayout = {
      screenWidth: base.screenWidth,
      screenHeight: base.screenHeight,
      viewportWidth: base.viewportWidth,
      viewportHeight: base.viewportHeight,
      layoutRevision: 0,
      safeAreaInsets: { ...base.safeAreaInsets },
    }
    return base
  }

  const globalProps: AlokaTestGlobalProps = buildInitialGlobalProps()
  lynxTarget.__globalProps = globalProps

  const { emitter, history: eventHistory, clear: clearEvents } = createEventEmitter()
  const loadedFonts: RecordedFontFace[] = []
  const prefetchedResources: RecordedPrefetchRequest[] = []
  const cancelledPrefetches: RecordedPrefetchRequest[] = []

  // Patch lynx methods non-destructively (preserving any PAPI/testing-env properties)
  lynxTarget.getJSModule = (name: string): unknown => {
    if (name === 'GlobalEventEmitter') {
      return emitter
    }
    if (originalGetJSModule) {
      return originalGetJSModule.call(lynxTarget, name)
    }
    return undefined
  }

  lynxTarget.addFont = (
    fontFace: Record<string, unknown>,
    callback?: () => void,
  ): void => {
    loadedFonts.push({
      ...(fontFace ?? {}),
      loadedAt: Date.now(),
    })
    callback?.()
  }

  lynxTarget.requestResourcePrefetch = (
    data: { data?: Array<{ uri: string; type?: string; param?: Record<string, unknown> }> },
    callback?: (res: {
      code: number
      msg: string
      details: Array<{ code: number; msg: string; uri: string; type: string }>
    }) => void,
    config?: Record<string, unknown>,
  ): void => {
    prefetchedResources.push({
      data: data ?? { data: [] },
      config: config ? { ...config } : undefined,
      timestamp: Date.now(),
    })
    const items = Array.isArray(data?.data) ? data.data : []
    callback?.({
      code: 0,
      msg: 'ok',
      details: items.map((item) => ({
        code: 0,
        msg: 'ok',
        uri: String(item.uri ?? ''),
        type: String(item.type ?? 'image'),
      })),
    })
  }

  lynxTarget.cancelResourcePrefetch = (
    data: { data?: Array<{ uri: string; type?: string; param?: Record<string, unknown> }> },
    callback?: (res: {
      code: number
      msg: string
      details: Array<{ code: number; msg: string; uri: string; type: string }>
    }) => void,
  ): void => {
    cancelledPrefetches.push({
      data: data ?? { data: [] },
      timestamp: Date.now(),
    })
    const items = Array.isArray(data?.data) ? data.data : []
    callback?.({
      code: 0,
      msg: 'ok',
      details: items.map((item) => ({
        code: 0,
        msg: 'ok',
        uri: String(item.uri ?? ''),
        type: String(item.type ?? 'image'),
      })),
    })
  }

  // Wrap createSelectorQuery so NodesRef.invoke / fields / path never throw
  // `Error('not implemented')` inside @lynx-js/testing-environment when mounting
  // @lynx-js/lynx-ui components (Input, KeyboardAwareRoot, TabsRoot, etc.).
  const createSafeNodesRef = (
    underlyingRef: Record<string, unknown> | null,
    queueTask: (task: () => void) => void,
    runExec: () => void,
  ): Record<string, unknown> => {
    const defaultRect = () => {
      const w = Number(globalProps.viewportWidth ?? globalProps.screenWidth ?? 390)
      const h = Number(globalProps.viewportHeight ?? globalProps.screenHeight ?? 844)
      return { width: w, height: h, left: 0, top: 0, right: w, bottom: h }
    }

    const overrides: Record<string, unknown> = {
      setNativeProps(nativeProps?: Record<string, unknown>) {
        if (underlyingRef && typeof underlyingRef.setNativeProps === 'function') {
          try {
            const ret = (underlyingRef.setNativeProps as (p: unknown) => unknown).call(
              underlyingRef,
              nativeProps,
            )
            if (ret && typeof ret === 'object') {
              return ret
            }
          } catch {
            // Fall through to safe stub when testing-environment throws 'not implemented'.
          }
        }
        queueTask(() => {})
        return {
          exec() {
            runExec()
          },
        }
      },
      invoke(opts?: {
        method?: string
        params?: Record<string, unknown>
        success?: (res: Record<string, unknown>) => void
        fail?: (res: Record<string, unknown>) => void
      }) {
        let delegated = false
        if (underlyingRef && typeof underlyingRef.invoke === 'function') {
          try {
            const ret = (underlyingRef.invoke as (o: unknown) => unknown).call(underlyingRef, opts)
            if (ret && typeof ret === 'object') {
              delegated = true
              return ret
            }
          } catch {
            // Fall through to safe stub when testing-environment throws 'not implemented'.
          }
        }
        if (!delegated) {
          queueTask(() => {
            opts?.success?.({})
          })
        }
        return {
          exec() {
            runExec()
          },
        }
      },
      fields(
        fieldsSpec?: Record<string, unknown>,
        callback?: (res: Record<string, unknown>) => void,
      ) {
        let delegated = false
        if (underlyingRef && typeof underlyingRef.fields === 'function') {
          try {
            const ret = (underlyingRef.fields as (f: unknown, c: unknown) => unknown).call(
              underlyingRef,
              fieldsSpec,
              callback,
            )
            if (ret && typeof ret === 'object') {
              delegated = true
              return ret
            }
          } catch {
            // Fall through to safe stub.
          }
        }
        if (!delegated) {
          queueTask(() => {
            callback?.(defaultRect())
          })
        }
        return {
          exec() {
            runExec()
          },
        }
      },
      boundingClientRect(callback?: (res: Record<string, unknown>) => void) {
        queueTask(() => {
          callback?.(defaultRect())
        })
        return {
          exec() {
            runExec()
          },
        }
      },
      path(callback?: (res: { path: unknown[] }) => void) {
        let delegated = false
        if (underlyingRef && typeof underlyingRef.path === 'function') {
          try {
            const ret = (underlyingRef.path as (c: unknown) => unknown).call(
              underlyingRef,
              callback,
            )
            if (ret && typeof ret === 'object') {
              delegated = true
              return ret
            }
          } catch {
            // Fall through to safe stub.
          }
        }
        if (!delegated) {
          queueTask(() => {
            callback?.({ path: [] })
          })
        }
        return {
          exec() {
            runExec()
          },
        }
      },
      exec() {
        runExec()
      },
    }

    if (!underlyingRef) {
      return overrides
    }

    return new Proxy(underlyingRef, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(overrides, prop)) {
          return overrides[prop]
        }
        const value = Reflect.get(target, prop, receiver)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  }

  const wrapSelectorQuery = (underlyingQuery: Record<string, unknown> | null): Record<string, unknown> => {
    const tasks: Array<() => void> = []
    const queueTask = (task: () => void) => {
      tasks.push(task)
    }
    const runExec = () => {
      const pending = tasks.splice(0, tasks.length)
      for (const task of pending) {
        task()
      }
      if (underlyingQuery && typeof underlyingQuery.exec === 'function') {
        try {
          ;(underlyingQuery.exec as () => void).call(underlyingQuery)
        } catch {
          // Ignore unimplemented exec errors in testing-environment.
        }
      }
    }

    const selectWith = (methodName: string, args: unknown[]): Record<string, unknown> => {
      let underlyingRef: Record<string, unknown> | null = null
      if (underlyingQuery && typeof underlyingQuery[methodName] === 'function') {
        try {
          const result = (underlyingQuery[methodName] as (...a: unknown[]) => unknown).apply(
            underlyingQuery,
            args,
          )
          if (result && typeof result === 'object') {
            underlyingRef = result as Record<string, unknown>
          }
        } catch {
          underlyingRef = null
        }
      }
      return createSafeNodesRef(underlyingRef, queueTask, runExec)
    }

    const queryOverrides: Record<string, unknown> = {
      in(component: unknown) {
        if (underlyingQuery && typeof underlyingQuery.in === 'function') {
          try {
            const next = (underlyingQuery.in as (c: unknown) => unknown).call(
              underlyingQuery,
              component,
            )
            if (next && typeof next === 'object') {
              return wrapSelectorQuery(next as Record<string, unknown>)
            }
          } catch {
            // Fall through to current proxy.
          }
        }
        return queryProxy
      },
      select(...args: unknown[]) {
        return selectWith('select', args)
      },
      selectAll(...args: unknown[]) {
        return selectWith('selectAll', args)
      },
      selectUniqueID(...args: unknown[]) {
        return selectWith('selectUniqueID', args)
      },
      selectRoot(...args: unknown[]) {
        return selectWith('selectRoot', args)
      },
      exec() {
        runExec()
      },
    }

    const queryProxy: Record<string, unknown> = underlyingQuery
      ? new Proxy(underlyingQuery, {
          get(target, prop, receiver) {
            if (
              typeof prop === 'string' &&
              Object.prototype.hasOwnProperty.call(queryOverrides, prop)
            ) {
              return queryOverrides[prop]
            }
            const value = Reflect.get(target, prop, receiver)
            return typeof value === 'function' ? value.bind(target) : value
          },
        })
      : queryOverrides

    return queryProxy
  }

  lynxTarget.createSelectorQuery = () => {
    let underlying: Record<string, unknown> | null = null
    if (originalCreateSelectorQuery) {
      try {
        const created = originalCreateSelectorQuery.call(lynxTarget)
        if (created && typeof created === 'object') {
          underlying = created
        }
      } catch {
        underlying = null
      }
    }
    return wrapSelectorQuery(underlying)
  }

  const updateGlobalProps = (partial: Record<string, unknown>): AlokaTestGlobalProps => {
    Object.assign(globalProps, partial)
    return globalProps
  }

  const emitGlobalEvent = (name: string, payload?: unknown): void => {
    emitter.emit(name, payload)
  }

  // Instantiate stateful fakes
  const shell = createFakeLynxShell(
    {
      globalProps,
      emitGlobalEvent,
      updateGlobalProps,
    },
    {
      platform,
      appVersion: options.appVersion,
      buildNumber: options.buildNumber,
      systemVersion: options.systemVersion,
      nativeSdkVersion,
      initialRoute: options.initialRoute,
      initialRouteKey: options.initialRouteKey,
      locale,
      theme,
      storage: options.storage,
      otaReleaseId: options.otaReleaseId,
    },
  )

  const capacitor = createFakeLynxCapacitor(
    { emitGlobalEvent },
    {
      platform,
      appVersion: options.appVersion,
      buildNumber: options.buildNumber,
      locale,
    },
  )

  const devices = createFakeCapabilities(
    { emitGlobalEvent },
    { platform },
  )

  const debugModule = {
    getSnapshot(callback: (snapshotJSON: string) => void) {
      callback(
        JSON.stringify({
          platform,
          nativeSdkVersion,
          stack: shell.getStack(),
          businessEvents: shell.getBusinessEvents(),
          capacitorCallCount: capacitor.getCalls().length,
          capabilityCallCount: devices.getCalls().length,
        }),
      )
    },
    clear(callback?: (result: { code: number; message: string }) => void) {
      callback?.({ code: 0, message: 'ok' })
    },
    open(callback?: (result: { code: number; message: string }) => void) {
      callback?.({ code: 0, message: 'ok' })
    },
  }

  // Patch globalThis.NativeModules non-destructively
  const hadNativeModulesOnGlobal = Object.prototype.hasOwnProperty.call(
    globalRecord,
    'NativeModules',
  )
  const savedNativeModulesDesc = captureDescriptor(globalRecord, 'NativeModules')
  const existingNativeModules =
    globalRecord.NativeModules && typeof globalRecord.NativeModules === 'object'
      ? (globalRecord.NativeModules as Record<string, unknown>)
      : null

  const nativeModulesTarget: Record<string, unknown> = existingNativeModules ?? {}
  if (!existingNativeModules) {
    globalRecord.NativeModules = nativeModulesTarget
  }

  const installedModuleEntries: Array<[string, unknown]> = [
    ['LynxShellModule', shell.module],
    ['LynxCapacitorModule', capacitor.module],
    ['LynxDebugModule', debugModule],
    ...Object.entries(devices.modules),
  ]

  const savedNativeModuleDescs = new Map<string, SavedDescriptor>()
  for (const [modName, modImpl] of installedModuleEntries) {
    savedNativeModuleDescs.set(modName, captureDescriptor(nativeModulesTarget, modName))
    nativeModulesTarget[modName] = modImpl
  }

  let uninstalled = false
  const cleanup = (): void => {
    if (uninstalled) return
    uninstalled = true

    clearEvents()

    if (existingLynxObj) {
      for (const [key, saved] of savedLynxPropDescs.entries()) {
        restoreDescriptor(lynxTarget, key, saved)
      }
    } else if (hadLynxOnGlobal) {
      restoreDescriptor(globalRecord, 'lynx', savedLynxGlobalDesc)
    } else {
      delete globalRecord.lynx
    }

    if (existingNativeModules) {
      for (const [key, saved] of savedNativeModuleDescs.entries()) {
        restoreDescriptor(nativeModulesTarget, key, saved)
      }
    } else if (hadNativeModulesOnGlobal) {
      restoreDescriptor(globalRecord, 'NativeModules', savedNativeModulesDesc)
    } else {
      delete globalRecord.NativeModules
    }

    if (activeCleanup === cleanup) {
      activeCleanup = null
      activeHost = null
    }
  }

  const host: AlokaTestHost = {
    shell,
    capacitor,
    devices,
    globalProps,
    loadedFonts,
    prefetchedResources,
    cancelledPrefetches,
    eventEmitter: emitter,

    emitGlobalEvent,

    addGlobalEventListener(name, listener) {
      emitter.addListener(name, listener)
      return () => emitter.removeListener(name, listener)
    },

    getGlobalEventHistory(name) {
      return eventHistory
        .filter((evt) => !name || evt.name === name)
        .map((evt) => ({ ...evt }))
    },

    updateGlobalProps,

    reset() {
      loadedFonts.length = 0
      prefetchedResources.length = 0
      cancelledPrefetches.length = 0
      eventHistory.length = 0
      const fresh = buildInitialGlobalProps()
      for (const key of Object.keys(globalProps)) {
        delete globalProps[key]
      }
      Object.assign(globalProps, fresh)
      shell.reset()
      capacitor.reset()
      devices.reset()
    },

    uninstall() {
      cleanup()
    },
  }

  activeHost = host
  activeCleanup = cleanup
  return host
}

export function resetAlokaTestHost(): void {
  if (activeCleanup) {
    activeCleanup()
  }
}

export function getAlokaTestHost(): AlokaTestHost {
  if (!activeHost) {
    throw new Error(
      'Aloka test host is not installed. Call installAlokaTestHost() or setupAlokaVitest() first.',
    )
  }
  return activeHost
}
