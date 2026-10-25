import { caseReference } from '@gront-lys/core/cases'
import { laterWindowDays } from '@gront-lys/core/inbox'
import { osloDay } from '@gront-lys/core/oslo'
import {
  type AddPlanExecutionForm,
  type AddPlanLineForm,
  addedAfterPeriod,
  awaitsConfirm,
  belongsInPlan,
  type ChangePlanLineForm,
  type ClosePlanForm,
  type ConfirmPlanExecutionForm,
  type CreatePlanForm,
  canClose,
  counts,
  creatableYears,
  daysLate,
  defaultLockOn,
  doneAfterPeriodOn,
  type ExecutionMethod,
  firstMonthAhead,
  hasFreeText,
  isClosed,
  isLocked,
  isPlannedMember,
  type LineStatus,
  lineStatus,
  type MovePlanLockForm,
  type PlanEventKind,
  type PlanExecutionRow,
  type PlanLineKind,
  type PlanPeriod,
  type PlanPurpose,
  periodOf,
  planCounts,
  type RedactPlanEventForm,
  type RemovePlanLineForm,
  type ReopenPlanForm,
  type SavePlanMethodForm,
  type SuggestionTopics,
  type WithdrawPlanExecutionForm,
} from '@gront-lys/core/planning'
import { err, ok } from '@gront-lys/core/result'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  changePlanLineRecord,
  closePlanRecord,
  confirmPlanExecutionRecord,
  createPlanRecord,
  hospiteringNumbers,
  movePlanLockRecord,
  overdueLineCount,
  type PlanHistoryRow,
  type PlanPerson,
  type PlanRead,
  planTodayRows,
  readMyPlan,
  readPlan,
  readSuggestions,
  redactPlanEventRecord,
  removePlanLineRecord,
  reopenPlanRecord,
  savePlanMethodRecord,
  unconfirmedCount,
  withdrawPlanExecutionRecord,
} from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The annual plan's server function bodies (spec 0025), run by `schoolHandler` on the app role.
// Kept apart from server.ts so integration tests drive them through `runSchoolAction`. Core
// decides every status and refusal; this adds the names and labels the page shows. `now` is read
// once here, never in the browser or the database.

type Ctx<D> = SchoolHandlerContext<D>

export type PlanOption = { readonly memberId: string; readonly name: string }

export type PlanExecutionView = {
  readonly id: string
  readonly version: number
  // "HOS-<n>", the hospitering it was counted from (AC-9), only when the reader sees that case.
  readonly hospitering?: string
  readonly doneOn: string
  readonly method: ExecutionMethod
  readonly note: string
  readonly performedBy: string
  readonly coPresent: string | undefined
  readonly withdrawn: boolean
  // The Oslo day it was withdrawn, for the printout's "Trukket tilbake <dato>" (spec 0036).
  readonly withdrawnOn: string | undefined
  // "Trukket tilbake: <grunn>" (AC-8).
  readonly withdrawnReason: string | undefined
  // "Bekreftet av <navn> <dato>" (AC-10): when the line's teacher confirmed it.
  readonly confirmedAt: Date | undefined
}

// An execution as both views show it; the names come from `name`.
function executionView(
  e: PlanExecutionRow,
  name: (id: string | undefined) => string | undefined,
  hospitering: { readonly hospitering?: string },
): PlanExecutionView {
  return {
    id: e.id,
    version: e.version,
    doneOn: e.doneOn,
    method: e.method,
    note: e.note,
    performedBy: name(e.performedByMemberId) ?? '',
    coPresent: name(e.coPresentMemberId),
    withdrawn: e.withdrawnAt !== undefined,
    withdrawnOn: e.withdrawnAt ? osloDay(e.withdrawnAt) : undefined,
    withdrawnReason: e.withdrawnReason,
    confirmedAt: e.teacherConfirmedAt,
    ...hospitering,
  }
}

// A history body's values as the page gets them: plain values, or a change as `{ from, to }`.
type Plain = string | number | boolean | null
export type PlanHistoryBody = Readonly<
  Record<string, Plain | { readonly from: Plain; readonly to: Plain }>
>

const plain = (value: unknown): Plain =>
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean'
    ? value
    : null

