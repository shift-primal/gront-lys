import type { PlatformEventKind } from '@gront-lys/core/platform'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  type CanInviteLeaderError,
  type CloseSchoolError,
  canCloseSchool,
  canInviteLeader,
  type LeaderContext,
  type LeaderRow,
  type LeaderState,
  leaderState,
  type MemberAction,
  type MemberChange,
  type MemberStatus,
  memberTransition,
  type SchoolStatus,
  type SchoolStatusError,
  schoolStatusChange,
} from '@gront-lys/core/tenancy'
import { and, asc, count, eq, inArray, isNull, ne, sql } from 'drizzle-orm'
import {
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
  authCredential,
  emailDelivery,
  member,
  memberInvite,
  platformEvent,
  platformMember,
  platformUser,
  school,
  systemAdmin,
  user,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The admin area's persistence (spec 0008). Everything here runs on the platform connection
// (`gront_lys_platform`), inside the one transaction `platformHandler` opens: it reads emails,
// ids, statuses and school fields, never a name.

type Platform = Pick<Tx, 'select' | 'insert' | 'update' | 'execute'>

export async function isSystemAdmin(
  platform: Platform,
  input: { readonly userId: string },
): Promise<boolean> {
  const [row] = await platform
    .select({ userId: systemAdmin.userId })
    .from(systemAdmin)
    .where(eq(systemAdmin.userId, input.userId))
  return row !== undefined
}

// One row per admin write, in the same transaction as the write (AC-15). Ids and a kind only.
export async function recordPlatformEvent(
  tx: Platform,
  input: {
    readonly actorUserId: string
    readonly kind: PlatformEventKind
    readonly schoolId?: string
    readonly memberId?: string
  },
): Promise<void> {
  await tx.insert(platformEvent).values({
    actorUserId: input.actorUserId,
    kind: input.kind,
    schoolId: input.schoolId ?? null,
    memberId: input.memberId ?? null,
  })
}

export type AdminSchool = {
  readonly id: string
  readonly slug: string
  readonly displayName: string
  readonly orgNumber: string
  readonly status: SchoolStatus
  readonly dpa:
    | {
        readonly signedOn: string
        readonly agreementVersion: string
        readonly signedBy: string
      }
    | undefined
  readonly leader: LeaderState
  readonly version: number
}

export const adminPageSize = 50

const schoolColumns = {
  id: school.id,
  slug: school.slug,
  displayName: school.displayName,
  orgNumber: school.orgNumber,
  status: school.status,
  dpaSignedOn: school.dpaSignedOn,
  dpaVersion: school.dpaVersion,
  dpaSignedBy: school.dpaSignedBy,
  version: school.version,
}

type SchoolRow = {
  readonly id: string
  readonly slug: string
  readonly displayName: string
  readonly orgNumber: string
  readonly status: SchoolStatus
  readonly dpaSignedOn: string | null
  readonly dpaVersion: string | null
  readonly dpaSignedBy: string | null
  readonly version: number
}

// The `faglig_leder` rows that can show (active or invited), with the account's email and the
// live link's expiry, for the given schools (AC-4). Through the name free views only.
async function leaderRows(
  tx: Platform,
  schoolIds: readonly string[],
): Promise<Map<string, LeaderRow[]>> {
  const bySchool = new Map<string, LeaderRow[]>()
  if (schoolIds.length === 0) return bySchool
  const rows = await tx
    .select({
      memberId: platformMember.id,
      schoolId: platformMember.schoolId,
      status: platformMember.status,
      email: platformUser.email,
      twoFactorEnabled: user.twoFactorEnabled,
      inviteExpiresAt: memberInvite.expiresAt,
      // Status and reason only, never `problem` (spec 0009, AC-14).
      deliveryStatus: emailDelivery.status,
      deliveryFailReason: emailDelivery.failReason,
    })
    .from(platformMember)
    .leftJoin(platformUser, eq(platformUser.id, platformMember.userId))
    .leftJoin(user, eq(user.id, platformMember.userId))
    .leftJoin(memberInvite, eq(memberInvite.memberId, platformMember.id))
    .leftJoin(emailDelivery, eq(emailDelivery.id, memberInvite.deliveryId))
    .where(
      and(
        inArray(platformMember.schoolId, [...schoolIds]),
        eq(platformMember.role, 'faglig_leder'),
        inArray(platformMember.status, ['active', 'invited']),
      ),
    )
    .orderBy(asc(platformMember.createdAt))
  for (const r of rows) {
    const list = bySchool.get(r.schoolId) ?? []
    list.push({
      memberId: r.memberId,
      status: r.status,
      email: r.email ?? undefined,
      twoFactorEnabled: r.twoFactorEnabled ?? false,
      inviteExpiresAt: r.inviteExpiresAt ?? undefined,
      inviteEmail: r.deliveryStatus
        ? {
            status: r.deliveryStatus,
            failReason: r.deliveryFailReason ?? undefined,
          }
        : undefined,
    })
    bySchool.set(r.schoolId, list)
  }
  return bySchool
}

function toAdminSchool(
  row: SchoolRow,
  leaders: readonly LeaderRow[],
  now: Date,
): AdminSchool {
  return {
    id: row.id,
    slug: row.slug,
    displayName: row.displayName,
    orgNumber: row.orgNumber,
    status: row.status,
    dpa:
      row.dpaSignedOn !== null &&
      row.dpaVersion !== null &&
      row.dpaSignedBy !== null
        ? {
            signedOn: row.dpaSignedOn,
            agreementVersion: row.dpaVersion,
            signedBy: row.dpaSignedBy,
          }
        : undefined,
    leader: leaderState(leaders, row.status, now),
    version: row.version,
  }
}

// Every school, by display name then id, 50 a page; a page past the end shows the last (AC-4).
export async function listSchoolsForAdmin(
  tx: Platform,
  input: { readonly page: number; readonly now: Date },
): Promise<{
  readonly schools: readonly AdminSchool[]
  readonly page: number
  readonly pageCount: number
}> {
  const [total] = await tx.select({ n: count() }).from(school)
  const pageCount = Math.max(1, Math.ceil((total?.n ?? 0) / adminPageSize))
  const page = Math.min(Math.max(1, input.page), pageCount)
  const rows = await tx
    .select(schoolColumns)
    .from(school)
    .orderBy(
      asc(sql`${school.displayName} collate "nb-NO-x-icu"`),
      asc(school.id),
    )
    .limit(adminPageSize)
    .offset((page - 1) * adminPageSize)
  const leaders = await leaderRows(
    tx,
    rows.map((r) => r.id),
  )
  return {
    schools: rows.map((r) =>
      toAdminSchool(r, leaders.get(r.id) ?? [], input.now),
    ),
    page,
    pageCount,
  }
}

export async function readSchoolForAdmin(
  tx: Platform,
  input: { readonly schoolId: string; readonly now: Date },
): Promise<AdminSchool | undefined> {
  const [row] = await tx
    .select(schoolColumns)
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!row) return undefined
  const leaders = await leaderRows(tx, [row.id])
  return toAdminSchool(row, leaders.get(row.id) ?? [], input.now)
}

