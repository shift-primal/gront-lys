import {
  type CasePersonRole,
  caseTypeKeys,
  caseTypeOf,
  stepRoles,
  teaBackfillKey,
  teaBackfillSection,
  teaDeviation,
} from '@gront-lys/core/cases'
import {
  type InboxCase,
  inboxHospitering,
  inboxMeeting,
  receiptsSince,
} from '@gront-lys/core/inbox'
import { and, eq, gte, inArray, not, or, type SQL, sql } from 'drizzle-orm'
import { memberNames } from './people.ts'
import { caseFile, licenceClass } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

type InboxQuery = {
  readonly memberId: string
  // A faglig leder or deputy lead also gets new cases they do not own (spec 0007, AC-3).
  readonly includeNewUnowned: boolean
  // The school's active faglig leder also gets every open case at a step only they leave
  // (`stepMovers` listing `faglig_leder`, spec 0021, AC-11), whoever owns it.
  readonly fagligLeder: boolean
  // The server's clock, passed in: a receipt is asked for within 60 days of the latest close
  // (spec 0020, AC-12), never by the database's clock.
  readonly now: Date
}

const reporterOf = sql<
  string | null
>`(select p.member_id from case_person p where p.case_id = ${caseFile.id} and p.role = 'reporter' order by p.created_at, p.id limit 1)`

// The types whose new cases wait in a leader's inbox (`inboxLeadersSeeNew`, spec 0019, AC-8).
const leadersSeeNew = caseTypeKeys.filter(
  (key) => caseTypeOf(key).inboxLeadersSeeNew !== false,
)

// Every (type, step, person role) where a person in that role moves the case out of that step
// (`stepMovers`, spec 0019, AC-8): the controller of a follow up in control. From the registry,
// passed as parameters.
const stepRoleTriples = caseTypeKeys.flatMap((type) => {
  const def = caseTypeOf(type)
  return Object.keys(def.stepMovers ?? {}).flatMap((step) =>
    stepRoles(def, step).map((role) => ({ type, step, role })),
  )
})

// Every (type, step) whose `stepMovers` lists the `faglig_leder` audience (spec 0021, AC-11): a
// TEA deviation at `verifying`. From the registry, passed as parameters.
const fagligLederSteps = caseTypeKeys.flatMap((type) =>
  Object.entries(caseTypeOf(type).stepMovers ?? {}).flatMap(([step, movers]) =>
    (movers ?? []).includes('faglig_leder') ? [{ type, step }] : [],
  ),
)

function atFagligLederStep(): SQL | undefined {
  if (fagligLederSteps.length === 0) return undefined
  const pairs = sql.join(
    fagligLederSteps.map((t) => sql`(${t.type}::text, ${t.step}::text)`),
    sql`, `,
  )
  return sql`(${caseFile.type}::text, ${caseFile.step}::text) in (${pairs})`
}

// A TEA deviation's `report.registrationType` (spec 0021, AC-5), the one report value the inbox
// reads, so "Etterregistrering" shows here as on the case page; core decides who sees it.
const registrationTypeOf = sql<
  string | null
>`(select s.content ->> ${teaBackfillKey}::text from case_section s where s.case_id = ${caseFile.id} and s.section_key = ${teaBackfillSection} and ${caseFile.type} = ${teaDeviation.key})`

// The member holds, on this case, a place its current step lists as a mover. Served by
// case_person_member_role_idx.
function holdsStepRole(memberId: string): SQL | undefined {
  if (stepRoleTriples.length === 0) return undefined
  const triples = sql.join(
    stepRoleTriples.map(
      (t) => sql`(${t.type}::text, ${t.step}::text, ${t.role}::text)`,
    ),
    sql`, `,
  )
  return sql`exists (select 1 from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${memberId} and (${caseFile.type}::text, ${caseFile.step}::text, p.role::text) in (${triples}))`
}

// A meeting's current minutes version, and the highest version the member confirmed reading
// (spec 0020, AC-11, AC-12). Served by the section's and the event's case keys.
const minutesVersionOf = sql<
  number | null
>`(select s.version from case_section s where s.case_id = ${caseFile.id} and s.section_key = 'minutes')`

function minutesReadVersionOf(memberId: string): SQL<number | null> {
  return sql<
    number | null
  >`(select max((e.body ->> 'sectionVersion')::int) from case_event e where e.case_id = ${caseFile.id} and e.kind = 'minutes_read' and e.actor_kind = 'member' and e.actor_member_id = ${memberId})`
}

