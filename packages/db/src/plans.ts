import type { AccessActor } from '@gront-lys/core/access'
import type { EmploymentStatus } from '@gront-lys/core/people'
import {
  type AddPlanExecutionForm,
  type AddPlanLineForm,
  addExecution,
  addLine,
  type CountHospiteringForm,
  type CreatePlanForm,
  countHospitering,
  createPlan,
  hasLeft,
  type PlanChange,
  type PlanCtx,
  type PlanError,
  type PlanExecutionRow,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
  planRoles,
} from '@gront-lys/core/planning'
import { err, ok, type Result } from '@gront-lys/core/result'
import type { DeputyArea } from '@gront-lys/core/tenancy'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { loadCase } from './cases.ts'
import { mapConstraintError } from './errors.ts'
import { activeLeaderId } from './people.ts'
import {
  annualPlan,
  caseFile,
  deputyAreaAssignment,
  licenceClass,
  member,
  planEvent,
  planExecution,
  planLine,
  teacherProfile,
} from './schema/index.ts'
import { listOfferedClasses } from './school-info.ts'
import type { Tx } from './tenancy.ts'

// The annual plan on the app role (spec 0025). Every write runs inside withSchool, which commits
// whatever its callback returns, so each helper runs core's check before its first write. A
// write to a plan holds the plan's row lock, so writes to one plan run one at a time.

type PlanRecord = typeof annualPlan.$inferSelect
type LineRecord = typeof planLine.$inferSelect
type ExecutionRecord = typeof planExecution.$inferSelect

function planRow(r: PlanRecord): PlanRow {
  return {
    id: r.id,
    year: r.year,
    lockOn: r.lockOn,
    method: r.method ?? undefined,
    closedAt: r.closedAt ?? undefined,
    version: r.version,
  }
}

function lineRow(r: LineRecord): PlanLineRow {
  return {
    id: r.id,
    planId: r.planId,
    memberId: r.memberId,
    kind: r.kind,
    classCode: r.classCode ?? undefined,
    topic: r.topic,
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    purpose: r.purpose,
    source: r.source,
    comment: r.comment ?? undefined,
    removedAt: r.removedAt ?? undefined,
    gapReason: r.gapReason ?? undefined,
    version: r.version,
  }
}

function executionRow(r: ExecutionRecord): PlanExecutionRow {
  return {
    id: r.id,
    lineId: r.lineId,
    doneOn: r.doneOn,
    method: r.method,
    hospiteringCaseId: r.hospiteringCaseId ?? undefined,
    note: r.note,
    performedByMemberId: r.performedByMemberId,
    coPresentMemberId: r.coPresentMemberId ?? undefined,
    teacherConfirmedAt: r.teacherConfirmedAt ?? undefined,
    withdrawnAt: r.withdrawnAt ?? undefined,
    withdrawnReason: r.withdrawnReason ?? undefined,
    version: r.version,
  }
}

// Someone a plan page names: the teachers it plans for, and whoever performed or was present.
export type PlanPerson = PlanMember & {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}

export type PlanClass = {
  readonly code: string
  readonly label: string
  readonly deputyArea: DeputyArea | undefined
}

export type PlanRead = {
  readonly plan: PlanRow | undefined
  // Every year the school has a plan for, newest first.
  readonly years: readonly number[]
  // Every line of the plan, removed ones too, and every execution on them.
  readonly lines: readonly PlanLineRow[]
  readonly executions: readonly PlanExecutionRow[]
  // Every member in planRoles, whatever their status, by family name (AC-13), plus anyone a
  // line or an execution names.
  readonly people: readonly PlanPerson[]
  // The classes offered now, for "Legg til linje" (AC-3).
  readonly classes: readonly PlanClass[]
  // Who holds each deputy area now, for "Medansvarlig til stede" (AC-7).
  readonly holders: Readonly<Partial<Record<DeputyArea, string>>>
  // Every class's deputy area, also for a class no longer offered.
  readonly areas: Readonly<Record<string, DeputyArea | undefined>>
}

