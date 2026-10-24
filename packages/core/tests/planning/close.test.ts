import { describe, expect, it } from 'vitest'
import {
  canClose,
  closePlan,
  needsGapReason,
  reopenPlan,
} from '../../src/planning/close.ts'
import {
  changeLine,
  moveLock,
  removeLine,
  savePlanMethod,
} from '../../src/planning/edit.ts'
import { withdrawExecution } from '../../src/planning/executions.ts'
import {
  addExecution,
  addLine,
  countHospitering,
  type PlanCtx,
  type PlanLineRow,
  type PlanMember,
  type PlanRow,
} from '../../src/planning/plan.ts'

// Spec 0025, milestone 4 (AC-16): closing the year with a reason for each line never carried
// out, reopening it, and the frozen plan.

const leader = '00000000-0000-4000-8000-000000000001'
const teacherId = '00000000-0000-4000-8000-000000000002'
const leftId = '00000000-0000-4000-8000-000000000003'
const planId = '00000000-0000-4000-8000-0000000000a1'
const planned = '00000000-0000-4000-8000-0000000000b1'
const done = '00000000-0000-4000-8000-0000000000b2'
const left = '00000000-0000-4000-8000-0000000000b3'
const removed = '00000000-0000-4000-8000-0000000000b4'
const overdue = '00000000-0000-4000-8000-0000000000b5'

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
  version: 3,
}

const line = (id: string, over: Partial<PlanLineRow> = {}): PlanLineRow => ({
  id,
  planId,
  memberId: teacherId,
  kind: 'both',
  classCode: undefined,
  topic: 'Årlig oppfølging',
  periodStart: '2027-12-01',
  periodEnd: '2027-12-31',
  purpose: 'routine',
  source: 'by_hand',
  comment: undefined,
  addedOn: '2027-01-02',
  removedAt: undefined,
  gapReason: undefined,
  version: 1,
  ...over,
})

const active: Pick<PlanMember, 'status' | 'employmentStatus'> = {
  status: 'active',
  employmentStatus: 'active',
}

const facts = {
  lines: [
    line(planned),
    line(done, { periodEnd: '2027-03-31', periodStart: '2027-03-01' }),
    line(left, { memberId: leftId }),
    line(removed, { removedAt: new Date('2027-02-01T10:00:00Z') }),
    line(overdue, { periodStart: '2027-06-01', periodEnd: '2027-06-30' }),
  ],
  executions: [{ lineId: done, withdrawnAt: undefined }],
  teachers: new Map([
    [teacherId, active],
    [
      leftId,
      { status: 'deactivated' as const, employmentStatus: 'left' as const },
    ],
  ]),
}

const reasons = [
  { lineId: planned, reason: 'Læreren var sykmeldt' },
  { lineId: overdue, reason: 'Flyttet til neste år' },
]

