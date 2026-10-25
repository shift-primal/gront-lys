import { randomUUID } from 'node:crypto'
import type { AccessActor } from '@gront-lys/core/access'
import { osloDay } from '@gront-lys/core/oslo'
import type { EmploymentStatus } from '@gront-lys/core/people'
import {
  type AddPlanExecutionForm,
  type AddPlanLineForm,
  addExecution,
  addLine,
  type ChangePlanLineForm,
  type ClosePlanForm,
  type ConfirmPlanExecutionForm,
  type CountHospiteringForm,
  type CreatePlanForm,
  changeLine,
  closePlan,
  confirmExecution,
  countHospitering,
  createPlan,
  type ExecutionUpdate,
  type GapReasonRefusal,
  hasLeft,
  isPlannedMember,
  type LineUpdate,
  type MovePlanLockForm,
  moveLock,
  overdueSummary,
  type PlanCalendar,
  type PlanChange,
  type PlanCtx,
  type PlanError,
  type PlanEventKind,
  type PlanEventRow,
  type PlanExecutionRow,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
  type PlanStaff,
  type PlanUpdate,
  periodDates,
  periodFromFields,
  planCalendar,
  planRoles,
  type RedactPlanEventForm,
  type RemovePlanLineForm,
  type ReopenPlanForm,
  redactPlanEvent,
  removeLine,
  reopenPlan,
  type SavePlanMethodForm,
  type SuggestedLine,
  type SuggestionMember,
  type SuggestionTopics,
  savePlanMethod,
  suggestLines,
  summaryYears,
  toConfirmSummary,
  type UpcomingMonth,
  upcomingMonths,
  type WithdrawPlanExecutionForm,
  withdrawExecution,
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
  school,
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
    addedOn: r.addedOn,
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

type EventRecord = typeof planEvent.$inferSelect

// A history line as the page and redaction read it (AC-5).
export type PlanHistoryRow = PlanEventRow & {
  readonly planId: string
  readonly lineId: string | undefined
  readonly executionId: string | undefined
  readonly actorMemberId: string
  readonly createdAt: Date
  readonly redactedByMemberId: string | undefined
  readonly redactionReason: string | undefined
}

function eventRow(r: EventRecord): PlanHistoryRow {
  return {
    id: r.id,
    planId: r.planId,
    lineId: r.lineId ?? undefined,
    executionId: r.executionId ?? undefined,
    kind: r.kind,
    body: r.body ?? undefined,
    reason: r.reason ?? undefined,
    actorMemberId: r.actorMemberId,
    createdAt: r.createdAt,
    redactedAt: r.redactedAt ?? undefined,
    redactedByMemberId: r.redactedByMemberId ?? undefined,
    redactionReason: r.redactionReason ?? undefined,
  }
}

// Someone a plan page names: the teachers it plans for, and whoever performed or was present.
export type PlanPerson = PlanMember & {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}

// A person of the leader's plan read, with the dates "Uten linje" needs (issue 236).
export type PlanStaffPerson = PlanPerson & PlanStaff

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
  // The plan's whole history, in the order it was written (AC-5).
  readonly events: readonly PlanHistoryRow[]
  // Every member in planRoles, whatever their status, by family name (AC-13), plus anyone a
  // line, an execution or a history line names.
  readonly people: readonly PlanStaffPerson[]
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
): Promise<PlanStaffPerson[]> {
  const rows = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      givenName: member.givenName,
      familyName: member.familyName,
      employmentStatus: teacherProfile.employmentStatus,
      employedFrom: teacherProfile.employedFrom,
      employedTo: teacherProfile.employedTo,
      deactivatedAt: member.deactivatedAt,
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
    employedFrom: r.employedFrom ?? undefined,
    employedTo: r.employedTo ?? undefined,
    deactivatedOn: r.deactivatedAt ? osloDay(r.deactivatedAt) : undefined,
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
  const events = plan
    ? (
        await tx
          .select()
          .from(planEvent)
          .where(eq(planEvent.planId, plan.id))
          // The id is made at insert, under the plan's row lock, so it is the order the writes
          // happened in, also when two writes read the clock in the other order (issue 167).
          .orderBy(asc(planEvent.id))
      ).map(eventRow)
    : []
  const people = await readPeople(tx, [
    ...events.flatMap((e) =>
      e.redactedByMemberId
        ? [e.actorMemberId, e.redactedByMemberId]
        : [e.actorMemberId],
    ),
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
    events,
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

// The stored columns a plan edit sets.
function planColumns(set: PlanUpdate) {
  return {
    ...(set.lockOn !== undefined ? { lockOn: set.lockOn } : {}),
    ...('method' in set ? { method: set.method ?? null } : {}),
    ...('closedAt' in set ? { closedAt: set.closedAt ?? null } : {}),
    ...('closedByMemberId' in set
      ? { closedByMemberId: set.closedByMemberId ?? null }
      : {}),
  }
}

// The stored columns a line edit sets; a key present with `undefined` clears a nullable column.
function lineColumns(set: LineUpdate) {
  return {
    ...(set.kind !== undefined ? { kind: set.kind } : {}),
    ...(set.topic !== undefined ? { topic: set.topic } : {}),
    ...(set.periodStart !== undefined ? { periodStart: set.periodStart } : {}),
    ...(set.periodEnd !== undefined ? { periodEnd: set.periodEnd } : {}),
    ...(set.purpose !== undefined ? { purpose: set.purpose } : {}),
    ...('classCode' in set ? { classCode: set.classCode ?? null } : {}),
    ...('comment' in set ? { comment: set.comment ?? null } : {}),
    ...('removedAt' in set ? { removedAt: set.removedAt ?? null } : {}),
    ...('gapReason' in set ? { gapReason: set.gapReason ?? null } : {}),
  }
}

// The stored columns withdrawing or confirming an execution sets (AC-8, AC-10).
function executionColumns(set: ExecutionUpdate) {
  return {
    ...(set.teacherConfirmedAt !== undefined
      ? { teacherConfirmedAt: set.teacherConfirmedAt }
      : {}),
    ...(set.withdrawnAt !== undefined ? { withdrawnAt: set.withdrawnAt } : {}),
    ...(set.withdrawnReason !== undefined
      ? { withdrawnReason: set.withdrawnReason }
      : {}),
  }
}

// Writes a change from core: the rows, then one `plan_event` per event with `ctx.now` and the
// actor, then the notice (ids and a kind only). Rows are stamped with `ctx.now` too. An edit
// writes only while the row's version is still the one core checked; under the plan's row lock
// (an execution's: its own row lock) it always is, so a miss is a bug and throws. An empty change
// writes nothing.
export async function applyPlanChange(
  tx: Tx,
  at: { readonly schoolId: string; readonly planId: string },
  change: PlanChange,
  ctx: PlanCtx,
): Promise<void> {
  if (change.events.length === 0) return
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
  if (change.updatePlan) {
    const set: PlanUpdate = change.updatePlan.set
    const updated = await tx
      .update(annualPlan)
      .set(planColumns(set))
      .where(
        and(
          eq(annualPlan.id, planId),
          eq(annualPlan.version, change.updatePlan.version),
        ),
      )
      .returning({ id: annualPlan.id })
    if (updated.length !== 1) throw new Error('plan changed under its lock')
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
  for (const edit of change.updateLines ?? []) {
    const set: LineUpdate = edit.set
    const updated = await tx
      .update(planLine)
      .set(lineColumns(set))
      .where(
        and(
          eq(planLine.id, edit.id),
          eq(planLine.planId, planId),
          eq(planLine.version, edit.version),
        ),
      )
      .returning({ id: planLine.id })
    if (updated.length !== 1) throw new Error('line changed under its lock')
  }
  for (const edit of change.updateExecutions ?? []) {
    const updated = await tx
      .update(planExecution)
      .set(executionColumns(edit.set))
      .where(
        and(
          eq(planExecution.id, edit.id),
          eq(planExecution.version, edit.version),
        ),
      )
      .returning({ id: planExecution.id })
    if (updated.length !== 1) {
      throw new Error('execution changed under its lock')
    }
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
  await notifyPlan(tx, planId)
}

async function notifyPlan(tx: Tx, planId: string): Promise<void> {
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

// The first event of a kind a write left, to compare a repeat of its form with (AC-18): the
// history keeps what the form said, also after the row was changed. Undefined once redacted.
async function firstBody(
  tx: Tx,
  where: { readonly kind: PlanEventKind } & (
    | { readonly planId: string }
    | { readonly lineId: string }
    | { readonly executionId: string }
  ),
): Promise<Readonly<Record<string, unknown>> | undefined> {
  const [found] = await tx
    .select({ body: planEvent.body })
    .from(planEvent)
    .where(
      and(
        eq(planEvent.kind, where.kind),
        'planId' in where
          ? eq(planEvent.planId, where.planId)
          : 'lineId' in where
            ? eq(planEvent.lineId, where.lineId)
            : eq(planEvent.executionId, where.executionId),
      ),
    )
    .orderBy(asc(planEvent.id))
    .limit(1)
  return found?.body ?? undefined
}

// Every value the form sent matches what the history kept; nothing to compare after a redaction.
function sameAs(
  body: Readonly<Record<string, unknown>> | undefined,
  sent: Readonly<Record<string, unknown>>,
): boolean {
  if (body === undefined) return true
  return Object.entries(sent).every(
    ([key, value]) => (body[key] ?? null) === (value ?? null),
  )
}

async function replayedPlan(
  tx: Tx,
  input: Pick<CreatePlanForm, 'id' | 'year' | 'lockOn' | 'method'>,
): Promise<Result<Written & { year: number }, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ year: annualPlan.year })
    .from(annualPlan)
    .where(eq(annualPlan.id, input.id))
  if (!found) return undefined
  const events = await tx
    .select({
      kind: planEvent.kind,
      body: planEvent.body,
      createdAt: planEvent.createdAt,
    })
    .from(planEvent)
    .where(
      and(
        eq(planEvent.planId, input.id),
        inArray(planEvent.kind, ['plan_created', 'method_saved']),
      ),
    )
    .orderBy(asc(planEvent.id))
  const created = events.find((e) => e.kind === 'plan_created')
  // Only the method the create form wrote counts, stamped with the same time as the plan; a
  // later save of the method is not part of the form.
  const method = events.find(
    (e) =>
      e.kind === 'method_saved' &&
      e.createdAt.getTime() === created?.createdAt.getTime(),
  )
  const methodTo = (method?.body?.method as { to?: unknown } | undefined)?.to
  const same =
    found.year === input.year &&
    sameAs(created?.body ?? undefined, { lockOn: input.lockOn }) &&
    (method === undefined
      ? input.method === undefined
      : method.body === null || methodTo === (input.method ?? null))
  return same
    ? ok({ id: input.id, year: found.year, replayed: true })
    : err('id_conflict')
}

// The suggestions "Lag årsplan" offers for a year (AC-2): last year's plan's lines, every member
// in planRoles with their start date, and the classes offered now.
export async function readSuggestions(
  tx: Tx,
  input: {
    readonly year: number
    readonly now: Date
    readonly topics: SuggestionTopics
  },
): Promise<readonly SuggestedLine[]> {
  const [lastYear] = await tx
    .select({ id: annualPlan.id })
    .from(annualPlan)
    .where(eq(annualPlan.year, input.year - 1))
  const lines = lastYear
    ? (
        await tx
          .select()
          .from(planLine)
          .where(eq(planLine.planId, lastYear.id))
          .orderBy(asc(planLine.periodStart), asc(planLine.id))
      ).map(lineRow)
    : []
  const members = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      employmentStatus: teacherProfile.employmentStatus,
      employedFrom: teacherProfile.employedFrom,
    })
    .from(member)
    .leftJoin(
      teacherProfile,
      and(
        eq(teacherProfile.schoolId, member.schoolId),
        eq(teacherProfile.memberId, member.id),
      ),
    )
    .where(inArray(member.role, [...planRoles]))
    .orderBy(asc(member.familyName), asc(member.givenName), asc(member.id))
  const offered = new Set(
    (await listOfferedClasses(tx))
      .filter((c) => c.removedOn === undefined)
      .map((c) => c.code),
  )
  return suggestLines({
    year: input.year,
    now: input.now,
    lastYear: lines,
    members: members.map(
      (m): SuggestionMember => ({
        id: m.id,
        role: m.role,
        status: m.status,
        employmentStatus: (m.employmentStatus ?? undefined) as
          | EmploymentStatus
          | undefined,
        employedFrom: m.employedFrom ?? undefined,
      }),
    ),
    offered,
    topics: input.topics,
  })
}

// "Lag årsplan for <år>" (AC-1, AC-2). The suggestions are worked out again here and only the
// ones whose keys the form kept are written; a suggestion gone since the dialog opened (a teacher
// who left) is not. A repeat of the same form answers with the first plan.
export async function createPlanRecord(
  tx: Tx,
  input: {
    readonly form: Omit<CreatePlanForm, 'slug' | 'keep'> & {
      readonly keep?: readonly string[]
    }
    readonly schoolId: string
    readonly actor: AccessActor
    readonly now: Date
    // The topic words of a suggested line, from the UI's messages; none keeps no suggestion.
    readonly topics?: SuggestionTopics
  },
): Promise<Result<Written & { year: number }, PlanError | 'id_conflict'>> {
  const earlier = await replayedPlan(tx, input.form)
  if (earlier) return earlier
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const [existing] = await tx
    .select({ id: annualPlan.id })
    .from(annualPlan)
    .where(eq(annualPlan.year, input.form.year))
  const keep = new Set(input.form.keep ?? [])
  const topics = input.topics
  const lines =
    topics && keep.size > 0 && !existing
      ? (
          await readSuggestions(tx, {
            year: input.form.year,
            now: input.now,
            topics,
          })
        ).filter((l) => keep.has(l.key))
      : []
  const change = createPlan(
    input.form,
    {
      exists: !!existing,
      lines: lines.map((l) => ({ ...l, id: randomUUID() })),
    },
    ctx,
  )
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
  input: Omit<AddPlanLineForm, 'slug'>,
): Promise<Result<Written, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({
      planId: planLine.planId,
      memberId: planLine.memberId,
      year: annualPlan.year,
    })
    .from(planLine)
    .innerJoin(annualPlan, eq(annualPlan.id, planLine.planId))
    .where(eq(planLine.id, input.id))
  if (!found) return undefined
  const period = periodFromFields(input)
  const dates = period && periodDates(found.year, period)
  const added = await firstBody(tx, { kind: 'line_added', lineId: input.id })
  const same =
    found.planId === input.planId &&
    found.memberId === input.memberId &&
    sameAs(added, {
      kind: input.kind,
      classCode: input.classCode,
      topic: input.topic,
      periodStart: dates?.start,
      periodEnd: dates?.end,
      purpose: input.purpose,
      comment: input.comment,
    })
  return same ? ok({ id: input.id, replayed: true }) : err('id_conflict')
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
  const change = addLine(
    locked.plan,
    input.form,
    {
      member: await planMember(tx, input.form.memberId),
      classOffered: await classOffered(tx, input.form.classCode),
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
    return (await replayedLine(tx, input.form)) ?? err('id_conflict')
  }
  return ok({ id: input.form.id, replayed: false })
}

async function classOffered(
  tx: Tx,
  classCode: string | undefined,
): Promise<boolean> {
  return (
    classCode === undefined ||
    (await listOfferedClasses(tx)).some(
      (c) => c.code === classCode && c.removedOn === undefined,
    )
  )
}

// A line under its plan's row lock, with the plan; undefined when the school has no such line.
async function lockedLine(
  tx: Tx,
  lineId: string,
): Promise<{ plan: PlanRow; line: PlanLineRow } | undefined> {
  const [found] = await tx
    .select({ planId: planLine.planId })
    .from(planLine)
    .where(eq(planLine.id, lineId))
  if (!found) return undefined
  const locked = await loadPlanForUpdate(tx, found.planId)
  const line = locked?.lines.find((l) => l.id === lineId)
  return locked && line ? { plan: locked.plan, line } : undefined
}

// The plan under its row lock, with the version the form was read at checked by core.
async function lockedPlan(
  tx: Tx,
  planId: string,
): Promise<PlanRow | undefined> {
  return (await loadPlanForUpdate(tx, planId))?.plan
}

type EditInput<F> = {
  readonly form: F
  readonly schoolId: string
  readonly actor: AccessActor
  readonly now: Date
}

// "Endre låsedato" (AC-4, AC-18).
export async function movePlanLockRecord(
  tx: Tx,
  input: EditInput<Omit<MovePlanLockForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const plan = await lockedPlan(tx, input.form.planId)
  if (!plan) return err('not_found')
  const change = moveLock(plan, input.form, ctx)
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: plan.id },
    change.value,
    ctx,
  )
  return ok({ id: plan.id })
}

