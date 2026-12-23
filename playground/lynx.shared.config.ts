// Copyright (c) 2025 TikTok Pte. Ltd.
// Licensed under the Apache License Version 2.0 that can be found in the
// LICENSE file in the root directory of this source tree.
import { defineConfig } from '@lynx-js/rspeedy'
import { pluginQRCode } from '@lynx-js/qrcode-rsbuild-plugin'
import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'
import { SOURCE_ENTRIES } from './src/lib/routes.js'

function toSparklingScheme(url: string) {
  const devUrl = new URL(url)
  devUrl.searchParams.set('fullscreen', 'true')
  return `hybrid://lynxview_page?url=${encodeURIComponent(devUrl.toString())}`
}

export default defineConfig({
  source: {
    entry: SOURCE_ENTRIES,
  },
  output: {
    // 使用小写 bundles 作为跨端逻辑资源前缀；iOS Provider 会把 bundles/ 映射到
    // App Bundle 内实际的 Bundles folder reference，Android/HarmonyOS 保持小写路径。
    assetPrefix: 'asset:///bundles/',
    filename: {
      bundle: '[name].lynx.bundle',
    },
  },
  plugins: [
    pluginQRCode({
      schema(url) {
        return toSparklingScheme(url)
      },
    }),
    // 4.1 Runtime 才能消费本次 Bundle；engineVersion 会同时写入 targetSdkVersion。
    pluginReactLynx({ engineVersion: '4.1.0' }),


  ],
})
