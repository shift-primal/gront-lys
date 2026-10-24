import { and, eq, gte, lt, ne, sql } from 'drizzle-orm'
import { caseFile, caseSection } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Whether another TEA deviation names the same "Lærer som hadde opplæringen" and was reported in
// the 365 days before this one (spec 0035, AC-6), for the faglig leder's "Vurder å legge til
// årsak". Counted under RLS and answered as a yes or no, so the page never names the other case.
export async function teaTeacherRepeats(
  tx: Tx,
  input: {
    readonly caseId: string
    readonly reportedAt: Date
    readonly teacherMemberId: string
  },
): Promise<boolean> {
  const since = new Date(input.reportedAt.getTime() - 365 * 86_400_000)
  const [row] = await tx
    .select({ id: caseFile.id })
    .from(caseFile)
    .innerJoin(
      caseSection,
      and(
        eq(caseSection.caseId, caseFile.id),
        eq(caseSection.sectionKey, 'report'),
      ),
    )
    .where(
      and(
        eq(caseFile.type, 'tea_deviation'),
        ne(caseFile.id, input.caseId),
        gte(caseFile.createdAt, since),
        lt(caseFile.createdAt, input.reportedAt),
        sql`${caseSection.content}->>'teacherMemberId' = ${input.teacherMemberId}`,
      ),
    )
    .limit(1)
  return row !== undefined
}
