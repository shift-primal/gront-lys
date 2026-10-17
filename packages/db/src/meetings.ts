import type { MeetingReadCount } from '@gront-lys/core/cases'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { caseFile, casePerson, caseSection } from './schema/index.ts'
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

// "Lest av" (spec 0020, AC-14): for the page's closed meetings, by case number, how many current
// participants confirmed the current `minutes` version and how many current participants there
// are, in one query under RLS. A removed participant has no `case_person` row, so is not counted;
// one added after the minutes has no receipt at the current version, so reads as not read. Only
// the counts leave the database. The same rule as core's `minutesReceipts` and the inbox.
export async function meetingReadCounts(
  tx: Tx,
  numbers: readonly number[],
): Promise<ReadonlyMap<number, MeetingReadCount>> {
  if (numbers.length === 0) return new Map()
  const confirmedVersion = sql`(select max((e.body ->> 'sectionVersion')::int) from case_event e where e.school_id = ${casePerson.schoolId} and e.case_id = ${casePerson.caseId} and e.kind = 'minutes_read' and e.actor_kind = 'member' and e.actor_member_id = ${casePerson.memberId})`
  const rows = await tx
    .select({
      number: caseFile.number,
      participants: sql<number>`count(distinct ${casePerson.memberId})::int`,
      read: sql<number>`(count(distinct ${casePerson.memberId}) filter (where ${caseSection.version} is not null and ${confirmedVersion} = ${caseSection.version}))::int`,
    })
    .from(caseFile)
    .innerJoin(
      casePerson,
      and(
        eq(casePerson.schoolId, caseFile.schoolId),
        eq(casePerson.caseId, caseFile.id),
        eq(casePerson.role, 'participant'),
      ),
    )
    .leftJoin(
      caseSection,
      and(
        eq(caseSection.schoolId, caseFile.schoolId),
        eq(caseSection.caseId, caseFile.id),
        eq(caseSection.sectionKey, 'minutes'),
      ),
    )
    .where(
      and(eq(caseFile.type, 'meeting'), inArray(caseFile.number, [...numbers])),
    )
    .groupBy(caseFile.number)
  return new Map(
    rows.map((r) => [r.number, { read: r.read, participants: r.participants }]),
  )
}
