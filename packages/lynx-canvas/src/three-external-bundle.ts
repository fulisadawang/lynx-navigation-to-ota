export interface ThreeExternalBundleConfigOptions {
  /** External bundle identifier consumed by Lynx `loadScript` (default `"three-runtime"`). */
  id?: string
  /** Main-thread entry path for the application's Three.js scene/runtime module. */
  entryPath?: string
  /** Entry key name in the bundle output (defaults to `id`). */
  entryName?: string
  /** Target Lynx engine version (default `"4.1.0"`). */
  engineVersion?: string
  /** Main-thread layer constant (default `"main-thread"` from `@lynx-js/react-rsbuild-plugin` `LAYERS.MAIN_THREAD`). */
  mainThreadLayer?: string
  /** Additional Rslib/Rsbuild plugins to append. */
  extraPlugins?: unknown[]
}

export interface ThreeExternalBundleConfig {
  id: string
  source: {
    entry: Record<
      string,
      {
        import: string
        layer: string
      }
    >
  }
  engineVersion: string
  extraPlugins?: unknown[]
}

/**
 * Builds a clean, reusable external-bundle descriptor for Lynx main-thread
 * Three.js runtimes, decoupling business apps from any playground demo runners.
 *
 * Example usage in `rslib.three.config.ts`:
 * ```ts
 * import { defineExternalBundleRslibConfig } from '@lynx-js/lynx-bundle-rslib-config'
 * import { LAYERS, pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'
 * import { createThreeExternalBundleConfig } from '@aloka/lynx-canvas'
 *
 * const cfg = createThreeExternalBundleConfig({
 *   entryPath: './src/three-scene.main-thread.ts',
 *   mainThreadLayer: LAYERS.MAIN_THREAD,
 * })
 * export default defineExternalBundleRslibConfig({
 *   id: cfg.id,
 *   source: cfg.source,
 *   plugins: [pluginReactLynx({ engineVersion: cfg.engineVersion }), ...(cfg.extraPlugins ?? [])],
 * })
 * ```
 */
export function createThreeExternalBundleConfig(
  options: ThreeExternalBundleConfigOptions = {},
): ThreeExternalBundleConfig {
  const id = options.id?.trim() || 'three-runtime'
  const entryName = options.entryName?.trim() || id
  const entryPath = options.entryPath?.trim() || './src/three-main-thread.ts'
  const mainThreadLayer = options.mainThreadLayer?.trim() || 'main-thread'
  const engineVersion = options.engineVersion?.trim() || '4.1.0'

  return {
    id,
    source: {
      entry: {
        [entryName]: {
          import: entryPath,
          layer: mainThreadLayer,
        },
      },
    },
    engineVersion,
    ...(options.extraPlugins ? { extraPlugins: options.extraPlugins } : {}),
  }
}
