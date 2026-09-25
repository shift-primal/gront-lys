// biome-ignore-all assist/source/organizeImports: instrument.ts must load first so Sentry sees startup errors.
import { env } from './instrument.ts'
import * as Sentry from '@sentry/node'
import { createLogger } from '@gront-lys/config/logger'
import {
  assertRlsBound,
  createDirectPool,
  createPlatformDb,
  createPooledDb,
  verifyConnection,
} from '@gront-lys/db'

const log = createLogger({ service: 'worker', level: env.LOG_LEVEL })
const pool = createDirectPool(env.DATABASE_URL_UNPOOLED, { max: 1 })
const app = createPooledDb(env.DATABASE_URL)
const platform = createPlatformDb(env.DATABASE_URL_PLATFORM)

const onRetry = (attempt: number, err: unknown) =>
  log.warn({ attempt, err }, 'database not answering yet, retrying')
await verifyConnection(pool, { onRetry })
for (const [label, { pool: rolePool }] of [
  ['app', app],
  ['platform', platform],
] as const) {
  await verifyConnection(rolePool, { onRetry })
  await assertRlsBound(rolePool, label)
}
log.info({ env: env.APP_ENV }, 'worker ready')

// Placeholder until feature #8 runs Graphile Worker here.
const idle = setInterval(() => {}, 1 << 30)

let stopping = false
async function shutdown(signal: NodeJS.Signals) {
  if (stopping) return
  stopping = true
  log.info({ signal }, 'worker stopping')
  clearInterval(idle)
  await Promise.all([pool.end(), app.pool.end(), platform.pool.end()])
  await Sentry.close(2_000)
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