// Every year with a plan, newest first.
export async function planYears(tx: Tx): Promise<number[]> {
  const rows = await tx
    .select({ year: annualPlan.year })
    .from(annualPlan)
    .orderBy(sql`${annualPlan.year} desc`)
  return rows.map((r) => r.year)
}

// Whether a hospitering is counted on a plan line (spec 0026, AC-5; spec 0025, AC-9): an
// execution naming it that is not withdrawn. Through `app_hospitering_counted` (migration 0037),
// which reads past `plan_execution`'s RLS, so a deputy lead who may move the case's date gets the
// right answer too; false for a case the caller cannot see.
export async function hospiteringCounted(
  tx: Tx,
  caseId: string,
): Promise<boolean> {
  const result = await tx.execute<{ counted: boolean }>(
    sql`select app_hospitering_counted(${caseId}::uuid) as counted`,
  )
  return result.rows[0]?.counted === true
}

async function readPeople(
  tx: Tx,
  extraIds: readonly string[],
): Promise<PlanPerson[]> {
  const rows = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      givenName: member.givenName,
      familyName: member.familyName,
      employmentStatus: teacherProfile.employmentStatus,
    })
    .from(member)
    .leftJoin(
      teacherProfile,
      and(
        eq(teacherProfile.schoolId, member.schoolId),
        eq(teacherProfile.memberId, member.id),
      ),
    )
    .where(
      extraIds.length > 0
        ? sql`${inArray(member.role, [...planRoles])} or ${inArray(member.id, [...new Set(extraIds)])}`
        : inArray(member.role, [...planRoles]),
    )
    .orderBy(
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    status: r.status,
    employmentStatus: (r.employmentStatus ?? undefined) as
      | EmploymentStatus
      | undefined,
    givenName: r.givenName ?? undefined,
    familyName: r.familyName ?? undefined,
  }))
}

// The leader's whole plan for a year (AC-13), in a fixed number of reads.
export async function readPlan(
  tx: Tx,
  input: { readonly year: number },
): Promise<PlanRead> {
  const years = await planYears(tx)
  const [found] = await tx
    .select()
    .from(annualPlan)
    .where(eq(annualPlan.year, input.year))
  const plan = found ? planRow(found) : undefined
  const lines = plan
    ? (
        await tx
          .select()
          .from(planLine)
          .where(eq(planLine.planId, plan.id))
          .orderBy(asc(planLine.periodStart), asc(planLine.id))
      ).map(lineRow)
    : []
  const executions =
    lines.length > 0
      ? (
          await tx
            .select()
            .from(planExecution)
            .where(
              inArray(
                planExecution.lineId,
                lines.map((l) => l.id),
              ),
            )
            .orderBy(asc(planExecution.doneOn), asc(planExecution.id))
        ).map(executionRow)
      : []
  const people = await readPeople(tx, [
    ...lines.map((l) => l.memberId),
    ...executions.flatMap((e) =>
      e.coPresentMemberId
        ? [e.performedByMemberId, e.coPresentMemberId]
        : [e.performedByMemberId],
    ),
  ])
  const classRows = await tx
    .select({
      code: licenceClass.code,
      label: licenceClass.label,
      deputyArea: licenceClass.deputyArea,
    })
    .from(licenceClass)
    .orderBy(asc(licenceClass.sortOrder))
  const offered = new Set(
    (await listOfferedClasses(tx))
      .filter((c) => c.removedOn === undefined)
      .map((c) => c.code),
  )
  const holderRows = await tx
    .select({
      area: deputyAreaAssignment.area,
      memberId: deputyAreaAssignment.memberId,
    })
    .from(deputyAreaAssignment)
    .where(isNull(deputyAreaAssignment.endedOn))
  return {
    plan,
    years,
    lines,
    executions,
    people,
    classes: classRows
      .filter((c) => offered.has(c.code))
      .map((c) => ({ ...c, deputyArea: c.deputyArea ?? undefined })),
    holders: Object.fromEntries(holderRows.map((h) => [h.area, h.memberId])),
    areas: Object.fromEntries(
      classRows.map((c) => [c.code, c.deputyArea ?? undefined]),
    ),
  }
}

