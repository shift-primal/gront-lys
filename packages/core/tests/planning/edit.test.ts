import { describe, expect, it } from 'vitest'
import {
  changeLine,
  hasFreeText,
  moveLock,
  type PlanEventRow,
  redactPlanEvent,
  removeLine,
  savePlanMethod,
} from '../../src/planning/edit.ts'
import type { PlanCtx, PlanLineRow, PlanRow } from '../../src/planning/plan.ts'

// Spec 0025, milestone 2: the lock date and reasons (AC-4), the history a change leaves (AC-5),
// changing and removing a line (AC-6), and what may be redacted (AC-5).

const leader = '00000000-0000-4000-8000-000000000001'
const teacherId = '00000000-0000-4000-8000-000000000002'
const planId = '00000000-0000-4000-8000-0000000000a1'
const lineId = '00000000-0000-4000-8000-0000000000b1'
const eventId = '00000000-0000-4000-8000-0000000000e1'

// Noon in Oslo, so the day is the same in UTC.
const at = (day: string): PlanCtx => ({
  now: new Date(`${day}T11:00:00Z`),
  actor: leader,
})

const plan: PlanRow = {
  id: planId,
  year: 2027,
  lockOn: '2027-01-15',
  method: 'Samtale hver vår',
  closedAt: undefined,
  version: 3,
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
  version: 2,
}

// The line as "Endre linje" opens it: nothing changed yet.
const unchanged = {
  expectedVersion: 2,
  kind: 'guidance',
  classCode: 'B',
  topic: 'Trinn 3',
  when: 'month',
  fromMonth: 3,
  toMonth: undefined,
  purpose: 'routine',
  comment: undefined,
  reason: undefined,
} as const

const offered = { classOffered: true }

