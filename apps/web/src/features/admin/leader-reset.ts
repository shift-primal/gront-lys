import { randomUUID } from 'node:crypto'
import { clearThrottle } from '@gront-lys/db'
import { getRequest } from '@tanstack/react-start/server'
import { requestFacts } from '#/features/auth/auth'
import { serverContext } from '#/features/auth/server'
import { throttleHasher } from '#/features/auth/throttle-keys'
import type { LeaderResetDeps } from './actions'

// Server only. What support's two factor reset needs (spec 0014, AC-12): the notice's delivery
// id, the request's IP and browser for the `account_event`, and Better Auth's own reset email.
export function leaderResetDeps(): LeaderResetDeps {
  const { env, auth, db } = serverContext()
  const keysFor = throttleHasher(env.BETTER_AUTH_SECRET)
  return {
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    newDeliveryId: randomUUID,
    facts: requestFacts(getRequest(), undefined),
    sendReset: async (email) => {
      // The reset removed the password, so this email is the leader's only way back in. The
      // public form's cap of 3 an hour must not swallow it: anyone can spend that cap first.
      await clearThrottle(db, [keysFor(email, undefined).reset_email])
      await auth.api.requestPasswordReset({
        body: {
          email,
          redirectTo: `${env.BETTER_AUTH_URL}/tilbakestill-passord`,
        },
      })
    },
  }
}
