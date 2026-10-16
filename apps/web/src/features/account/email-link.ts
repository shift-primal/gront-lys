import { randomBytes, randomUUID } from 'node:crypto'
import { useEmailChangeLink } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import {
  emailLinkHandler,
  emailLinkInput,
} from '#/features/access/email-link-fn'

// /bekreft-epost (spec 0014, AC-10): one link of an email change. The old address's link sends
// the confirmation on to the new address (`check_new`); the new address's link changes the
// sign in email (`changed`). Opening either signs no one in, and the browser's own session, if
// it is this account's, is the one that stays.
export const confirmEmailLink = createServerFn({ method: 'POST' })
  .validator(emailLinkInput(z.object({})))
  .handler(
    emailLinkHandler(async ({ data, db, session, facts, now }) => {
      const { env } = (await import('#/features/auth/server')).serverContext()
      return useEmailChangeLink(db, {
        token: data.token,
        nextToken: randomBytes(32).toString('base64url'),
        deliveryId: randomUUID(),
        baseURL: env.BETTER_AUTH_URL,
        now,
        keepSessionId: session?.sessionId,
        facts,
      })
    }),
  )
