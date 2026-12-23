import { defineExternalBundleRslibConfig } from '@lynx-js/lynx-bundle-rslib-config'
import { LAYERS, pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'

/**
 * 作为 Lynx external bundle 生成主线程 Three.js 模块。
 * 普通页面 Bundle 不能直接被 loadScript 当作 external section 消费。
 */
export default defineExternalBundleRslibConfig({
  id: 'three-runtime',
  source: {
    entry: {
      'three-runtime': {
        import: './src/native-elements/canvas/three-main-thread.ts',
        layer: LAYERS.MAIN_THREAD,
      },
    },
  },
  plugins: [pluginReactLynx({ engineVersion: '4.1.0' })],
})
