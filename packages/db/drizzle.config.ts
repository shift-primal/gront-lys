import { defineConfig } from 'drizzle-kit'

// For `drizzle-kit generate` only; `db:setup` applies migrations (spec 0012, AC-11a).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  strict: true,
  verbose: true,
})