describe('closePlan (AC-16)', () => {
  const ctx = at('2027-12-05')

  it('is offered from 1 December of the plan year, Oslo', () => {
    expect(canClose(plan, new Date('2027-11-30T22:59:00Z'))).toBe(false)
    // 23.00 UTC on 30 November is midnight in Oslo.
    expect(canClose(plan, new Date('2027-11-30T23:00:00Z'))).toBe(true)
    expect(canClose(plan, at('2028-02-01').now)).toBe(true)
    expect(needsGapReason('planned')).toBe(true)
    expect(needsGapReason('overdue')).toBe(true)
    for (const status of ['done', 'left', 'removed'] as const) {
      expect(needsGapReason(status)).toBe(false)
    }
  })

  it('writes a reason for each planned or overdue line, then closes the plan', () => {
    expect(
      closePlan(plan, { expectedVersion: 3, gapReasons: reasons }, facts, ctx),
    ).toEqual({
      ok: true,
      value: {
        updatePlan: {
          version: 3,
          set: { closedAt: ctx.now, closedByMemberId: leader },
        },
        updateLines: [
          {
            id: planned,
            version: 1,
            set: { gapReason: 'Læreren var sykmeldt' },
          },
          {
            id: overdue,
            version: 1,
            set: { gapReason: 'Flyttet til neste år' },
          },
        ],
        events: [
          {
            kind: 'gap_reason_set',
            lineId: planned,
            body: { gapReason: { from: null, to: 'Læreren var sykmeldt' } },
          },
          {
            kind: 'gap_reason_set',
            lineId: overdue,
            body: { gapReason: { from: null, to: 'Flyttet til neste år' } },
          },
          { kind: 'plan_closed' },
        ],
      },
    })
  })

  it('names every line still without a reason', () => {
    expect(
      closePlan(
        plan,
        { expectedVersion: 3, gapReasons: reasons.slice(0, 1) },
        facts,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'gap_reason_required', lineIds: [overdue] })
    expect(
      closePlan(plan, { expectedVersion: 3, gapReasons: [] }, facts, ctx),
    ).toEqual({
      ok: false,
      error: 'gap_reason_required',
      lineIds: [planned, overdue],
    })
  })

  it('ignores a reason for a line done, left or removed by now', () => {
    const change = closePlan(
      plan,
      {
        expectedVersion: 3,
        gapReasons: [
          ...reasons,
          { lineId: done, reason: 'Ikke rukket' },
          { lineId: left, reason: 'Sluttet' },
          { lineId: removed, reason: 'Fjernet' },
        ],
      },
      facts,
      ctx,
    )
    expect(change.ok && change.value.updateLines?.map((u) => u.id)).toEqual([
      planned,
      overdue,
    ])
  })

  it('keeps a reason from an earlier close, and records only a changed one', () => {
    const again = {
      ...facts,
      lines: facts.lines.map((l) =>
        l.id === planned || l.id === overdue
          ? { ...l, gapReason: 'Gammel grunn', version: 2 }
          : l,
      ),
    }
    const change = closePlan(
      plan,
      {
        expectedVersion: 3,
        gapReasons: [
          { lineId: planned, reason: 'Gammel grunn' },
          { lineId: overdue, reason: 'Ny grunn' },
        ],
      },
      again,
      ctx,
    )
    expect(change.ok && change.value.updateLines).toEqual([
      { id: overdue, version: 2, set: { gapReason: 'Ny grunn' } },
    ])
    expect(change.ok && change.value.events).toEqual([
      {
        kind: 'gap_reason_set',
        lineId: overdue,
        body: { gapReason: { from: 'Gammel grunn', to: 'Ny grunn' } },
      },
      { kind: 'plan_closed' },
    ])
    // Nothing sent: the kept reasons are enough.
    expect(
      closePlan(plan, { expectedVersion: 3, gapReasons: [] }, again, ctx).ok,
    ).toBe(true)
  })

  it('counts a line whose only execution was withdrawn as not carried out', () => {
    const withdrawn = {
      ...facts,
      executions: [{ lineId: done, withdrawnAt: new Date('2027-04-01') }],
    }
    expect(
      closePlan(
        plan,
        { expectedVersion: 3, gapReasons: reasons },
        withdrawn,
        ctx,
      ),
    ).toEqual({ ok: false, error: 'gap_reason_required', lineIds: [done] })
  })

  it('refuses before 1 December, a stale version and a closed plan', () => {
    const input = { expectedVersion: 3, gapReasons: reasons }
    expect(closePlan(plan, input, facts, at('2027-11-30'))).toEqual({
      ok: false,
      error: 'too_early',
    })
    expect(
      closePlan(plan, { ...input, expectedVersion: 2 }, facts, ctx),
    ).toEqual({ ok: false, error: 'stale' })
    expect(
      closePlan({ ...plan, closedAt: ctx.now }, input, facts, ctx),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})

describe('reopenPlan (AC-16)', () => {
  const closed = { ...plan, closedAt: new Date('2027-12-05T11:00:00Z') }
  const ctx = at('2027-12-10')

  it('clears the close and writes plan_reopened with the reason', () => {
    expect(
      reopenPlan(
        closed,
        { expectedVersion: 3, reason: 'Glemte en linje' },
        ctx,
      ),
    ).toEqual({
      ok: true,
      value: {
        updatePlan: {
          version: 3,
          set: { closedAt: undefined, closedByMemberId: undefined },
        },
        events: [{ kind: 'plan_reopened', reason: 'Glemte en linje' }],
      },
    })
  })

  it('is an empty change on an open plan, and refuses stale or no reason', () => {
    expect(
      reopenPlan(plan, { expectedVersion: 1, reason: 'Igjen' }, ctx),
    ).toEqual({ ok: true, value: { events: [] } })
    expect(
      reopenPlan(closed, { expectedVersion: 2, reason: 'Igjen' }, ctx),
    ).toEqual({ ok: false, error: 'stale' })
    expect(reopenPlan(closed, { expectedVersion: 3, reason: '' }, ctx)).toEqual(
      { ok: false, error: 'reason_required' },
    )
  })
})

describe('the frozen plan (AC-16)', () => {
  const closed = { ...plan, closedAt: new Date('2027-12-05T11:00:00Z') }
  const ctx = at('2027-12-10')

  it('refuses every write to the plan, its lines and their record', () => {
    const member = {
      role: 'teacher' as const,
      status: 'active' as const,
      employmentStatus: 'active' as const,
    }
    expect(
      addLine(
        closed,
        {
          id: planned,
          memberId: teacherId,
          kind: 'both',
          classCode: undefined,
          topic: 'Ny',
          when: 'month',
          fromMonth: 12,
          toMonth: undefined,
          purpose: 'routine',
          comment: undefined,
          reason: 'Glemt',
        },
        { member, classOffered: true },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      changeLine(
        closed,
        line(planned),
        {
          expectedVersion: 1,
          kind: 'control',
          classCode: undefined,
          topic: 'Årlig oppfølging',
          when: 'month',
          fromMonth: 12,
          toMonth: undefined,
          purpose: 'routine',
          comment: undefined,
          reason: 'Glemt',
        },
        { classOffered: true },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      addExecution(
        closed,
        line(planned),
        {
          id: done,
          doneOn: '2027-12-09',
          method: 'conversation',
          note: 'Samtale',
          coPresentMemberId: undefined,
        },
        { teacher: active, coPresent: undefined },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      savePlanMethod(
        closed,
        { expectedVersion: 3, method: 'Ny tekst', reason: 'Glemt' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      moveLock(closed, { expectedVersion: 3, lockOn: '2027-12-20' }, ctx),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      removeLine(
        closed,
        line(planned),
        { expectedVersion: 1, reason: 'Glemt' },
        { executions: [] },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      withdrawExecution(
        closed,
        {
          id: done,
          lineId: planned,
          doneOn: '2027-03-10',
          method: 'conversation',
          hospiteringCaseId: undefined,
          note: 'Samtale',
          performedByMemberId: leader,
          coPresentMemberId: undefined,
          teacherConfirmedAt: undefined,
          withdrawnAt: undefined,
          withdrawnReason: undefined,
          version: 1,
        },
        { expectedVersion: 1, reason: 'Feil' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      countHospitering(
        closed,
        line(planned),
        { id: done, caseId: removed, note: 'Hospitering' },
        {
          hospitering: {
            id: removed,
            type: 'hospitering',
            category: 'leader',
            stage: 'closed',
            dueOn: '2027-12-01',
            observerIds: [leader],
            observedId: teacherId,
          },
          activeLeaderId: leader,
          counted: false,
          teacher: active,
          coPresent: undefined,
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})
