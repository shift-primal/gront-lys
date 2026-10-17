import { and, eq, inArray, sql } from 'drizzle-orm'
import { caseFile, caseSection } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The meeting list's one look into a section (spec 0020, AC-14, a named exception to spec 0018's
// spine only list): `plan.startsAt` of the page's meetings, by case number, in one query under
// RLS. Only that value leaves the database, never the rest of the plan.
export async function meetingStartTimes(
  tx: Tx,
  numbers: readonly number[],
): Promise<ReadonlyMap<number, string>> {
  if (numbers.length === 0) return new Map()
  const rows = await tx
    .select({
      number: caseFile.number,
      startsAt: sql<string | null>`${caseSection.content} ->> 'startsAt'`,
    })
    .from(caseSection)
    .innerJoin(
      caseFile,
      and(
        eq(caseFile.schoolId, caseSection.schoolId),
        eq(caseFile.id, caseSection.caseId),
      ),
    )
    .where(
      and(
        eq(caseFile.type, 'meeting'),
        inArray(caseFile.number, [...numbers]),
        eq(caseSection.sectionKey, 'plan'),
      ),
    )
  return new Map(
    rows.flatMap((r) =>
      typeof r.startsAt === 'string' ? [[r.number, r.startsAt] as const] : [],
    ),
  )
}
