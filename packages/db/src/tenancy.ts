import { err, ok, type Result } from '@gront-lys/core/result'
import {
  isValidSlug,
  type MemberRole,
  type SchoolAccessError,
  type SchoolStatus,
  schoolAccess,
} from '@gront-lys/core/tenancy'
import { and, eq, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { member, school, user } from './schema/index.ts'

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type SchoolScope = {
  readonly schoolId: string
  readonly memberId: string
  readonly role: MemberRole
}

// Transaction local (`true`), as Neon's PgBouncer in transaction mode requires.
// Never use a session SET; only these helpers set the context.
function setContext(
  tx: Tx,
  context: { userId?: string; schoolId?: string },
): Promise<unknown> {
  return tx.execute(
    sql`select set_config('app.user_id', ${context.userId ?? ''}, true), set_config('app.school_id', ${context.schoolId ?? ''}, true)`,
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
      row?.memberStatus
        ? {
            status: row.memberStatus,
            anonymisedAt: row.anonymisedAt ?? undefined,
          }
        : undefined,
    )
    if (!access.ok) return access
    if (!row?.memberId || !row.role) return err('not_found')

    await setContext(tx, { userId: input.userId, schoolId: row.schoolId })
    return ok(
      await fn(tx, {
        schoolId: row.schoolId,
        memberId: row.memberId,
        role: row.role,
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
    await setContext(tx, { schoolId: input.schoolId })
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
}

export function listMySchools(
  db: Db,
  input: { userId: string },
): Promise<MySchool[]> {
  return withAccount(db, input, (tx) =>
    tx
      .select({
        schoolId: school.id,
        slug: school.slug,
        displayName: school.displayName,
        role: member.role,
        schoolStatus: school.status,
      })
      .from(member)
      .innerJoin(school, eq(school.id, member.schoolId))
      .where(and(eq(member.userId, input.userId), eq(member.status, 'active')))
      .orderBy(school.displayName),
  )
}

export async function rememberLastSchool(
  db: Db,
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
