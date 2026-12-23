/**
 * HarmonyOS NativeModules 类型；与 `@aloka/lynx-bridge` 的 Android/iOS 协议保持对齐。
 */
import type {
  BusinessEventNativeResult,
  LynxShellModule,
  NativeResult,
} from '@aloka/lynx-bridge'

export type HarmonyNativeResult<T = unknown> = NativeResult<T>

export interface HarmonyAppInfo {
  platform: 'harmony'
  appVersion: string
  buildNumber: string
  systemVersion: string
  nativeSdkVersion?: string
}

export type HarmonyLynxShellModule = Omit<LynxShellModule, 'getAppInfo'> & {
  reportBusinessEvent(
    group: string,
    name: string,
    attributesJSON: string,
    callback: (result: BusinessEventNativeResult) => void,
  ): void
  getAppInfo(callback: (info: HarmonyAppInfo) => void): void
}

declare global {
  const NativeModules: {
    LynxShellModule: HarmonyLynxShellModule
  }
}

export {}
