import { caseReference } from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  type AddPlanExecutionForm,
  type AddPlanLineForm,
  type CreatePlanForm,
  creatableYears,
  daysLate,
  defaultLockOn,
  type ExecutionMethod,
  isClosed,
  isLocked,
  isPlannedMember,
  type LineStatus,
  lineStatus,
  type PlanLineKind,
  type PlanPeriod,
  type PlanPurpose,
  periodOf,
  planCounts,
} from '@gront-lys/core/planning'
import { ok } from '@gront-lys/core/result'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  createPlanRecord,
  hospiteringNumbers,
  type PlanPerson,
  readPlan,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The annual plan's server function bodies (spec 0025), run by `schoolHandler` on the app role.
// Kept apart from server.ts so integration tests drive them through `runSchoolAction`. Core
// decides every status and refusal; this adds the names and labels the page shows. `now` is read
// once here, never in the browser or the database.

type Ctx<D> = SchoolHandlerContext<D>

export type PlanOption = { readonly memberId: string; readonly name: string }

export type PlanExecutionView = {
  readonly id: string
  // "HOS-<n>", the hospitering it was counted from (AC-9), only when the reader sees that case.
  readonly hospitering?: string
  readonly doneOn: string
  readonly method: ExecutionMethod
  readonly note: string
  readonly performedBy: string
  readonly coPresent: string | undefined
  readonly withdrawn: boolean
}

export type PlanLineView = {
  readonly id: string
  readonly memberId: string
  readonly kind: PlanLineKind
  readonly classCode: string | undefined
  readonly classLabel: string | undefined
  readonly topic: string
  readonly period: PlanPeriod
  readonly purpose: PlanPurpose
  readonly comment: string | undefined
  readonly status: LineStatus
  // "<n> dager forsinket" (AC-12), only while overdue.
  readonly daysLate: number | undefined
  // Whom "Medansvarlig til stede" offers (AC-7): the current holder of the class's area.
  readonly coPresentOption: PlanOption | undefined
  readonly executions: readonly PlanExecutionView[]
}

export type PlanTeacherView = PlanOption & {
  readonly lines: readonly PlanLineView[]
}

export type PlanPageView = {
  readonly year: number
  // The year switcher (AC-13): every year with a plan, plus the years a plan may be made for.
  readonly years: readonly number[]
  readonly today: string
  // A closed school: the leader reads the plan and writes nothing.
  readonly readOnly: boolean
  readonly plan:
    | {
        readonly id: string
        readonly lockOn: string
        readonly locked: boolean
        readonly closed: boolean
        readonly method: string | undefined
      }
    | undefined
  // "Lag årsplan for <år>" (AC-1), with the lock date the dialog starts from.
  readonly create: { readonly lockOn: string } | undefined
  readonly counts: {
    readonly lines: number
    readonly done: number
    readonly overdue: number
  }
  // The lines grouped by teacher, in family name order; removed lines are left out here.
  readonly teachers: readonly PlanTeacherView[]
  // "Uten linje": teachers the plan names nowhere.
  readonly withoutLine: readonly PlanOption[]
  // Whom "Legg til linje" offers, and the classes offered now.
  readonly members: readonly PlanOption[]
  readonly classes: readonly { readonly code: string; readonly label: string }[]
}

const nameOf = (m: Pick<PlanPerson, 'givenName' | 'familyName'>) =>
  [m.givenName, m.familyName].filter(Boolean).join(' ')

// "Årsplan" (AC-13), the faglig leder's view, under `plan.view`.
export async function getPlanAction(
  { tx, scope, data }: Ctx<{ readonly year?: number }>,
  now = new Date(),
) {
  const today = osloDay(now)
  const year = data.year ?? Number(today.slice(0, 4))
  const read = await readPlan(tx, { year })
  const readOnly = scope.access === 'read_only'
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
        status,
        daysLate:
          status === 'overdue' ? daysLate(line.periodEnd, now) : undefined,
        coPresentOption: coPresentOf(line.classCode),
        executions: executions.map((e) => ({
          id: e.id,
          doneOn: e.doneOn,
          method: e.method,
          note: e.note,
          performedBy: name(e.performedByMemberId) ?? '',
          coPresent: name(e.coPresentMemberId),
          withdrawn: e.withdrawnAt !== undefined,
          ...hospiteringOf(e.hospiteringCaseId),
        })),
      },
    ]
  })
  const kept = lines.filter((l) => l.status !== 'removed')
  const planned = read.people.filter(isPlannedMember)
  const teachers = read.people.flatMap((p) => {
    const own = kept.filter((l) => l.memberId === p.id)
    return own.length > 0
      ? [{ memberId: p.id, name: nameOf(p), lines: own }]
      : []
  })
  const creatable = creatableYears(now)
  const view: PlanPageView = {
    year,
    years: [...new Set([...read.years, ...creatable])].sort((a, b) => b - a),
    today,
    readOnly,
    plan: plan && {
      id: plan.id,
      lockOn: plan.lockOn,
      locked: isLocked(plan, now),
      closed: isClosed(plan),
      method: plan.method,
    },
    create:
      !plan && !readOnly && creatable.includes(year)
        ? { lockOn: defaultLockOn(year, now) }
        : undefined,
    counts: planCounts(lines.map((l) => l.status)),
    teachers,
    withoutLine: plan
      ? planned
          .filter((p) => !kept.some((l) => l.memberId === p.id))
          .map((p) => ({ memberId: p.id, name: nameOf(p) }))
      : [],
    members: planned.map((p) => ({ memberId: p.id, name: nameOf(p) })),
    classes: read.classes.map((c) => ({ code: c.code, label: c.label })),
  }
  return ok(view)
}

// "Lag årsplan for <år>" (AC-1).
export async function createPlanAction(
  { tx, actor, scope, data }: Ctx<CreatePlanForm>,
  now = new Date(),
) {
  return createPlanRecord(tx, {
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