// "Slik gjennomføres veiledning og kontroll" (AC-4, AC-18).
export async function savePlanMethodRecord(
  tx: Tx,
  input: EditInput<Omit<SavePlanMethodForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const plan = await lockedPlan(tx, input.form.planId)
  if (!plan) return err('not_found')
  const change = savePlanMethod(plan, input.form, ctx)
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: plan.id },
    change.value,
    ctx,
  )
  return ok({ id: plan.id })
}

// "Endre linje" (AC-4, AC-6, AC-18).
export async function changePlanLineRecord(
  tx: Tx,
  input: EditInput<Omit<ChangePlanLineForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const found = await lockedLine(tx, input.form.lineId)
  if (!found) return err('not_found')
  const change = changeLine(
    found.plan,
    found.line,
    input.form,
    { classOffered: await classOffered(tx, input.form.classCode) },
    ctx,
  )
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: found.plan.id },
    change.value,
    ctx,
  )
  return ok({ id: found.line.id })
}

// "Fjern linje" (AC-4, AC-6, AC-18).
export async function removePlanLineRecord(
  tx: Tx,
  input: EditInput<Omit<RemovePlanLineForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const found = await lockedLine(tx, input.form.lineId)
  if (!found) return err('not_found')
  const executions = await tx
    .select({ withdrawnAt: planExecution.withdrawnAt })
    .from(planExecution)
    .where(eq(planExecution.lineId, found.line.id))
  const change = removeLine(
    found.plan,
    found.line,
    input.form,
    {
      executions: executions.map((e) => ({
        withdrawnAt: e.withdrawnAt ?? undefined,
      })),
    },
    ctx,
  )
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: found.plan.id },
    change.value,
    ctx,
  )
  return ok({ id: found.line.id })
}

