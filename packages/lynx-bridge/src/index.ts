/**
 * @aloka-lynx/bridge
 *
 * Unified TypeScript client and protocol definitions for:
 * - LynxShellModule (navigation, OTA, locale, layout/safeArea, storage, media, business events)
 * - LynxCapacitorModule (40 domains / 146 methods)
 * - assertNativeSdkCompatibility() host version guard (`>=1.2.0 <2.0.0`)
 */

export * from './types.js'
export * from './runtime.js'
export * from './shell.js'
export * from './capacitor.js'
export * from './storage.js'
export * from './media.js'
export * from './locale.js'
export * from './layout.js'
export * from './resources.js'
export * from './theme.js'
export * from './compatibility.js'
