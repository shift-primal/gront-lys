import type { PlatformEventKind } from '@gront-lys/core/platform'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  type CanInviteLeaderError,
  canInviteLeader,
  type LeaderRow,
  type LeaderState,
  leaderState,
  type MemberStatus,
  type SchoolStatus,
} from '@gront-lys/core/tenancy'
import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import { lockLeaderContext } from './member.ts'
import {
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
      schoolId: platformMember.schoolId,
      status: platformMember.status,
      email: platformUser.email,
      inviteExpiresAt: memberInvite.expiresAt,
    })
    .from(platformMember)
    .leftJoin(platformUser, eq(platformUser.id, platformMember.userId))
    .leftJoin(memberInvite, eq(memberInvite.memberId, platformMember.id))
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
      status: r.status,
      email: r.email ?? undefined,
      inviteExpiresAt: r.inviteExpiresAt ?? undefined,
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
    .orderBy(asc(school.displayName), asc(school.id))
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

// Invites the school's first faglig leder (AC-7, AC-8): every rule under the school lock, then
// the account, the member, the link (only its hash) and `leader_invited`, in the caller's
// transaction. A refusal returns before the first write.
export async function inviteLeader(
  tx: Tx,
  input: {
    readonly actorUserId: string
    readonly schoolId: string
    readonly givenName: string
    readonly familyName: string
    // Lower cased by the form schema.
    readonly email: string
    readonly tokenHash: string
    readonly expiresAt: Date
    readonly now: Date
  },
): Promise<Result<{ readonly memberId: string }, InviteLeaderError>> {
  const [found] = await tx
    .select({ status: school.status, dpaSignedOn: school.dpaSignedOn })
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

  try {
    const memberId = await tx.transaction(async (sp) => {
      const userId = await accountForEmail(sp, {
        email: input.email,
        name: `${input.givenName} ${input.familyName}`,
      })
      const [created] = await sp
        .insert(member)
        .values({
          schoolId: input.schoolId,
          userId,
          givenName: input.givenName,
          familyName: input.familyName,
          role: 'faglig_leder',
          status: 'invited',
        })
        .returning({ id: member.id })
      if (!created) throw new Error('member insert returned no id')
      await sp
        .insert(memberInvite)
        .values({
          schoolId: input.schoolId,
          memberId: created.id,
          email: input.email,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          createdByUserId: input.actorUserId,
        })
        .onConflictDoUpdate({
          target: memberInvite.memberId,
          set: {
            email: input.email,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            createdByUserId: input.actorUserId,
          },
        })
      return created.id
    })
    await recordPlatformEvent(tx, {
      actorUserId: input.actorUserId,
      kind: 'leader_invited',
      schoolId: input.schoolId,
      memberId,
    })
    return ok({ memberId })
  } catch (error) {
    const mapped = inviteLeaderErrors[mapConstraintError(error).constraint]
    if (!mapped) throw error
    return err(mapped)
  }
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