// "Fjern innhold" on a plan history line (AC-5): core's check, then `app_redact_plan_event`
// (migration 0035), the only path that clears an event and the live text it carried, under the
// plan's row lock so no edit of that text runs in between. Also on a closed plan (AC-16).
export async function redactPlanEventRecord(
  tx: Tx,
  input: EditInput<Omit<RedactPlanEventForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const [head] = await tx
    .select({ planId: planEvent.planId })
    .from(planEvent)
    .where(eq(planEvent.id, input.form.eventId))
  if (!head) return err('not_found')
  await loadPlanForUpdate(tx, head.planId)
  // Read again under the lock, so a redaction that won a race answers as already_redacted.
  const [found] = await tx
    .select()
    .from(planEvent)
    .where(eq(planEvent.id, input.form.eventId))
  if (!found) return err('not_found')
  const checked = redactPlanEvent(eventRow(found), input.form)
  if (!checked.ok) return checked
  await tx.execute(
    sql`select app_redact_plan_event(${found.id}::uuid, ${checked.value.reason}, ${input.now.toISOString()}::timestamptz)`,
  )
  await notifyPlan(tx, found.planId)
  return ok({ id: found.id })
}

// "Avslutt året" (AC-16, AC-18): the lines, their executions and their teachers read under the
// plan's row lock, since adding a line or an execution does not bump the plan's version, so a
// line added while the dialog was open is never closed without a reason.
export async function closePlanRecord(
  tx: Tx,
  input: EditInput<Omit<ClosePlanForm, 'slug'>>,
): Promise<
  Result<{ readonly id: string }, PlanError | 'not_found'> | GapReasonRefusal
> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const locked = await loadPlanForUpdate(tx, input.form.planId)
  if (!locked) return err('not_found')
  const lineIds = locked.lines.map((l) => l.id)
  const executions =
    lineIds.length > 0
      ? await tx
          .select({
            lineId: planExecution.lineId,
            withdrawnAt: planExecution.withdrawnAt,
          })
          .from(planExecution)
          .where(inArray(planExecution.lineId, lineIds))
      : []
  const people = await readPeople(
    tx,
    locked.lines.map((l) => l.memberId),
  )
  const change = closePlan(
    locked.plan,
    input.form,
    {
      lines: locked.lines,
      executions: executions.map((e) => ({
        lineId: e.lineId,
        withdrawnAt: e.withdrawnAt ?? undefined,
      })),
      teachers: new Map(people.map((p) => [p.id, p])),
    },
    ctx,
  )
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: locked.plan.id },
    change.value,
    ctx,
  )
  return ok({ id: locked.plan.id })
}

// "Åpne året igjen" (AC-16, AC-18): with a reason; the gap reasons stay on their lines.
export async function reopenPlanRecord(
  tx: Tx,
  input: EditInput<Omit<ReopenPlanForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const plan = await lockedPlan(tx, input.form.planId)
  if (!plan) return err('not_found')
  const change = reopenPlan(plan, input.form, ctx)
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: plan.id },
    change.value,
    ctx,
  )
  return ok({ id: plan.id })
}