describe('the lock date and reasons (AC-4)', () => {
  it('changes a line freely on the lock date, and needs a reason the day after', () => {
    const input = { ...unchanged, topic: 'Kjøring i by' }
    const onLockDay = changeLine(plan, line, input, offered, at('2027-01-15'))
    expect(onLockDay.ok && onLockDay.value.events[0]?.reason).toBeUndefined()
    expect(changeLine(plan, line, input, offered, at('2027-01-16'))).toEqual({
      ok: false,
      error: 'reason_required',
    })
    const withReason = changeLine(
      plan,
      line,
      { ...input, reason: 'Byttet fokus' },
      offered,
      at('2027-01-16'),
    )
    expect(withReason.ok && withReason.value.events[0]?.reason).toBe(
      'Byttet fokus',
    )
  })

  it('keeps no reason given before the lock date', () => {
    const result = changeLine(
      plan,
      line,
      { ...unchanged, topic: 'Kjøring i by', reason: 'Ikke nødvendig' },
      offered,
      at('2027-01-10'),
    )
    expect(result.ok && result.value.events[0]?.reason).toBeUndefined()
  })

  it('moves the lock date only before it has passed, to a day in the year not before today', () => {
    const now = at('2027-01-10')
    expect(
      moveLock(plan, { expectedVersion: 3, lockOn: '2027-02-01' }, now),
    ).toEqual({
      ok: true,
      value: {
        updatePlan: { version: 3, set: { lockOn: '2027-02-01' } },
        events: [
          {
            kind: 'lock_moved',
            body: { lockOn: { from: '2027-01-15', to: '2027-02-01' } },
          },
        ],
      },
    })
    expect(
      moveLock(plan, { expectedVersion: 3, lockOn: '2027-01-09' }, now),
    ).toEqual({ ok: false, error: 'lock_in_past' })
    expect(
      moveLock(plan, { expectedVersion: 3, lockOn: '2028-01-01' }, now),
    ).toEqual({ ok: false, error: 'lock_outside_year' })
    expect(
      moveLock(
        plan,
        { expectedVersion: 3, lockOn: '2027-03-01' },
        at('2027-01-16'),
      ),
    ).toEqual({ ok: false, error: 'plan_locked' })
    expect(
      moveLock(plan, { expectedVersion: 2, lockOn: '2027-02-01' }, now),
    ).toEqual({ ok: false, error: 'stale' })
  })

  it('moving the lock date to the same day writes nothing', () => {
    expect(
      moveLock(
        plan,
        { expectedVersion: 3, lockOn: '2027-01-15' },
        at('2027-01-10'),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('saves the method text with a reason after the lock date', () => {
    const input = { expectedVersion: 3, method: 'Samtale hver høst' }
    expect(
      savePlanMethod(plan, { ...input, reason: undefined }, at('2027-02-01')),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      savePlanMethod(plan, { ...input, reason: 'Ny rutine' }, at('2027-02-01')),
    ).toEqual({
      ok: true,
      value: {
        updatePlan: { version: 3, set: { method: 'Samtale hver høst' } },
        events: [
          {
            kind: 'method_saved',
            body: {
              method: { from: 'Samtale hver vår', to: 'Samtale hver høst' },
            },
            reason: 'Ny rutine',
          },
        ],
      },
    })
    expect(
      savePlanMethod(
        plan,
        { expectedVersion: 3, method: 'Samtale hver vår', reason: undefined },
        at('2027-02-01'),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses every plan edit on a closed plan', () => {
    const closed = { ...plan, closedAt: new Date('2027-12-10T10:00:00Z') }
    const now = at('2027-12-11')
    expect(
      moveLock(closed, { expectedVersion: 3, lockOn: '2027-12-20' }, now),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      savePlanMethod(
        closed,
        { expectedVersion: 3, method: 'Ny', reason: 'Grunn' },
        now,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      changeLine(closed, line, { ...unchanged, topic: 'Ny' }, offered, now),
    ).toEqual({ ok: false, error: 'plan_closed' })
    expect(
      removeLine(
        closed,
        line,
        { expectedVersion: 2, reason: 'Grunn' },
        { executions: [] },
        now,
      ),
    ).toEqual({ ok: false, error: 'plan_closed' })
  })
})

describe('changing a line (AC-6)', () => {
  const now = at('2027-01-10')

  it('records only the fields that changed, each as from and to, the period as both its ends', () => {
    const result = changeLine(
      plan,
      line,
      {
        ...unchanged,
        kind: 'both',
        classCode: undefined,
        when: 'months',
        fromMonth: 3,
        toMonth: 5,
        comment: 'Første år',
      },
      offered,
      now,
    )
    expect(result).toEqual({
      ok: true,
      value: {
        updateLines: [
          {
            id: lineId,
            version: 2,
            set: {
              kind: 'both',
              classCode: undefined,
              periodStart: '2027-03-01',
              periodEnd: '2027-05-31',
              comment: 'Første år',
            },
          },
        ],
        events: [
          {
            kind: 'line_changed',
            lineId,
            body: {
              kind: { from: 'guidance', to: 'both' },
              classCode: { from: 'B', to: null },
              periodStart: { from: '2027-03-01', to: '2027-03-01' },
              periodEnd: { from: '2027-03-31', to: '2027-05-31' },
              comment: { from: null, to: 'Første år' },
            },
            reason: undefined,
          },
        ],
      },
    })
  })

  it('writes nothing when nothing changed, even after the lock date', () => {
    expect(
      changeLine(plan, line, unchanged, offered, at('2027-06-01')),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses a stale version, a removed line and a period it cannot make', () => {
    expect(
      changeLine(
        plan,
        line,
        { ...unchanged, expectedVersion: 1, topic: 'Ny' },
        offered,
        now,
      ),
    ).toEqual({ ok: false, error: 'stale' })
    expect(
      changeLine(
        plan,
        { ...line, removedAt: new Date('2027-01-05T10:00:00Z') },
        { ...unchanged, topic: 'Ny' },
        offered,
        now,
      ),
    ).toEqual({ ok: false, error: 'line_removed' })
    expect(
      changeLine(
        plan,
        line,
        { ...unchanged, when: 'months', fromMonth: 5, toMonth: 3 },
        offered,
        now,
      ),
    ).toEqual({ ok: false, error: 'period_outside_year' })
  })

  it('keeps a class no longer offered, but refuses moving to one', () => {
    const notOffered = { classOffered: false }
    const kept = changeLine(
      plan,
      line,
      { ...unchanged, topic: 'Ny' },
      notOffered,
      now,
    )
    expect(kept.ok).toBe(true)
    expect(
      changeLine(plan, line, { ...unchanged, classCode: 'A' }, notOffered, now),
    ).toEqual({ ok: false, error: 'invalid_class' })
  })
})

describe('removing a line (AC-6)', () => {
  it('sets removed_at to now, with a reason after the lock date', () => {
    const now = at('2027-02-01')
    expect(
      removeLine(
        plan,
        line,
        { expectedVersion: 2, reason: undefined },
        { executions: [] },
        now,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      removeLine(
        plan,
        line,
        { expectedVersion: 2, reason: 'Sluttet på MC' },
        { executions: [] },
        now,
      ),
    ).toEqual({
      ok: true,
      value: {
        updateLines: [{ id: lineId, version: 2, set: { removedAt: now.now } }],
        events: [{ kind: 'line_removed', lineId, reason: 'Sluttet på MC' }],
      },
    })
  })

  it('refuses a line with a counted execution, but not one only withdrawn', () => {
    const now = at('2027-01-10')
    const input = { expectedVersion: 2, reason: undefined }
    expect(
      removeLine(
        plan,
        line,
        input,
        { executions: [{ withdrawnAt: undefined }] },
        now,
      ),
    ).toEqual({ ok: false, error: 'line_has_execution' })
    expect(
      removeLine(
        plan,
        line,
        input,
        { executions: [{ withdrawnAt: new Date('2027-01-05T10:00:00Z') }] },
        now,
      ).ok,
    ).toBe(true)
  })

  it('refuses a line already removed', () => {
    expect(
      removeLine(
        plan,
        { ...line, removedAt: new Date('2027-01-05T10:00:00Z') },
        { expectedVersion: 2, reason: undefined },
        { executions: [] },
        at('2027-01-10'),
      ),
    ).toEqual({ ok: false, error: 'line_removed' })
  })
})

describe('redaction (AC-5)', () => {
  const event = (over: Partial<PlanEventRow>): PlanEventRow => ({
    id: eventId,
    kind: 'line_added',
    body: { topic: 'Trinn 3', comment: null },
    reason: undefined,
    redactedAt: undefined,
    ...over,
  })

  it('offers redaction on kinds with free text, and only while they hold some', () => {
    expect(hasFreeText(event({}))).toBe(true)
    expect(
      hasFreeText(
        event({
          kind: 'line_changed',
          body: { periodEnd: { from: '2027-03-31', to: '2027-05-31' } },
        }),
      ),
    ).toBe(false)
    expect(
      hasFreeText(
        event({
          kind: 'line_changed',
          body: { comment: { from: 'Gammel', to: null } },
        }),
      ),
    ).toBe(true)
    expect(
      hasFreeText(
        event({ kind: 'line_removed', body: undefined, reason: 'X' }),
      ),
    ).toBe(true)
    expect(hasFreeText(event({ kind: 'line_removed', body: undefined }))).toBe(
      false,
    )
    expect(
      hasFreeText(
        event({ kind: 'lock_moved', body: { lockOn: { to: '2027-02-01' } } }),
      ),
    ).toBe(false)
  })

  it('refuses an event already redacted, or one with nothing to redact', () => {
    expect(
      redactPlanEvent(event({ body: undefined, redactedAt: new Date() }), {
        reason: 'Feil',
      }),
    ).toEqual({ ok: false, error: 'already_redacted' })
    expect(
      redactPlanEvent(event({ kind: 'plan_created', body: { year: 2027 } }), {
        reason: 'Feil',
      }),
    ).toEqual({ ok: false, error: 'not_redactable' })
    expect(redactPlanEvent(event({}), { reason: 'Feil' })).toEqual({
      ok: true,
      value: { reason: 'Feil' },
    })
  })
})
