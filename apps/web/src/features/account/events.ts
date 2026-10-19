import {
  decodeAccountEventCursor,
  encodeAccountEventCursor,
} from '@gront-lys/core/audit'
import {
  type AccountEventKind,
  type Browser,
  browserLabel,
  type OperatingSystem,
  type SignInFailedReason,
} from '@gront-lys/core/auth'
import { listAccountEvents } from '@gront-lys/db'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { accountHandler, accountInput } from '#/features/access/account-fn'

// Events per page (spec 0016, AC-11).
const accountEventPageSize = 20

export type AccountEventLine = {
  readonly id: string
  readonly at: string
  readonly kind: AccountEventKind
  readonly reason?: SignInFailedReason
  // Both cleared after 90 days (spec 0006, AC-11), and then shown as "Ukjent".
  readonly ipAddress?: string
  readonly device?: { readonly browser: Browser; readonly os: OperatingSystem }
}

export type AccountEventPage = {
  readonly events: readonly AccountEventLine[]
  readonly olderCursor?: string
}

// "Hendelser på kontoen" on /konto (spec 0016, AC-11): the signed in account's own events,
// newest first, 20 a page with "Eldre". A cursor the app did not make shows the first page.
// Like the rest of /konto, an account that still owes two factor setup may read it.
export const listMyAccountEvents = createServerFn({ method: 'GET' })
  .validator(accountInput(z.object({ cursor: z.string().max(200).optional() })))
  .handler(
    accountHandler(
      async ({ tx, userId, data }) => {
        const page = await listAccountEvents(tx, {
          userId,
          cursor: data.cursor
            ? decodeAccountEventCursor(data.cursor)
            : undefined,
          limit: accountEventPageSize,
        })
        const value: AccountEventPage = {
          events: page.events.map((e) => ({
            id: e.id,
            at: e.at,
            kind: e.kind,
            reason: e.reason,
            ipAddress: e.ipAddress,
            device: e.userAgent ? browserLabel(e.userAgent) : undefined,
          })),
          olderCursor: page.older
            ? encodeAccountEventCursor(page.older)
            : undefined,
        }
        return { ok: true as const, value }
      },
      { requiresTwoFactor: false },
    ),
  )
