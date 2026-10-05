import type { DeliveryFailReason, DeliveryStatus } from '@gront-lys/core/email'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  canInviteMember,
  type InviteMemberError,
  type MemberEventKind,
  type MemberRole,
  type MemberStatus,
  memberTransition,
  type SchoolRole,
} from '@gront-lys/core/tenancy'
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import { lockLeaderContext, memberColumns } from './member.ts'
import {
  emailDelivery,
  member,
  memberEvent,
  memberInvite,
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
// id (AC-1). A page past the end gives the last page.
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
      inviteExpiresAt: memberInvite.expiresAt,
      deliveryStatus: emailDelivery.status,
      deliveryFailReason: emailDelivery.failReason,
    })
    .from(member)
    .leftJoin(memberInvite, eq(memberInvite.memberId, member.id))
    .leftJoin(emailDelivery, eq(emailDelivery.id, memberInvite.deliveryId))
    .where(where)
    .orderBy(asc(member.familyName), asc(member.givenName), asc(member.id))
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

// How a member's invite reaches them. Milestone 1 makes copied links; spec 0010's email
// delivery (spec 0009's machinery) comes with the `member_invite` template.
export type MemberDelivery = {
  readonly kind: 'link'
  readonly tokenHash: string
}

export type InviteMemberDbError = InviteMemberError | 'not_found'

const inviteMemberErrors: Readonly<Record<string, InviteMemberDbError>> = {
  member_one_per_account: 'already_member',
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
      await sp
        .insert(memberInvite)
        .values({
          schoolId: input.schoolId,
          memberId,
          email: input.email,
          tokenHash: input.delivery.tokenHash,
          expiresAt: input.expiresAt,
          deliveryId: null,
          createdByUserId: input.actorUserId,
        })
        .onConflictDoUpdate({
          target: memberInvite.memberId,
          set: {
            email: input.email,
            tokenHash: input.delivery.tokenHash,
            expiresAt: input.expiresAt,
            deliveryId: null,
            createdByUserId: input.actorUserId,
          },
        })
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
    const mapped = inviteMemberErrors[mapConstraintError(error).constraint]
    if (!mapped) throw error
    return err(mapped)
  }
}
