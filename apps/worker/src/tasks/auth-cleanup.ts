import type { Logger } from '@gront-lys/config/logger'
import {
  type AuditPruneCounts,
  type AuthCleanupCounts,
  cleanupAuth,
  type Db,
  deleteFailedEmailJobs,
  deleteOldDeliveries,
  pruneAuditLog,
  type Queryable,
} from '@gront-lys/db'
import type { Task } from 'graphile-worker'

// Graphile cron has no time zones: 01:17 UTC is about 03:17 in Oslo in summer (spec 0006).
export const authCleanupSchedule = '17 1 * * *'
export const authCleanupMonitor = 'auth-cleanup'

export type CheckIn = (status: 'in_progress' | 'ok' | 'error') => void

// A failed reset email keeps the address and a live link; it goes after a week.
export const failedEmailKeepDays = 7

// An `email_delivery` row holds no address, so the delivery log is kept 90 days (spec 0009, AC-8).
export const deliveryKeepDays = 90

// `auth_cleanup` (AC-12): one log line with the counts, and a Sentry Crons check in, which is
// the record of its last successful run. `now` is taken once, at job start.
export function authCleanupTask(deps: {
  readonly app: Db
  readonly platform: Db
  // The worker's own connection: Graphile Worker's tables, for failed `send_email` jobs.
  readonly jobs: Queryable
  readonly log: Pick<Logger, 'info'>
  readonly checkIn: CheckIn
  readonly now?: () => Date
}): Task {
  return async () => {
    deps.checkIn('in_progress')
    let counts: AuthCleanupCounts &
      AuditPruneCounts & {
        readonly failedEmailsDeleted: number
        readonly deliveriesDeleted: number
      }
    try {
      const now = (deps.now ?? (() => new Date()))()
      const cleaned = await cleanupAuth({
        app: deps.app,
        platform: deps.platform,
        now,
      })
      const failedEmailsDeleted = await deleteFailedEmailJobs(deps.jobs, {
        now,
        keepDays: failedEmailKeepDays,
      })
      const deliveriesDeleted = await deleteOldDeliveries(deps.platform, {
        now,
        keepDays: deliveryKeepDays,
      })
      // The school logs' five years (spec 0016, AC-9), last: the database keeps its own cutoff.
      const pruned = await pruneAuditLog(deps.platform)
      counts = { ...cleaned, failedEmailsDeleted, deliveriesDeleted, ...pruned }
    } catch (error) {
      deps.checkIn('error')
      throw error
    }
    deps.log.info({ event: 'auth_cleanup', ...counts }, 'auth_cleanup done')
    deps.checkIn('ok')
  }
}