export type LockedPlan = {
  readonly plan: PlanRow
  readonly lines: readonly PlanLineRow[]
}

// The plan under its row lock, then its lines (AC-16 reads them under this lock). Undefined when
// the school has no such plan.
export async function loadPlanForUpdate(
  tx: Tx,
  planId: string,
): Promise<LockedPlan | undefined> {
  const [found] = await tx
    .select()
    .from(annualPlan)
    .where(eq(annualPlan.id, planId))
    .for('no key update')
  if (!found) return undefined
  const lines = await tx
    .select()
    .from(planLine)
    .where(eq(planLine.planId, planId))
    .orderBy(asc(planLine.periodStart), asc(planLine.id))
  return { plan: planRow(found), lines: lines.map(lineRow) }
}

// Writes a change from core: the rows, then one `plan_event` per event with `ctx.now` and the
// actor, then the notice (ids and a kind only). Rows are stamped with `ctx.now` too.
export async function applyPlanChange(
  tx: Tx,
  at: { readonly schoolId: string; readonly planId: string },
  change: PlanChange,
  ctx: PlanCtx,
): Promise<void> {
  const planId = at.planId
  const stamp = { createdAt: ctx.now, updatedAt: ctx.now }
  if (change.insertPlan) {
    await tx.insert(annualPlan).values({
      ...change.insertPlan,
      ...stamp,
      schoolId: at.schoolId,
      method: change.insertPlan.method ?? null,
    })
  }
  for (const line of change.insertLines ?? []) {
    await tx.insert(planLine).values({
      ...line,
      ...stamp,
      schoolId: at.schoolId,
      classCode: line.classCode ?? null,
      comment: line.comment ?? null,
    })
  }
  for (const e of change.insertExecutions ?? []) {
    await tx.insert(planExecution).values({
      ...e,
      ...stamp,
      schoolId: at.schoolId,
      hospiteringCaseId: e.hospiteringCaseId ?? null,
      coPresentMemberId: e.coPresentMemberId ?? null,
    })
  }
  if (change.events.length > 0) {
    await tx.insert(planEvent).values(
      change.events.map((e) => ({
        schoolId: at.schoolId,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        planId,
        lineId: e.lineId ?? null,
        executionId: e.executionId ?? null,
        kind: e.kind,
        body: e.body ? { ...e.body } : null,
        reason: e.reason ?? null,
        actorMemberId: ctx.actor,
      })),
    )
  }
  await tx.execute(
    sql`select pg_notify('school_events', json_build_object('schoolId', app_school_id(), 'kind', 'plan', 'id', ${planId}::uuid)::text)`,
  )
}

// Runs the write in a savepoint, so a lost race (the same form sent twice at once, or a second
// plan for the year) undoes it and the transaction carries on to answer.
async function applyOrConflict(
  tx: Tx,
  at: { readonly schoolId: string; readonly planId: string },
  change: PlanChange,
  ctx: PlanCtx,
): Promise<{ ok: true } | { ok: false; constraint: string }> {
  try {
    await tx.transaction((sp) => applyPlanChange(sp, at, change, ctx))
    return { ok: true }
  } catch (error) {
    const constraint = mapConstraintError(error)
    if (constraint.kind !== 'conflict') throw error
    return { ok: false, constraint: constraint.constraint }
  }
}

const memberOf = (actor: AccessActor): string => {
  if (actor.kind !== 'member') throw new Error('a plan write needs a member')
  return actor.memberId
}

export type Written = { readonly id: string; readonly replayed: boolean }