// How many other schools hold this org number (AC-5): allowed, but warned about.
export async function countSchoolsWithOrgNumber(
  tx: Platform,
  input: { readonly orgNumber: string; readonly exceptSchoolId?: string },
): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(school)
    .where(
      and(
        eq(school.orgNumber, input.orgNumber),
        input.exceptSchoolId ? ne(school.id, input.exceptSchoolId) : undefined,
      ),
    )
  return row?.n ?? 0
}

export type CreateSchoolError =
  | 'slug_taken'
  | 'invalid_slug'
  | 'invalid_org_number'

const createSchoolErrors: Readonly<Record<string, CreateSchoolError>> = {
  school_slug_unique: 'slug_taken',
  school_slug_format: 'invalid_slug',
  school_org_number_valid: 'invalid_org_number',
}

// A new `active` school, with its agreement when one came along, and one `school_created`
// event either way (AC-5).
export async function createSchool(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly displayName: string
    readonly slug: string
    readonly orgNumber: string
    readonly dpa:
      | {
          readonly signedOn: string
          readonly agreementVersion: string
          readonly signedBy: string
        }
      | undefined
  },
): Promise<Result<{ readonly schoolId: string }, CreateSchoolError>> {
  try {
    // A savepoint, so a refused insert leaves the transaction usable.
    const schoolId = await tx.transaction(async (sp) => {
      const [row] = await sp
        .insert(school)
        .values({
          slug: input.slug,
          displayName: input.displayName,
          orgNumber: input.orgNumber,
          dpaSignedOn: input.dpa?.signedOn ?? null,
          dpaVersion: input.dpa?.agreementVersion ?? null,
          dpaSignedBy: input.dpa?.signedBy ?? null,
        })
        .returning({ id: school.id })
      if (!row) throw new Error('school insert returned no id')
      return row.id
    })
    await recordPlatformEvent(tx, {
      actorUserId: input.actorUserId,
      kind: 'school_created',
      schoolId,
    })
    return ok({ schoolId })
  } catch (error) {
    const mapped = createSchoolErrors[mapConstraintError(error).constraint]
    if (!mapped) throw error
    return err(mapped)
  }
}

