import {
  type CaseListDue,
  type CaseListFilters,
  type CasePersonRole,
  type CaseTypeKey,
  caseListInvolvingRoles,
  caseListNone,
  caseListStages,
  type ListedCase,
  type Severity,
  severities,
} from '@gront-lys/core/cases'
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { memberNames } from './people.ts'
import { caseFile, casePerson, licenceClass } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

export type CaseListQuery = {
  readonly type: CaseTypeKey
  readonly filters: CaseListFilters
  // The last row's number on the page before; none for the first page.
  readonly after: number | undefined
  readonly limit: number
  // By date instead of newest first (spec 0020, AC-14, the meeting list): `due_on`, then the
  // number, with the last row's pair as the keyset, served by `case_file_type_due_idx`. A case
  // with no due date is left out. `after` is ignored then.
  readonly dueOrder?: {
    readonly direction: 'asc' | 'desc'
    readonly after?: CaseListDueKey | undefined
  }
}

// One row's place in a date ordered list.
export type CaseListDueKey = { readonly dueOn: string; readonly number: number }

// "none" (`_none`) is null in the column; anything else is the value itself.
function oneOrNone(
  column: typeof caseFile.classCode | typeof caseFile.category,
  value: string,
) {
  return value === caseListNone ? isNull(column) : eq(column, value)
}

// AC-14 as SQL: every filter runs in the query, never after it, so a page is always full.
function filtered(query: CaseListQuery): SQL | undefined {
  const { filters } = query
  const stages = filters.stages ?? caseListStages(filters.status)
  const levels = filters.severity.filter((s): s is Severity =>
    (severities as readonly string[]).includes(s),
  )
  const severity =
    filters.severity.length === 0
      ? undefined
      : or(
          levels.length > 0 ? inArray(caseFile.severity, levels) : undefined,
          filters.severity.includes(caseListNone)
            ? isNull(caseFile.severity)
            : undefined,
        )
  return and(
    eq(caseFile.type, query.type),
    stages ? inArray(caseFile.stage, [...stages]) : undefined,
    severity,
    filters.classCode === undefined
      ? undefined
      : oneOrNone(caseFile.classCode, filters.classCode),
    filters.category === undefined
      ? undefined
      : oneOrNone(caseFile.category, filters.category),
    filters.involvingMemberId === undefined
      ? undefined
      : involving(filters.involvingMemberId),
    filters.step === undefined ? undefined : eq(caseFile.step, filters.step),
    filters.ownerMemberId === undefined
      ? undefined
      : eq(caseFile.ownerMemberId, filters.ownerMemberId),
    filters.controllerMemberId === undefined
      ? undefined
      : onCaseAs(filters.controllerMemberId, ['controller']),
    filters.attendingMemberId === undefined
      ? undefined
      : attending(filters.attendingMemberId),
    filters.due === undefined ? undefined : dueWithin(filters.due),
    query.dueOrder ? dueKeyset(query.dueOrder) : undefined,
    query.after === undefined || query.dueOrder
      ? undefined
      : lt(caseFile.number, query.after),
  )
}

// The rows after the last one shown, by `(due_on, number)` as one row value, so the index serves it.
function dueKeyset(order: NonNullable<CaseListQuery['dueOrder']>): SQL {
  const after = order.after
  if (!after) return sql`${caseFile.dueOn} is not null`
  return order.direction === 'asc'
    ? sql`(${caseFile.dueOn}, ${caseFile.number}) > (${after.dueOn}::date, ${after.number})`
    : sql`(${caseFile.dueOn}, ${caseFile.number}) < (${after.dueOn}::date, ${after.number})`
}

// "Frist" (spec 0019, AC-12): a window on `due_on` against days the edge passes in (today in
// Europe/Oslo), never the database clock, and only on open stages, so a closed follow up is never
// "Forfalt". A case with no due date is in no window.
const openStages = caseListStages('open') ?? []

function dueWithin(due: CaseListDue): SQL | undefined {
  return and(
    inArray(caseFile.stage, [...openStages]),
    due.before === undefined ? undefined : lt(caseFile.dueOn, due.before),
    due.from === undefined ? undefined : gte(caseFile.dueOn, due.from),
    due.through === undefined ? undefined : lte(caseFile.dueOn, due.through),
  )
}

// "Gjelder meg" (spec 0019, AC-12): the member owns the case or is on it as affected or
// controller. Served by `case_person_member_role_idx`.
function involving(memberId: string): SQL | undefined {
  return or(
    eq(caseFile.ownerMemberId, memberId),
    onCaseAs(memberId, caseListInvolvingRoles),
  )
}

