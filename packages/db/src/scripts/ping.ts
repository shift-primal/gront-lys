import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { createDirectPool, createPooledDb, verifyConnection } from '../index.ts'

const env = parseEnv(serverEnvSchema)
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

const { pool } = createPooledDb(env.DATABASE_URL)
const direct = createDirectPool(env.DATABASE_URL_UNPOOLED, { max: 1 })
const onRetry = (attempt: number, err: unknown) =>
  log.warn({ attempt, err }, 'database not answering yet, retrying')

try {
  await verifyConnection(pool, { onRetry })
  await verifyConnection(direct, { onRetry })
  const { rows } = await direct.query<{ version: string }>(
    'select current_setting($1) as version',
    ['server_version'],
  )
  log.info({ postgres: rows[0]?.version }, 'pooled and direct connections ok')
} finally {
  await Promise.all([pool.end(), direct.end()])
}
