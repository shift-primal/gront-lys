import type { Logger } from '@gront-lys/config/logger'
import { type AuthCleanupCounts, cleanupAuth, type Db } from '@gront-lys/db'
import type { Task } from 'graphile-worker'

// Graphile cron has no time zones: 01:17 UTC is about 03:17 in Oslo in summer (spec 0006).
export const authCleanupSchedule = '17 1 * * *'
export const authCleanupMonitor = 'auth-cleanup'

export type CheckIn = (status: 'in_progress' | 'ok' | 'error') => void

// `auth_cleanup` (AC-12): one log line with the counts, and a Sentry Crons check in, which is
// the record of its last successful run. `now` is taken once, at job start.
export function authCleanupTask(deps: {
  readonly app: Db
  readonly platform: Db
  readonly log: Pick<Logger, 'info'>
  readonly checkIn: CheckIn
  readonly now?: () => Date
}): Task {
  return async () => {
    deps.checkIn('in_progress')
    let counts: AuthCleanupCounts
    try {
      counts = await cleanupAuth({
        app: deps.app,
        platform: deps.platform,
        now: (deps.now ?? (() => new Date()))(),
      })
    } catch (error) {
      deps.checkIn('error')
      throw error
    }
    deps.log.info({ event: 'auth_cleanup', ...counts }, 'auth_cleanup done')
    deps.checkIn('ok')
  }
}
