import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

if (existsSync('../../.env')) process.loadEnvFile('../../.env')

const url = process.env.DATABASE_URL_UNPOOLED
if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: { url },
  strict: true,
  verbose: true,
})
