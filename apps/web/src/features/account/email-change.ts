import { randomBytes, randomUUID } from 'node:crypto'
import {
  emailChangeForm,
  throttleKeyPrefixes,
  throttleVerdict,
  throttleWindowsMs,
} from '@gront-lys/core/auth'
import {
  accountEmail,
  cancelEmailChange as cancelChange,
  countThrottle,
  pendingEmailChange,
  requestEmailChange as requestChange,
} from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import { requestFacts } from '#/features/auth/auth'

// "Bytt e-post" on /konto (spec 0014, AC-10). Our own small flow, not Better Auth's: the links
// are one time tokens stored as hashes, and opening one never makes a session.

async function emailEnv() {
  const { env } = (await import('#/features/auth/server')).serverContext()
  return {
    emailEnabled: env.EMAIL_TRANSPORT !== 'disabled',
    baseURL: env.BETTER_AUTH_URL,
  }
}

// The section's state: the current address, a pending new one, and whether email goes out.
export const myEmailChange = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId }) => {
        const now = new Date()
        const email = await accountEmail(tx, { userId })
        const pending = await pendingEmailChange(tx, { userId, now })
        return {
          ok: true as const,
          value: {
            email: email ?? '',
            pendingEmail: pending?.newEmail,
            emailEnabled: (await emailEnv()).emailEnabled,
          },
        }
      },
      { requiresTwoFactor: false },
    ),
  )

// A taken address answers the same as a free one; the last link checks it (AC-10). Each request
// sends an email, so an account gets 3 an hour, whatever the address.
export const requestEmailChange = createServerFn({ method: 'POST' })
  .validator(accountInput(emailChangeForm))
  .handler(
    accountHandler(
      async ({ tx, userId, sessionId, data }) => {
        const { emailEnabled, baseURL } = await emailEnv()
        if (!emailEnabled) {
          return { ok: false as const, error: 'email_disabled' as const }
        }
        const now = new Date()
        const verdict = throttleVerdict(
          'email_change',
          await countThrottle(tx, {
            key: `${throttleKeyPrefixes.email_change}${userId}`,
            windowMs: throttleWindowsMs.email_change,
            now: now.getTime(),
          }),
          now.getTime(),
        )
        if (verdict.refused) {
          return {
            ok: false as const,
            error: 'throttled' as const,
            retryAfterSeconds: verdict.retryAfterSeconds,
          }
        }
        return requestChange(tx, {
          userId,
          newEmail: data.newEmail,
          token: randomBytes(32).toString('base64url'),
          deliveryId: randomUUID(),
          baseURL,
          now,
          sessionId,
          facts: requestFacts(getRequest(), undefined),
        })
      },
      { requiresTwoFactor: false, stepUp: true },
    ),
  )

// "Avbryt": the pending change's link stops working.
export const cancelEmailChange = createServerFn({ method: 'POST' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId }) => {
        await cancelChange(tx, { userId })
        return { ok: true as const }
      },
      { requiresTwoFactor: false },
    ),
  )
