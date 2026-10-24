import { randomUUID } from 'node:crypto'
import { serverContext } from '#/features/auth/server'
import type { NewCaseNoticeDeps } from './actions'

// Server only. What the faglig leder's new case email needs (spec 0037, AC-2): whether this
// deployment sends email, and the email's delivery id.
export function newCaseNoticeDeps(): NewCaseNoticeDeps {
  const { env } = serverContext()
  return {
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    newDeliveryId: randomUUID,
  }
}
