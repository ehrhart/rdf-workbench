import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'lib/**/*.test.ts',
      'config/**/*.test.ts',
      'app/**/*.test.ts',
      'providers/**/*.test.ts',
      'components/**/*.test.ts'
    ]
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
      'server-only': fileURLToPath(
        new URL('./vitest/server-only.ts', import.meta.url)
      )
    }
  }
})
