import { describe, expect, it } from 'vitest'
import type { CaseContext, CaseState } from '../../src/cases/case.ts'
import { deviationReport, moveWithNote } from '../../src/cases/flows.ts'

const now = new Date('2026-10-03T08:12:00Z')
const leader = '0199a1b2-0000-7000-8000-00000000000a'
const teacher = '0199a1b2-0000-7000-8000-00000000000b'
const caseId = '0199a1b2-0000-7000-8000-000000000001'
const noteId = '0199a1b2-0000-7000-8000-000000000002'
const ctx: CaseContext = { now, actor: { kind: 'member', memberId: leader } }

function state(step: string, stage: CaseState['case']['stage']): CaseState {
  return {
    case: {
      id: caseId,
      type: 'deviation',
      number: 17,
      title: 'Glemte speilkontroll',
      stage,
      step,
      severity: undefined,
      ownerMemberId: leader,
      classCode: undefined,
      dueOn: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 3,
    },
    area: undefined,
    sections: [],
    people: [{ memberId: teacher, role: 'reporter' }],
  }
}

describe('deviationReport (spec 0007, AC-1)', () => {
  it('creates the case, the reporter and the description in one change, created first', () => {
    const result = deviationReport(
      {
        id: caseId,
        title: 'Glemte speilkontroll',
        text: 'Elev E-4821 glemte speilet.',
        reporterMemberId: teacher,
        activeLeaderId: leader,
      },
      { now, actor: { kind: 'member', memberId: teacher } },
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.insert).toMatchObject({
      id: caseId,
      type: 'deviation',
      step: 'reported',
      stage: 'new',
      ownerMemberId: leader,
    })
    expect(result.value.addPeople).toEqual([
      { memberId: teacher, role: 'reporter' },
    ])
    expect(result.value.section).toEqual({
      key: 'description',
      content: { text: 'Elev E-4821 glemte speilet.' },
      expectedVersion: undefined,
    })
    expect(result.value.events.map((e) => e.kind)).toEqual([
      'created',
      'section_saved',
    ])
  })

  it('makes the reporter the owner when the school has no active faglig leder', () => {
    const result = deviationReport(
      { id: caseId, title: 'T', text: 'X', reporterMemberId: teacher },
      { now, actor: { kind: 'member', memberId: teacher } },
    )
    expect(result.ok && result.value.insert?.ownerMemberId).toBe(teacher)
  })

  it('refuses text the description section does not accept', () => {
    const result = deviationReport(
      {
        id: caseId,
        title: 'T',
        text: 'x'.repeat(10001),
        reporterMemberId: teacher,
      },
      ctx,
    )
    expect(result).toEqual({ ok: false, error: 'invalid_content' })
  })
})

describe('moveWithNote (spec 0007, AC-10, AC-11)', () => {
  it('moves the case and adds the note after the step event', () => {
    const result = moveWithNote(
      state('reported', 'new'),
      {
        target: { kind: 'step', to: 'handling' },
        expectedVersion: 3,
        note: { id: noteId, text: '  Ringer læreren i morgen.  ' },
      },
      ctx,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.patch).toEqual({
      expectedVersion: 3,
      values: { step: 'handling', stage: 'in_progress' },
    })
    expect(result.value.events.map((e) => e.kind)).toEqual([
      'step_changed',
      'note_added',
    ])
    expect(result.value.events[1]).toMatchObject({
      id: noteId,
      body: { text: 'Ringer læreren i morgen.' },
    })
  })

  it('closes with a note, since the note is checked on the case as loaded', () => {
    const result = moveWithNote(
      state('handling', 'in_progress'),
      {
        target: { kind: 'step', to: 'closed' },
        expectedVersion: 3,
        note: { id: noteId, text: 'Tatt opp på møtet.' },
      },
      ctx,
    )
    expect(result.ok && result.value.events.map((e) => e.kind)).toEqual([
      'closed',
      'note_added',
    ])
  })

  it('treats a blank note as no note', () => {
    const result = moveWithNote(
      state('reported', 'new'),
      {
        target: { kind: 'step', to: 'handling' },
        expectedVersion: 3,
        note: { id: noteId, text: '   ' },
      },
      ctx,
    )
    expect(result.ok && result.value.events.map((e) => e.kind)).toEqual([
      'step_changed',
    ])
  })

  it('changes nothing when the case is already at the step, so a repeated close answers as done', () => {
    expect(
      moveWithNote(
        state('closed', 'closed'),
        { target: { kind: 'step', to: 'closed' }, expectedVersion: 2 },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses a step the type does not allow, and a note too long, writing nothing', () => {
    expect(
      moveWithNote(
        state('handling', 'in_progress'),
        { target: { kind: 'step', to: 'reported' }, expectedVersion: 3 },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_transition' })
    expect(
      moveWithNote(
        state('reported', 'new'),
        {
          target: { kind: 'step', to: 'handling' },
          expectedVersion: 3,
          note: { id: noteId, text: 'x'.repeat(4001) },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('cancels and reopens with a reason, and takes no note with them', () => {
    const cancelled = moveWithNote(
      state('reported', 'new'),
      { target: { kind: 'cancel' }, expectedVersion: 3, reason: 'Dobbelt' },
      ctx,
    )
    expect(cancelled.ok && cancelled.value.events[0]?.kind).toBe('cancelled')
    expect(
      moveWithNote(
        state('closed', 'closed'),
        { target: { kind: 'reopen' }, expectedVersion: 3 },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      moveWithNote(
        state('closed', 'closed'),
        {
          target: { kind: 'reopen' },
          expectedVersion: 3,
          reason: 'Ny info',
          note: { id: noteId, text: 'Mer' },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })
})
