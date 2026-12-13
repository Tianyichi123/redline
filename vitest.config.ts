import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: {
    '@redline/protocol': fileURLToPath(new URL('./packages/protocol/src/index.ts', import.meta.url)),
  } },
  test: { include: ['packages/*/test/**/*.test.ts'], testTimeout: 10_000 },
})