// Only the shapes the plan's events write; anything else in the jsonb is dropped.
function historyBody(
  body: Readonly<Record<string, unknown>> | undefined,
): PlanHistoryBody | undefined {
  if (!body) return undefined
  return Object.fromEntries(
    Object.entries(body).map(([key, value]) => [
      key,
      typeof value === 'object' && value !== null
        ? {
            from: plain((value as { from?: unknown }).from),
            to: plain((value as { to?: unknown }).to),
          }
        : plain(value),
    ]),
  )
}

// One line of "Historikk" (AC-5): the event as stored, for words.ts to word, with who and when.
// `body` is the event's own values; the page reads only the keys it knows.
export type PlanHistoryView = {
  readonly id: string
  readonly kind: PlanEventKind
  readonly at: Date
  readonly who: string
  readonly body: PlanHistoryBody | undefined
  readonly reason: string | undefined
  readonly redaction:
    | { readonly who: string; readonly at: Date; readonly reason: string }
    | undefined
  // "Fjern innhold" is offered (the faglig leder, an event with free text, an open school).
  readonly redactable: boolean
}

export type PlanLineView = {
  readonly id: string
  readonly version: number
  readonly memberId: string
  readonly kind: PlanLineKind
  readonly classCode: string | undefined
  readonly classLabel: string | undefined
  readonly topic: string
  readonly period: PlanPeriod
  readonly purpose: PlanPurpose
  readonly comment: string | undefined
  // Why the line was never carried out, set when the year is closed (AC-16).
  readonly gapReason: string | undefined
  readonly status: LineStatus
  // "<n> dager forsinket" (AC-12), only while overdue.
  readonly daysLate: number | undefined
  // Added once its period had ended: a record of earlier work, never overdue (spec 0033, AC-4).
  readonly addedLate: boolean
  // The day it was first carried out, when that was after its period (issue 236).
  readonly doneLateOn: string | undefined
  // Whom "Medansvarlig til stede" offers (AC-7): the current holder of the class's area.
  readonly coPresentOption: PlanOption | undefined
  readonly executions: readonly PlanExecutionView[]
  // "Fjern linje" is offered: nothing counts on the line (AC-6).
  readonly removable: boolean
  readonly removedAt: Date | undefined
  readonly history: readonly PlanHistoryView[]
}

export type PlanTeacherView = PlanOption & {
  readonly lines: readonly PlanLineView[]
}

export type PlanPageView = {
  readonly year: number
  // The year switcher (AC-13): every year with a plan, plus the years a plan may be made for.
  readonly years: readonly number[]
  readonly today: string
  // The server's clock, so "i dag kl. 08.12" in "Historikk" reads the same in the browser.
  readonly now: Date
  // A closed school: the leader reads the plan and writes nothing.
  readonly readOnly: boolean
  readonly plan:
    | {
        readonly id: string
        readonly version: number
        readonly lockOn: string
        // "Laget <dato>" (spec 0033, AC-6): the Oslo day of the plan's `plan_created` event.
        readonly createdOn: string | undefined
        readonly locked: boolean
        readonly closed: boolean
        // The Oslo day the year was closed, for the printout's "Avsluttet <dato>" (spec 0036).
        readonly closedOn: string | undefined
        // "Avslutt året" is offered: from 1 December of the year, open, in an open school, and
        // "Åpne året igjen" once it is closed (AC-16).
        readonly closable: boolean
        readonly reopenable: boolean
        readonly method: string | undefined
        // The plan's own history: made, the method text, the lock date (AC-5).
        readonly history: readonly PlanHistoryView[]
      }
    | undefined
  // "Lag årsplan for <år>" (AC-1), with the lock date the dialog starts from, and the first
  // month it plans when made late in the year (spec 0033, AC-5).
  readonly create:
    | { readonly lockOn: string; readonly fromMonth: number | undefined }
    | undefined
  readonly counts: {
    readonly lines: number
    readonly done: number
    readonly overdue: number
  }
  // The lines grouped by teacher, in family name order; removed lines are left out here.
  readonly teachers: readonly PlanTeacherView[]
  // "Fjernede linjer" (AC-6), by teacher as above.
  readonly removed: readonly PlanTeacherView[]
  // Names and class labels a history line may mention, by id and code.
  readonly names: Readonly<Record<string, string>>
  readonly classLabels: Readonly<Record<string, string>>
  // "Uten linje": teachers who belong in the year's plan and are named nowhere in it (issue 236).
  // A past year lists that year's staff, also those who have left since, who get no "Legg til
  // linje".
  readonly withoutLine: readonly (PlanOption & { readonly addable: boolean })[]
  // Whom "Legg til linje" offers, and the classes offered now.
  readonly members: readonly PlanOption[]
  readonly classes: readonly { readonly code: string; readonly label: string }[]
}

