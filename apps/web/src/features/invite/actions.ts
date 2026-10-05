import { maxPasswordLength, minPasswordLength } from '@gront-lys/core/auth'
import { err, ok, type Result } from '@gront-lys/core/result'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { acceptInvite, readInviteView } from '@gront-lys/db'
import { hashPassword } from 'better-auth/crypto'
import type { InviteHandlerContext } from '#/features/access/invite-fn'
import type { BreachAnswer } from '#/features/auth/breach'

// The invite page's server function bodies (spec 0008, AC-10 to AC-13), run by `inviteHandler`
// after the throttle and the token lookup. Kept apart from server.ts so integration tests drive
// them through `runInviteAction`.

type Ctx<D> = InviteHandlerContext<D>

export type InviteSummary = {
  readonly schoolName: string
  readonly email: string
  // The welcome line names it (spec 0010, AC-8).
  readonly role: MemberRole
  readonly needsPassword: boolean
  // Who the session belongs to, against the link's account (AC-12).
  readonly signedInAs: 'invitee' | 'other' | 'none'
}

export async function readInviteAction({
  lookup,
  session,
  inTransaction,
}: Ctx<{ token: string }>): Promise<Result<InviteSummary, 'invalid'>> {
  return inTransaction(async (tx) => {
    const view = await readInviteView(tx, {
      schoolId: lookup.schoolId,
      userId: lookup.userId,
      memberId: lookup.memberId,
    })
    if (!view) return err('invalid')
    return ok({
      ...view,
      signedInAs: !session
        ? 'none'
        : session.userId === lookup.userId
          ? 'invitee'
          : 'other',
    })
  })
}

export type AcceptWithPasswordDeps = {
  readonly checkBreached: (password: string) => Promise<BreachAnswer>
  // The spec 0006 Sentry warning, with no password, hash or email in it.
  readonly reportWarning: (message: string) => void
  // Better Auth's sign in, after the accept commits; false when it refuses (AC-11 fallback).
  readonly signIn: (email: string, password: string) => Promise<boolean>
}

export type AcceptWithPasswordError =
  | 'invalid'
  | 'too_short'
  | 'too_long'
  | 'breached'

// AC-11: the password rules and the breach check before any write, then the accept in one
// transaction, then a normal sign in. A failed sign in leaves the accept standing.
export async function acceptWithPasswordAction(
  {
    data,
    lookup,
    tokenHash,
    facts,
    now,
    inTransaction,
  }: Ctx<{ token: string; password: string }>,
  deps: AcceptWithPasswordDeps,
): Promise<
  Result<
    { readonly slug: string; readonly signedIn: boolean },
    AcceptWithPasswordError
  >
> {
  if (data.password.length < minPasswordLength) return err('too_short')
  if (data.password.length > maxPasswordLength) return err('too_long')
  const answer = await deps.checkBreached(data.password)
  if (answer === 'breached') return err('breached')
  if (answer === 'unknown') {
    deps.reportWarning('breach check gave no answer; password accepted')
  }
  const passwordHash = await hashPassword(data.password)
  const accepted = await inTransaction(async (tx) => {
    const view = await readInviteView(tx, {
      schoolId: lookup.schoolId,
      userId: lookup.userId,
      memberId: lookup.memberId,
    })
    if (!view?.needsPassword) return err('invalid' as const)
    const done = await acceptInvite(tx, {
      schoolId: lookup.schoolId,
      userId: lookup.userId,
      tokenHash,
      now,
      passwordHash,
      facts,
    })
    return done.ok ? ok({ slug: done.value.slug, email: view.email }) : done
  })
  if (!accepted.ok) return accepted
  const signedIn = await deps.signIn(accepted.value.email, data.password)
  return ok({ slug: accepted.value.slug, signedIn })
}

// AC-12: an account that already has a password accepts while signed in as itself. The password
// is never touched; any other session accepts nothing.
export async function acceptSignedInAction({
  lookup,
  session,
  tokenHash,
  facts,
  now,
  inTransaction,
}: Ctx<{ token: string }>): Promise<
  Result<{ readonly slug: string }, 'invalid' | 'other_account'>
> {
  if (!session || session.userId !== lookup.userId) {
    return err('other_account')
  }
  return inTransaction(async (tx) => {
    const view = await readInviteView(tx, {
      schoolId: lookup.schoolId,
      userId: lookup.userId,
      memberId: lookup.memberId,
    })
    if (!view || view.needsPassword) return err('invalid' as const)
    return acceptInvite(tx, {
      schoolId: lookup.schoolId,
      userId: lookup.userId,
      tokenHash,
      now,
      passwordHash: undefined,
      facts,
    })
  })
}