export type InviteLeaderError = CanInviteLeaderError | 'not_found'

const inviteLeaderErrors: Readonly<Record<string, InviteLeaderError>> = {
  member_one_faglig_leder: 'faglig_leder_taken',
  member_one_faglig_leder_invite: 'faglig_leder_invite_pending',
  member_one_per_account: 'already_member',
}

// The account for an invited email: found through `platform_user`, else created with the typed
// name and `email_verified` false (AC-8). A parallel invite that created it first is read again.
async function accountForEmail(
  tx: Tx,
  input: { readonly email: string; readonly name: string },
): Promise<string> {
  const find = async () => {
    const [row] = await tx
      .select({ id: platformUser.id })
      .from(platformUser)
      .where(sql`lower(${platformUser.email}) = ${input.email}`)
    return row?.id
  }
  const found = await find()
  if (found) return found
  try {
    return await tx.transaction(async (sp) => {
      // Raw, so only the two columns the platform may write are named (Drizzle lists them all).
      const { rows } = await sp.execute<{ id: string }>(
        sql`insert into ${user} (name, email) values (${input.name}, ${input.email}) returning id`,
      )
      const row = rows[0]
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

// The school's `no_login` faglig leder whose last link went to this email, now linked to no
// account (AC-8): a withdrawn invite. A re invite of the same email moves it back to `invited`.
async function withdrawnLeaderFor(
  tx: Tx,
  input: { readonly schoolId: string; readonly email: string },
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: platformMember.id })
    .from(platformMember)
    .innerJoin(memberInvite, eq(memberInvite.memberId, platformMember.id))
    .where(
      and(
        eq(platformMember.schoolId, input.schoolId),
        eq(platformMember.role, 'faglig_leder'),
        eq(platformMember.status, 'no_login'),
        isNull(platformMember.userId),
        eq(memberInvite.email, input.email),
      ),
    )
    .orderBy(asc(platformMember.createdAt))
    .limit(1)
  return row?.id
}

async function insertInvitedLeader(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly userId: string
    readonly givenName: string
    readonly familyName: string
  },
): Promise<string> {
  const [created] = await tx
    .insert(member)
    .values({
      schoolId: input.schoolId,
      userId: input.userId,
      givenName: input.givenName,
      familyName: input.familyName,
      role: 'faglig_leder',
      status: 'invited',
    })
    .returning({ id: member.id })
  if (!created) throw new Error('member insert returned no id')
  return created.id
}

// A withdrawn leader's row back to `invited` for the account, through `memberTransition`. The
// platform reads no names; the row keeps the ones it has.
async function reinvite(
  tx: Tx,
  input: {
    readonly memberId: string
    readonly userId: string
    readonly leaders: LeaderContext
  },
): Promise<string> {
  const change = await planLeaderChange(
    tx,
    input.memberId,
    { kind: 'invite', userId: input.userId, invitedByMemberId: undefined },
    input.leaders,
  )
  if (!change) throw new Error('withdrawn leader can no longer be invited')
  await writeLeaderChange(tx, input.memberId, change)
  return input.memberId
}

// A member transition for a faglig leder row the platform may touch, or undefined when it is
// not allowed. The platform reads the member through `platform_member` (no names, no invited
// by, no deactivation date), which is all a `no_login` or `invited` leader row carries.
async function planLeaderChange(
  tx: Tx,
  memberId: string,
  action: MemberAction,
  leaders: LeaderContext,
): Promise<MemberChange | undefined> {
  const [row] = await tx
    .select({
      id: platformMember.id,
      role: platformMember.role,
      status: platformMember.status,
      userId: platformMember.userId,
      anonymisedAt: platformMember.anonymisedAt,
    })
    .from(platformMember)
    .where(eq(platformMember.id, memberId))
  if (!row) return undefined
  const change = memberTransition(
    {
      id: row.id,
      role: row.role,
      status: row.status,
      userId: row.userId ?? undefined,
      invitedByMemberId: undefined,
      deactivatedAt: undefined,
      anonymisedAt: row.anonymisedAt ?? undefined,
    },
    action,
    leaders,
  )
  return change.ok ? change.value : undefined
}

async function writeLeaderChange(
  tx: Tx,
  memberId: string,
  change: MemberChange,
): Promise<void> {
  await tx
    .update(member)
    .set(memberColumns(change))
    .where(eq(member.id, memberId))
}

// How a leader's invite reaches the person (spec 0009, AC-12): a link the admin copies, or an
// email the worker sends.
export type LeaderDelivery = InviteDelivery

// Invites the school's first faglig leder (AC-7, AC-8): every rule under the school lock, then
// the account, the member (a withdrawn one for the same email comes back, keeping its names),
// the link (only its hash) and `leader_invited`, in the caller's transaction. A refusal returns
// before the first write.
export async function inviteLeader(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly givenName: string
    readonly familyName: string
    // Lower cased by the form schema.
    readonly email: string
    readonly delivery: LeaderDelivery
    readonly expiresAt: Date
    readonly now: Date
  },
): Promise<
  Result<
    { readonly memberId: string; readonly keptOldName: boolean },
    InviteLeaderError
  >