const nameOf = (m: Pick<PlanPerson, 'givenName' | 'familyName'>) =>
  [m.givenName, m.familyName].filter(Boolean).join(' ')

// "Historikk" (AC-5) as both views show it. Only the faglig leder's view, in an open school,
// offers "Fjern innhold".
function historyViews(
  events: readonly PlanHistoryRow[],
  name: (id: string | undefined) => string | undefined,
  canRedact: boolean,
): PlanHistoryView[] {
  return events.map((e) => ({
    id: e.id,
    kind: e.kind,
    at: e.createdAt,
    who: name(e.actorMemberId) ?? m.plan_someone(),
    body: historyBody(e.body),
    reason: e.reason,
    redaction:
      e.redactedAt && e.redactionReason
        ? {
            who: name(e.redactedByMemberId) ?? m.plan_someone(),
            at: e.redactedAt,
            reason: e.redactionReason,
          }
        : undefined,
    redactable: canRedact && hasFreeText(e),
  }))
}

// "Årsplan" (AC-13), the faglig leder's view, under `plan.view`.
export async function getPlanAction(
  { tx, scope, data }: Ctx<{ readonly year?: number }>,
  now = new Date(),
) {
  const year = data.year ?? Number(osloDay(now).slice(0, 4))
  const read = await readPlan(tx, { year })
  return ok(
    await planPageView(tx, { year, read }, scope.access === 'read_only', now),
  )
}

// The leader's view of one year's plan, from `readPlan`: the page and its printout (spec 0036,
// AC-6) word the same view, so screen and paper agree.
export async function planPageView(
  tx: Ctx<unknown>['tx'],
  { year, read }: { readonly year: number; readonly read: PlanRead },
  readOnly: boolean,
  now: Date,
): Promise<PlanPageView> {
  const today = osloDay(now)
  const people = new Map(read.people.map((p) => [p.id, p]))
  const name = (id: string | undefined) => {
    const p = id ? people.get(id) : undefined
    return p ? nameOf(p) : undefined
  }
  const labels = new Map(read.classes.map((c) => [c.code, c.label]))
  const coPresentOf = (classCode: string | undefined) => {
    const area = classCode ? read.areas[classCode] : undefined
    const holder = area ? read.holders[area] : undefined
    return holder ? { memberId: holder, name: name(holder) ?? '' } : undefined
  }
  const plan = read.plan
  const history = (events: readonly PlanHistoryRow[]) =>
    historyViews(events, name, !readOnly)
  const hospiteringer = await hospiteringNumbers(
    tx,
    read.executions.flatMap((e) =>
      e.hospiteringCaseId ? [e.hospiteringCaseId] : [],
    ),
  )
  const hospiteringOf = (caseId: string | undefined) => {
    const number = caseId ? hospiteringer.get(caseId) : undefined
    return number === undefined
      ? {}
      : { hospitering: caseReference('hospitering', number) }
  }
  const lines: PlanLineView[] = read.lines.flatMap((line) => {
    const teacher = people.get(line.memberId)
    if (!teacher) return []
    const executions = read.executions.filter((e) => e.lineId === line.id)
    const status = lineStatus(line, executions, teacher, now, plan)
    return [
      {
        id: line.id,
        version: line.version,
        memberId: line.memberId,
        kind: line.kind,
        classCode: line.classCode,
        classLabel: line.classCode
          ? (labels.get(line.classCode) ?? line.classCode)
          : undefined,
        topic: line.topic,
        period: periodOf({ start: line.periodStart, end: line.periodEnd }),
        purpose: line.purpose,
        comment: line.comment,
        gapReason: line.gapReason,
        status,
        daysLate:
          status === 'overdue' ? daysLate(line.periodEnd, now) : undefined,
        addedLate: addedAfterPeriod(line),
        doneLateOn:
          status === 'done' ? doneAfterPeriodOn(line, executions) : undefined,
        coPresentOption: coPresentOf(line.classCode),
        executions: executions.map((e) =>
          executionView(e, name, hospiteringOf(e.hospiteringCaseId)),
        ),
        removable: !executions.some(counts),
        removedAt: line.removedAt,
        history: history(read.events.filter((e) => e.lineId === line.id)),
      },
    ]
  })
  const kept = lines.filter((l) => l.status !== 'removed')
  const planned = read.people.filter(isPlannedMember)
  const byTeacher = (of: readonly PlanLineView[]) =>
    read.people.flatMap((p) => {
      const own = of.filter((l) => l.memberId === p.id)
      return own.length > 0
        ? [{ memberId: p.id, name: nameOf(p), lines: own }]
        : []
    })
  const creatable = creatableYears(now)
  const view: PlanPageView = {
    year,
    years: [...new Set([...read.years, ...creatable])].sort((a, b) => b - a),
    today,
    now,
    readOnly,
    plan: plan && {
      id: plan.id,
      version: plan.version,
      lockOn: plan.lockOn,
      createdOn: createdOn(read.events),
      locked: isLocked(plan, now),
      closed: isClosed(plan),
      closedOn: plan.closedAt ? osloDay(plan.closedAt) : undefined,
      closable: !readOnly && !isClosed(plan) && canClose(plan, now),
      reopenable: !readOnly && isClosed(plan),
      method: plan.method,
      history: history(read.events.filter((e) => e.lineId === undefined)),
    },
    create:
      !plan && !readOnly && creatable.includes(year)
        ? {
            lockOn: defaultLockOn(year, now),
            fromMonth: restOfYearFrom(year, now),
          }
        : undefined,
    counts: planCounts(lines.map((l) => l.status)),
    teachers: byTeacher(kept),
    removed: byTeacher(lines.filter((l) => l.status === 'removed')),
    names: Object.fromEntries(read.people.map((p) => [p.id, nameOf(p)])),
    classLabels: Object.fromEntries(read.classes.map((c) => [c.code, c.label])),
    withoutLine: plan
      ? read.people
          .filter(
            (p) =>
              belongsInPlan(p, year, today) &&
              !kept.some((l) => l.memberId === p.id),
          )
          .map((p) => ({
            memberId: p.id,
            name: nameOf(p),
            addable: isPlannedMember(p),
          }))
      : [],
    members: planned.map((p) => ({ memberId: p.id, name: nameOf(p) })),
    classes: read.classes.map((c) => ({ code: c.code, label: c.label })),
  }
  return view
}

