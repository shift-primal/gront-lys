import { caseTypeKeys, caseTypeOf } from '@gront-lys/core/cases'
import type { InboxCase } from '@gront-lys/core/inbox'
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm'
import { memberNames } from './people.ts'
import { caseFile, licenceClass } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

type InboxQuery = {
  readonly memberId: string
  // A faglig leder or deputy lead also gets new cases they do not own (spec 0007, AC-3).
  readonly includeNewUnowned: boolean
}

const reporterOf = sql<
  string | null
>`(select p.member_id from case_person p where p.case_id = ${caseFile.id} and p.role = 'reporter' order by p.created_at, p.id limit 1)`

// The types whose new cases wait in a leader's inbox (`inboxLeadersSeeNew`, spec 0019, AC-8).
const leadersSeeNew = caseTypeKeys.filter(
  (key) => caseTypeOf(key).inboxLeadersSeeNew !== false,
)

// AC-3 as SQL: open cases the member owns, plus new cases they did not report, of a type whose
// new cases wait for a leader. The same rule as `picksCase` in core, so the count and the list
// agree. RLS leaves out what they may not read.
function picked(input: InboxQuery): SQL | undefined {
  const owned = eq(caseFile.ownerMemberId, input.memberId)
  const open = inArray(caseFile.stage, ['new', 'in_progress'])
  if (!input.includeNewUnowned) return and(open, owned)
  return and(
    open,
    or(
      owned,
      and(
        eq(caseFile.stage, 'new'),
        inArray(caseFile.type, leadersSeeNew),
        sql`not exists (select 1 from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${input.memberId} and p.role = 'reporter')`,
      ),
    ),
  )
}

// One query for the cases, one for the reporters' names. Served by case_file_open_owner_idx and
// case_file_stage_due_idx.
export async function listInboxCases(
  tx: Tx,
  input: InboxQuery,
): Promise<InboxCase[]> {
  const rows = await tx
    .select({
      row: caseFile,
      classLabel: licenceClass.label,
      area: licenceClass.deputyArea,
      reporterMemberId: reporterOf,
      // When the case entered its current stage.
      stepChangedAt:
        sql`coalesce((select max(e.created_at) from case_event e where e.case_id = ${caseFile.id} and e.kind in ('step_changed', 'reopened')), ${caseFile.createdAt})`.mapWith(
          caseFile.createdAt,
        ),
    })
    .from(caseFile)
    .leftJoin(licenceClass, eq(licenceClass.code, caseFile.classCode))
    .where(picked(input))
  const names = await memberNames(
    tx,
    rows.flatMap((r) => (r.reporterMemberId ? [r.reporterMemberId] : [])),
  )
  return rows.map(({ row, ...r }) => ({
    id: row.id,
    type: row.type,
    number: row.number,
    title: row.title,
    stage: row.stage,
    step: row.step,
    severity: row.severity ?? undefined,
    classCode: row.classCode ?? undefined,
    classLabel: r.classLabel ?? undefined,
    area: r.area ?? undefined,
    audience: row.audience,
    dueOn: row.dueOn ?? undefined,
    ownerMemberId: row.ownerMemberId,
    reporterMemberId: r.reporterMemberId ?? undefined,
    reporterName: r.reporterMemberId
      ? names.get(r.reporterMemberId)
      : undefined,
    createdAt: row.createdAt,
    stepChangedAt: r.stepChangedAt,
  }))
}

// The count for the nav pill, without reading the rows (AC-7).
export async function countInboxCases(
  tx: Tx,
  input: InboxQuery,
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(caseFile)
    .where(picked(input))
  return row?.n ?? 0
}
