import {
  canResetTwoFactor,
  type TwoFactorResetRefusal,
  throttleKeyPrefixes,
  throttleVerdict,
  throttleWindowsMs,
} from '@gront-lys/core/auth'
import type { DeliveryFailReason, DeliveryStatus } from '@gront-lys/core/email'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  canInviteMember,
  type InviteMemberError,
  type LeaderContext,
  type MemberAction,
  type MemberEventKind,
  type MemberRole,
  type MemberStatus,
  memberActions,
  memberTransition,
  type PersonAction,
  type SchoolRole,
} from '@gront-lys/core/tenancy'
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import {
  countThrottle,
  type RequestFacts,
  recordAccountEvents,
  resetTwoFactor,
} from './auth.ts'
import { mapConstraintError } from './errors.ts'
import {
  type InviteDelivery,
  inviteDeliveryColumns,
} from './invite-delivery.ts'
import { queueEmail } from './jobs.ts'
import { lockLeaderContext, memberColumns } from './member.ts'
import {
  classAuthorisation,
  deputyAreaAssignment,
  emailDelivery,
  member,
  memberEvent,
  memberInvite,
  school,
  teacherApprovalPeriod,
  teacherContinuingEducation,
  teacherHealth,
  teacherProfile,
  user,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The faglig leder's people page on the app role (spec 0010), inside `withSchool`: RLS keeps
// every read and write to the school in context, and member_app_guard and the member_invite
// policies refuse anyone but the active faglig leder. Each write takes the school lock first and
// records its `member_event` in the same transaction.

export const peoplePageSize = 50

export type PersonRow = {
  readonly id: string
  readonly givenName: string | undefined
  readonly familyName: string | undefined
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly userId: string | undefined
  // Whether the account has two factor on (spec 0014, AC-11).
  readonly twoFactorEnabled: boolean
  // The invite's expiry while it has a live link.
  readonly inviteExpiresAt: Date | undefined
  // The email `member_invite.delivery_id` names, while that row still exists (AC-6).
  readonly inviteEmail:
    | {
        readonly status: DeliveryStatus
        readonly failReason?: DeliveryFailReason
      }
    | undefined
}

// One page of the school's members that are not anonymised, by family name, given name, then
// id (AC-1), in Norwegian order (Æ, Ø, Å after Z, case ignored) whatever the database's own
// collation is. A page past the end gives the last page.
export async function listPeople(
  tx: Tx,
  input: { readonly page: number; readonly showDeactivated: boolean },
): Promise<{
  readonly rows: readonly PersonRow[]
  readonly page: number
  readonly pageCount: number
}> {
  const where = and(
    isNull(member.anonymisedAt),
    input.showDeactivated ? undefined : ne(member.status, 'deactivated'),
  )
  const [counted] = await tx.select({ n: count() }).from(member).where(where)
  const pageCount = Math.max(1, Math.ceil((counted?.n ?? 0) / peoplePageSize))
  const page = Math.min(input.page, pageCount)
  const rows = await tx
    .select({
      id: member.id,
      givenName: member.givenName,
      familyName: member.familyName,
      role: member.role,
      status: member.status,
      userId: member.userId,
      twoFactorEnabled: user.twoFactorEnabled,
      inviteExpiresAt: memberInvite.expiresAt,
      deliveryStatus: emailDelivery.status,
      deliveryFailReason: emailDelivery.failReason,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(memberInvite, eq(memberInvite.memberId, member.id))
    .leftJoin(emailDelivery, eq(emailDelivery.id, memberInvite.deliveryId))
    .where(where)
    .orderBy(
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
    .limit(peoplePageSize)
    .offset((page - 1) * peoplePageSize)
  return {
    page,
    pageCount,
    rows: rows.map((r) => ({
      id: r.id,
      givenName: r.givenName ?? undefined,
      familyName: r.familyName ?? undefined,
      role: r.role,
      status: r.status,
      userId: r.userId ?? undefined,
      twoFactorEnabled: r.twoFactorEnabled ?? false,
      inviteExpiresAt: r.inviteExpiresAt ?? undefined,
      inviteEmail: r.deliveryStatus
        ? {
            status: r.deliveryStatus,
            ...(r.deliveryFailReason
              ? { failReason: r.deliveryFailReason }
              : {}),
          }
        : undefined,
    })),
  }
}

// One `member_event` row (AC-15): ids and roles only.
export async function recordMemberEvent(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly kind: MemberEventKind
    readonly fromRole?: MemberRole
    readonly toRole?: MemberRole
  },
): Promise<void> {
  await tx.insert(memberEvent).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: input.memberId,
    kind: input.kind,
    fromRole: input.fromRole ?? null,
    toRole: input.toRole ?? null,
  })
}

// How a member's invite reaches them (AC-5): a link the leader copies, or an email the worker
// sends, exactly as the leader invite (spec 0009, AC-12).
export type MemberDelivery = InviteDelivery

export type InviteMemberDbError =
  | InviteMemberError
  | 'not_found'
  | 'too_many_invites'

const inviteMemberErrors: Readonly<Record<string, InviteMemberDbError>> = {
  member_one_per_account: 'already_member',
}

// Thrown inside a savepoint to roll back its writes, the AC-16 count included, and answered as
// a refusal outside it.
class Refused extends Error {
  constructor(readonly code: 'too_many_invites' | 'not_found') {
    super(code)
  }
}

// Counts one invite email for the school (AC-16) in the invite's own transaction, so a refused
// or rolled back invite does not count. Throws `Refused` past the limit.
async function countInviteEmail(
  tx: Tx,
  input: { readonly schoolId: string; readonly now: Date },
): Promise<void> {
  const now = input.now.getTime()
  const counted = await countThrottle(tx, {
    key: `${throttleKeyPrefixes.member_invite}${input.schoolId}`,
    windowMs: throttleWindowsMs.member_invite,
    now,
  })
  if (throttleVerdict('member_invite', counted, now).refused) {
    throw new Refused('too_many_invites')
  }
}

// The invite email itself (AC-7): the school's name and the role, never a person's name.
async function queueMemberInvite(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly deliveryId: string
    readonly to: string
    readonly role: SchoolRole
    readonly userId: string | undefined
    readonly now: Date
  },
): Promise<void> {
  await countInviteEmail(tx, input)
  const [found] = await tx
    .select({ displayName: school.displayName })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) throw new Refused('not_found')
  await queueEmail(tx, {
    deliveryId: input.deliveryId,
    to: input.to,
    template: 'member_invite',
    fields: { schoolName: found.displayName, role: input.role },
    userId: input.userId,
    schoolId: input.schoolId,
  })
}