> {
  const [found] = await tx
    .select({
      status: school.status,
      dpaSignedOn: school.dpaSignedOn,
      displayName: school.displayName,
    })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  // The open school rule hides a closed school from the lock, so say so before locking.
  if (found.status === 'closed') return err('school_closed')
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return err('school_closed')

  const [existing] = await tx
    .select({ id: platformUser.id })
    .from(platformUser)
    .where(sql`lower(${platformUser.email}) = ${input.email}`)
  const existingStatus: MemberStatus | undefined = existing
    ? (
        await tx
          .select({ status: platformMember.status })
          .from(platformMember)
          .where(
            and(
              eq(platformMember.schoolId, input.schoolId),
              eq(platformMember.userId, existing.id),
            ),
          )
      )[0]?.status
    : undefined
  const allowed = canInviteLeader(
    { status: found.status, dpaSignedOn: found.dpaSignedOn ?? undefined },
    leaders.value,
    existingStatus,
  )
  if (!allowed.ok) return allowed

  const reuse = await withdrawnLeaderFor(tx, {
    schoolId: input.schoolId,
    email: input.email,
  })

  try {
    const memberId = await tx.transaction(async (sp) => {
      const userId = await accountForEmail(sp, {
        email: input.email,
        name: `${input.givenName} ${input.familyName}`,
      })
      const memberId =
        reuse !== undefined
          ? await reinvite(sp, {
              memberId: reuse,
              userId,
              leaders: leaders.value,
            })
          : await insertInvitedLeader(sp, {
              schoolId: input.schoolId,
              userId,
              givenName: input.givenName,
              familyName: input.familyName,
            })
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
      // The row and its job commit with the invite or not at all (spec 0009, AC-1, AC-12).
      if (delivery.kind === 'email') {
        await queueEmail(sp, {
          deliveryId: delivery.deliveryId,
          to: input.email,
          template: 'leader_invite',
          fields: { schoolName: found.displayName },
          userId,
          schoolId: input.schoolId,
        })
      }
      return memberId
    })
    await recordPlatformEvent(tx, {
      actorUserId: input.actorUserId,
      kind: 'leader_invited',
      schoolId: input.schoolId,
      memberId,
    })
    // The platform cannot read names, so a reused row always says its old names stay.
    return ok({ memberId, keptOldName: reuse !== undefined })
  } catch (error) {
    const mapped = inviteLeaderErrors[mapConstraintError(error).constraint]
    if (!mapped) throw error
    return err(mapped)
  }
}