// The month "Lag årsplan" plans from when made in its own year after January (spec 0033, AC-5).
function restOfYearFrom(year: number, now: Date): number | undefined {
  const first = firstMonthAhead(year, now)
  return first !== undefined && first > 1 ? first : undefined
}

// The Oslo day the plan was made, from its `plan_created` event (spec 0033, AC-6).
function createdOn(events: readonly PlanHistoryRow[]): string | undefined {
  const made = events.find((e) => e.kind === 'plan_created')
  return made ? osloDay(made.createdAt) : undefined
}

// The words a suggested line's topic gets (AC-2), stored on the line as the faglig leder sees it.
const suggestionTopics = (): SuggestionTopics => ({
  newTeacher: m.plan_suggest_topic_new_teacher(),
  routine: m.plan_suggest_topic_routine(),
})

export type PlanSuggestionView = {
  readonly key: string
  readonly name: string
  readonly topic: string
  readonly period: PlanPeriod
  readonly fromLastYear: boolean
}

// "Forslag til linjer" in "Lag årsplan" (AC-2), under `plan.manage`.
export async function planSuggestionsAction(
  { tx, data }: Ctx<{ readonly year: number }>,
  now = new Date(),
) {
  if (!creatableYears(now).includes(data.year)) return err('invalid_year')
  const read = await readPlan(tx, { year: data.year })
  if (read.plan) return err('plan_exists')
  const people = new Map(read.people.map((p) => [p.id, nameOf(p)]))
  const lines = await readSuggestions(tx, {
    year: data.year,
    now,
    topics: suggestionTopics(),
  })
  return ok(
    lines.map(
      (l): PlanSuggestionView => ({
        key: l.key,
        name: people.get(l.memberId) ?? m.plan_someone(),
        topic: l.topic,
        period: periodOf({ start: l.periodStart, end: l.periodEnd }),
        fromLastYear: l.source === 'last_year',
      }),
    ),
  )
}

