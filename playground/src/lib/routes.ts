/**
 * Playground 的构建入口与 Bundle 逻辑身份目录。
 *
 * `entry` 必须与 Rspeedy 的 source.entry key 一致，Bundle 名称统一由入口派生。
 * 这里不记录 pageId、releaseId、SHA 或运行时 URL，这些信息属于 OTA 发布和宿主回执。
 */

export type BundleMode = 'ota' | 'direct'

export interface BundleCatalogEntry {
  entry: string
  bundleName: `${string}.lynx.bundle`
  source: string
  mode: BundleMode
}

const ENTRY_NAMES = [
  'main',
  'showcase',
  'scheme-builder',
  'scheme-presets',
  'go-bundles',
  'nav-basic',
  'i18n-demo',
  'video-demo',
  'map-diagnostic',
  'map-layout',
  'map-scenarios',
  'map-scenario-detail',
  'map-bottom-sheet',
  'map-route-demo',
  'map-navigation-demo',
  'map-marker-overlay-demo',
  'map-mass-points-demo',
  'map-marker-demo',
  'map-layer-demo',
  'map-poi-demo',
  'map-performance',
  'map-location',
  'map-custom-marker',
  'nav-chain',
  'transition-gallery',
  'transition-detail',
  'gp-device',
  'gp-screen',
  'gp-container',
  'storage-demo',
  'media-choose',
  'media-upload',
  'media-download',
  'canvas-element',
  'canvas-2d',
  'canvas-e2e',
  'canvas-solar-system',
  'web-native-capabilities',
  'svg-charts',
  'ai-markdown-stream',
] as const

const DIRECT_ENTRIES = new Set<string>([
  'i18n-demo',
  'video-demo',
  'canvas-element',
  'canvas-2d',
  'canvas-e2e',
  'canvas-solar-system',
  'web-native-capabilities',
  'svg-charts',
  'map-custom-marker',
  'ai-markdown-stream',
])

export function bundleNameForEntry(entry: string): `${string}.lynx.bundle` {
  return `${entry}.lynx.bundle`
}

export const BUNDLE_CATALOG: readonly BundleCatalogEntry[] = Object.freeze(
  ENTRY_NAMES.map((entry) => ({
    entry,
    bundleName: bundleNameForEntry(entry),
    source: `./src/pages/${entry}/index.tsx`,
    mode: (DIRECT_ENTRIES.has(entry) ? 'direct' : 'ota') as BundleMode,
  })),
)

export type BundleName = (typeof BUNDLE_CATALOG)[number]['bundleName']

export const BUNDLE_CATALOG_BY_ENTRY: Readonly<Record<string, BundleCatalogEntry>> =
  Object.freeze(Object.fromEntries(BUNDLE_CATALOG.map((item) => [item.entry, item])))

/** Rspeedy 的 source.entry，保持入口 key 与 Bundle Catalog 同源。 */
export const SOURCE_ENTRIES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(BUNDLE_CATALOG.map((item) => [item.entry, item.source])),
)

export function getBundleCatalogEntry(entry: string): BundleCatalogEntry | undefined {
  return BUNDLE_CATALOG_BY_ENTRY[entry]
}