export type LeaderLinkError =
  | 'not_found'
  | 'faglig_leder_taken'
  | 'school_closed'

// "Send ny lenke" and "Trekk tilbake" touch only the school's waiting faglig leder invite, while
// the school is open and has no active leader (AC-9, spec 0002 AC-20). Checked under the lock.
async function lockWaitingLeader(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly memberId: string
    readonly now: Date
  },
): Promise<Result<LeaderContext, LeaderLinkError>> {
  const [found] = await tx
    .select({ status: school.status })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  if (found.status === 'closed') return err('school_closed')
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return err('school_closed')
  if (leaders.value.activeFagligLeders > 0) return err('faglig_leder_taken')
  if (leaders.value.pendingLeaderInviteId !== input.memberId) {
    return err('not_found')
  }
  return leaders
}

// Sends the waiting invite again (AC-9; spec 0009, AC-12). A copied link replaces the token at
// once and the 7 days start again; an email names the new delivery, which takes the right to
// replace the token from any earlier one, and the worker sets the new token when it sends.
// Either way `invite_resent` is recorded. Answers the address the invite went to.
export async function resendLeaderInvite(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly memberId: string
    readonly delivery: LeaderDelivery
    readonly expiresAt: Date
    readonly now: Date
  },
): Promise<Result<{ readonly email: string }, LeaderLinkError>> {
  const locked = await lockWaitingLeader(tx, input)
  if (!locked.ok) return locked
  const [replaced] = await tx
    .update(memberInvite)
    .set({
      ...inviteDeliveryColumns(input.delivery, input.expiresAt),
      createdByUserId: input.actorUserId,
    })
    .where(
      and(
        eq(memberInvite.schoolId, input.schoolId),
        eq(memberInvite.memberId, input.memberId),
      ),
    )
    .returning({ email: memberInvite.email })
  if (!replaced) return err('not_found')
  if (input.delivery.kind === 'email') {
    const [target] = await tx
      .select({
        schoolName: school.displayName,
        userId: platformMember.userId,
      })
      .from(platformMember)
      .innerJoin(school, eq(school.id, platformMember.schoolId))
      .where(eq(platformMember.id, input.memberId))
    if (!target) return err('not_found')
    await queueEmail(tx, {
      deliveryId: input.delivery.deliveryId,
      to: replaced.email,
      template: 'leader_invite',
      fields: { schoolName: target.schoolName },
      userId: target.userId ?? undefined,
      schoolId: input.schoolId,
    })
  }
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'invite_resent',
    schoolId: input.schoolId,
    memberId: input.memberId,
  })
  return ok({ email: replaced.email })
}