// "Deltaker" on meetings (spec 0020, AC-14): the member owns the meeting or takes part in it.
function attending(memberId: string): SQL | undefined {
  return or(
    eq(caseFile.ownerMemberId, memberId),
    onCaseAs(memberId, ['participant']),
  )
}

// The member is on the case in one of these roles (under RLS, like the case itself).
function onCaseAs(memberId: string, roles: readonly CasePersonRole[]): SQL {
  return sql`exists (select 1 from case_person p where p.school_id = ${caseFile.schoolId} and p.case_id = ${caseFile.id} and p.member_id = ${memberId} and p.role in (${sql.join(
    roles.map((r) => sql`${r}`),
    sql`, `,
  )}))`
}

// The case list (spec 0018, AC-13): newest first by number (or by date, `dueOrder`), a keyset page on
// `case_file_number_unique`, spine columns only. RLS leaves out every case the member may not see,
// so nothing here counts or names one. One more query reads the page's people, so each row
// has its full `CaseTarget` for "Meldt av", and one the names it may show.
export async function listCases(
  tx: Tx,
  query: CaseListQuery,
): Promise<{
  readonly cases: ListedCase[]
  readonly next: number | undefined
  // The keyset of the next page in a date ordered list; none on the last page.
  readonly nextDue: CaseListDueKey | undefined
}> {
  const rows = await tx
    .select({
      id: caseFile.id,
      type: caseFile.type,
      number: caseFile.number,
      title: caseFile.title,
      stage: caseFile.stage,
      step: caseFile.step,
      severity: caseFile.severity,
      audience: caseFile.audience,
      category: caseFile.category,
      ownerMemberId: caseFile.ownerMemberId,
      dueOn: caseFile.dueOn,
      createdAt: caseFile.createdAt,
      classLabel: licenceClass.label,
      area: licenceClass.deputyArea,
    })
    .from(caseFile)
    .leftJoin(licenceClass, eq(licenceClass.code, caseFile.classCode))
    .where(filtered(query))
    .orderBy(
      ...(query.dueOrder
        ? query.dueOrder.direction === 'asc'
          ? [asc(caseFile.dueOn), asc(caseFile.number)]
          : [desc(caseFile.dueOn), desc(caseFile.number)]
        : [desc(caseFile.number)]),
    )
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const people =
    page.length === 0
      ? []
      : await tx
          .select({
            caseId: casePerson.caseId,
            memberId: casePerson.memberId,
            role: casePerson.role,
          })
          .from(casePerson)
          .where(
            inArray(
              casePerson.caseId,
              page.map((r) => r.id),
            ),
          )
          .orderBy(casePerson.createdAt, casePerson.id)
  const peopleOf = (caseId: string) =>
    people
      .filter((p) => p.caseId === caseId)
      .map(({ memberId, role }) => ({ memberId, role }))
  const reporterOf = (caseId: string) =>
    people.find((p) => p.caseId === caseId && p.role === 'reporter')?.memberId
  const names = await memberNames(tx, [
    ...page.map((r) => r.ownerMemberId),
    ...page.flatMap((r) => reporterOf(r.id) ?? []),
  ])
  const last = page.at(-1)
  return {
    cases: page.map((r) => {
      const reporter = reporterOf(r.id)
      return {
        type: r.type,
        number: r.number,
        title: r.title,
        stage: r.stage,
        step: r.step,
        severity: r.severity ?? undefined,
        classLabel: r.classLabel ?? undefined,
        area: r.area ?? undefined,
        audience: r.audience,
        category: r.category ?? undefined,
        ownerMemberId: r.ownerMemberId,
        ownerName: names.get(r.ownerMemberId),
        dueOn: r.dueOn ?? undefined,
        createdAt: r.createdAt,
        people: peopleOf(r.id),
        reporterName: reporter ? names.get(reporter) : undefined,
      }
    }),
    next: rows.length > query.limit && last ? last.number : undefined,
    nextDue:
      query.dueOrder && rows.length > query.limit && last?.dueOn
        ? { dueOn: last.dueOn, number: last.number }
        : undefined,
  }
}

// Whether the member sees any case of the type at all, for the empty state: "none reported yet"
// or "none match the filter" (AC-14). Under RLS, so it says nothing about cases they cannot see.
export async function anyCases(
  tx: Tx,
  input: { readonly type: CaseTypeKey },
): Promise<boolean> {
  const [row] = await tx
    .select({ id: caseFile.id })
    .from(caseFile)
    .where(eq(caseFile.type, input.type))
    .limit(1)
  return row !== undefined
}
