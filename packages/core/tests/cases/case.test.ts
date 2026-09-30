import { describe, expect, it } from 'vitest'
import {
  type CaseContext,
  type CaseRow,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  createCase,
  reopen,
} from '../../src/cases/case.ts'

const now = new Date('2026-09-30T10:00:00Z')
const leader = '0199a1b2-0000-7000-8000-00000000000a'
const teacher = '0199a1b2-0000-7000-8000-00000000000b'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const ctx: CaseContext = { now, actor: { kind: 'member', memberId: leader } }

function state(extra: Partial<CaseRow> = {}): CaseState {
  return {
    case: {
      id: caseId,
      type: 'deviation',
      number: 1,
      title: 'Glemte speilkontroll',
      stage: 'new',
      step: 'reported',
      severity: undefined,
      ownerMemberId: leader,
      classCode: undefined,
      dueOn: undefined,
      closedAt: undefined,
      version: 3,
      ...extra,
    },
    sections: [],
    people: [{ memberId: teacher, role: 'reporter' }],
  }
}

const closed = state({
  stage: 'closed',
  step: 'closed',
  closedAt: now,
})

describe('createCase (AC-3)', () => {
  const base = { id: caseId, type: 'deviation', title: 'Ny sak' }

  it('owns the case by the active leader, else the reporter, else refuses', () => {
    const byLeader = createCase(
      { ...base, reporterMemberId: teacher, activeLeaderId: leader },
      ctx,
    )
    const byReporter = createCase({ ...base, reporterMemberId: teacher }, ctx)
    expect(byLeader).toMatchObject({
      ok: true,
      value: {
        insert: { ownerMemberId: leader, step: 'reported', stage: 'new' },
        addPeople: [{ memberId: teacher, role: 'reporter' }],
      },
    })
    expect(byReporter).toMatchObject({
      value: { insert: { ownerMemberId: teacher } },
    })
    expect(createCase(base, { now, actor: { kind: 'system' } })).toEqual({
      ok: false,
      error: 'no_owner',
    })
  })

  it('refuses a given owner who is not active (AC-18)', () => {
    expect(
      createCase(
        { ...base, ownerMemberId: teacher, owner: { status: 'deactivated' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'owner_not_active' })
  })
})

describe('changeStep (AC-4)', () => {
  it('moves only along the declared steps and closes with closed_at', () => {
    expect(
      changeStep(state(), { to: 'cancelled', expectedVersion: 3 }, ctx),
    ).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    expect(
      changeStep(state(), { to: 'closed', expectedVersion: 3 }, ctx),
    ).toMatchObject({
      ok: true,
      value: {
        patch: {
          expectedVersion: 3,
          values: { stage: 'closed', closedAt: now },
        },
        events: [{ kind: 'closed', body: { from: 'reported', to: 'closed' } }],
      },
    })
  })
})

describe('cancel and reopen (AC-5, AC-6)', () => {
  it('needs a reason for both', () => {
    expect(cancel(state(), { expectedVersion: 3, reason: '  ' }, ctx)).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(reopen(closed, { expectedVersion: 3 }, ctx)).toEqual({
      ok: false,
      error: 'reason_required',
    })
  })

  it('reopens a closed or cancelled case to the reopen step and clears closed_at', () => {
    const cancelled = state({
      stage: 'cancelled',
      step: 'cancelled',
      closedAt: now,
    })
    for (const frozen of [closed, cancelled]) {
      expect(
        reopen(frozen, { expectedVersion: 3, reason: 'Ny info' }, ctx),
      ).toMatchObject({
        ok: true,
        value: {
          patch: {
            values: {
              step: 'handling',
              stage: 'in_progress',
              closedAt: undefined,
            },
          },
          events: [{ kind: 'reopened', reason: 'Ny info' }],
        },
      })
    }
    expect(reopen(state(), { expectedVersion: 3, reason: 'x' }, ctx)).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
  })

  it('freezes a closed case for every other change', () => {
    const results = [
      changeStep(closed, { to: 'handling', expectedVersion: 3 }, ctx),
      cancel(closed, { expectedVersion: 3, reason: 'x' }, ctx),
      changeFields(closed, { expectedVersion: 3, title: 'Ny' }, ctx),
    ]
    expect(results.map((r) => !r.ok && r.error)).toEqual([
      'case_frozen',
      'case_frozen',
      'case_frozen',
    ])
  })
})

describe('changeFields (AC-3, AC-5, AC-18)', () => {
  it('writes one event per changed field and nothing when nothing changed', () => {
    const change = changeFields(
      state(),
      {
        expectedVersion: 3,
        title: 'Ny tittel',
        severity: 'high',
        dueOn: '2026-10-05',
      },
      ctx,
    )
    expect(change).toMatchObject({
      ok: true,
      value: {
        patch: {
          values: { title: 'Ny tittel', severity: 'high', dueOn: '2026-10-05' },
        },
        events: [
          {
            kind: 'title_changed',
            body: { from: 'Glemte speilkontroll', to: 'Ny tittel' },
          },
          { kind: 'severity_changed', body: { to: 'high' } },
          { kind: 'due_set', body: { to: '2026-10-05' } },
        ],
      },
    })
    expect(
      changeFields(
        state(),
        { expectedVersion: 3, title: 'Glemte speilkontroll' },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('needs a reason to move or clear a set due date, and puts it only there', () => {
    const due = state({ dueOn: '2026-10-05' })
    expect(changeFields(due, { expectedVersion: 3, dueOn: null }, ctx)).toEqual(
      {
        ok: false,
        error: 'reason_required',
      },
    )
    const moved = changeFields(
      due,
      {
        expectedVersion: 3,
        dueOn: '2026-10-09',
        severity: 'low',
        reason: 'Venter på svar',
      },
      ctx,
    )
    expect(moved.ok && moved.value.events).toEqual([
      {
        kind: 'severity_changed',
        actor: ctx.actor,
        body: { from: undefined, to: 'low' },
      },
      {
        kind: 'due_changed',
        actor: ctx.actor,
        reason: 'Venter på svar',
        body: { from: '2026-10-05', to: '2026-10-09' },
      },
    ])
  })

  it('refuses an owner who is not active', () => {
    expect(
      changeFields(
        state(),
        { expectedVersion: 3, ownerMemberId: teacher },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'owner_not_active' })
    expect(
      changeFields(
        state(),
        {
          expectedVersion: 3,
          ownerMemberId: teacher,
          owner: { status: 'active' },
        },
        ctx,
      ),
    ).toMatchObject({ value: { events: [{ kind: 'owner_changed' }] } })
  })
})
