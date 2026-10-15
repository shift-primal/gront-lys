import { browserLabel } from '@gront-lys/core/auth'
import { endAccountSessions, listAccountSessions } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'
import { requestFacts as factsOf } from '#/features/auth/auth'

// The IP and browser that ended a session, for its `session_revoked` rows (spec 0006, AC-11).
function requestFacts() {
  return factsOf(getRequest(), undefined)
}

// /konto's list: the account's own live sessions, last active first, the current one marked
// (AC-10). Browser and system come from `browserLabel`; the token never leaves the server.
export const mySessions = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId, sessionId }) => {
        const sessions = await listAccountSessions(tx, {
          userId,
          now: new Date(),
        })
        return {
          ok: true as const,
          value: sessions.map((s) => ({
            id: s.id,
            current: s.id === sessionId,
            ...browserLabel(s.userAgent),
            ipAddress: s.ipAddress,
            createdAt: s.createdAt.toISOString(),
            lastActiveAt: s.lastActiveAt.toISOString(),
          })),
        }
      },
      { requiresTwoFactor: false },
    ),
  )

// Ends one of the account's other sessions. The current one ends through "Logg ut" (AC-6).
export const endSession = createServerFn({ method: 'POST' })
  .validator(accountInput(z.object({ sessionId: z.uuid() })))
  .handler(
    accountHandler(
      async ({ tx, userId, sessionId, data }) => {
        if (data.sessionId === sessionId) {
          return { ok: false as const, error: 'is_current' as const }
        }
        const ended = await endAccountSessions(tx, {
          userId,
          currentSessionId: sessionId,
          only: data.sessionId,
          ...requestFacts(),
        })
        return ended.length === 0
          ? { ok: false as const, error: 'not_found' as const }
          : { ok: true as const }
      },
      { requiresTwoFactor: false },
    ),
  )

// "Logg ut av alle andre økter": every session but this one (AC-10).
export const endOtherSessions = createServerFn({ method: 'POST' })
  .validator(accountInput(z.object({})))
  .handler(
    accountHandler(
      async ({ tx, userId, sessionId }) => {
        const ended = await endAccountSessions(tx, {
          userId,
          currentSessionId: sessionId,
          ...requestFacts(),
        })
        return { ok: true as const, value: { ended: ended.length } }
      },
      { requiresTwoFactor: false },
    ),
  )