async function replayedExecution(
  tx: Tx,
  input: { id: string; lineId: string } & (
    | Pick<
        AddPlanExecutionForm,
        'doneOn' | 'method' | 'note' | 'coPresentMemberId'
      >
    | Pick<CountHospiteringForm, 'caseId' | 'note'>
  ),
): Promise<Result<Written, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ lineId: planExecution.lineId })
    .from(planExecution)
    .where(eq(planExecution.id, input.id))
  if (!found) return undefined
  const added = await firstBody(tx, {
    kind: 'execution_added',
    executionId: input.id,
  })
  const sent =
    'caseId' in input
      ? { hospiteringCaseId: input.caseId, note: input.note }
      : {
          doneOn: input.doneOn,
          method: input.method,
          note: input.note,
          coPresentMemberId: input.coPresentMemberId,
          hospiteringCaseId: undefined,
        }
  return found.lineId === input.lineId && sameAs(added, sent)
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
  const found = await lockedLine(tx, input.form.lineId)
  if (!found) return err('not_found')
  const { plan, line } = found
  const teacher = await planMember(tx, line.memberId)
  if (!teacher) return err('not_found')
  const change = addExecution(
    plan,
    line,
    input.form,
    { teacher, coPresent: await coPresentFor(tx, line.classCode) },
    ctx,
  )
  if (!change.ok) return change
  const applied = await applyOrConflict(
    tx,
    { schoolId: input.schoolId, planId: plan.id },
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
  const found = await lockedLine(tx, input.form.lineId)
  if (!found) return err('not_found')
  const { plan, line } = found
  const teacher = await planMember(tx, line.memberId)
  const state = await loadCase(tx, { caseId: input.form.caseId })
  const leaderId = await activeLeaderId(tx)
  const counted = await hospiteringCounted(tx, input.form.caseId)
  if (!teacher || !state.ok) return err('not_found')
  const c = state.value.case
  const holding = (role: string) =>
    state.value.people.filter((p) => p.role === role).map((p) => p.memberId)
  const change = countHospitering(
    plan,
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
    { schoolId: input.schoolId, planId: plan.id },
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

// An execution with its line's plan under the plan's row lock (the leader's writes); undefined
// when the school has no such execution.
async function lockedExecution(
  tx: Tx,
  executionId: string,
): Promise<{ plan: PlanRow; execution: PlanExecutionRow } | undefined> {
  const [head] = await tx
    .select({ planId: planLine.planId })
    .from(planExecution)
    .innerJoin(planLine, eq(planLine.id, planExecution.lineId))
    .where(eq(planExecution.id, executionId))
  if (!head) return undefined
  const plan = await lockedPlan(tx, head.planId)
  // The execution's own row too, which the teacher's confirm locks without the plan's, then read
  // again under both, so a withdrawal or confirm that won a race answers as an empty change or
  // `stale`, never as a missed update.
  const [found] = await tx
    .select()
    .from(planExecution)
    .where(eq(planExecution.id, executionId))
    .for('no key update')
  return plan && found ? { plan, execution: executionRow(found) } : undefined
}

// "Trekk tilbake" (AC-8, AC-18): the active faglig leder, with a reason, under the plan's row lock.
export async function withdrawPlanExecutionRecord(
  tx: Tx,
  input: EditInput<Omit<WithdrawPlanExecutionForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const found = await lockedExecution(tx, input.form.executionId)
  if (!found) return err('not_found')
  const change = withdrawExecution(found.plan, found.execution, input.form, ctx)
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: found.plan.id },
    change.value,
    ctx,
  )
  return ok({ id: found.execution.id })
}

