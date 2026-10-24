import { describe, expect, it } from 'vitest'
import {
  awaitsConfirm,
  confirmExecution,
  overdueSummary,
  planCalendar,
  summaryYears,
  toConfirmSummary,
  upcomingMonths,
  withdrawExecution,
} from '../../src/planning/executions.ts'
import type {
  PlanCtx,
  PlanExecutionRow,
  PlanLineRow,
  PlanMember,
  PlanRow,
} from '../../src/planning/plan.ts'

// Spec 0025, milestone 3: withdraw and confirm an execution, and the Innboks counts.

const leader = '00000000-0000-4000-8000-000000000001'
const teacherId = '00000000-0000-4000-8000-000000000002'
const otherId = '00000000-0000-4000-8000-000000000003'
const planId = '00000000-0000-4000-8000-0000000000a1'
const lineId = '00000000-0000-4000-8000-0000000000b1'
const executionId = '00000000-0000-4000-8000-0000000000c1'

// Noon in Oslo, so the day is the same in UTC.
const at = (day: string, actor = leader): PlanCtx => ({
  now: new Date(`${day}T11:00:00Z`),
  actor,
})

const plan: PlanRow = {
  id: planId,
  year: 2027,
  lockOn: '2027-01-15',
  method: undefined,
  closedAt: undefined,
  version: 1,
}

const line: Pick<PlanLineRow, 'memberId'> = { memberId: teacherId }

const execution: PlanExecutionRow = {
  id: executionId,
  lineId,
  doneOn: '2027-03-10',
  method: 'conversation',
  hospiteringCaseId: undefined,
  note: 'Gikk gjennom trinn 3',
  performedByMemberId: leader,
  coPresentMemberId: undefined,
  teacherConfirmedAt: undefined,
  withdrawnAt: undefined,
  withdrawnReason: undefined,
  version: 2,
}