// Withdraws the waiting invite (AC-9): the token and its delivery go first, while the member still matches the
// link's policy, then the member moves back to `no_login` with no account, and
// `invite_withdrawn` is recorded. The link row keeps its email for a later re invite (AC-8).
export async function withdrawLeaderInvite(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly memberId: string
    readonly now: Date
  },
): Promise<Result<void, LeaderLinkError>> {
  const locked = await lockWaitingLeader(tx, input)
  if (!locked.ok) return locked
  const change = await planLeaderChange(
    tx,
    input.memberId,
    { kind: 'revoke' },
    locked.value,
  )
  if (!change) return err('not_found')
  await tx
    .update(memberInvite)
    .set({ tokenHash: null, expiresAt: null, deliveryId: null })
    .where(
      and(
        eq(memberInvite.schoolId, input.schoolId),
        eq(memberInvite.memberId, input.memberId),
      ),
    )
  await writeLeaderChange(tx, input.memberId, change)
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'invite_withdrawn',
    schoolId: input.schoolId,
    memberId: input.memberId,
  })
  return ok()
}

export type RecordDpaError = 'not_found' | 'school_closed' | 'stale'

// Records or corrects the agreement (AC-6) against the row version the page loaded, and records
// `dpa_recorded`. A closed school keeps what it has.
export async function recordDpa(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly version: number
    readonly signedOn: string
    readonly agreementVersion: string
    readonly signedBy: string
  },
): Promise<Result<void, RecordDpaError>> {
  const [found] = await tx
    .select({ status: school.status, version: school.version })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  if (found.status === 'closed') return err('school_closed')
  if (found.version !== input.version) return err('stale')
  const updated = await tx
    .update(school)
    .set({
      dpaSignedOn: input.signedOn,
      dpaVersion: input.agreementVersion,
      dpaSignedBy: input.signedBy,
    })
    .where(
      and(eq(school.id, input.schoolId), eq(school.version, input.version)),
    )
    .returning({ id: school.id })
  if (updated.length === 0) return err('stale')
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'dpa_recorded',
    schoolId: input.schoolId,
  })
  return ok()
}

export type RenameSchoolError = 'not_found' | 'school_closed' | 'stale'

// After an update that matched no row: a close in between wins, anything else is a change the
// page did not see.
async function lostRace<E extends string>(
  tx: Tx,
  schoolId: string,
  otherwise: E,
): Promise<Result<never, E | 'school_closed'>> {
  const [now] = await tx
    .select({ status: school.status })
    .from(school)
    .where(eq(school.id, schoolId))
  return err(now?.status === 'closed' ? 'school_closed' : otherwise)
}

// A new display name (AC-6) against the row version the page loaded, and `school_renamed`. The
// slug is fixed after insert; a closed school keeps its name.
export async function renameSchool(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly version: number
    readonly displayName: string
  },
): Promise<Result<void, RenameSchoolError>> {
  const [found] = await tx
    .select({
      status: school.status,
      version: school.version,
      displayName: school.displayName,
    })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  if (found.status === 'closed') return err('school_closed')
  if (found.version !== input.version) return err('stale')
  // The same name again changes nothing, so it writes nothing and logs nothing.
  if (found.displayName === input.displayName) return ok()
  const updated = await tx
    .update(school)
    .set({ displayName: input.displayName })
    .where(
      and(eq(school.id, input.schoolId), eq(school.version, input.version)),
    )
    .returning({ id: school.id })
  if (updated.length === 0) return lostRace(tx, input.schoolId, 'stale')
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'school_renamed',
    schoolId: input.schoolId,
  })
  return ok()
}

export type SetSchoolStatusError = 'not_found' | SchoolStatusError

// "Sett på pause" and "Gjenoppta" (AC-14). No stale save check, on purpose: each is one
// deliberate step. The update matches the status it read, so a change in between reopens
// nothing: a close answers `school_closed`, a pause or resume `invalid_transition`.
export async function setSchoolStatus(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly to: 'active' | 'suspended'
  },
): Promise<Result<void, SetSchoolStatusError>> {
  const [found] = await tx
    .select({ status: school.status })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  const change = schoolStatusChange(found.status, input.to)
  if (!change.ok) return change
  const updated = await tx
    .update(school)
    .set({ status: change.value })
    .where(and(eq(school.id, input.schoolId), eq(school.status, found.status)))
    .returning({ id: school.id })
  if (updated.length === 0) {
    return lostRace(tx, input.schoolId, 'invalid_transition')
  }
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: input.to === 'suspended' ? 'school_paused' : 'school_resumed',
    schoolId: input.schoolId,
  })
  return ok()
}