// "Bekreft at dette stemmer" (AC-10, AC-18): the line's own teacher. A teacher may not lock the
// plan's row (its UPDATE policy is the leader's), so the confirm locks the execution's own row,
// which the teacher may update; RLS shows it only on their own line or one naming them present,
// and core refuses the latter.
export async function confirmPlanExecutionRecord(
  tx: Tx,
  input: EditInput<Omit<ConfirmPlanExecutionForm, 'slug'>>,
): Promise<Result<{ readonly id: string }, PlanError | 'not_found'>> {
  const ctx = { now: input.now, actor: memberOf(input.actor) }
  const [found] = await tx
    .select({
      execution: planExecution,
      planId: planLine.planId,
      memberId: planLine.memberId,
    })
    .from(planExecution)
    .innerJoin(planLine, eq(planLine.id, planExecution.lineId))
    .where(eq(planExecution.id, input.form.executionId))
    .for('no key update', { of: planExecution })
  if (!found) return err('not_found')
  const change = confirmExecution(
    { memberId: found.memberId },
    executionRow(found.execution),
    input.form,
    ctx,
  )
  if (!change.ok) return change
  await applyPlanChange(
    tx,
    { schoolId: input.schoolId, planId: found.planId },
    change.value,
    ctx,
  )
  return ok({ id: found.execution.id })
}

// An execution that names the member present (AC-11, "Der du var med"), with only the teacher
// and topic of its line.
export type PresentExecution = PlanExecutionRow & {
  readonly teacherId: string
  readonly topic: string
}

export type MyPlanRead = {
  readonly plan: PlanRow | undefined
  readonly years: readonly number[]
  // The member's own lines that are not removed, the executions on them and their history.
  readonly lines: readonly PlanLineRow[]
  readonly executions: readonly PlanExecutionRow[]
  readonly events: readonly PlanHistoryRow[]
  readonly present: readonly PresentExecution[]
  // The member as `lineStatus` reads them.
  readonly me: Pick<PlanMember, 'status' | 'employmentStatus'> | undefined
  // Everyone the page names, and every class's label.
  readonly people: readonly PlanPerson[]
  readonly classLabels: Readonly<Record<string, string>>
}

