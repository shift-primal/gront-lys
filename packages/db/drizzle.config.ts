import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// DB_TARGET=test migrates the Neon `test` branch (from .env.test or CI secrets) instead of dev.
const test = process.env.DB_TARGET === 'test'
const envFile = test ? '../../.env.test' : '../../.env'
if (existsSync(envFile)) process.loadEnvFile(envFile)

const name = test ? 'TEST_DATABASE_URL_UNPOOLED' : 'DATABASE_URL_UNPOOLED'
const url = process.env[name]
if (!url) throw new Error(`${name} is not set`)

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: { url },
  strict: true,
  verbose: true,
})
