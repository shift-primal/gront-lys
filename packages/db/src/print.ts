import type { MemberRole } from '@gront-lys/core/tenancy'
import { and, eq, isNull } from 'drizzle-orm'
import { member, school } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// What every printout's frame names (spec 0036, AC-8), read on the app role inside `withSchool`:
// the school's names, who downloads it, and the active faglig leder for the signature block. The
// school scope holds ids only. An anonymised member has no name, so none is returned.
export type PrintFrameFacts = {
  readonly schoolName: string
  readonly orgNumber: string
  readonly downloader: {
    readonly name: string | undefined
    readonly role: MemberRole
  }
  readonly leaderName: string | undefined
}

const fullName = (m: {
  readonly givenName: string | null
  readonly familyName: string | null
}) => [m.givenName, m.familyName].filter(Boolean).join(' ') || undefined

// One after another: a transaction is one connection, which runs one query at a time.
export async function printFrameFacts(
  tx: Tx,
  input: { readonly schoolId: string; readonly memberId: string },
): Promise<PrintFrameFacts | undefined> {
  const [found] = await tx
    .select({
      displayName: school.displayName,
      legalName: school.legalName,
      orgNumber: school.orgNumber,
    })
    .from(school)
    .where(eq(school.id, input.schoolId))
  const names = {
    givenName: member.givenName,
    familyName: member.familyName,
    role: member.role,
  }
  const [downloader] = await tx
    .select(names)
    .from(member)
    .where(
      and(eq(member.schoolId, input.schoolId), eq(member.id, input.memberId)),
    )
  if (!found || !downloader) return undefined
  const [leader] = await tx
    .select(names)
    .from(member)
    .where(
      and(
        eq(member.schoolId, input.schoolId),
        eq(member.role, 'faglig_leder'),
        eq(member.status, 'active'),
        isNull(member.anonymisedAt),
      ),
    )
  return {
    schoolName: found.legalName ?? found.displayName,
    orgNumber: found.orgNumber,
    downloader: { name: fullName(downloader), role: downloader.role },
    leaderName: leader ? fullName(leader) : undefined,
  }
}