export type CloseSchoolResultError =
  | 'not_found'
  | CloseSchoolError
  | 'invalid_transition'

// "Avslutt skolen" (AC-14): the slug typed in full, then `closed` and `closed_at` = now, and
// `school_closed`. Final: the database refuses any later change of status.
export async function closeSchool(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly confirmSlug: string
    readonly now: Date
  },
): Promise<Result<void, CloseSchoolResultError>> {
  const [found] = await tx
    .select({ status: school.status, slug: school.slug })
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!found) return err('not_found')
  const allowed = canCloseSchool(found, input.confirmSlug)
  if (!allowed.ok) return allowed
  const updated = await tx
    .update(school)
    .set({ status: 'closed', closedAt: input.now })
    .where(and(eq(school.id, input.schoolId), eq(school.status, found.status)))
    .returning({ id: school.id })
  if (updated.length === 0) {
    return lostRace(tx, input.schoolId, 'invalid_transition')
  }
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'school_closed',
    schoolId: input.schoolId,
  })
  return ok()
}

export type ResetLeaderTwoFactorError =
  | 'not_found'
  | 'no_leader'
  | 'is_admin'
  | 'not_enabled'

// Support's "Tilbakestill to-trinns" on a school's active faglig leder (spec 0014, AC-12), after
// a phone check. It does what a leader's reset of a member does (AC-11), and also removes the
// password, so whoever talked support into it still needs the leader's mailbox: the caller sends
// the normal reset email to the address this answers, after the commit. Refused for a system
// admin, whom only the runbook restores. Account tables only, never school data.
export async function resetLeaderTwoFactor(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly now: Date
    // The notice's delivery id, or none when this deployment sends no email.
    readonly noticeDeliveryId: string | undefined
    readonly facts: RequestFacts
  },
): Promise<Result<{ readonly email: string }, ResetLeaderTwoFactorError>> {
  const leaders = await lockLeaderContext(tx, {
    schoolId: input.schoolId,
    now: input.now,
  })
  if (!leaders.ok) return leaders
  const [leader] = await tx
    .select({
      memberId: platformMember.id,
      userId: platformMember.userId,
      email: platformUser.email,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(platformMember)
    .innerJoin(platformUser, eq(platformUser.id, platformMember.userId))
    .innerJoin(user, eq(user.id, platformMember.userId))
    .where(
      and(
        eq(platformMember.schoolId, input.schoolId),
        eq(platformMember.role, 'faglig_leder'),
        eq(platformMember.status, 'active'),
      ),
    )
  if (!leader?.userId) return err('no_leader')
  if (await isSystemAdmin(tx, { userId: leader.userId })) {
    return err('is_admin')
  }
  if (!leader.twoFactorEnabled) return err('not_enabled')
  const userId = leader.userId
  await resetTwoFactor(tx, { userId })
  await tx
    .update(authCredential)
    .set({ password: null })
    .where(
      and(
        eq(authCredential.userId, userId),
        eq(authCredential.providerId, 'credential'),
      ),
    )
  await recordAccountEvents(tx, [
    { userId, kind: 'two_factor_reset', ...input.facts },
  ])
  await recordPlatformEvent(tx, {
    actorUserId: input.actorUserId,
    kind: 'two_factor_reset',
    schoolId: input.schoolId,
    memberId: leader.memberId,
  })
  if (input.noticeDeliveryId) {
    await queueEmail(tx, {
      deliveryId: input.noticeDeliveryId,
      to: leader.email,
      template: 'two_factor_reset',
      fields: {},
      userId,
    })
  }
  return ok({ email: leader.email })
}