async function replayedPlan(
  tx: Tx,
  input: { id: string; year: number },
): Promise<Result<Written & { year: number }, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ year: annualPlan.year })
    .from(annualPlan)
    .where(eq(annualPlan.id, input.id))
  if (!found) return undefined
  return found.year === input.year
    ? ok({ id: input.id, year: found.year, replayed: true })
    : err('id_conflict')
}

// "Lag årsplan for <år>" (AC-1). A repeat of the same form answers with the first plan.
export async function createPlanRecord(
  tx: Tx,
  input: {
    readonly form: Omit<CreatePlanForm, 'slug'>
    readonly schoolId: string
    readonly actor: AccessActor
    readonly now: Date
  },
): Promise<Result<Written & { year: number }, PlanError | 'id_conflict'>> {
  const earlier = await replayedPlan(tx, input.form)
  if (earlier) return earlier
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const [existing] = await tx
    .select({ id: annualPlan.id })
    .from(annualPlan)
    .where(eq(annualPlan.year, input.form.year))
  const change = createPlan(input.form, { exists: !!existing }, ctx)
  if (!change.ok) return change
  const applied = await applyOrConflict(
    tx,
    { schoolId: input.schoolId, planId: input.form.id },
    change.value,
    ctx,
  )
  if (!applied.ok) {
    if (applied.constraint === 'annual_plan_year_unique') {
      return (await replayedPlan(tx, input.form)) ?? err('plan_exists')
    }
    return (await replayedPlan(tx, input.form)) ?? err('id_conflict')
  }
  return ok({ id: input.form.id, year: input.form.year, replayed: false })
}

async function planMember(
  tx: Tx,
  memberId: string,
): Promise<Omit<PlanMember, 'id'> | undefined> {
  const [row] = await tx
    .select({
      role: member.role,
      status: member.status,
      employmentStatus: teacherProfile.employmentStatus,
    })
    .from(member)
    .leftJoin(
      teacherProfile,
      and(
        eq(teacherProfile.schoolId, member.schoolId),
        eq(teacherProfile.memberId, member.id),
      ),
    )
    .where(eq(member.id, memberId))
  return row
    ? {
        role: row.role,
        status: row.status,
        employmentStatus: (row.employmentStatus ?? undefined) as
          | EmploymentStatus
          | undefined,
      }
    : undefined
}

async function replayedLine(
  tx: Tx,
  input: { id: string; planId: string; memberId: string },
): Promise<Result<Written, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ planId: planLine.planId, memberId: planLine.memberId })
    .from(planLine)
    .where(eq(planLine.id, input.id))
  if (!found) return undefined
  return found.planId === input.planId && found.memberId === input.memberId
    ? ok({ id: input.id, replayed: true })
    : err('id_conflict')
}

// "Legg til linje" (AC-3, AC-4, AC-18).
export async function addPlanLineRecord(
  tx: Tx,
  input: {
    readonly form: Omit<AddPlanLineForm, 'slug'>
    readonly schoolId: string
    readonly actor: AccessActor
    readonly now: Date
  },
): Promise<Result<Written, PlanError | 'id_conflict' | 'not_found'>> {
  const earlier = await replayedLine(tx, input.form)
  if (earlier) return earlier
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const locked = await loadPlanForUpdate(tx, input.form.planId)
  if (!locked) return err('not_found')
  const classCode = input.form.classCode
  const classOffered =
    classCode === undefined ||
    (await listOfferedClasses(tx)).some(
      (c) => c.code === classCode && c.removedOn === undefined,
    )
  const change = addLine(
    locked.plan,
    input.form,
    { member: await planMember(tx, input.form.memberId), classOffered },
    ctx,
  )
  if (!change.ok) return change
  const applied = await applyOrConflict(
    tx,
    { schoolId: input.schoolId, planId: locked.plan.id },
    change.value,
    ctx,
  )
  if (!applied.ok) {
    return (await replayedLine(tx, input.form)) ?? err('id_conflict')
  }
  return ok({ id: input.form.id, replayed: false })
}

