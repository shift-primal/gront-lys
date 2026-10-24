import {
  type MemberRole,
  type MemberStatus,
  teachingRoles,
} from '@gront-lys/core/tenancy'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { licenceClass, member } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

function fullName(row: {
  givenName: string | null
  familyName: string | null
}): string | undefined {
  const name = [row.givenName, row.familyName].filter(Boolean).join(' ')
  return name || undefined
}

// Names only for the ids a page shows (spec 0007). An anonymised member has none.
export async function memberNames(
  tx: Tx,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string | undefined>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const rows = await tx
    .select({
      id: member.id,
      givenName: member.givenName,
      familyName: member.familyName,
    })
    .from(member)
    .where(inArray(member.id, unique))
  return new Map(rows.map((r) => [r.id, fullName(r)]))
}

export type MemberOption = { readonly id: string; readonly name: string }

// Who a case may be given to: the school's active members, by name.
export async function activeMembers(tx: Tx): Promise<MemberOption[]> {
  const rows = await tx
    .select({
      id: member.id,
      givenName: member.givenName,
      familyName: member.familyName,
    })
    .from(member)
    .where(eq(member.status, 'active'))
    .orderBy(
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
  return rows.flatMap((r) => {
    const name = fullName(r)
    return name ? [{ id: r.id, name }] : []
  })
}

// Who a deviation may concern (spec 0018, AC-6): the school's active members who teach, by
// name. The role filter runs in SQL, so the list never carries anyone else.
export async function activeTeachingMembers(tx: Tx): Promise<MemberOption[]> {
  return activeMembersIn(tx, teachingRoles)
}

// The school's active members in `roles`, by name: who teaches, or who may fix a TEA deviation in
// TSK (spec 0035, AC-2).
export async function activeMembersIn(
  tx: Tx,
  roles: readonly MemberRole[],
): Promise<MemberOption[]> {
  const rows = await tx
    .select({
      id: member.id,
      givenName: member.givenName,
      familyName: member.familyName,
    })
    .from(member)
    .where(and(eq(member.status, 'active'), inArray(member.role, [...roles])))
    .orderBy(
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
  return rows.flatMap((r) => {
    const name = fullName(r)
    return name ? [{ id: r.id, name }] : []
  })
}

// A member's status and role, for an owner change or a suggested teacher; none when the school
// has no such member.
export async function memberStatus(
  tx: Tx,
  input: { memberId: string },
): Promise<{ status: MemberStatus; role: MemberRole } | undefined> {
  const [row] = await tx
    .select({ status: member.status, role: member.role })
    .from(member)
    .where(eq(member.id, input.memberId))
  return row
}

// The status and role of each id that is a member of this school (RLS), for the members "Parter"
// names (spec 0018, AC-8) and the teachers a new follow up concerns (spec 0019, AC-2). Another
// school's member is missing, the same as no member.
export async function memberStatuses(
  tx: Tx,
  ids: readonly string[],
): Promise<
  Readonly<Record<string, { status: MemberStatus; role: MemberRole }>>
> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return {}
  const rows = await tx
    .select({ id: member.id, status: member.status, role: member.role })
    .from(member)
    .where(inArray(member.id, unique))
  return Object.fromEntries(
    rows.map((r) => [r.id, { status: r.status, role: r.role }]),
  )
}

export type ClassOption = { readonly code: string; readonly label: string }

// The licence classes, in their own order.
export function licenceClasses(tx: Tx): Promise<ClassOption[]> {
  return tx
    .select({ code: licenceClass.code, label: licenceClass.label })
    .from(licenceClass)
    .orderBy(asc(licenceClass.sortOrder))
}

// The school's active faglig leder, who owns a new case by default (spec 0007).
export async function activeLeaderId(tx: Tx): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.role, 'faglig_leder'), eq(member.status, 'active')))
  return row?.id
}
