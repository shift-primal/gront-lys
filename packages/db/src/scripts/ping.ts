import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import {
  assertRlsBound,
  createDirectPool,
  createPlatformDb,
  createPooledDb,
  verifyConnection,
} from '../index.ts'

const env = parseEnv(serverEnvSchema)
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

const { pool } = createPooledDb(env.DATABASE_URL, { max: 1 })
const { pool: platform } = createPlatformDb(env.DATABASE_URL_PLATFORM, {
  max: 1,
})
const direct = createDirectPool(env.DATABASE_URL_UNPOOLED, { max: 1 })
const onRetry = (attempt: number, err: unknown) =>
  log.warn({ attempt, err }, 'database not answering yet, retrying')

try {
  await verifyConnection(pool, { onRetry })
  await verifyConnection(platform, { onRetry })
  await verifyConnection(direct, { onRetry })
  await assertRlsBound(pool, 'app')
  await assertRlsBound(platform, 'platform')
  const { rows } = await direct.query<{ version: string }>(
    'select current_setting($1) as version',
    ['server_version'],
  )
  log.info(
    { postgres: rows[0]?.version },
    'app, platform and direct connections ok',
  )
} finally {
  await Promise.all([pool.end(), platform.end(), direct.end()])
}
