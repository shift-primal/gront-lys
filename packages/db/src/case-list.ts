import type { AudienceMatch } from '@gront-lys/core/access'
import {
  type CaseListDue,
  type CaseListFilters,
  type CaseListSectionMatch,
  type CasePersonRole,
  type CaseTypeKey,
  caseListInvolvingRoles,
  caseListNone,
  caseListStages,
  type ListedCase,
  type SakerKey,
  type Severity,
  sakerNoDue,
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
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { memberNames } from './people.ts'
import { caseFile, casePerson, licenceClass } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

export type CaseListQuery = {
  // None lists every kind (spec 0032, AC-14: Saker).
  readonly type: CaseTypeKey | undefined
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
  // The section values a list shows (spec 0021, AC-10: the TEA list's report columns), by section
  // and key: only these keys of each section's content leave the database, as text. Core masks
  // them per row by the section's readers.
  readonly sectionKeys?: Readonly<Record<string, readonly string[]>>
  // Saker's order (spec 0032, AC-14): core's `caseUrgencyKey` as SQL, open cases first (overdue
  // against `today`, Europe/Oslo, passed in, never the database clock; then by due date with
  // undated last), then closed ones, the latest closed first; then newest, then id. `after` is
  // the last row's key and id, as one row value; the number `after` is ignored then.
  readonly urgency?: {
    readonly today: string
    readonly after?: { readonly key: SakerKey; readonly id: string }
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
    query.type === undefined ? undefined : eq(caseFile.type, query.type),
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
    filters.personAs === undefined
      ? undefined
      : onCaseAs(filters.personAs.memberId, filters.personAs.roles),
    filters.due === undefined ? undefined : dueWithin(filters.due),
    filters.section === undefined ? undefined : sectionMatches(filters.section),
    query.dueOrder ? dueKeyset(query.dueOrder) : undefined,
    query.urgency?.after
      ? sql`(${sql.join(urgencyKey(query.urgency.today), sql`, `)}, ${caseFile.id}) > (${sql.join(
          query.urgency.after.key.map((part) => sql`${part}::bigint`),
          sql`, `,
        )}, ${query.urgency.after.id}::uuid)`
      : undefined,
    query.after === undefined || query.dueOrder || query.urgency
      ? undefined
      : lt(caseFile.number, query.after),
  )
}

// Core's `caseUrgencyKey` (spec 0032, AC-14) as four SQL values, all sorted ascending. The closing
// time is cut to whole milliseconds, as the driver reads it into a Date, so a cursor made from a
// row in the browser compares equal to that row here.
function urgencyKey(today: string): SQL[] {
  const open = sql`${caseFile.stage} in ('new', 'in_progress')`
  return [
    sql`(case when ${open} then 0 else 1 end)::bigint`,
    sql`(case when ${open} and ${caseFile.dueOn} < ${today}::date then 0 when ${open} then 1 else 0 end)::bigint`,
    sql`(case when ${open} then coalesce(${caseFile.dueOn} - date '1970-01-01', ${sakerNoDue}) else -floor(extract(epoch from ${caseFile.closedAt}) * 1000) end)::bigint`,
    sql`(-${caseFile.number})::bigint`,
  ]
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

// A match on one section's content (spec 0021, AC-10): each key equal to its value and a date key
// in a range, compared as text (ISO dates sort as text), never with the database clock. Held to
// the rows where the viewer reads the section (`readers`, core's `audienceMatch`), so a viewer
// who cannot read the value is never shown a row because of it.
function sectionMatches(match: CaseListSectionMatch): SQL | undefined {
  const content = sql`s.content`
  const conditions = [
    sql`s.section_key = ${match.key}`,
    ...Object.entries(match.equals ?? {}).map(
      ([key, value]) => sql`${content} ->> ${key} = ${value}`,
    ),
    ...(match.range?.from === undefined
      ? []
      : [sql`${content} ->> ${match.range.key} >= ${match.range.from}`]),
    ...(match.range?.through === undefined
      ? []
      : [sql`${content} ->> ${match.range.key} <= ${match.range.through}`]),
  ]
  return and(
    sql`exists (select 1 from case_section s where s.school_id = ${caseFile.schoolId} and s.case_id = ${caseFile.id} and ${sql.join(conditions, sql` and `)})`,
    inAudienceSql(match.readers),
  )
}

// Core's `inAudience` for one viewer as a row condition: owning the case, a place on it, or
// leading it as a deputy (an area they hold, on a case that is not restricted). `all` adds none.
function inAudienceSql(match: AudienceMatch): SQL | undefined {
  if (match.kind === 'all') return undefined
  const parts = [
    match.owner ? eq(caseFile.ownerMemberId, match.memberId) : undefined,
    match.personRoles.length > 0
      ? onCaseAs(match.memberId, match.personRoles)
      : undefined,
    match.leaderAreas.length > 0
      ? and(
          inArray(licenceClass.deputyArea, [...match.leaderAreas]),
          ne(caseFile.audience, 'restricted'),
        )
      : undefined,
  ].filter((part) => part !== undefined)
  return parts.length > 0 ? or(...parts) : sql`false`
}

// The asked for keys of each section, as one JSON object per section (a key not saved is null),
// read in the list query itself, under RLS like the case.
function sectionValuesOf(
  sectionKeys: Readonly<Record<string, readonly string[]>> | undefined,
): SQL<Record<string, Record<string, unknown> | null> | null> {
  const sections = Object.entries(sectionKeys ?? {})
  if (sections.length === 0) return sql`null`
  return sql`jsonb_build_object(${sql.join(
    sections.map(
      ([section, keys]) =>
        sql`${section}::text, (select jsonb_build_object(${sql.join(
          keys.map((key) => sql`${key}::text, s.content -> ${key}::text`),
          sql`, `,
        )}) from case_section s where s.school_id = ${caseFile.schoolId} and s.case_id = ${caseFile.id} and s.section_key = ${section})`,
    ),
    sql`, `,
  )})`
}

// Text values only; a section not saved, or a key it lacks, is left out.
function textValues(
  raw: Record<string, Record<string, unknown> | null> | null,
): ListedCase['sectionValues'] {
  if (raw === null) return undefined
  return Object.fromEntries(
    Object.entries(raw).flatMap(([section, values]) =>
      values === null
        ? []
        : [
            [
              section,
              Object.fromEntries(
                Object.entries(values).filter(
                  (entry): entry is [string, string] =>
                    typeof entry[1] === 'string',
                ),
              ),
            ],
          ],
    ),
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
      closedAt: caseFile.closedAt,
      createdAt: caseFile.createdAt,
      classLabel: licenceClass.label,
      area: licenceClass.deputyArea,
      sectionValues: sectionValuesOf(query.sectionKeys),
    })
    .from(caseFile)
    .leftJoin(licenceClass, eq(licenceClass.code, caseFile.classCode))
    .where(filtered(query))
    .orderBy(
      ...(query.urgency
        ? [...urgencyKey(query.urgency.today), asc(caseFile.id)]
        : query.dueOrder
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
        id: r.id,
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
        closedAt: r.closedAt ?? undefined,
        createdAt: r.createdAt,
        people: peopleOf(r.id),
        reporterName: reporter ? names.get(reporter) : undefined,
        ...(query.sectionKeys
          ? { sectionValues: textValues(r.sectionValues) ?? {} }
          : {}),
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