async function replayedExecution(
  tx: Tx,
  input: { id: string; lineId: string },
): Promise<Result<Written, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ lineId: planExecution.lineId })
    .from(planExecution)
    .where(eq(planExecution.id, input.id))
  if (!found) return undefined
  return found.lineId === input.lineId
    ? ok({ id: input.id, replayed: true })
    : err('id_conflict')
}

// Who may be named present on a line (AC-7): the current holder of its class's deputy area.
async function coPresentFor(
  tx: Tx,
  classCode: string | undefined,
): Promise<string | undefined> {
  if (classCode === undefined) return undefined
  const [row] = await tx
    .select({ memberId: deputyAreaAssignment.memberId })
    .from(licenceClass)
    .innerJoin(
      deputyAreaAssignment,
      and(
        eq(deputyAreaAssignment.area, licenceClass.deputyArea),
        isNull(deputyAreaAssignment.endedOn),
      ),
    )
    .where(eq(licenceClass.code, classCode))
  return row?.memberId
}

// "Registrer gjennomført" (AC-7, AC-18).
export async function addPlanExecutionRecord(
  tx: Tx,
  input: {
    readonly form: Omit<AddPlanExecutionForm, 'slug'>
    readonly schoolId: string
    readonly actor: AccessActor
    readonly now: Date
  },
): Promise<Result<Written, PlanError | 'id_conflict' | 'not_found'>> {
  const earlier = await replayedExecution(tx, input.form)
  if (earlier) return earlier
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const [found] = await tx
    .select({ planId: planLine.planId })
    .from(planLine)
    .where(eq(planLine.id, input.form.lineId))
  if (!found) return err('not_found')
  const locked = await loadPlanForUpdate(tx, found.planId)
  const line = locked?.lines.find((l) => l.id === input.form.lineId)
  if (!locked || !line) return err('not_found')
  const teacher = await planMember(tx, line.memberId)
  if (!teacher) return err('not_found')
  const change = addExecution(
    locked.plan,
    line,
    input.form,
    { teacher, coPresent: await coPresentFor(tx, line.classCode) },
    ctx,
  )
  if (!change.ok) return change
  const applied = await applyOrConflict(
    tx,
    { schoolId: input.schoolId, planId: locked.plan.id },
    change.value,
    ctx,
  )
  if (!applied.ok) {
    return (await replayedExecution(tx, input.form)) ?? err('id_conflict')
  }
  return ok({ id: input.form.id, replayed: false })
}

// "Tell for årsplanen" (spec 0025 AC-9, spec 0026 AC-7, AC-18): the hospitering read under the
// faglig leder's own visibility and its people, the active faglig leder, whether a line already
// counts it, then core's `countHospitering` under the plan's row lock. The same form sent twice
// answers as a replay; a count racing another count of the same case loses to the unique index
// and answers `hospitering_counted`.
export async function countHospiteringRecord(
  tx: Tx,
  input: {
    readonly form: CountHospiteringForm
    readonly schoolId: string
    readonly actor: AccessActor
    readonly now: Date
  },
): Promise<Result<Written, PlanError | 'id_conflict' | 'not_found'>> {
  const earlier = await replayedExecution(tx, input.form)
  if (earlier) return earlier
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const [found] = await tx
    .select({ planId: planLine.planId })
    .from(planLine)
    .where(eq(planLine.id, input.form.lineId))
  if (!found) return err('not_found')
  const locked = await loadPlanForUpdate(tx, found.planId)
  const line = locked?.lines.find((l) => l.id === input.form.lineId)
  if (!locked || !line) return err('not_found')
  const [teacher, state, leaderId, counted] = await Promise.all([
    planMember(tx, line.memberId),
    loadCase(tx, { caseId: input.form.caseId }),
    activeLeaderId(tx),
    hospiteringCounted(tx, input.form.caseId),
  ])
  if (!teacher || !state.ok) return err('not_found')
  const c = state.value.case
  const holding = (role: string) =>
    state.value.people.filter((p) => p.role === role).map((p) => p.memberId)
  const change = countHospitering(
    locked.plan,
    line,
    input.form,
    {
      hospitering: {
        id: c.id,
        type: c.type,
        category: c.category,
        stage: c.stage,
        dueOn: c.dueOn,
        observerIds: holding('observer'),
        observedId: holding('observed')[0],
      },
      activeLeaderId: leaderId,
      counted,
      teacher,
      coPresent: await coPresentFor(tx, line.classCode),
    },
    ctx,
  )
  if (!change.ok) return change
  const applied = await applyOrConflict(
    tx,
    { schoolId: input.schoolId, planId: locked.plan.id },
    change.value,
    ctx,
  )
  if (!applied.ok) {
    if (applied.constraint === 'plan_execution_hospitering_unique') {
      return err('hospitering_counted')
    }
    return (await replayedExecution(tx, input.form)) ?? err('id_conflict')
  }
  return ok({ id: input.form.id, replayed: false })
}

