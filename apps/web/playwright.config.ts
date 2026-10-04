import { defineConfig } from '@playwright/test'

// Chromium only (spec 0005). The dev server runs the real boot, so the database role check runs too.
// E2E_PROD=1 also starts the built .output on port 3100 for the production smoke test.
const withProd = Boolean(process.env.E2E_PROD)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:3000', locale: 'nb-NO' },
  projects: [
    {
      name: 'dev',
      testMatch:
        /(?:a11y|auth|shell|forms|overlays|patterns|preferences|core-loop|case-editing)\.spec\.ts/,
      use: { browserName: 'chromium' },
    },
    ...(withProd
      ? [
          {
            name: 'prod',
            testMatch: /prod\.spec\.ts/,
            use: {
              browserName: 'chromium' as const,
              baseURL: 'http://localhost:3100',
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: 'pnpm dev',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    // The worker sends the reset email to the outbox that auth.spec.ts reads (spec 0006).
    {
      command: 'pnpm --dir ../worker dev',
      wait: { stdout: /worker ready/ },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    ...(withProd
      ? [
          {
            command: 'pnpm start',
            url: 'http://localhost:3100/api/health',
            env: { PORT: '3100' },
            reuseExistingServer: false,
            timeout: 120_000,
          },
        ]
      : []),
  ],
})
