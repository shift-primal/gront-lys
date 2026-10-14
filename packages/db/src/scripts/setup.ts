import { parseEnv } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { z } from 'zod'
import { setupDatabase } from '../setup.ts'

// `pnpm db:setup`: migrations, the worker schema and role passwords on the database the
// environment points at (spec 0012, AC-11a).
const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ })
const env = parseEnv(
  z.object({
    DATABASE_URL: postgresUrl,
    DATABASE_URL_PLATFORM: postgresUrl,
    DATABASE_URL_UNPOOLED: postgresUrl,
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
  }),
)
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

await setupDatabase(
  {
    owner: env.DATABASE_URL_UNPOOLED,
    app: env.DATABASE_URL,
    platform: env.DATABASE_URL_PLATFORM,
  },
  log,
)
