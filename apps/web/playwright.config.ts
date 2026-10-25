import { defineConfig } from '@playwright/test'

// Chromium only (spec 0005). The dev server runs the real boot, so the database role check runs too.
// E2E_PROD=1 also starts the built .output on port 3100 for the production smoke test.
const withProd = Boolean(process.env.E2E_PROD)
// CI moves both off 3000 and 3100, so a dev server on the self hosted runner's machine can keep running.
const port = Number(process.env.E2E_PORT ?? 3000)
const prodPort = Number(process.env.E2E_PROD_PORT ?? 3100)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://localhost:${port}`, locale: 'nb-NO' },
  projects: [
    {
      name: 'dev',
      testMatch:
        /(?:a11y|sanntid|auth|shell|forms|overlays|patterns|preferences|core-loop|case-editing|saker|follow-ups|meetings|provisioning|people|school-info|school-switch|teachers|approval-period|readiness|two-factor|account-settings|tea-deviations|redaction|audit-log|annual-plan|hospitering|public-pages|report-problem|today|printouts|change-notice|drafts)\.spec\.ts/,
      use: { browserName: 'chromium' },
    },
    ...(withProd
      ? [
          {
            name: 'prod',
            testMatch: /prod\.spec\.ts/,
            use: {
              browserName: 'chromium' as const,
              baseURL: `http://localhost:${prodPort}`,
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      // `pnpm dev` with the port given here; --strictPort fails instead of moving to another port.
      command: `pnpm exec vite dev --port ${port} --strictPort`,
      url: `http://localhost:${port}/api/health`,
      // No error overlay: a request one test drops would cover every other test's page (vite.config.ts).
      env: { ERROR_OVERLAY: 'off' },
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
            url: `http://localhost:${prodPort}/api/health`,
            env: { PORT: String(prodPort) },
            reuseExistingServer: false,
            timeout: 120_000,
          },
        ]
      : []),
  ],
})