function refusalOf<E extends string>(
  error: unknown,
  constraints: Readonly<Record<string, E>> = {},
): E | Refused['code'] {
  if (error instanceof Refused) return error.code
  const mapped = constraints[mapConstraintError(error).constraint]
  if (!mapped) throw error
  return mapped
}

// The account for an invited email (AC-4): found by `lower(email)`, else created with the typed
// name and `email_verified` false. A parallel invite in another school that created it first is
// read again once. An existing account's name is never changed.
async function accountForEmail(
  tx: Tx,
  input: { readonly email: string; readonly name: string },
): Promise<string> {
  const find = async () => {
    const [row] = await tx
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${input.email}`)
    return row?.id
  }
  const found = await find()
  if (found) return found
  try {
    return await tx.transaction(async (sp) => {
      const [row] = await sp
        .insert(user)
        .values({ name: input.name, email: input.email })
        .returning({ id: user.id })
      if (!row) throw new Error('user insert returned no id')
      return row.id
    })
  } catch (error) {
    if (mapConstraintError(error).constraint !== 'user_email_lower_unique') {
      throw error
    }
    const again = await find()
    if (!again) throw error
    return again
  }
}

// This school's `no_login` member (not a faglig leder) whose last invite went to this email: a
// withdrawn invite, reused for the same person (AC-4).
async function withdrawnMemberFor(
  tx: Tx,
  input: { readonly email: string },
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: member.id })
    .from(member)
    .innerJoin(memberInvite, eq(memberInvite.memberId, member.id))
    .where(
      and(
        eq(member.status, 'no_login'),
        ne(member.role, 'faglig_leder'),
        isNull(member.userId),
        eq(memberInvite.email, input.email),
      ),
    )
    .orderBy(asc(member.createdAt))
    .limit(1)
  return row?.id
}

// Invites a teacher, deputy or office person (AC-3, AC-4): the school lock, the refusals, then
// the account, the member (a withdrawn row for the same email comes back with the typed names and
// role), the invite (its hash only) and `member_invited`. A refusal returns before any write.
export async function inviteMember(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorUserId: string
    readonly actorMemberId: string
    readonly givenName: string
    readonly familyName: string
    // Lower cased by the form schema.
    readonly email: string
    readonly role: SchoolRole
    readonly delivery: MemberDelivery
    readonly expiresAt: Date
    readonly now: Date
  },
): Promise<Result<{ readonly memberId: string }, InviteMemberDbError>> {
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return leaders

  const [existing] = await tx
    .select({ status: member.status })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(sql`lower(${user.email}) = ${input.email}`)
  const allowed = canInviteMember(existing?.status)
  if (!allowed.ok) return allowed

  const reuse = await withdrawnMemberFor(tx, { email: input.email })

  try {
    const memberId = await tx.transaction(async (sp) => {
      const userId = await accountForEmail(sp, {
        email: input.email,
        name: `${input.givenName} ${input.familyName}`,
      })
      const names = {
        givenName: input.givenName,
        familyName: input.familyName,
        role: input.role,
      }
      let memberId: string
      if (reuse !== undefined) {
        const [row] = await sp.select().from(member).where(eq(member.id, reuse))
        if (!row) throw new Error('withdrawn member vanished under the lock')
        const change = memberTransition(
          {
            id: row.id,
            role: row.role,
            status: row.status,
            userId: row.userId ?? undefined,
            invitedByMemberId: row.invitedByMemberId ?? undefined,
            deactivatedAt: row.deactivatedAt ?? undefined,
            anonymisedAt: row.anonymisedAt ?? undefined,
          },
          { kind: 'invite', userId, invitedByMemberId: input.actorMemberId },
          leaders.value,
        )
        if (!change.ok) throw new Error(change.error)
        await sp
          .update(member)
          .set({ ...memberColumns(change.value), ...names })
          .where(eq(member.id, reuse))
        memberId = reuse
      } else {
        const [created] = await sp
          .insert(member)
          .values({
            schoolId: input.schoolId,
            userId,
            ...names,
            status: 'invited',
            invitedByMemberId: input.actorMemberId,
          })
          .returning({ id: member.id })
        if (!created) throw new Error('member insert returned no id')
        memberId = created.id
      }
      const { delivery } = input
      await sp
        .insert(memberInvite)
        .values({
          schoolId: input.schoolId,
          memberId,
          email: input.email,
          tokenHash:
            delivery.kind === 'link'
              ? delivery.tokenHash
              : delivery.placeholderHash,
          expiresAt: input.expiresAt,
          deliveryId: delivery.kind === 'email' ? delivery.deliveryId : null,
          createdByUserId: input.actorUserId,
        })
        .onConflictDoUpdate({
          target: memberInvite.memberId,
          set: {
            email: input.email,
            ...inviteDeliveryColumns(delivery, input.expiresAt),
            createdByUserId: input.actorUserId,
          },
        })
      // The row and its job commit with the invite or not at all (spec 0009, AC-1).
      if (delivery.kind === 'email') {
        await queueMemberInvite(sp, {
          schoolId: input.schoolId,
          deliveryId: delivery.deliveryId,
          to: input.email,
          role: input.role,
          userId,
          now: input.now,
        })
      }
      await recordMemberEvent(sp, {
        schoolId: input.schoolId,
        actorMemberId: input.actorMemberId,
        memberId,
        kind: 'member_invited',
        toRole: input.role,
      })
      return memberId
    })
    return ok({ memberId })
  } catch (error) {
    return err(refusalOf(error, inviteMemberErrors))
  }
}

export type MemberTargetError =
  | 'not_found'
  | 'not_allowed'
  | 'invalid_transition'

type Target = {
  readonly id: string
  readonly role: SchoolRole
  readonly status: MemberStatus
  readonly userId: string | undefined
  readonly invitedByMemberId: string | undefined
  readonly deactivatedAt: Date | undefined
  readonly anonymisedAt: Date | undefined
}

// The school lock, then the target row and the rules for one row action (AC-13): never on the
// actor's own row or on a faglig leder (`not_allowed`); an action the row no longer offers means
// it moved since the page was read (`invalid_transition`). An anonymised member or one in
// another school (RLS hides it) is `not_found`.
type Locked = {
  readonly leaders: LeaderContext
  readonly target: Target
}

async function lockTarget(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly action: PersonAction
    readonly now: Date
  },
): Promise<Result<Locked, MemberTargetError>> {
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return leaders
  const [row] = await tx
    .select()
    .from(member)
    .where(and(eq(member.id, input.memberId), isNull(member.anonymisedAt)))
  if (!row) return err('not_found')
  if (row.id === input.actorMemberId || row.role === 'faglig_leder') {
    return err('not_allowed')
  }
  const target: Target = {
    id: row.id,
    role: row.role,
    status: row.status,
    userId: row.userId ?? undefined,
    invitedByMemberId: row.invitedByMemberId ?? undefined,
    deactivatedAt: row.deactivatedAt ?? undefined,
    anonymisedAt: undefined,
  }
  const offered = memberActions(target, input.actorMemberId, 'active')
  if (!offered.includes(input.action)) return err('invalid_transition')
  return ok({ leaders: leaders.value, target })
}

// "Send på e-post igjen" and "Kopier ny lenke" (AC-5), expired or not. A link replaces the token
// at once and the 7 days start again; an email names the new delivery and the worker sets the
// token when it sends (spec 0009, AC-12). Records `invite_resent`. Answers the invite's address.
export async function resendMemberInvite(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorUserId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly delivery: MemberDelivery
    readonly expiresAt: Date
    readonly now: Date
  },
): Promise<
  Result<{ readonly email: string }, MemberTargetError | 'too_many_invites'>
> {
  const locked = await lockTarget(tx, {
    ...input,
    action: input.delivery.kind === 'email' ? 'resend' : 'copyLink',
  })
  if (!locked.ok) return locked
  const { target } = locked.value
  try {
    const email = await tx.transaction(async (sp) => {
      const [replaced] = await sp
        .update(memberInvite)
        .set({
          ...inviteDeliveryColumns(input.delivery, input.expiresAt),
          createdByUserId: input.actorUserId,
        })
        .where(eq(memberInvite.memberId, target.id))
        .returning({ email: memberInvite.email })
      if (!replaced) throw new Refused('not_found')
      if (input.delivery.kind === 'email') {
        await queueMemberInvite(sp, {
          schoolId: input.schoolId,
          deliveryId: input.delivery.deliveryId,
          to: replaced.email,
          role: target.role,
          userId: target.userId,
          now: input.now,
        })
      }
      await recordMemberEvent(sp, {
        schoolId: input.schoolId,
        actorMemberId: input.actorMemberId,
        memberId: target.id,
        kind: 'invite_resent',
      })
      return replaced.email
    })
    return ok({ email })
  } catch (error) {
    return err(refusalOf(error))
  }
}

// "Trekk tilbake" (AC-5): the token and its delivery go first, while the member still matches
// the invite policy, then the member moves to `no_login` with no account, and
// `invite_withdrawn` is recorded. The invite row keeps its email for a later invite (AC-4).
export async function withdrawMemberInvite(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly now: Date
  },
): Promise<Result<void, MemberTargetError>> {
  const locked = await lockTarget(tx, { ...input, action: 'withdraw' })
  if (!locked.ok) return locked
  const { leaders, target } = locked.value
  const change = memberTransition(target, { kind: 'revoke' }, leaders)
  if (!change.ok) return err('invalid_transition')
  await tx
    .update(memberInvite)
    .set({ tokenHash: null, expiresAt: null, deliveryId: null })
    .where(eq(memberInvite.memberId, target.id))
  await tx
    .update(member)
    .set(memberColumns(change.value))
    .where(eq(member.id, target.id))
  await recordMemberEvent(tx, {
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: target.id,
    kind: 'invite_withdrawn',
  })
  return ok()
}

// One state change on a member row, the same shape for deactivate, reactivate and role change
// (AC-9 to AC-11): the lock and the rules, the transition, the write, then its event.
async function changeMember(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly action: PersonAction
    readonly now: Date
  },
  plan: (target: Target) => {
    readonly change: MemberAction
    readonly kind: MemberEventKind
    readonly fromRole?: MemberRole
    readonly toRole?: MemberRole
    readonly after?: (tx: Tx, target: Target) => Promise<void>
  },
  locked?: Locked,
): Promise<Result<void, MemberTargetError>> {
  const found = locked ? ok(locked) : await lockTarget(tx, input)
  if (!found.ok) return found
  const { leaders, target } = found.value
  const planned = plan(target)
  const change = memberTransition(target, planned.change, leaders)
  if (!change.ok) return err('invalid_transition')
  await tx
    .update(member)
    .set(memberColumns(change.value))
    .where(eq(member.id, target.id))
  await planned.after?.(tx, target)
  await recordMemberEvent(tx, {
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: target.id,
    kind: planned.kind,
    ...(planned.fromRole ? { fromRole: planned.fromRole } : {}),
    ...(planned.toRole ? { toRole: planned.toRole } : {}),
  })
  return ok()
}

// "Deaktiver" (AC-9): an `active` or `no_login` member stops reaching this school at once. A
// `no_login` member's invite row goes too, so the old invite email is not kept. Refused while the
// member holds a current deputy area, so a holder is always active (spec 0015, AC-11).
export async function deactivateMember(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly now: Date
  },
): Promise<Result<void, MemberTargetError | 'deputy_areas_open'>> {
  const locked = await lockTarget(tx, { ...input, action: 'deactivate' })
  if (!locked.ok) return locked
  if (await holdsArea(tx, input.memberId)) return err('deputy_areas_open')
  return changeMember(
    tx,
    { ...input, action: 'deactivate' },
    (target) => ({
      change: { kind: 'deactivate' },
      kind: 'member_deactivated',
      after:
        target.status === 'no_login'
          ? async (sp) => {
              await sp
                .delete(memberInvite)
                .where(eq(memberInvite.memberId, target.id))
            }
          : undefined,
    }),
    locked.value,
  )
}

async function holdsArea(tx: Tx, memberId: string): Promise<boolean> {
  const [open] = await tx
    .select({ n: count() })
    .from(deputyAreaAssignment)
    .where(
      and(
        eq(deputyAreaAssignment.memberId, memberId),
        isNull(deputyAreaAssignment.endedOn),
      ),
    )
  return (open?.n ?? 0) > 0
}

// "Aktiver igjen" (AC-10): a deactivated member with an account comes back as `active`.
export function reactivateMember(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly now: Date
  },
): Promise<Result<void, MemberTargetError>> {
  return changeMember(tx, { ...input, action: 'reactivate' }, () => ({
    change: { kind: 'reactivate' },
    kind: 'member_reactivated',
  }))
}

export type ChangeRoleError =
  | MemberTargetError
  | 'deputy_areas_open'
  | 'teacher_card_open'
  | 'authorisations_open'

// "Endre rolle" (AC-11) between teacher, deputy and office, refused while the member still holds
// a deputy area, and to office while their teacher card is not `left` (spec 0013, AC-14). Both
// are read under the lock, so a refused change never half writes.
export async function changeMemberRole(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly to: SchoolRole
    readonly now: Date
  },
): Promise<Result<void, ChangeRoleError>> {
  const locked = await lockTarget(tx, { ...input, action: 'changeRole' })
  if (!locked.ok) return locked
  // The role it already has: nothing to change, so nothing to refuse or record.
  if (locked.value.target.role === input.to) return ok()
  if (await holdsArea(tx, input.memberId)) return err('deputy_areas_open')
  if (input.to === 'office') {
    const [card] = await tx
      .select({ n: count() })
      .from(teacherProfile)
      .where(
        and(
          eq(teacherProfile.memberId, input.memberId),
          ne(teacherProfile.employmentStatus, 'left'),
        ),
      )
    if ((card?.n ?? 0) > 0) return err('teacher_card_open')
    // A health date with no profile row (the member counts as "Aktiv") is open too: only
    // leaving through the card deletes it, and an office member's would sit out of reach.
    const [health] = await tx
      .select({ n: count() })
      .from(teacherHealth)
      .where(eq(teacherHealth.memberId, input.memberId))
    if ((health?.n ?? 0) > 0) return err('teacher_card_open')
    // So are an approval period and etterutdanning parts (spec 0023) with no profile row: leaving
    // through the card keeps them (AC-15), so they pass only once the profile reads `left`.
    const [left] = await tx
      .select({ n: count() })
      .from(teacherProfile)
      .where(
        and(
          eq(teacherProfile.memberId, input.memberId),
          eq(teacherProfile.employmentStatus, 'left'),
        ),
      )
    if ((left?.n ?? 0) === 0) {
      const [period] = await tx
        .select({ n: count() })
        .from(teacherApprovalPeriod)
        .where(eq(teacherApprovalPeriod.memberId, input.memberId))
      const [parts] = await tx
        .select({ n: count() })
        .from(teacherContinuingEducation)
        .where(eq(teacherContinuingEducation.memberId, input.memberId))
      if ((period?.n ?? 0) + (parts?.n ?? 0) > 0)
        return err('teacher_card_open')
    }
    // An office member holds no class authorisation (spec 0015), expired ones included.
    const [held] = await tx
      .select({ n: count() })
      .from(classAuthorisation)
      .where(
        and(
          eq(classAuthorisation.memberId, input.memberId),
          isNull(classAuthorisation.endedOn),
        ),
      )
    if ((held?.n ?? 0) > 0) return err('authorisations_open')
  }
  return changeMember(
    tx,
    { ...input, action: 'changeRole' },
    (target) => ({
      change: { kind: 'changeRole', to: input.to },
      kind: 'role_changed',
      fromRole: target.role,
      toRole: input.to,
    }),
    locked.value,
  )
}

export type MemberResetError = MemberTargetError | 'throttled'

// "Send e-post for nytt passord" (AC-12): the checks, both throttles, then the caller's `send`,
// which runs Better Auth's own reset path on the server. The address is read here and answered
// to nobody. Nothing is recorded when a throttle refuses.
export async function sendMemberReset(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly now: Date
    // The spec 0006 per email reset count, keyed on the address this reads.
    readonly countEmail: (email: string) => Promise<boolean>
    readonly send: (email: string) => Promise<void>
  },
): Promise<Result<void, MemberResetError>> {
  const locked = await lockTarget(tx, { ...input, action: 'sendReset' })
  if (!locked.ok) return locked
  const { target } = locked.value
  if (!target.userId) return err('not_found')
  const [account] = await tx
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, target.userId))
  if (!account) return err('not_found')
  // The person's own budget first, read only, so a refusal there never uses up the leader's slot.
  if (await input.countEmail(account.email)) return err('throttled')
  const at = input.now.getTime()
  const perMember = await countThrottle(tx, {
    key: `${throttleKeyPrefixes.member_reset}${target.id}`,
    windowMs: throttleWindowsMs.member_reset,
    now: at,
  })
  if (throttleVerdict('member_reset', perMember, at).refused) {
    return err('throttled')
  }
  await input.send(account.email)
  await recordMemberEvent(tx, {
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: target.id,
    kind: 'password_reset_sent',
  })
  return ok()
}

export type ResetMemberTwoFactorError = 'not_found' | TwoFactorResetRefusal

// "Tilbakestill to-trinns" (spec 0014, AC-11): under the school lock, the target's row, whether
// the account is protected (a system admin, or the active faglig leder of any school, through
// `app_account_is_protected`, since RLS hides other schools), then core's rule. The reset turns
// two factor off, forgets remembered browsers and ends every session of the account; the notice
// goes to the person's own address unless email is off. One `member_event` and one
// `account_event` in the same transaction; neither holds a code, a secret or an email.
export async function resetMemberTwoFactor(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly memberId: string
    readonly now: Date
    // The notice's delivery id, or none when this deployment sends no email.
    readonly noticeDeliveryId: string | undefined
    readonly facts: RequestFacts
  },
): Promise<Result<void, ResetMemberTwoFactorError>> {
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return leaders
  const [row] = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      userId: member.userId,
      twoFactorEnabled: user.twoFactorEnabled,
      email: user.email,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.id, input.memberId), isNull(member.anonymisedAt)))
  if (!row) return err('not_found')
  const targetProtected = row.userId
    ? await accountIsProtected(tx, row.userId)
    : false
  const allowed = canResetTwoFactor({
    actorMemberId: input.actorMemberId,
    target: {
      memberId: row.id,
      role: row.role,
      status: row.status,
      userId: row.userId ?? undefined,
      twoFactorEnabled: row.twoFactorEnabled ?? false,
    },
    targetProtected,
  })
  if (!allowed.ok) return allowed
  if (!row.userId || !row.email) return err('not_found')
  await resetTwoFactor(tx, { userId: row.userId })
  await recordAccountEvents(tx, [
    { userId: row.userId, kind: 'two_factor_reset', ...input.facts },
  ])
  await recordMemberEvent(tx, {
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    memberId: row.id,
    kind: 'two_factor_reset',
  })
  if (input.noticeDeliveryId) {
    await queueEmail(tx, {
      deliveryId: input.noticeDeliveryId,
      to: row.email,
      template: 'two_factor_reset',
      fields: {},
      userId: row.userId,
      schoolId: input.schoolId,
    })
  }
  return ok()
}

async function accountIsProtected(tx: Tx, userId: string): Promise<boolean> {
  const result = await tx.execute<{ protected: boolean }>(
    sql`select app_account_is_protected(${userId}) as protected`,
  )
  return result.rows[0]?.protected ?? true
}
