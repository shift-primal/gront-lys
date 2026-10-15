import { randomUUID } from 'node:crypto'
import { getRequest } from '@tanstack/react-start/server'
import { requestFacts } from '#/features/auth/auth'
import { serverContext } from '#/features/auth/server'
import type { LeaderResetDeps } from './actions'

// Server only. What support's two factor reset needs (spec 0014, AC-12): the notice's delivery
// id, the request's IP and browser for the `account_event`, and Better Auth's own reset email.
export function leaderResetDeps(): LeaderResetDeps {
  const { env, auth } = serverContext()
  return {
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    newDeliveryId: randomUUID,
    facts: requestFacts(getRequest(), undefined),
    sendReset: async (email) => {
      await auth.api.requestPasswordReset({
        body: {
          email,
          redirectTo: `${env.BETTER_AUTH_URL}/tilbakestill-passord`,
        },
      })
    },
  }
}
