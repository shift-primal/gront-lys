import { maxPasswordLength } from '@gront-lys/core/auth'
import * as Sentry from '@sentry/tanstackstart-react'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import { inviteHandler, inviteInput } from '#/features/access/invite-fn'
import { checkBreached } from '#/features/auth/breach'
import {
  acceptSignedInAction,
  acceptWithPasswordAction,
  readInviteAction,
} from './actions'

// The invite page's server functions (spec 0008, AC-10 to AC-13). POST, so the token travels in
// the body only. Every call counts against the shared per IP limit.

export const readInvite = createServerFn({ method: 'POST' })
  .validator(inviteInput(z.object({})))
  .handler(inviteHandler(readInviteAction))

export const acceptInviteWithPassword = createServerFn({ method: 'POST' })
  .validator(
    // The length rules answer as words in the action; this only caps the body.
    inviteInput(z.object({ password: z.string().max(maxPasswordLength * 4) })),
  )
  .handler(
    inviteHandler(async (ctx) =>
      acceptWithPasswordAction(ctx, {
        checkBreached,
        reportWarning: (message) => Sentry.captureMessage(message, 'warning'),
        signIn: async (email, password) => {
          const { auth } = (
            await import('#/features/auth/server')
          ).serverContext()
          try {
            // The tanstackStartCookies plugin puts the session cookie on this response.
            await auth.api.signInEmail({
              body: { email, password },
              headers: getRequest().headers,
            })
            return true
          } catch {
            return false
          }
        },
      }),
    ),
  )

// AC-12: the signed in account accepts without a password; the session is resolved by the pair.
export const acceptInviteSignedIn = createServerFn({ method: 'POST' })
  .validator(inviteInput(z.object({})))
  .handler(inviteHandler(acceptSignedInAction))
