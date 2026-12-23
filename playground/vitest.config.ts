import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/native-elements/canvas/**/*.test.ts',
      'src/native-elements/map/**/*.test.ts',
      'src/lib/web-standards/**/*.test.ts',
      'src/components/charts/**/*.test.ts',
    ],
  },
})
