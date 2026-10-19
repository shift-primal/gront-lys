// biome-ignore-all assist/source/organizeImports: instrument.ts must load first so Sentry sees startup errors.
import { emailEnv, env, retentionEnv } from './instrument.ts'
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
import {
  retentionMonitor,
  retentionSchedule,
  retentionTask,
} from './tasks/retention.ts'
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

// One Sentry Crons monitor per cron task, each remembering its own run's check in.
function cronCheckIn(monitorSlug: string, schedule: string): CheckIn {
  let checkInId: string | undefined
  return (status) => {
    if (status === 'in_progress') {
      checkInId = Sentry.captureCheckIn(
        { monitorSlug, status },
        {
          schedule: { type: 'crontab', value: schedule },
          timezone: 'Etc/UTC',
        },
      )
      return
    }
    Sentry.captureCheckIn({ checkInId, monitorSlug, status })
  }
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
      checkIn: cronCheckIn(authCleanupMonitor, authCleanupSchedule),
    }),
    retention: retentionTask({
      owner: pool,
      mode: retentionEnv.RETENTION_MODE,
      log,
      checkIn: cronCheckIn(retentionMonitor, retentionSchedule),
    }),
  },
  crontab: [
    `${authCleanupSchedule} auth_cleanup`,
    `${retentionSchedule} retention`,
  ].join('\n'),
})
log.info(
  {
    env: env.APP_ENV,
    email: emailEnv.EMAIL_TRANSPORT,
    retention: retentionEnv.RETENTION_MODE,
  },
  'worker ready',
)

let stopping = false
// Never hangs: whatever stopping throws, the process exits within the limit.
async function shutdown(signal: NodeJS.Signals) {
  if (stopping) return
  stopping = true
  log.info({ signal }, 'worker stopping')
  setTimeout(() => process.exit(1), shutdownLimitMs).unref()
  let code = 0
  try {
    await runner.stop()
    await Promise.all([pool.end(), app.pool.end(), platform.pool.end()])
  } catch (err) {
    code = 1
    log.error({ err }, 'worker did not stop cleanly')
    Sentry.captureException(err)
  } finally {
    await Sentry.close(2_000)
    process.exit(code)
  }
}
const shutdownLimitMs = 25_000
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

// A runner that stops on its own is a crash: exit so Railway restarts the worker, rather than
// leaving a process that is up but runs no jobs or cron (Sentry only warns on a rejection).
runner.promise.then(
  () => {
    if (stopping) return
    log.fatal('worker runner ended on its own')
    Sentry.captureMessage('worker runner ended on its own', 'fatal')
    return Sentry.close(2_000).then(() => process.exit(1))
  },
  (err: unknown) => {
    if (stopping) return
    log.fatal({ err }, 'worker runner crashed')
    Sentry.captureException(err)
    return Sentry.close(2_000).then(() => process.exit(1))
  },
)

// Graphile's own failure line reaches pino only; Sentry gets the task and job id, never the
// payload or the error's text, which may carry an address.
runner.events.on('job:failed', ({ job, error }) => {
  Sentry.captureMessage('worker job failed', {
    level: 'error',
    tags: {
      task: job.task_identifier,
      jobId: String(job.id),
      attempt: String(job.attempts),
      error: error instanceof Error ? error.name : 'unknown',
    },
  })
})
