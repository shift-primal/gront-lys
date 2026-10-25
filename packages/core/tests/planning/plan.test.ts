import { describe, expect, it } from 'vitest'
import {
  addExecution,
  addedAfterPeriod,
  addLine,
  belongsInPlan,
  countHospitering,
  creatableYears,
  createPlan,
  daysLate,
  defaultLockOn,
  doneAfterPeriodOn,
  type HospiteringToCount,
  isPlannedMember,
  lineStatus,
  matchesStatus,
  type PlanCtx,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
  type PlanStaff,
  planCounts,
} from '../../src/planning/plan.ts'

// Spec 0025, milestone 1: create, add a line, record an execution, and a line's status.

const leader = '00000000-0000-4000-8000-000000000001'
const teacherId = '00000000-0000-4000-8000-000000000002'
const deputyId = '00000000-0000-4000-8000-000000000003'
const planId = '00000000-0000-4000-8000-0000000000a1'
const lineId = '00000000-0000-4000-8000-0000000000b1'
const executionId = '00000000-0000-4000-8000-0000000000c1'

// Noon in Oslo, so the day is the same in UTC.
const at = (day: string): PlanCtx => ({
  now: new Date(`${day}T11:00:00Z`),
  actor: leader,
})

const plan: PlanRow = {
  id: planId,
  year: 2027,
  lockOn: '2027-01-15',
  method: undefined,
  closedAt: undefined,
  version: 1,
}

const line: PlanLineRow = {
  id: lineId,
  planId,
  memberId: teacherId,
  kind: 'guidance',
  classCode: 'B',
  topic: 'Trinn 3',
  periodStart: '2027-03-01',
  periodEnd: '2027-03-31',
  purpose: 'routine',
  source: 'by_hand',
  comment: undefined,
  addedOn: '2027-01-02',
  removedAt: undefined,
  gapReason: undefined,
  version: 1,
}

const activeTeacher: Omit<PlanMember, 'id'> = {
  role: 'teacher',
  status: 'active',
  employmentStatus: 'active',
}

const lineInput = {
  id: lineId,
  memberId: teacherId,
  kind: 'guidance',
  classCode: undefined,
  topic: 'Kjøring i by',
  when: 'months',
  fromMonth: 3,
  toMonth: 4,
  purpose: 'routine',
  comment: undefined,
  reason: undefined,
} as const

const executionInput = {
  id: executionId,
  doneOn: '2027-03-10',
  method: 'conversation',
  note: 'Gikk gjennom trinn 3',
  coPresentMemberId: undefined,
} as const

describe('creatableYears and defaultLockOn (AC-1)', () => {
  it('offers the current year, and the next from 1 December (spec 0033, AC-7)', () => {
    expect(creatableYears(at('2027-11-30').now)).toEqual([2027])
    expect(creatableYears(at('2027-12-01').now)).toEqual([2027, 2028])
  })

  it('locks on 15 January, or a month on from a later start, never past New Year', () => {
    expect(defaultLockOn(2028, at('2027-11-20').now)).toBe('2028-01-15')
    expect(defaultLockOn(2027, at('2027-01-02').now)).toBe('2027-02-01')
    expect(defaultLockOn(2027, at('2027-10-01').now)).toBe('2027-10-31')
    expect(defaultLockOn(2027, at('2027-12-20').now)).toBe('2027-12-31')
  })
})

describe('createPlan (AC-1)', () => {
  const input = {
    id: planId,
    year: 2027,
    lockOn: '2027-01-15',
    method: undefined,
  }

  it('writes the plan and plan_created, and the method as its own event', () => {
    const made = createPlan(input, { exists: false }, at('2027-01-05'))
    expect(made).toEqual({
      ok: true,
      value: {
        insertPlan: {
          id: planId,
          year: 2027,
          lockOn: '2027-01-15',
          method: undefined,
        },
        events: [
          { kind: 'plan_created', body: { year: 2027, lockOn: '2027-01-15' } },
        ],
      },
    })
    const withMethod = createPlan(
      { ...input, method: 'Nye lærere hver måned' },
      { exists: false },
      at('2027-01-05'),
    )
    expect(withMethod.ok && withMethod.value.events.map((e) => e.kind)).toEqual(
      ['plan_created', 'method_saved'],
    )
  })

  it('refuses a second plan, a year not offered, and a lock date outside the year or in the past', () => {
    const ctx = at('2027-01-05')
    expect(createPlan(input, { exists: true }, ctx)).toEqual({
      ok: false,
      error: 'plan_exists',
    })
    expect(
      createPlan({ ...input, year: 2028 }, { exists: false }, ctx),
    ).toEqual({ ok: false, error: 'invalid_year' })
    expect(
      createPlan({ ...input, lockOn: '2028-01-15' }, { exists: false }, ctx),
    ).toEqual({ ok: false, error: 'lock_outside_year' })
    expect(
      createPlan({ ...input, lockOn: '2027-01-04' }, { exists: false }, ctx),
    ).toEqual({ ok: false, error: 'lock_in_past' })
    // Today itself is not in the past.
    expect(
      createPlan({ ...input, lockOn: '2027-01-05' }, { exists: false }, ctx).ok,
    ).toBe(true)
  })
})

