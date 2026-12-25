/**
 * Android/iOS 页面侧 NativeModules 类型声明。
 *
 * 推荐业务项目直接安装并使用 `@aloka-lynx/bridge`（v1.2.0，`peerNativeSdk: ">=1.2.0 <2.0.0"`）。
 * 本文件保留为轻量示例入口并转发 `@aloka-lynx/bridge` 完整协议类型。
 */
import type {
  AppInfo,
  BusinessEventNativeResult,
  BusinessEventReceipt,
  BusinessEventRejectionReason,
  LocaleSelection,
  LocaleState,
  LynxCapacitorModule,
  LynxDebugModule,
  LynxShellModule,
  NativeResult,
  NativeTransitionSpec,
  OtaHealthResult,
  SafeAreaInsets,
  SharedElementRectTween,
  SharedElementSpec,
  ShellLayoutSnapshot,
  SkylineRouteConfig,
  SkylineRouteOptions,
  SkylineRouteType,
  SupportedLocale,
  TransitionState,
  TransitionStyle,
} from '@aloka-lynx/bridge'

export type {
  AppInfo,
  BusinessEventNativeResult,
  BusinessEventReceipt,
  BusinessEventRejectionReason,
  LocaleSelection,
  LocaleState,
  LynxCapacitorModule,
  LynxDebugModule,
  LynxShellModule,
  NativeResult,
  NativeTransitionSpec,
  OtaHealthResult,
  SafeAreaInsets,
  SharedElementRectTween,
  SharedElementSpec,
  ShellLayoutSnapshot,
  SkylineRouteConfig,
  SkylineRouteOptions,
  SkylineRouteType,
  SupportedLocale,
  TransitionState,
  TransitionStyle,
}

declare global {
  const NativeModules: {
    LynxShellModule: LynxShellModule
    LynxCapacitorModule?: LynxCapacitorModule
    LynxDebugModule?: LynxDebugModule
  }
}

export {}
