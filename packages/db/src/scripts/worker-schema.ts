import { createLogger } from '@gront-lys/config/logger'
import { Logger, runMigrations } from 'graphile-worker'

// Installs or upgrades Graphile Worker's schema on the owner connection, after the Drizzle
// migrations (spec 0006). `pnpm db:migrate` runs both, so the worker never migrates on boot.
const test = process.env.DB_TARGET === 'test'
const name = test ? 'TEST_DATABASE_URL_UNPOOLED' : 'DATABASE_URL_UNPOOLED'
const connectionString = process.env[name]
if (!connectionString) throw new Error(`${name} is not set`)

const log = createLogger({ service: 'db' })

await runMigrations({
  connectionString,
  // Graphile's own messages only, never its metadata, which can hold job payloads.
  logger: new Logger(() => (level, message) => {
    if (level === 'error' || level === 'warning') log.warn({ level }, message)
  }),
})
log.info({ target: test ? 'test' : 'dev' }, 'graphile worker schema ready')
