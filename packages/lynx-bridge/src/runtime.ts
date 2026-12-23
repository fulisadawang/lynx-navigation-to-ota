import type {
  AlokaNativeModulesTable,
  LynxCapacitorModule,
  LynxShellModule,
  NativeResult,
} from './types.js'

export interface LynxGlobalEventEmitterLike {
  addListener(eventName: string, listener: (payload: unknown) => void): void
  removeListener(eventName: string, listener: (payload: unknown) => void): void
}

export interface LynxRuntimeLike {
  __globalProps?: Record<string, unknown>
  getJSModule?(name: 'GlobalEventEmitter'): LynxGlobalEventEmitterLike
}

export function getLynxRuntime(): LynxRuntimeLike | undefined {
  const host = globalThis as unknown as { lynx?: LynxRuntimeLike }
  return host.lynx
}

export function getNativeModulesTable(): AlokaNativeModulesTable | undefined {
  const host = globalThis as unknown as { NativeModules?: AlokaNativeModulesTable }
  if (host.NativeModules && typeof host.NativeModules === 'object') {
    return host.NativeModules
  }
  return undefined
}

export function getShellModule(): LynxShellModule {
  const mod = getNativeModulesTable()?.LynxShellModule
  if (!mod) {
    throw new Error('NativeModules.LynxShellModule is not registered in the current host')
  }
  return mod
}

export function tryGetShellModule(): LynxShellModule | undefined {
  return getNativeModulesTable()?.LynxShellModule
}

export function tryGetCapacitorModule(): LynxCapacitorModule | undefined {
  return getNativeModulesTable()?.LynxCapacitorModule
}

export function normalizeShellResult<T = unknown>(result: NativeResult<T>): NativeResult<T> {
  return {
    ...result,
    nativeCode: result.code,
    code: result.code === 0 ? 1 : 0,
    msg: result.msg || result.message || (result.code === 0 ? 'ok' : 'Native call failed'),
  }
}