// What a hospitering's page shows of the plan (spec 0026, AC-7): the line it is counted on, for
// whoever reads that execution (the faglig leder, the line's teacher), and, when asked for the
// count, the plan for the year and the observed teacher's lines that may take it: not removed,
// and none once the teacher has left.
export async function hospiteringPlanLines(
  tx: Tx,
  input: {
    readonly caseId: string
    readonly year: number
    readonly memberId: string | undefined
    readonly withLines: boolean
  },
): Promise<{
  readonly counted?: { readonly topic: string }
  readonly plan?: { readonly id: string; readonly closed: boolean }
  readonly lines: readonly Pick<
    PlanLineRow,
    'id' | 'topic' | 'kind' | 'periodStart' | 'periodEnd'
  >[]
}> {
  const [counted] = await tx
    .select({ topic: planLine.topic })
    .from(planExecution)
    .innerJoin(planLine, eq(planLine.id, planExecution.lineId))
    .where(
      and(
        eq(planExecution.hospiteringCaseId, input.caseId),
        isNull(planExecution.withdrawnAt),
      ),
    )
    .limit(1)
  if (counted || !input.withLines || input.memberId === undefined) {
    return { ...(counted ? { counted } : {}), lines: [] }
  }
  const [plan] = await tx
    .select({ id: annualPlan.id, closedAt: annualPlan.closedAt })
    .from(annualPlan)
    .where(eq(annualPlan.year, input.year))
  if (!plan) return { lines: [] }
  const teacher = await planMember(tx, input.memberId)
  const lines =
    teacher && !hasLeft(teacher)
      ? await tx
          .select({
            id: planLine.id,
            topic: planLine.topic,
            kind: planLine.kind,
            periodStart: planLine.periodStart,
            periodEnd: planLine.periodEnd,
          })
          .from(planLine)
          .where(
            and(
              eq(planLine.planId, plan.id),
              eq(planLine.memberId, input.memberId),
              isNull(planLine.removedAt),
            ),
          )
          .orderBy(asc(planLine.periodStart), asc(planLine.id))
      : []
  return {
    plan: { id: plan.id, closed: plan.closedAt !== null },
    lines,
  }
}

// The cases executions were counted from (spec 0025, AC-9), by id, for the plan to name: only
// the ones the reader may see (RLS), as type and number for the reference.
export async function hospiteringNumbers(
  tx: Tx,
  caseIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (caseIds.length === 0) return new Map()
  const rows = await tx
    .select({ id: caseFile.id, number: caseFile.number })
    .from(caseFile)
    .where(inArray(caseFile.id, [...caseIds]))
  return new Map(rows.map((r) => [r.id, r.number]))
}
