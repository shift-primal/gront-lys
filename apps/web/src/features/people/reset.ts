import { throttleVerdict, windowIsOver } from '@gront-lys/core/auth'
import { type Db, readThrottle } from '@gront-lys/db'
import { serverContext } from '#/features/auth/server'
import { throttleHasher } from '#/features/auth/throttle-keys'
import type { ResetDeps } from './actions'

// Server only. What "Send e-post for nytt passord" needs (AC-12): the person's own reset count,
// read without counting (Better Auth's own hook counts it when the reset goes), and the reset
// itself through `auth.api`, so spec 0006's token, hook and queued email run unchanged.
export function resetDeps(now = new Date()): ResetDeps {
  const { env, db, auth } = serverContext()
  const keysFor = throttleHasher(env.BETTER_AUTH_SECRET)
  return {
    now,
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    countEmail: (email) =>
      resetEmailFull(db, keysFor(email, undefined).reset_email, now),
    send: async (email) => {
      await auth.api.requestPasswordReset({
        body: {
          email,
          redirectTo: `${env.BETTER_AUTH_URL}/tilbakestill-passord`,
        },
      })
    },
  }
}

// Whether the spec 0006 per email reset count under `key` is full: the attempt this reset would
// add is the one that must still fit, and a window that is over counts as empty.
export async function resetEmailFull(
  db: Db,
  key: string,
  now: Date,
): Promise<boolean> {
  const counted = await readThrottle(db, key)
  if (!counted) return false
  const at = now.getTime()
  if (windowIsOver('reset_email', counted.windowStart, at)) return false
  return throttleVerdict(
    'reset_email',
    { count: counted.count + 1, windowStart: counted.windowStart },
    at,
  ).refused
}
