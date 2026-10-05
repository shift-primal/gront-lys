import { z } from 'zod'
import { inviteTokenPattern } from './token-pattern'

// An invite token's shape on the way in (spec 0008). Making and hashing tokens lives in
// `@gront-lys/db` (`newInviteToken`, `inviteTokenHash`, `inviteLink`), shared with the worker.
export const inviteTokenSchema = z.string().regex(inviteTokenPattern)
