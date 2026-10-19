import type { RetentionEnv } from '@gront-lys/config/env'
import type { Logger } from '@gront-lys/config/logger'
import {
  anonymiseLeavers,
  type createDirectPool,
  purgeClosedSchools,
} from '@gront-lys/db'
import type { Task } from 'graphile-worker'
import type { CheckIn } from './auth-cleanup.ts'

// Graphile cron has no time zones: 01:47 UTC is about 03:47 in Oslo in summer, after
// auth_cleanup and before the 02:00 UTC backup has long finished (spec 0024).
export const retentionSchedule = '47 1 * * *'
export const retentionMonitor = 'retention'

// `retention` (spec 0024, AC-5 to AC-8): pseudonymises leavers and purges closed schools whose five
// years are over, on the owner connection. `report` counts and writes nothing; `off` only
// checks in. One log line with counts and the purged schools' ids, never a name.
export function retentionTask(deps: {
  // The owner's direct pool: it bypasses RLS and reaches closed schools.
  readonly owner: ReturnType<typeof createDirectPool>
  readonly mode: RetentionEnv['RETENTION_MODE']
  readonly log: Pick<Logger, 'info'>
  readonly checkIn: CheckIn
  readonly now?: () => Date
}): Task {
  return async () => {
    deps.checkIn('in_progress')
    if (deps.mode === 'off') {
      deps.log.info({ event: 'retention', mode: 'off' }, 'retention off')
      deps.checkIn('ok')
      return
    }
    let counts: {
      readonly membersAnonymised: number
      readonly schoolsPurged: readonly string[]
      readonly schoolsFailed: readonly { id: string; code: string }[]
    }
    try {
      const now = (deps.now ?? (() => new Date()))()
      const apply = deps.mode === 'apply'
      const membersAnonymised = await anonymiseLeavers(deps.owner, {
        now,
        apply,
      })
      const purge = await purgeClosedSchools(deps.owner, { now, apply })
      counts = {
        membersAnonymised,
        schoolsPurged: purge.purged,
        schoolsFailed: purge.failed,
      }
    } catch (error) {
      deps.checkIn('error')
      throw error
    }
    deps.log.info(
      { event: 'retention', mode: deps.mode, ...counts },
      deps.mode === 'apply'
        ? 'retention done'
        : 'retention report, nothing written',
    )
    // A school that would not purge is retried tomorrow; the error check in makes Sentry say so.
    if (counts.schoolsFailed.length > 0) {
      deps.checkIn('error')
      return
    }
    deps.checkIn('ok')
  }
}