// "Min plan" (AC-11): what a teacher or deputy lead reads of a year's plan, the plan's own head,
// their lines and "Der du var med". RLS holds them to these rows; the queries ask for no more.
export async function readMyPlan(
  tx: Tx,
  input: { readonly year: number; readonly memberId: string },
): Promise<MyPlanRead> {
  const years = await planYears(tx)
  const [found] = await tx
    .select()
    .from(annualPlan)
    .where(eq(annualPlan.year, input.year))
  const plan = found ? planRow(found) : undefined
  const me = await planMember(tx, input.memberId)
  const classRows = await tx
    .select({ code: licenceClass.code, label: licenceClass.label })
    .from(licenceClass)
  const classLabels = Object.fromEntries(
    classRows.map((c) => [c.code, c.label]),
  )
  if (!plan) {
    return {
      plan,
      years,
      lines: [],
      executions: [],
      events: [],
      present: [],
      me,
      people: [],
      classLabels,
    }
  }
  const lines = (
    await tx
      .select()
      .from(planLine)
      .where(
        and(
          eq(planLine.planId, plan.id),
          eq(planLine.memberId, input.memberId),
          isNull(planLine.removedAt),
        ),
      )
      .orderBy(asc(planLine.periodStart), asc(planLine.id))
  ).map(lineRow)
  const lineIds = lines.map((l) => l.id)
  const executions =
    lineIds.length > 0
      ? (
          await tx
            .select()
            .from(planExecution)
            .where(inArray(planExecution.lineId, lineIds))
            .orderBy(asc(planExecution.doneOn), asc(planExecution.id))
        ).map(executionRow)
      : []
  const events =
    lineIds.length > 0
      ? (
          await tx
            .select()
            .from(planEvent)
            .where(
              and(
                eq(planEvent.planId, plan.id),
                inArray(planEvent.lineId, lineIds),
              ),
            )
            .orderBy(asc(planEvent.id))
        ).map(eventRow)
      : []
  const presentRows = await tx
    .select({
      execution: planExecution,
      teacherId: planLine.memberId,
      topic: planLine.topic,
    })
    .from(planExecution)
    .innerJoin(planLine, eq(planLine.id, planExecution.lineId))
    .where(
      and(
        eq(planLine.planId, plan.id),
        eq(planExecution.coPresentMemberId, input.memberId),
      ),
    )
    .orderBy(asc(planExecution.doneOn), asc(planExecution.id))
  const present = presentRows.map((r) => ({
    ...executionRow(r.execution),
    teacherId: r.teacherId,
    topic: r.topic,
  }))
  const ids = new Set([
    ...events.flatMap((e) =>
      e.redactedByMemberId
        ? [e.actorMemberId, e.redactedByMemberId]
        : [e.actorMemberId],
    ),
    ...[...executions, ...present].flatMap((e) =>
      e.coPresentMemberId
        ? [e.performedByMemberId, e.coPresentMemberId]
        : [e.performedByMemberId],
    ),
    ...present.map((e) => e.teacherId),
  ])
  const people =
    ids.size > 0
      ? (
          await tx
            .select({
              id: member.id,
              role: member.role,
              status: member.status,
              givenName: member.givenName,
              familyName: member.familyName,
            })
            .from(member)
            .where(inArray(member.id, [...ids]))
        ).map((r) => ({
          id: r.id,
          role: r.role,
          status: r.status,
          employmentStatus: undefined,
          givenName: r.givenName ?? undefined,
          familyName: r.familyName ?? undefined,
        }))
      : []
  return {
    plan,
    years,
    lines,
    executions,
    events,
    present,
    me,
    people,
    classLabels,
  }
}

// "<n> linjer i årsplanen er forsinket" for the faglig leder's Innboks (AC-15): core's count over
// the plans for this and last Oslo year that are not closed.
export async function overdueLineCount(
  tx: Tx,
  now: Date,
): Promise<{ readonly count: number; readonly year: number | undefined }> {
  const plans = (
    await tx
      .select()
      .from(annualPlan)
      .where(
        and(
          inArray(annualPlan.year, [...summaryYears(now)]),
          isNull(annualPlan.closedAt),
        ),
      )
  ).map(planRow)
  if (plans.length === 0) return { count: 0, year: undefined }
  const rows = await statusRows(tx, plans, undefined)
  return overdueSummary(plans, rows.lines, rows.executions, rows.teachers, now)
}

