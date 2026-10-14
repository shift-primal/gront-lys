// biome-ignore-all assist/source/organizeImports: instrument.ts must load first so Sentry sees startup errors.
import { emailEnv, env } from './instrument.ts'
import { randomUUID } from 'node:crypto'
import * as Sentry from '@sentry/node'
import { createLogger } from '@gront-lys/config/logger'
import {
  assertRlsBound,
  createDirectPool,
  createPlatformDb,
  createPooledDb,
  verifyConnection,
  waitForMigration,
} from '@gront-lys/db'
import { Logger as GraphileLogger, run } from 'graphile-worker'
import { mailjetTransport } from './email/mailjet.ts'
import {
  disabledTransport,
  type EmailTransport,
  outboxTransport,
  resolveOutboxDir,
} from './email/transport.ts'
import {
  authCleanupMonitor,
  authCleanupSchedule,
  authCleanupTask,
  type CheckIn,
} from './tasks/auth-cleanup.ts'
import { sendEmailTask } from './tasks/send-email.ts'

const log = createLogger({ service: 'worker', level: env.LOG_LEVEL })
// Graphile Worker holds one connection to LISTEN and one per running job.
const concurrency = 2
const pool = createDirectPool(env.DATABASE_URL_UNPOOLED, {
  max: concurrency + 2,
})
const app = createPooledDb(env.DATABASE_URL, { max: 3 })
const platform = createPlatformDb(env.DATABASE_URL_PLATFORM, { max: 2 })

const onRetry = (attempt: number, err: unknown) =>
  log.warn({ attempt, err }, 'database not answering yet, retrying')
await verifyConnection(pool, { onRetry })
// Built from a newer commit than the database? Wait for web's pre deploy (spec 0012, AC-11).
await waitForMigration(pool, {
  onWait: (attempt, migration) =>
    log.warn(
      { attempt, migration },
      'newest migration not applied yet, waiting',
    ),
})
for (const [label, { pool: rolePool }] of [
  ['app', app],
  ['platform', platform],
] as const) {
  await verifyConnection(rolePool, { onRetry })
  await assertRlsBound(rolePool, label)
}

function emailTransport(): EmailTransport {
  switch (emailEnv.EMAIL_TRANSPORT) {
    case 'outbox':
      return outboxTransport({
        dir: resolveOutboxDir(emailEnv.OUTBOX_DIR),
        now: () => new Date(),
        id: randomUUID,
      })
    case 'mailjet':
      return mailjetTransport({
        apiKey: emailEnv.MAILJET_API_KEY,
        apiSecret: emailEnv.MAILJET_API_SECRET,
        from: emailEnv.EMAIL_FROM,
      })
    case 'disabled':
      return disabledTransport
  }
}
const transport = emailTransport()

let checkInId: string | undefined
const checkIn: CheckIn = (status) => {
  if (status === 'in_progress') {
    checkInId = Sentry.captureCheckIn(
      { monitorSlug: authCleanupMonitor, status },
      {
        schedule: { type: 'crontab', value: authCleanupSchedule },
        timezone: 'Etc/UTC',
      },
    )
    return
  }
  Sentry.captureCheckIn({ checkInId, monitorSlug: authCleanupMonitor, status })
}

// Graphile's own words only: its metadata can carry a job's payload, which may hold an email.
const graphileLogger = new GraphileLogger(() => (level, message) => {
  if (level === 'error') log.error({ source: 'graphile' }, message)
  else if (level === 'warning') log.warn({ source: 'graphile' }, message)
})

const runner = await run({
  pgPool: pool,
  concurrency,
  noHandleSignals: true,
  logger: graphileLogger,
  taskList: {
    send_email: sendEmailTask({
      transport,
      appUrl: env.APP_URL,
      platform: platform.db,
      log,
      report: ({ level, message, tags }) => {
        Sentry.captureMessage(message, { level, tags })
      },
    }),
    auth_cleanup: authCleanupTask({
      app: app.db,
      platform: platform.db,
      jobs: pool,
      log,
      checkIn,
    }),
  },
  crontab: `${authCleanupSchedule} auth_cleanup`,
})
log.info({ env: env.APP_ENV, email: emailEnv.EMAIL_TRANSPORT }, 'worker ready')

let stopping = false
async function shutdown(signal: NodeJS.Signals) {
  if (stopping) return
  stopping = true
  log.info({ signal }, 'worker stopping')
  await runner.stop()
  await Promise.all([pool.end(), app.pool.end(), platform.pool.end()])
  await Sentry.close(2_000)
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