// "Lag årsplan for <år>" (AC-1, AC-2).
export async function createPlanAction(
  { tx, actor, scope, data }: Ctx<CreatePlanForm>,
  now = new Date(),
) {
  return createPlanRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
    topics: suggestionTopics(),
  })
}

// "Endre låsedato" (AC-4).
export async function movePlanLockAction(
  { tx, actor, scope, data }: Ctx<MovePlanLockForm>,
  now = new Date(),
) {
  return movePlanLockRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Slik gjennomføres veiledning og kontroll" (AC-4).
export async function savePlanMethodAction(
  { tx, actor, scope, data }: Ctx<SavePlanMethodForm>,
  now = new Date(),
) {
  return savePlanMethodRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Endre linje" (AC-4, AC-6).
export async function changePlanLineAction(
  { tx, actor, scope, data }: Ctx<ChangePlanLineForm>,
  now = new Date(),
) {
  return changePlanLineRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Fjern linje" (AC-4, AC-6).
export async function removePlanLineAction(
  { tx, actor, scope, data }: Ctx<RemovePlanLineForm>,
  now = new Date(),
) {
  return removePlanLineRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Avslutt året" (AC-16).
export async function closePlanAction(
  { tx, actor, scope, data }: Ctx<ClosePlanForm>,
  now = new Date(),
) {
  return closePlanRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Åpne året igjen" (AC-16).
export async function reopenPlanAction(
  { tx, actor, scope, data }: Ctx<ReopenPlanForm>,
  now = new Date(),
) {
  return reopenPlanRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Fjern innhold" on a history line (AC-5), behind the step up.
export async function redactPlanEventAction(
  { tx, actor, scope, data }: Ctx<RedactPlanEventForm>,
  now = new Date(),
) {
  return redactPlanEventRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Legg til linje" (AC-3, AC-18).
export async function addPlanLineAction(
  { tx, actor, scope, data }: Ctx<AddPlanLineForm>,
  now = new Date(),
) {
  return addPlanLineRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Registrer gjennomført" (AC-7, AC-18).
export async function addPlanExecutionAction(
  { tx, actor, scope, data }: Ctx<AddPlanExecutionForm>,
  now = new Date(),
) {
  return addPlanExecutionRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Trekk tilbake" (AC-8).
export async function withdrawPlanExecutionAction(
  { tx, actor, scope, data }: Ctx<WithdrawPlanExecutionForm>,
  now = new Date(),
) {
  return withdrawPlanExecutionRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// "Bekreft at dette stemmer" (AC-10), the line's own teacher.
export async function confirmPlanExecutionAction(
  { tx, actor, scope, data }: Ctx<ConfirmPlanExecutionForm>,
  now = new Date(),
) {
  return confirmPlanExecutionRecord(tx, {
    form: data,
    schoolId: scope.schoolId,
    actor,
    now,
  })
}

// An execution on the teacher's own line, with "Bekreft at dette stemmer" when it is offered.
export type MyExecutionView = PlanExecutionView & {
  readonly confirmable: boolean
}

export type MyPlanLineView = Omit<
  PlanLineView,
  'executions' | 'coPresentOption' | 'removable' | 'removedAt'
> & {
  readonly executions: readonly MyExecutionView[]
}

// "Der du var med" (AC-11): an execution naming the member present, with the line's teacher and
// topic only.
export type PresentView = Omit<PlanExecutionView, 'confirmedAt'> & {
  readonly teacher: string
  readonly topic: string
}

export type MyPlanView = {
  readonly year: number
  // Every year with a plan, and the current one.
  readonly years: readonly number[]
  readonly today: string
  readonly now: Date
  // A closed school: nothing to confirm.
  readonly readOnly: boolean
  readonly plan:
    | {
        readonly lockOn: string
        readonly locked: boolean
        readonly closed: boolean
        readonly method: string | undefined
      }
    | undefined
  readonly lines: readonly MyPlanLineView[]
  readonly present: readonly PresentView[]
  // Names and class labels a history line may mention.
  readonly names: Readonly<Record<string, string>>
  readonly classLabels: Readonly<Record<string, string>>
}

// "Min plan" (AC-11), for a teacher or deputy lead, under `plan.read`.
export async function getMyPlanAction(
  { tx, actor, scope, data }: Ctx<{ readonly year?: number }>,
  now = new Date(),
) {
  const today = osloDay(now)
  const current = Number(today.slice(0, 4))
  const year = data.year ?? current
  const read = await readMyPlan(tx, { year, memberId: actor.memberId })
  const readOnly = scope.access === 'read_only'
  const people = new Map(read.people.map((p) => [p.id, p]))
  const name = (id: string | undefined) => {
    const p = id ? people.get(id) : undefined
    return p ? nameOf(p) : undefined
  }
  const label = (code: string | undefined) =>
    code ? (read.classLabels[code] ?? code) : undefined
  const plan = read.plan
  const me = read.me ?? { status: 'active', employmentStatus: undefined }
  const hospiteringer = await hospiteringNumbers(
    tx,
    [...read.executions, ...read.present].flatMap((e) =>
      e.hospiteringCaseId ? [e.hospiteringCaseId] : [],
    ),
  )
  const hospiteringOf = (caseId: string | undefined) => {
    const number = caseId ? hospiteringer.get(caseId) : undefined
    return number === undefined
      ? {}
      : { hospitering: caseReference('hospitering', number) }
  }
  const lines: MyPlanLineView[] = read.lines.map((line) => {
    const executions = read.executions.filter((e) => e.lineId === line.id)
    const status = lineStatus(line, executions, me, now, plan)
    return {
      id: line.id,
      version: line.version,
      memberId: line.memberId,
      kind: line.kind,
      classCode: line.classCode,
      classLabel: label(line.classCode),
      topic: line.topic,
      period: periodOf({ start: line.periodStart, end: line.periodEnd }),
      purpose: line.purpose,
      comment: line.comment,
      gapReason: line.gapReason,
      status,
      daysLate:
        status === 'overdue' ? daysLate(line.periodEnd, now) : undefined,
      addedLate: addedAfterPeriod(line),
      doneLateOn:
        status === 'done' ? doneAfterPeriodOn(line, executions) : undefined,
      executions: executions.map((e) => ({
        ...executionView(e, name, hospiteringOf(e.hospiteringCaseId)),
        confirmable: !readOnly && awaitsConfirm(e),
      })),
      history: historyViews(
        read.events.filter((e) => e.lineId === line.id),
        name,
        false,
      ),
    }
  })
  const view: MyPlanView = {
    year,
    years: [...new Set([...read.years, current])].sort((a, b) => b - a),
    today,
    now,
    readOnly,
    plan: plan && {
      lockOn: plan.lockOn,
      locked: isLocked(plan, now),
      closed: isClosed(plan),
      method: plan.method,
    },
    lines,
    present: read.present.map((e) => {
      const { confirmedAt: _, ...shown } = executionView(
        e,
        name,
        hospiteringOf(e.hospiteringCaseId),
      )
      return {
        ...shown,
        teacher: name(e.teacherId) ?? m.plan_someone(),
        topic: e.topic,
      }
    }),
    names: Object.fromEntries(read.people.map((p) => [p.id, nameOf(p)])),
    classLabels: read.classLabels,
  }
  return ok(view)
}

// The Innboks lines (AC-15): the faglig leder's overdue lines, or the member's executions to
// confirm, each with the year its link opens. With them I dag's Senere rows (spec 0034, AC-3 to
// AC-5): the months in which planned lines end within its window, the leader's over the whole plan
// and a member's over their own, and for the leader the plan's dates.
type PlanTodayRows = Awaited<ReturnType<typeof planTodayRows>>

export type PlanSummaryView = {
  readonly kind: 'overdue' | 'confirm'
  readonly count: number
  readonly year: number | undefined
  readonly upcoming: PlanTodayRows['upcoming']
  readonly calendar: PlanTodayRows['calendar']
}

export async function planSummaryAction(
  { tx, actor, scope }: Ctx<unknown>,
  now = new Date(),
) {
  const leader = actor.role === 'faglig_leder'
  // One after the other: both run in the same transaction.
  const summary = leader
    ? { kind: 'overdue' as const, ...(await overdueLineCount(tx, now)) }
    : {
        kind: 'confirm' as const,
        ...(await unconfirmedCount(tx, { memberId: actor.memberId, now })),
      }
  const rows = await planTodayRows(tx, {
    now,
    windowDays: laterWindowDays,
    memberId: leader ? undefined : actor.memberId,
    schoolId: leader ? scope.schoolId : undefined,
  })
  return ok<PlanSummaryView>({ ...summary, ...rows })
}