// The second source (spec 0020, AC-12): meetings the member is a current participant of, either
// planned ("Invitert til møte"), or closed within 60 days of the latest close with the current
// minutes not confirmed by them ("Bekreft referat"). A removed participant has no row, so none.
function meetingPicked(input: InboxQuery): SQL | undefined {
  const participant = sql`exists (select 1 from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${input.memberId} and p.role = ${inboxMeeting.role})`
  return and(
    eq(caseFile.type, inboxMeeting.type),
    participant,
    or(
      eq(caseFile.step, inboxMeeting.invitedStep),
      and(
        eq(caseFile.stage, 'closed'),
        gte(caseFile.closedAt, receiptsSince(input.now)),
        sql`${minutesVersionOf} is not null`,
        sql`${minutesReadVersionOf(input.memberId)} is distinct from ${minutesVersionOf}`,
      ),
    ),
  )
}

// A hospitering's saved section keys (spec 0026, AC-6); null on every other type. A redacted
// snapshot keeps its row, so it counts as saved, as on the case page.
const savedSectionsOf = sql<
  string[] | null
>`(case when ${caseFile.type} = ${inboxHospitering.type} then coalesce((select array_agg(s.section_key order by s.section_key) from case_section s where s.case_id = ${caseFile.id}), '{}') end)`

// A hospitering waiting on the member for its own part (spec 0026, AC-6), as `hospiteringPick`
// in core: planned with them observing or observed, or observed with their part to write. Its
// owner is already picked as the owner.
function hospiteringPicked(memberId: string): SQL | undefined {
  const h = inboxHospitering
  const holds = (...roles: string[]) =>
    sql`exists (select 1 from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${memberId} and p.role::text in (${sql.join(
      roles.map((r) => sql`${r}`),
      sql`, `,
    )}))`
  const saved = (key: string) =>
    sql`exists (select 1 from case_section s where s.case_id = ${caseFile.id} and s.section_key = ${key})`
  return and(
    eq(caseFile.type, h.type),
    or(
      and(eq(caseFile.step, h.plannedStep), holds(h.observer, h.observed)),
      and(
        eq(caseFile.step, h.observedStep),
        or(
          and(holds(h.observer), not(saved(h.observation))),
          and(
            holds(h.observed),
            saved(h.observation),
            not(saved(h.reflection)),
          ),
          and(
            holds(h.observer, h.observed),
            saved(h.observation),
            saved(h.reflection),
            not(saved(h.jointClosing)),
          ),
        ),
      ),
    ),
  )
}

// AC-3 as SQL: open cases the member owns, open cases at a step where the member's place on the
// case moves it (spec 0019, AC-8) or, for the faglig leder, a step only they leave (spec 0021,
// AC-11), open hospiteringer waiting on their part (`hospiteringPicked`, spec 0026, AC-6), the
// meetings of `meetingPicked`, plus new cases they did not report, of a type whose new cases wait for a leader. The same rule as `picksCase` in core, so
// the count and the list agree; one row per case, so a case counts once. RLS leaves out what they
// may not read.
function picked(input: InboxQuery): SQL | undefined {
  const owned = eq(caseFile.ownerMemberId, input.memberId)
  const open = inArray(caseFile.stage, ['new', 'in_progress'])
  const moves = or(
    holdsStepRole(input.memberId),
    input.fagligLeder ? atFagligLederStep() : undefined,
    hospiteringPicked(input.memberId),
  )
  const meetings = meetingPicked(input)
  if (!input.includeNewUnowned) return or(and(open, or(owned, moves)), meetings)
  return or(
    and(
      open,
      or(
        owned,
        moves,
        and(
          eq(caseFile.stage, 'new'),
          inArray(caseFile.type, leadersSeeNew),
          sql`not exists (select 1 from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${input.memberId} and p.role = 'reporter')`,
        ),
      ),
    ),
    meetings,
  )
}

// One query for the cases, one for the reporters' names. Served by case_file_open_owner_idx and
// case_file_stage_due_idx; the meetings by case_person_member_role_idx.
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
      // The viewer's own places on the case, for core's step rule.
      viewerRoles: sql<
        CasePersonRole[]
      >`coalesce((select array_agg(p.role::text order by p.role) from case_person p where p.case_id = ${caseFile.id} and p.member_id = ${input.memberId}), '{}')`,
      // When the case entered its current stage.
      stepChangedAt:
        sql`coalesce((select max(e.created_at) from case_event e where e.case_id = ${caseFile.id} and e.kind in ('step_changed', 'reopened')), ${caseFile.createdAt})`.mapWith(
          caseFile.createdAt,
        ),
      // Only a meeting has minutes and receipts; null for every other case.
      minutesVersion: minutesVersionOf,
      minutesReadVersion: minutesReadVersionOf(input.memberId),
      registrationType: registrationTypeOf,
      savedSections: savedSectionsOf,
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
    viewerRoles: r.viewerRoles,
    closedAt: row.closedAt ?? undefined,
    minutesVersion: r.minutesVersion ?? undefined,
    minutesReadVersion: r.minutesReadVersion ?? undefined,
    ...(r.registrationType === null
      ? {}
      : { registrationType: r.registrationType }),
    ...(r.savedSections === null ? {} : { savedSections: r.savedSections }),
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
