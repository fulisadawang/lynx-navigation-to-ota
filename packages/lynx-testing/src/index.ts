/**
 * @aloka-lynx/testing
 *
 * Zero-flake unit & component testing toolkit for Aloka Lynx SDK v1.2+:
 * - Non-destructive test host (`installAlokaTestHost`, `resetAlokaTestHost`, `getAlokaTestHost`)
 * - Stateful `LynxShellModule` fake (route stack, storage, locale, theme/layout events, OTA, business events)
 * - Stateful 40-domain / 146-method `LynxCapacitorModule` fake
 * - Stateful fakes & 7 ergonomic controllers for all 38 `AngularLynx*` native modules
 *
 * For Vitest 3 preset & hooks, import from `@aloka-lynx/testing/vitest`.
 */

export * from './host.js'
export * from './fakes/shell.js'
export * from './fakes/capacitor.js'
export * from './fakes/capabilities.js'
