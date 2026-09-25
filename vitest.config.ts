import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['{apps,packages}/*/tests/**/*.test.{ts,tsx}'],
          exclude: ['**/*.int.test.ts', '**/node_modules/**'],
        },
      },
      {
        extends: true,
        test: {
          // Hits the Neon `test` branch (TEST_DATABASE_URL*). Skipped locally when unset, fails in CI.
          name: 'integration',
          include: ['{apps,packages}/*/tests/**/*.int.test.ts'],
          globalSetup: ['./vitest.integration.ts'],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
