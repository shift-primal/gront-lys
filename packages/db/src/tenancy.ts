import type { MemberActor } from '@gront-lys/core/access'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  type DeputyArea,
  isValidSlug,
  type MemberRole,
  type SchoolAccess,
  type SchoolAccessError,
  type SchoolStatus,
  schoolAccess,
} from '@gront-lys/core/tenancy'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { deputyAreaAssignment, member, school, user } from './schema/index.ts'

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type SchoolScope = {
  readonly schoolId: string
  readonly memberId: string
  readonly role: MemberRole
  readonly access: SchoolAccess
  // The deputy areas the member currently holds; always empty for other roles (spec 0004).
  readonly deputyAreas: readonly DeputyArea[]
}

// The actor every permission check sees for a signed in member.
export function accessActor(scope: SchoolScope): MemberActor {
  return {
    kind: 'member',
    memberId: scope.memberId,
    role: scope.role,
    access: scope.access,
    deputyAreas: scope.deputyAreas,
  }
}

// Transaction local (`true`), as Neon's PgBouncer in transaction mode requires.
// Never use a session SET; only these helpers set the context. `app.actor = 'system'` lets a
// worker job see every case of its school (app_case_visible); nothing else may set it.
function setContext(
  tx: Tx,
  context: { userId?: string; schoolId?: string; system?: true },
): Promise<unknown> {
  return tx.execute(
    sql`select set_config('app.user_id', ${context.userId ?? ''}, true), set_config('app.school_id', ${context.schoolId ?? ''}, true), set_config('app.actor', ${context.system ? 'system' : ''}, true)`,
  )
}

// Sees only the account's own members and the schools where it is active.
export function withAccount<T>(
  db: Db,
  input: { userId: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await setContext(tx, { userId: input.userId })
    return fn(tx)
  })
}

export async function withSchool<T>(
  db: Db,
  input: { userId: string; slug: string },
  fn: (tx: Tx, scope: SchoolScope) => Promise<T>,
): Promise<Result<T, SchoolAccessError>> {
  if (!isValidSlug(input.slug)) return err('not_found')
  return db.transaction(async (tx) => {
    await setContext(tx, { userId: input.userId })
    const [row] = await tx
      .select({
        schoolId: school.id,
        schoolStatus: school.status,
        memberId: member.id,
        role: member.role,
        memberStatus: member.status,
        anonymisedAt: member.anonymisedAt,
      })
      .from(school)
      .leftJoin(
        member,
        and(eq(member.schoolId, school.id), eq(member.userId, input.userId)),
      )
      .where(eq(school.slug, input.slug))
      .limit(1)

    const access = schoolAccess(
      row && { status: row.schoolStatus },
      row?.memberStatus && row.role
        ? {
            role: row.role,
            status: row.memberStatus,
            anonymisedAt: row.anonymisedAt ?? undefined,
          }
        : undefined,
    )
    if (!access.ok) return access
    if (!row?.memberId || !row.role) return err('not_found')

    await setContext(tx, { userId: input.userId, schoolId: row.schoolId })
    // A closed school: from here on Postgres refuses every write (25006), on every table.
    if (access.value.access === 'read_only') {
      await tx.execute(sql`set transaction read only`)
    }
    const deputyAreas =
      row.role === 'deputy_lead'
        ? (
            await tx
              .select({ area: deputyAreaAssignment.area })
              .from(deputyAreaAssignment)
              .where(
                and(
                  eq(deputyAreaAssignment.memberId, row.memberId),
                  isNull(deputyAreaAssignment.endedOn),
                ),
              )
              .orderBy(deputyAreaAssignment.area)
          ).map((a) => a.area)
        : []
    return ok(
      await fn(tx, {
        schoolId: row.schoolId,
        memberId: row.memberId,
        role: row.role,
        access: access.value.access,
        deputyAreas,
      }),
    )
  })
}

// For worker tasks: every school job carries its school id in the payload.
export function withSchoolJob<T>(
  db: Db,
  input: { schoolId: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<Result<T, 'not_found'>> {
  return db.transaction(async (tx) => {
    await setContext(tx, { schoolId: input.schoolId, system: true })
    const [row] = await tx
      .select({ status: school.status })
      .from(school)
      .where(eq(school.id, input.schoolId))
    if (!row || row.status === 'closed') return err('not_found')
    return ok(await fn(tx))
  })
}

export type MySchool = {
  readonly schoolId: string
  readonly slug: string
  readonly displayName: string
  readonly role: MemberRole
  readonly schoolStatus: SchoolStatus
  readonly access: SchoolAccess | 'paused'
}

// The schools the account can open, with how: in full, paused, or read only (a closed school).
export function listMySchools(
  db: Db,
  input: { userId: string },
): Promise<MySchool[]> {
  return withAccount(db, input, (tx) => readMySchools(tx, input))
}

// The same, inside a transaction whose account context is already set (`withAccount`).
export async function readMySchools(
  tx: Tx,
  input: { userId: string },
): Promise<MySchool[]> {
  const rows = await tx
    .select({
      schoolId: school.id,
      slug: school.slug,
      displayName: school.displayName,
      role: member.role,
      schoolStatus: school.status,
      memberStatus: member.status,
      anonymisedAt: member.anonymisedAt,
    })
    .from(member)
    .innerJoin(school, eq(school.id, member.schoolId))
    .where(eq(member.userId, input.userId))
    .orderBy(school.displayName)
  return rows.flatMap(({ memberStatus, anonymisedAt, ...row }): MySchool[] => {
    const access = schoolAccess(
      { status: row.schoolStatus },
      {
        role: row.role,
        status: memberStatus,
        anonymisedAt: anonymisedAt ?? undefined,
      },
    )
    if (access.ok) return [{ ...row, access: access.value.access }]
    return access.error === 'paused' ? [{ ...row, access: 'paused' }] : []
  })
}

// The open school's display name, read inside its `withSchool` transaction.
export async function readSchoolName(
  tx: Tx,
  input: { schoolId: string },
): Promise<string | undefined> {
  const [row] = await tx
    .select({ displayName: school.displayName })
    .from(school)
    .where(eq(school.id, input.schoolId))
  return row?.displayName
}

export async function readLastSchoolId(
  tx: Tx,
  input: { userId: string },
): Promise<string | undefined> {
  const [row] = await tx
    .select({ lastSchoolId: user.lastSchoolId })
    .from(user)
    .where(eq(user.id, input.userId))
  return row?.lastSchoolId ?? undefined
}

// Writes only when the school changes (spec 0002). Outside the school transaction, which is
// read only for a closed school.
export async function rememberLastSchool(
  db: Db | Tx,
  input: { userId: string; schoolId: string },
): Promise<void> {
  await db
    .update(user)
    .set({ lastSchoolId: input.schoolId })
    .where(
      and(
        eq(user.id, input.userId),
        sql`${user.lastSchoolId} is distinct from ${input.schoolId}`,
      ),
    )
}
