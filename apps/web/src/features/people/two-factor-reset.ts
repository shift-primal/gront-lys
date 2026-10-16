import { randomUUID } from 'node:crypto'
import { getRequest } from '@tanstack/react-start/server'
import { requestFacts } from '#/features/auth/auth'
import { serverContext } from '#/features/auth/server'
import type { TwoFactorResetDeps } from './actions'

// Server only. What "Tilbakestill to-trinns" needs (spec 0014, AC-11): whether email goes out,
// the notice's delivery id, and the request's IP and browser for the `account_event`.
export function twoFactorResetDeps(): TwoFactorResetDeps {
  const { env } = serverContext()
  return {
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    newDeliveryId: randomUUID,
    facts: requestFacts(getRequest(), undefined),
  }
}
