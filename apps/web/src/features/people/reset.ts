import { throttleVerdict, windowIsOver } from '@gront-lys/core/auth'
import { readThrottle } from '@gront-lys/db'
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
    countEmail: async (email) => {
      const key = keysFor(email, undefined).reset_email
      const counted = await readThrottle(db, key)
      if (!counted) return false
      const at = now.getTime()
      if (windowIsOver('reset_email', counted.windowStart, at)) return false
      // The attempt this reset would add is the one that must still fit.
      return throttleVerdict(
        'reset_email',
        { count: counted.count + 1, windowStart: counted.windowStart },
        at,
      ).refused
    },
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