describe('withdrawExecution (AC-8)', () => {
  const ctx = at('2027-03-12')

  it('sets the withdrawal and writes execution_withdrawn with the reason', () => {
    const change = withdrawExecution(
      plan,
      execution,
      { expectedVersion: 2, reason: 'Feil lærer' },
      ctx,
    )
    expect(change).toEqual({
      ok: true,
      value: {
        updateExecutions: [
          {
            id: executionId,
            version: 2,
            set: { withdrawnAt: ctx.now, withdrawnReason: 'Feil lærer' },
          },
        ],
        events: [
          {
            kind: 'execution_withdrawn',
            lineId,
            executionId,
            reason: 'Feil lærer',
          },
        ],
      },
    })
  })

  it('is an empty change the second time, whatever version it carries', () => {
    const withdrawn = {
      ...execution,
      withdrawnAt: new Date('2027-03-11T10:00:00Z'),
      withdrawnReason: 'Feil lærer',
      version: 3,
    }
    expect(
      withdrawExecution(
        plan,
        withdrawn,
        { expectedVersion: 2, reason: 'Igjen' },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses a stale version, a blank reason and a closed plan', () => {
    expect(
      withdrawExecution(
        plan,
        execution,
        { expectedVersion: 1, reason: 'Feil' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'stale' })
    expect(
      withdrawExecution(
        plan,
        execution,
        { expectedVersion: 2, reason: '' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      withdrawExecution(
        { ...plan, closedAt: new Date('2027-12-02T10:00:00Z') },
        execution,
        { expectedVersion: 2, reason: 'Feil' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})

describe('confirmExecution (AC-10)', () => {
  const ctx = at('2027-03-12', teacherId)

  it('sets teacher_confirmed_at to now and writes execution_confirmed', () => {
    expect(
      confirmExecution(line, execution, { expectedVersion: 2 }, ctx),
    ).toEqual({
      ok: true,
      value: {
        updateExecutions: [
          {
            id: executionId,
            version: 2,
            set: { teacherConfirmedAt: ctx.now },
          },
        ],
        events: [{ kind: 'execution_confirmed', lineId, executionId }],
      },
    })
  })

  it('is an empty change once confirmed', () => {
    const confirmed = {
      ...execution,
      teacherConfirmedAt: new Date('2027-03-11T10:00:00Z'),
      version: 3,
    }
    expect(
      confirmExecution(line, confirmed, { expectedVersion: 2 }, ctx),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses a withdrawn execution, someone else’s line and a stale version', () => {
    const withdrawn = {
      ...execution,
      withdrawnAt: new Date('2027-03-11T10:00:00Z'),
      withdrawnReason: 'Feil',
    }
    expect(
      confirmExecution(line, withdrawn, { expectedVersion: 2 }, ctx),
    ).toEqual({ ok: false, error: 'execution_withdrawn' })
    expect(
      confirmExecution(
        line,
        execution,
        { expectedVersion: 2 },
        at('2027-03-12', otherId),
      ),
    ).toEqual({ ok: false, error: 'not_found' })
    expect(
      confirmExecution(line, execution, { expectedVersion: 1 }, ctx),
    ).toEqual({ ok: false, error: 'stale' })
  })

  it('works on a closed plan: it takes no plan at all', () => {
    expect(
      confirmExecution(line, execution, { expectedVersion: 2 }, ctx).ok,
    ).toBe(true)
  })

  it('offers the confirm only on a counted execution not yet confirmed', () => {
    expect(awaitsConfirm(execution)).toBe(true)
    expect(
      awaitsConfirm({ ...execution, teacherConfirmedAt: new Date() }),
    ).toBe(false)
    expect(awaitsConfirm({ ...execution, withdrawnAt: new Date() })).toBe(false)
  })
})

describe('the Innboks counts (AC-15)', () => {
  const now = new Date('2027-04-02T11:00:00Z')
  const active = { status: 'active', employmentStatus: 'active' } as const
  const teachers = new Map<
    string,
    Pick<PlanMember, 'status' | 'employmentStatus'>
  >([
    [teacherId, active],
    [otherId, { ...active, employmentStatus: 'left' }],
  ])
  const plans: readonly Pick<PlanRow, 'id' | 'year' | 'closedAt'>[] = [
    { id: 'p2025', year: 2025, closedAt: undefined },
    { id: 'p2026', year: 2026, closedAt: undefined },
    { id: 'p2027', year: 2027, closedAt: undefined },
  ]
  const late = (id: string, planOf: string, memberId = teacherId) => ({
    id,
    planId: planOf,
    memberId,
    removedAt: undefined,
    periodEnd: `${planOf.slice(1)}-03-31`,
    addedOn: `${planOf.slice(1)}-01-02`,
  })

  it('counts this year and last year, never the year before', () => {
    expect(summaryYears(now)).toEqual([2026, 2027])
    expect(
      overdueSummary(
        plans,
        [late('a', 'p2025'), late('b', 'p2026'), late('c', 'p2027')],
        [],
        teachers,
        now,
      ),
    ).toEqual({ count: 2, year: 2026 })
  })

  it('leaves out closed plans, done, removed and left lines', () => {
    const summary = overdueSummary(
      [
        { id: 'p2026', year: 2026, closedAt: new Date('2026-12-02T10:00:00Z') },
        { id: 'p2027', year: 2027, closedAt: undefined },
      ],
      [
        late('b', 'p2026'),
        late('c', 'p2027'),
        { ...late('d', 'p2027'), removedAt: new Date() },
        late('e', 'p2027', otherId),
      ],
      [{ lineId: 'c', withdrawnAt: undefined }],
      teachers,
      now,
    )
    expect(summary).toEqual({ count: 0, year: undefined })
  })

  it('counts a line whose only execution was withdrawn', () => {
    expect(
      overdueSummary(
        plans,
        [late('c', 'p2027')],
        [{ lineId: 'c', withdrawnAt: new Date() }],
        teachers,
        now,
      ),
    ).toEqual({ count: 1, year: 2027 })
  })

  it('counts the member’s executions awaiting a confirm, this year and last', () => {
    const row = {
      withdrawnAt: undefined,
      teacherConfirmedAt: undefined,
    }
    expect(
      toConfirmSummary(
        [
          { ...row, year: 2025 },
          { ...row, year: 2026 },
          { ...row, year: 2027 },
          { ...row, year: 2027, teacherConfirmedAt: new Date() },
          { ...row, year: 2027, withdrawnAt: new Date() },
        ],
        now,
      ),
    ).toEqual({ count: 2, year: 2026 })
    expect(toConfirmSummary([], now)).toEqual({ count: 0, year: undefined })
  })
})

describe('the plan rows in Senere on I dag (spec 0034, AC-3 to AC-5)', () => {
  const now = new Date('2026-10-22T10:00:00Z')
  const active = { status: 'active', employmentStatus: 'active' } as const
  const teachers = new Map<
    string,
    Pick<PlanMember, 'status' | 'employmentStatus'>
  >([
    [teacherId, active],
    [otherId, { ...active, employmentStatus: 'left' }],
  ])
  const lineOf = (
    id: string,
    periodEnd: string,
    over: Partial<Pick<PlanLineRow, 'planId' | 'memberId' | 'removedAt'>> = {},
  ) => ({
    id,
    planId: 'p2026',
    memberId: teacherId,
    removedAt: undefined,
    periodEnd,
    addedOn: '2026-01-02',
    ...over,
  })

  it('counts the planned lines by the month they end in, within the window and from today (AC-5)', () => {
    const months = upcomingMonths(
      [
        { id: 'p2026', year: 2026, closedAt: undefined },
        { id: 'p2027', year: 2027, closedAt: undefined },
        { id: 'p2025', year: 2025, closedAt: new Date('2025-12-02T10:00:00Z') },
      ],
      [
        lineOf('a', '2026-11-30'),
        lineOf('b', '2026-11-30'),
        lineOf('c', '2026-10-31'),
        lineOf('done', '2026-10-31'),
        lineOf('late', '2026-09-30'),
        lineOf('far', '2027-03-31', { planId: 'p2027' }),
        lineOf('jan', '2027-01-20', { planId: 'p2027' }),
        lineOf('left', '2026-11-30', { memberId: otherId }),
        lineOf('removed', '2026-11-30', { removedAt: new Date() }),
        lineOf('closed', '2026-11-30', { planId: 'p2025' }),
      ],
      [{ lineId: 'done', withdrawnAt: undefined }],
      teachers,
      now,
      90,
    )
    expect(months).toEqual([
      { endOn: '2026-10-31', year: 2026, count: 1 },
      { endOn: '2026-11-30', year: 2026, count: 2 },
      { endOn: '2027-01-20', year: 2027, count: 1 },
    ])
  })

  const open = (year: number, lockOn: string) => ({
    year,
    lockOn,
    closedAt: undefined,
  })
  const joinedLongAgo = { schoolJoinedOn: '2024-05-01', hasPlanMembers: true }

  it('lists the lock dates still ahead for this year and next (AC-4)', () => {
    expect(
      planCalendar(
        [
          open(2026, '2026-01-15'),
          open(2027, '2027-01-15'),
          { ...open(2025, '2025-01-15'), closedAt: new Date() },
        ],
        joinedLongAgo,
        now,
      ).locks,
    ).toEqual([{ year: 2027, lockOn: '2027-01-15' }])
  })

  it("names this year's missing plan only when someone is in a plan role, with the later grace day (AC-3)", () => {
    expect(planCalendar([], joinedLongAgo, now).missing).toEqual({
      year: 2026,
      graceOn: '2026-01-31',
    })
    expect(
      planCalendar(
        [],
        { schoolJoinedOn: '2026-10-01', hasPlanMembers: true },
        now,
      ).missing,
    ).toEqual({ year: 2026, graceOn: '2026-10-31' })
    expect(
      planCalendar(
        [],
        { schoolJoinedOn: '2024-05-01', hasPlanMembers: false },
        now,
      ).missing,
    ).toBeUndefined()
    expect(
      planCalendar([open(2026, '2026-01-15')], joinedLongAgo, now).missing,
    ).toBeUndefined()
  })

  it("shows next year's plan from 1 December, then as one to make by 31 December, and not once it exists (AC-4)", () => {
    expect(planCalendar([], joinedLongAgo, now).next).toEqual({
      kind: 'from',
      year: 2027,
      on: '2026-12-01',
    })
    expect(
      planCalendar([], joinedLongAgo, new Date('2026-12-01T10:00:00Z')).next,
    ).toEqual({ kind: 'make', year: 2027, on: '2026-12-31' })
    expect(
      planCalendar([open(2027, '2027-01-15')], joinedLongAgo, now).next,
    ).toBeUndefined()
  })
})