describe('addLine (AC-3, AC-4)', () => {
  const facts = { member: activeTeacher, classOffered: true }

  it('stores the period as dates and keeps the whole line on line_added', () => {
    const added = addLine(plan, lineInput, facts, at('2027-01-10'))
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.value.insertLines?.[0]).toMatchObject({
      periodStart: '2027-03-01',
      periodEnd: '2027-04-30',
      source: 'by_hand',
      planId,
    })
    expect(added.value.events).toEqual([
      {
        kind: 'line_added',
        lineId,
        reason: undefined,
        body: {
          memberId: teacherId,
          kind: 'guidance',
          classCode: null,
          topic: 'Kjøring i by',
          periodStart: '2027-03-01',
          periodEnd: '2027-04-30',
          purpose: 'routine',
          source: 'by_hand',
          comment: null,
        },
      },
    ])
  })

  it('needs no reason on the lock date and one from the day after', () => {
    expect(addLine(plan, lineInput, facts, at('2027-01-15')).ok).toBe(true)
    expect(addLine(plan, lineInput, facts, at('2027-01-16'))).toEqual({
      ok: false,
      error: 'reason_required',
    })
    const late = addLine(
      plan,
      { ...lineInput, reason: 'Ny lærer' },
      facts,
      at('2027-01-16'),
    )
    expect(late.ok && late.value.events[0]?.reason).toBe('Ny lærer')
  })

  it('drops a reason given before the lock date', () => {
    const early = addLine(
      plan,
      { ...lineInput, reason: 'Ikke nødvendig' },
      facts,
      at('2027-01-10'),
    )
    expect(early.ok && early.value.events[0]?.reason).toBe(undefined)
  })

  it('takes only a teacher or deputy lead who has not left', () => {
    const ctx = at('2027-01-10')
    const refuse = (member: Omit<PlanMember, 'id'> | undefined) =>
      addLine(plan, lineInput, { ...facts, member }, ctx)
    expect(refuse(undefined).ok).toBe(false)
    for (const member of [
      { ...activeTeacher, role: 'faglig_leder' },
      { ...activeTeacher, role: 'office' },
      { ...activeTeacher, status: 'deactivated' },
      { ...activeTeacher, employmentStatus: 'left' },
    ] as const satisfies readonly Omit<PlanMember, 'id'>[]) {
      expect(refuse(member)).toEqual({
        ok: false,
        error: 'member_not_planned',
      })
    }
    expect(
      refuse({ ...activeTeacher, role: 'deputy_lead', status: 'no_login' }).ok,
    ).toBe(true)
    expect(
      isPlannedMember({ ...activeTeacher, employmentStatus: undefined }),
    ).toBe(true)
  })

  it('refuses a run of months without its end or ending before it starts', () => {
    const ctx = at('2027-01-10')
    for (const toMonth of [undefined, 2]) {
      expect(addLine(plan, { ...lineInput, toMonth }, facts, ctx)).toEqual({
        ok: false,
        error: 'period_outside_year',
      })
    }
  })

  it('refuses a class not offered and a closed plan', () => {
    const ctx = at('2027-01-10')
    expect(
      addLine(
        plan,
        { ...lineInput, classCode: 'A' },
        { ...facts, classOffered: false },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_class' })
    expect(
      addLine({ ...plan, closedAt: new Date() }, lineInput, facts, ctx),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})

describe('addExecution (AC-7)', () => {
  const facts = { teacher: activeTeacher, coPresent: deputyId }

  it('records who performed it and keeps the record on execution_added', () => {
    const added = addExecution(
      plan,
      line,
      executionInput,
      facts,
      at('2027-03-10'),
    )
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.value.insertExecutions?.[0]).toMatchObject({
      lineId,
      performedByMemberId: leader,
      coPresentMemberId: undefined,
    })
    expect(added.value.events[0]).toMatchObject({
      kind: 'execution_added',
      lineId,
      executionId,
      body: { note: 'Gikk gjennom trinn 3', method: 'conversation' },
    })
  })

  it('keeps a reason for a date after the period as the line’s gap reason (issue 236)', () => {
    const late = {
      ...executionInput,
      doneOn: '2027-05-02',
      lateReason: 'Syk i mars',
    }
    const added = addExecution(plan, line, late, facts, at('2027-05-02'))
    expect(added.ok && added.value.updateLines).toEqual([
      { id: lineId, version: 1, set: { gapReason: 'Syk i mars' } },
    ])
    expect(added.ok && added.value.events[1]).toEqual({
      kind: 'gap_reason_set',
      lineId,
      body: { gapReason: { from: null, to: 'Syk i mars' } },
    })
    const ignored = (input: typeof late, on: typeof line = line) => {
      const result = addExecution(plan, on, input, facts, at('2027-05-02'))
      return (
        result.ok &&
        result.value.updateLines === undefined &&
        result.value.events.length === 1
      )
    }
    // In its period, the same reason again, or a line added after its period: nothing to keep.
    expect(ignored({ ...late, doneOn: '2027-03-31' })).toBe(true)
    expect(ignored(late, { ...line, gapReason: 'Syk i mars' })).toBe(true)
    expect(ignored(late, { ...line, addedOn: '2027-04-10' })).toBe(true)
  })

  it('refuses a date after today or outside the plan year', () => {
    expect(
      addExecution(plan, line, executionInput, facts, at('2027-03-09')),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(
      addExecution(
        plan,
        line,
        { ...executionInput, doneOn: '2026-12-31' },
        facts,
        at('2027-03-09'),
      ),
    ).toEqual({ ok: false, error: 'date_outside_year' })
  })

  it('names present only the current holder of the line class area', () => {
    const ctx = at('2027-03-10')
    expect(
      addExecution(
        plan,
        line,
        { ...executionInput, coPresentMemberId: deputyId },
        facts,
        ctx,
      ).ok,
    ).toBe(true)
    expect(
      addExecution(
        plan,
        line,
        { ...executionInput, coPresentMemberId: teacherId },
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'co_present_invalid' })
    expect(
      addExecution(
        plan,
        line,
        { ...executionInput, coPresentMemberId: deputyId },
        { ...facts, coPresent: undefined },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'co_present_invalid' })
  })

  it('refuses a removed line, a teacher who left, and a closed plan', () => {
    const ctx = at('2027-03-10')
    expect(
      addExecution(
        plan,
        { ...line, removedAt: new Date() },
        executionInput,
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'line_removed' })
    expect(
      addExecution(
        plan,
        line,
        executionInput,
        { ...facts, teacher: { ...activeTeacher, status: 'deactivated' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'line_left' })
    expect(
      addExecution(
        { ...plan, closedAt: new Date() },
        line,
        executionInput,
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})

// Spec 0025 AC-9 and spec 0026 AC-7: a closed leader hospitering counted on the observed
// teacher's line, as a lesson observation on the hospitering's date.
describe('countHospitering (spec 0026, AC-7)', () => {
  const caseId = '00000000-0000-4000-8000-0000000000d1'
  const hospitering: HospiteringToCount = {
    id: caseId,
    type: 'hospitering',
    category: 'leader',
    stage: 'closed',
    dueOn: '2027-03-08',
    observerIds: [leader, deputyId],
    observedId: teacherId,
  }
  const facts = {
    hospitering,
    activeLeaderId: leader,
    counted: false,
    teacher: activeTeacher,
    coPresent: deputyId,
  }
  const input = { id: executionId, caseId, note: 'Observerte kjøring i by' }
  const ctx = at('2027-03-10')

  it('records a lesson observation on the case date, linked to the case', () => {
    const counted = countHospitering(plan, line, input, facts, ctx)
    expect(counted.ok).toBe(true)
    if (!counted.ok) return
    expect(counted.value.insertExecutions?.[0]).toMatchObject({
      lineId,
      doneOn: '2027-03-08',
      method: 'lesson_observation',
      hospiteringCaseId: caseId,
      performedByMemberId: leader,
      coPresentMemberId: deputyId,
    })
    expect(counted.value.events[0]).toMatchObject({
      kind: 'execution_added',
      body: { hospiteringCaseId: caseId, method: 'lesson_observation' },
    })
  })

  it('names the second observer present only when they hold the line class area', () => {
    const elsewhere = countHospitering(
      plan,
      line,
      input,
      { ...facts, coPresent: undefined },
      ctx,
    )
    const noClass = countHospitering(
      plan,
      { ...line, classCode: undefined },
      input,
      facts,
      ctx,
    )
    for (const result of [elsewhere, noClass]) {
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.value.insertExecutions?.[0]?.coPresentMemberId).toBe(
        undefined,
      )
    }
  })

  it('refuses anything but a closed leader hospitering of the line teacher in the plan year', () => {
    const refused = (h: Partial<HospiteringToCount>, leaderId = leader) =>
      countHospitering(
        plan,
        line,
        input,
        {
          ...facts,
          hospitering: { ...hospitering, ...h },
          activeLeaderId: leaderId,
        },
        ctx,
      )
    const invalid = { ok: false, error: 'invalid_hospitering' }
    expect(refused({ type: 'meeting' })).toEqual(invalid)
    expect(refused({ category: 'collegial' })).toEqual(invalid)
    expect(refused({ stage: 'in_progress' })).toEqual(invalid)
    expect(refused({ observerIds: [deputyId] })).toEqual(invalid)
    expect(refused({ observedId: deputyId })).toEqual(invalid)
    expect(refused({ dueOn: '2026-12-30' })).toEqual(invalid)
    // A faglig leder who is not the active one on the case: someone else took over.
    expect(refused({}, '00000000-0000-4000-8000-000000000009')).toEqual(invalid)
  })

  it('refuses a case already counted, a closed plan, a removed line and a teacher who left', () => {
    expect(
      countHospitering(plan, line, input, { ...facts, counted: true }, ctx),
    ).toEqual({ ok: false, error: 'hospitering_counted' })
    expect(
      countHospitering(
        { ...plan, closedAt: new Date() },
        line,
        input,
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      countHospitering(
        plan,
        { ...line, removedAt: new Date() },
        input,
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'line_removed' })
    expect(
      countHospitering(
        plan,
        line,
        input,
        { ...facts, teacher: { ...activeTeacher, status: 'deactivated' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'line_left' })
  })
})

describe('lineStatus (AC-12)', () => {
  const counted = [{ withdrawnAt: undefined }]
  const withdrawn = [{ withdrawnAt: new Date() }]
  const left = { status: 'deactivated', employmentStatus: 'active' } as const

  it('is overdue from the day after the period ends, and counts the days', () => {
    expect(lineStatus(line, [], activeTeacher, at('2027-03-31').now)).toBe(
      'planned',
    )
    expect(lineStatus(line, [], activeTeacher, at('2027-04-02').now)).toBe(
      'overdue',
    )
    expect(daysLate(line.periodEnd, at('2027-04-02').now)).toBe(2)
    expect(daysLate(line.periodEnd, at('2027-03-20').now)).toBe(0)
  })

  it('reads the first match: removed, done, left, overdue, planned', () => {
    const late = at('2027-05-01').now
    expect(
      lineStatus({ ...line, removedAt: new Date() }, counted, left, late),
    ).toBe('removed')
    // Work done before the teacher left still counts.
    expect(lineStatus(line, counted, left, late)).toBe('done')
    expect(lineStatus(line, [], left, late)).toBe('left')
    expect(lineStatus(line, withdrawn, activeTeacher, late)).toBe('overdue')
    expect(
      lineStatus(line, [], activeTeacher, late, { closedAt: new Date() }),
    ).toBe('planned')
  })

  it('is never overdue for a period that had ended when the line was added (spec 0033, AC-4)', () => {
    const record = { ...line, addedOn: '2027-10-24' }
    expect(addedAfterPeriod(record)).toBe(true)
    expect(lineStatus(record, [], activeTeacher, at('2027-11-01').now)).toBe(
      'planned',
    )
    expect(
      lineStatus(record, counted, activeTeacher, at('2027-11-01').now),
    ).toBe('done')
    // Added on the period's last day, it is still measured.
    const sameDay = { ...line, addedOn: '2027-03-31' }
    expect(addedAfterPeriod(sameDay)).toBe(false)
    expect(lineStatus(sameDay, [], activeTeacher, at('2027-04-02').now)).toBe(
      'overdue',
    )
  })

  it('stamps a line added by hand or with the plan with the Oslo day it was added (AC-3)', () => {
    // 23:30 UTC on 31 October is 1 November in Oslo.
    const ctx = { now: new Date('2027-10-31T23:30:00Z'), actor: leader }
    const added = addLine(
      { ...plan, lockOn: '2027-12-31' },
      lineInput,
      { member: activeTeacher, classOffered: true },
      ctx,
    )
    expect(added.ok && added.value.insertLines?.[0]?.addedOn).toBe('2027-11-01')
  })
})

describe('doneAfterPeriodOn (issue 236)', () => {
  const done = (doneOn: string, withdrawnAt?: Date) => ({ doneOn, withdrawnAt })

  it('gives the first counted day when it falls after the period', () => {
    expect(doneAfterPeriodOn(line, [done('2027-10-24')])).toBe('2027-10-24')
    expect(
      doneAfterPeriodOn(line, [done('2027-11-02'), done('2027-10-24')]),
    ).toBe('2027-10-24')
  })

  it('is nothing when the line was done in time, not done, or done only by a withdrawn one', () => {
    expect(doneAfterPeriodOn(line, [done('2027-03-31')])).toBeUndefined()
    // Done in its period, then again later: it was done in time.
    expect(
      doneAfterPeriodOn(line, [done('2027-03-10'), done('2027-10-24')]),
    ).toBeUndefined()
    expect(doneAfterPeriodOn(line, [])).toBeUndefined()
    expect(
      doneAfterPeriodOn(line, [
        done('2027-03-10', new Date()),
        done('2027-10-24'),
      ]),
    ).toBe('2027-10-24')
  })

  it('is nothing for a line added after its period (spec 0033, AC-4)', () => {
    expect(
      doneAfterPeriodOn({ ...line, addedOn: '2027-10-01' }, [
        done('2027-10-24'),
      ]),
    ).toBeUndefined()
  })
})

describe('belongsInPlan (issue 236)', () => {
  const staff: Omit<PlanStaff, 'id'> = {
    ...activeTeacher,
    employedFrom: undefined,
    employedTo: undefined,
    deactivatedOn: undefined,
  }
  const today = '2026-10-25'

  it('leaves out a teacher who started after the year', () => {
    const jonas = { ...staff, employedFrom: '2026-08-11' }
    expect(belongsInPlan(jonas, 2025, today)).toBe(false)
    expect(belongsInPlan(jonas, 2026, today)).toBe(true)
    // Starting next year: not this year's plan either.
    expect(
      belongsInPlan({ ...staff, employedFrom: '2027-01-01' }, 2026, today),
    ).toBe(false)
  })

  it('counts a past year by who worked there that year, also those who left since', () => {
    const leftIn2026 = {
      ...staff,
      employmentStatus: 'left',
      employedFrom: '2020-01-01',
      employedTo: '2026-03-31',
    } as const
    expect(belongsInPlan(leftIn2026, 2025, today)).toBe(true)
    expect(belongsInPlan(leftIn2026, 2026, today)).toBe(false)
    const leftIn2024 = { ...leftIn2026, employedTo: '2024-12-31' }
    expect(belongsInPlan(leftIn2024, 2025, today)).toBe(false)
  })

  it('reads a deactivation day when the card has no end, and leaves out a leaver with no date', () => {
    const deactivated = {
      ...staff,
      status: 'deactivated',
      deactivatedOn: '2025-02-01',
    } as const
    expect(belongsInPlan(deactivated, 2025, today)).toBe(true)
    expect(belongsInPlan(deactivated, 2024, today)).toBe(true)
    expect(
      belongsInPlan(
        { ...deactivated, deactivatedOn: '2024-06-30' },
        2025,
        today,
      ),
    ).toBe(false)
    expect(
      belongsInPlan(
        { ...staff, status: 'deactivated', deactivatedOn: undefined },
        2025,
        today,
      ),
    ).toBe(false)
  })

  it('counts a teacher with no card in every year they are still there, and never the faglig leder', () => {
    expect(belongsInPlan(staff, 2024, today)).toBe(true)
    expect(belongsInPlan({ ...staff, role: 'faglig_leder' }, 2025, today)).toBe(
      false,
    )
  })
})

describe('the plan page counts and status filter (AC-13)', () => {
  it('counts lines without the removed, done lines and overdue lines', () => {
    expect(planCounts(['removed', 'done', 'left', 'overdue'])).toEqual({
      lines: 3,
      done: 1,
      overdue: 1,
    })
  })

  it('shows a left line only under alle, and a removed one never', () => {
    expect(matchesStatus('left', 'alle')).toBe(true)
    expect(matchesStatus('left', 'ikke_gjennomfort')).toBe(false)
    expect(matchesStatus('removed', 'alle')).toBe(false)
    expect(matchesStatus('overdue', 'ikke_gjennomfort')).toBe(true)
    expect(matchesStatus('planned', 'forsinket')).toBe(false)
    expect(matchesStatus('done', 'gjennomfort')).toBe(true)
  })
})