// What `lineStatus` needs for the lines of `plans` that are not removed, a member's own when
// `memberId` is given: the lines, their executions and each line's teacher.
async function statusRows(
  tx: Tx,
  plans: readonly Pick<PlanRow, 'id'>[],
  memberId: string | undefined,
) {
  const lines = (
    await tx
      .select()
      .from(planLine)
      .where(
        and(
          inArray(
            planLine.planId,
            plans.map((p) => p.id),
          ),
          isNull(planLine.removedAt),
          memberId ? eq(planLine.memberId, memberId) : undefined,
        ),
      )
  ).map(lineRow)
  const executions =
    lines.length > 0
      ? await tx
          .select({
            lineId: planExecution.lineId,
            withdrawnAt: planExecution.withdrawnAt,
          })
          .from(planExecution)
          .where(
            inArray(
              planExecution.lineId,
              lines.map((l) => l.id),
            ),
          )
      : []
  const teachers =
    lines.length > 0
      ? await tx
          .select({
            id: member.id,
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
          .where(inArray(member.id, [...new Set(lines.map((l) => l.memberId))]))
      : []
  return {
    lines,
    executions: executions.map((e) => ({
      lineId: e.lineId,
      withdrawnAt: e.withdrawnAt ?? undefined,
    })),
    teachers: new Map(
      teachers.map((t) => [
        t.id,
        {
          status: t.status,
          employmentStatus: (t.employmentStatus ?? undefined) as
            | EmploymentStatus
            | undefined,
        },
      ]),
    ),
  }
}

// I dag's plan rows (spec 0034, AC-3 to AC-5): the months in which `planned` lines end within
// `windowDays`, the faglig leder's over the whole plan and a member's over their own lines
// (`memberId`), and for the leader alone (`schoolId`) the plan's dates. The plans of this Oslo
// year and next, the only ones a month within the window or a date can fall in.
export async function planTodayRows(
  tx: Tx,
  input: {
    readonly now: Date
    readonly windowDays: number
    readonly memberId: string | undefined
    readonly schoolId: string | undefined
  },
): Promise<{
  readonly upcoming: readonly UpcomingMonth[]
  readonly calendar: PlanCalendar | undefined
}> {
  const year = Number(osloDay(input.now).slice(0, 4))
  const plans = (
    await tx
      .select()
      .from(annualPlan)
      .where(inArray(annualPlan.year, [year, year + 1]))
  ).map(planRow)
  const rows =
    plans.length > 0
      ? await statusRows(tx, plans, input.memberId)
      : { lines: [], executions: [], teachers: new Map() }
  const upcoming = upcomingMonths(
    plans,
    rows.lines,
    rows.executions,
    rows.teachers,
    input.now,
    input.windowDays,
  )
  if (input.schoolId === undefined) return { upcoming, calendar: undefined }
  const [joined] = await tx
    .select({ createdAt: school.createdAt })
    .from(school)
    .where(eq(school.id, input.schoolId))
  const members = await tx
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
    .where(inArray(member.role, [...planRoles]))
  const calendar = planCalendar(
    plans,
    {
      schoolJoinedOn: osloDay(joined?.createdAt ?? input.now),
      hasPlanMembers: members.some((m) =>
        isPlannedMember({
          role: m.role,
          status: m.status,
          employmentStatus: (m.employmentStatus ?? undefined) as
            | EmploymentStatus
            | undefined,
        }),
      ),
    },
    input.now,
  )
  return { upcoming, calendar }
}

// "Du har <n> gjennomføringer å bekrefte" (AC-15): executions on the member's own lines, in the
// plans for this and last Oslo year, neither withdrawn nor confirmed. Closed plans count too: the
// teacher confirms on a closed plan (AC-10).
export async function unconfirmedCount(
  tx: Tx,
  input: { readonly memberId: string; readonly now: Date },
): Promise<{ readonly count: number; readonly year: number | undefined }> {
  const rows = await tx
    .select({
      year: annualPlan.year,
      withdrawnAt: planExecution.withdrawnAt,
      teacherConfirmedAt: planExecution.teacherConfirmedAt,
    })
    .from(planExecution)
    .innerJoin(planLine, eq(planLine.id, planExecution.lineId))
    .innerJoin(annualPlan, eq(annualPlan.id, planLine.planId))
    .where(
      and(
        eq(planLine.memberId, input.memberId),
        inArray(annualPlan.year, [...summaryYears(input.now)]),
        isNull(planExecution.withdrawnAt),
        isNull(planExecution.teacherConfirmedAt),
      ),
    )
  return toConfirmSummary(
    rows.map((r) => ({
      year: r.year,
      withdrawnAt: r.withdrawnAt ?? undefined,
      teacherConfirmedAt: r.teacherConfirmedAt ?? undefined,
    })),
    input.now,
  )
}

// Who has a line that is not removed in a year's plan (AC-14), for the readiness board; none when
// the year has no plan.
export async function planLineMembers(
  tx: Tx,
  year: number,
): Promise<readonly string[]> {
  const rows = await tx
    .selectDistinct({ memberId: planLine.memberId })
    .from(planLine)
    .innerJoin(annualPlan, eq(annualPlan.id, planLine.planId))
    .where(and(eq(annualPlan.year, year), isNull(planLine.removedAt)))
  return rows.map((r) => r.memberId)
}
