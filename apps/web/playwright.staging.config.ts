import { defineConfig } from '@playwright/test'

// The smoke run against a deployed environment (.github/workflows/staging-smoke.yml): no web server,
// no database, no secrets. SMOKE_URL is the deployed web, e.g. https://web-staging-df87.up.railway.app.
const baseURL = process.env.SMOKE_URL
if (!baseURL) throw new Error('SMOKE_URL is not set')

export default defineConfig({
  testDir: './e2e',
  testMatch: /staging\.spec\.ts/,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL, browserName: 'chromium', locale: 'nb-NO' },
})
