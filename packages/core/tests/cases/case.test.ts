import { describe, expect, it } from 'vitest'
import {
  addEntry,
  addNote,
  addPerson,
  type CaseContext,
  type CaseEvent,
  type CaseRow,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  createCase,
  isEmptyChange,
  moveNeeds,
  redact,
  redactable,
  removePerson,
  reopen,
  saveSection,
} from '../../src/cases/case.ts'
import { deviation } from '../../src/cases/types/deviation.ts'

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
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 3,
      ...extra,
    },
    area: undefined,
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
  const base = {
    id: caseId,
    type: 'deviation',
    title: 'Ny sak',
    category: 'near_miss',
  }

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
      changeStep(
        state(),
        { to: 'closed', expectedVersion: 3, reason: 'Meldt to ganger' },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      value: {
        patch: {
          expectedVersion: 3,
          values: { stage: 'closed', closedAt: now },
        },
        events: [
          {
            kind: 'closed',
            reason: 'Meldt to ganger',
            body: { from: 'reported', to: 'closed' },
          },
        ],
      },
    })
  })
})

describe('changeStep, closing a deviation (spec 0018, AC-11)', () => {
  const handling = state({ stage: 'in_progress', step: 'handling' })
  const conclusion = {
    key: 'conclusion',
    content: { text: 'Bekreftet etter samtale.', outcome: 'confirmed' },
    version: 1,
  }

  it('needs a saved conclusion to close from handling, and writes nothing without one', () => {
    expect(
      changeStep(handling, { to: 'closed', expectedVersion: 3 }, ctx),
    ).toEqual({ ok: false, error: 'section_required' })
    // Another section saved is not the conclusion.
    expect(
      changeStep(
        {
          ...handling,
          sections: [{ ...conclusion, key: 'assessment' }],
        },
        { to: 'closed', expectedVersion: 3 },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_required' })
    expect(
      changeStep(
        { ...handling, sections: [conclusion] },
        { to: 'closed', expectedVersion: 3 },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      value: { events: [{ kind: 'closed', reason: undefined }] },
    })
  })

  it('counts a redacted snapshot as saved, since its row is still there', () => {
    expect(
      changeStep(
        { ...handling, sections: [{ ...conclusion, content: {} }] },
        { to: 'closed', expectedVersion: 3 },
        ctx,
      ),
    ).toMatchObject({ ok: true })
  })

  it('needs a reason, not a conclusion, to close straight from reported', () => {
    expect(
      changeStep(state(), { to: 'closed', expectedVersion: 3 }, ctx),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      changeStep(
        state(),
        { to: 'closed', expectedVersion: 3, reason: '   ' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
  })

  it('asks for nothing more to start handling', () => {
    expect(
      changeStep(state(), { to: 'handling', expectedVersion: 3 }, ctx),
    ).toMatchObject({ ok: true })
  })

  it('checks the move first, then the section, then the reason', () => {
    expect(
      changeStep(handling, { to: 'reported', expectedVersion: 3 }, ctx),
    ).toEqual({ ok: false, error: 'invalid_transition' })
    // A reason does not stand in for the conclusion.
    expect(
      changeStep(
        handling,
        { to: 'closed', expectedVersion: 3, reason: 'Ferdig' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_required' })
  })

  it('closes again after a reopen with the conclusion kept, no new save needed', () => {
    const reopened = reopen(
      { ...closed, sections: [conclusion] },
      { expectedVersion: 3, reason: 'Ny opplysning' },
      ctx,
    )
    expect(reopened).toMatchObject({
      ok: true,
      value: { patch: { values: { step: 'handling' } } },
    })
    expect(reopened.ok && reopened.value.sections?.[0]).toBeUndefined()
    expect(
      changeStep(
        { ...handling, sections: [conclusion] },
        { to: 'closed', expectedVersion: 4 },
        ctx,
      ),
    ).toMatchObject({ ok: true })
  })
})

describe('moveNeeds (spec 0018, AC-11)', () => {
  it('names the missing section and whether the move needs a reason', () => {
    expect(
      moveNeeds(deviation, { from: 'handling', to: 'closed' }, []),
    ).toEqual({
      missingSection: 'conclusion',
      reasonForSection: false,
      reason: false,
    })
    expect(
      moveNeeds(deviation, { from: 'handling', to: 'closed' }, [
        'description',
        'conclusion',
      ]),
    ).toEqual({
      missingSection: undefined,
      reasonForSection: false,
      reason: false,
    })
    expect(
      moveNeeds(deviation, { from: 'reported', to: 'closed' }, []),
    ).toEqual({
      missingSection: undefined,
      reasonForSection: false,
      reason: true,
    })
    expect(
      moveNeeds(deviation, { from: 'reported', to: 'handling' }, []),
    ).toEqual({
      missingSection: undefined,
      reasonForSection: false,
      reason: false,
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

const cancelled = state({
  stage: 'cancelled',
  step: 'cancelled',
  closedAt: now,
})
const noteId = '0199a1b2-0000-7000-8000-000000000200'
const system: CaseContext = { now, actor: { kind: 'system' } }

describe('createCase, owner and reporter (AC-3, AC-16, AC-18)', () => {
  const base = {
    id: caseId,
    type: 'deviation',
    title: 'Ny sak',
    category: 'near_miss',
  }

  it('lets an active given owner win over the leader, and keeps the id the caller made', () => {
    const change = createCase(
      {
        ...base,
        ownerMemberId: teacher,
        owner: { status: 'active' },
        activeLeaderId: leader,
      },
      ctx,
    )
    expect(change).toMatchObject({
      ok: true,
      value: { insert: { id: caseId, ownerMemberId: teacher } },
    })
  })

  it('refuses a given owner the edge found no member for', () => {
    expect(createCase({ ...base, ownerMemberId: teacher }, ctx)).toEqual({
      ok: false,
      error: 'owner_not_active',
    })
  })

  it('writes no reporter row for a system create, and the created event names the owner', () => {
    const change = createCase(
      { ...base, severity: 'high', activeLeaderId: leader },
      system,
    )
    expect(change.ok && change.value.addPeople).toEqual([])
    expect(change.ok && change.value.events).toEqual([
      {
        kind: 'created',
        actor: { kind: 'system' },
        body: {
          title: 'Ny sak',
          step: 'reported',
          severity: 'high',
          classCode: undefined,
          dueOn: undefined,
          category: 'near_miss',
          ownerMemberId: leader,
          audience: 'standard',
        },
      },
    ])
  })
})

describe('changeStep, cancel and reopen details (AC-4, AC-5, AC-6)', () => {
  it('writes step_changed and leaves closed_at alone on a move that does not close', () => {
    const change = changeStep(
      state(),
      { to: 'handling', expectedVersion: 3 },
      ctx,
    )
    expect(change.ok && change.value.patch).toEqual({
      expectedVersion: 3,
      values: { step: 'handling', stage: 'in_progress' },
    })
    expect(change.ok && change.value.events[0]?.kind).toBe('step_changed')
  })

  it('cancels into the type’s cancelled step with closed_at and the trimmed reason', () => {
    expect(
      cancel(state(), { expectedVersion: 3, reason: '  Duplikat ' }, ctx),
    ).toEqual({
      ok: true,
      value: {
        patch: {
          expectedVersion: 3,
          values: { step: 'cancelled', stage: 'cancelled', closedAt: now },
        },
        events: [
          {
            kind: 'cancelled',
            actor: ctx.actor,
            reason: 'Duplikat',
            body: { from: 'reported', to: 'cancelled' },
          },
        ],
      },
    })
  })

  it('freezes a cancelled case just like a closed one', () => {
    expect(
      changeStep(cancelled, { to: 'handling', expectedVersion: 3 }, ctx),
    ).toEqual({ ok: false, error: 'case_frozen' })
    expect(
      cancel(cancelled, { expectedVersion: 3, reason: 'Igjen' }, ctx),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })
})

describe('changeFields details (AC-5, AC-18)', () => {
  it('clears a field set to null, and the patch sets that column to null', () => {
    const change = changeFields(
      state({ severity: 'high', classCode: 'B' }),
      { expectedVersion: 3, severity: null, classCode: null },
      ctx,
    )
    expect(change.ok && change.value.patch?.values).toEqual({
      severity: undefined,
      classCode: undefined,
    })
    expect(change.ok && change.value.patch?.values).toHaveProperty('severity')
    expect(change.ok && change.value.events.map((e) => e.body)).toEqual([
      { from: 'high', to: undefined },
      { from: 'B', to: undefined },
    ])
  })

  it('writes due_set with no reason for a first due date', () => {
    const change = changeFields(
      state(),
      { expectedVersion: 3, dueOn: '2026-10-05', reason: 'Ikke brukt' },
      ctx,
    )
    expect(change.ok && change.value.events).toEqual([
      { kind: 'due_set', actor: ctx.actor, body: { to: '2026-10-05' } },
    ])
  })

  it('counts a blank reason as missing when a set due date moves', () => {
    expect(
      changeFields(
        state({ dueOn: '2026-10-05' }),
        { expectedVersion: 3, dueOn: '2026-10-09', reason: '   ' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
  })

  it('keeps the current owner without needing a status for them', () => {
    expect(
      changeFields(state(), { expectedVersion: 3, ownerMemberId: leader }, ctx),
    ).toEqual({ ok: true, value: { events: [] } })
  })
})

describe('addNote (AC-9, AC-11)', () => {
  it('carries the form’s id and the trimmed text', () => {
    expect(
      addNote(state(), { id: noteId, text: '  Ringte eleven ' }, ctx),
    ).toEqual({
      ok: true,
      value: {
        events: [
          {
            id: noteId,
            kind: 'note_added',
            actor: ctx.actor,
            body: { text: 'Ringte eleven' },
          },
        ],
      },
    })
  })

  it.each([
    ['blank', '   '],
    ['a NUL character', 'før\u0000etter'],
    ['over 4000 characters', 'x'.repeat(4001)],
  ])('refuses a note that is %s', (_label, text) => {
    expect(addNote(state(), { id: noteId, text }, ctx)).toEqual({
      ok: false,
      error: 'invalid_content',
    })
  })

  it('refuses a note on a closed case', () => {
    expect(addNote(closed, { id: noteId, text: 'Sent' }, ctx)).toEqual({
      ok: false,
      error: 'case_frozen',
    })
  })
})

describe('saveSection (AC-9, AC-10)', () => {
  it('snapshots the parsed content, with no expected version on a first save', () => {
    const change = saveSection(
      state(),
      { key: 'description', content: { text: ' Hva skjedde ', extra: 1 } },
      ctx,
    )
    expect(change).toEqual({
      ok: true,
      value: {
        sections: [
          {
            key: 'description',
            content: { text: 'Hva skjedde' },
            expectedVersion: undefined,
          },
        ],
        events: [
          {
            kind: 'section_saved',
            actor: ctx.actor,
            sectionKey: 'description',
            body: { content: { text: 'Hva skjedde' } },
          },
        ],
      },
    })
  })

  it('passes the version the form loaded on to the write', () => {
    const change = saveSection(
      state(),
      { key: 'description', content: { text: 'Andre' }, expectedVersion: 4 },
      ctx,
    )
    expect(change.ok && change.value.sections?.[0]?.expectedVersion).toBe(4)
  })

  it.each([
    ['nope', 'unknown_section'],
    ['constructor', 'unknown_section'],
    ['toString', 'unknown_section'],
    ['facts', 'wrong_section_kind'],
  ])('refuses section %s with %s', (key, error) => {
    expect(saveSection(state(), { key, content: { text: 'x' } }, ctx)).toEqual({
      ok: false,
      error,
    })
  })

  it.each([
    ['empty text', { text: '' }],
    ['no text', {}],
    ['a plain string', 'tekst'],
  ])('refuses content with %s', (_label, content) => {
    expect(saveSection(state(), { key: 'description', content }, ctx)).toEqual({
      ok: false,
      error: 'invalid_content',
    })
  })

  it('refuses a save on a closed case', () => {
    expect(
      saveSection(closed, { key: 'description', content: { text: 'x' } }, ctx),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })
})

describe('addEntry corrections (AC-9)', () => {
  const entryId = '0199a1b2-0000-7000-8000-000000000300'
  const earlier = '0199a1b2-0000-7000-8000-000000000301'
  const good: Pick<CaseEvent, 'caseId' | 'kind' | 'sectionKey' | 'redaction'> =
    {
      caseId,
      kind: 'entry_added',
      sectionKey: 'facts',
      redaction: undefined,
    }
  const correct = (corrected: typeof good | undefined) =>
    addEntry(
      state(),
      {
        id: entryId,
        key: 'facts',
        content: { text: 'Rettet' },
        correctsEventId: earlier,
        corrected,
      },
      ctx,
    )

  it('adds a new entry, never an update, and points a correction back', () => {
    expect(
      addEntry(
        state(),
        { id: entryId, key: 'facts', content: { text: 'Fakta' } },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      value: {
        events: [
          { id: entryId, kind: 'entry_added', correctsEventId: undefined },
        ],
      },
    })
    const corrected = correct(good)
    expect(corrected).toMatchObject({
      ok: true,
      value: { events: [{ kind: 'entry_added', correctsEventId: earlier }] },
    })
    expect(corrected.ok && corrected.value.sections?.[0]).toBeUndefined()
  })

  it.each([
    ['an event the edge did not find', undefined],
    ['an event on another case', { ...good, caseId: entryId }],
    ['an event that is not an entry', { ...good, kind: 'note_added' as const }],
    ['an entry in another section', { ...good, sectionKey: 'other' }],
    [
      'a redacted entry',
      { ...good, redaction: { at: now, byMemberId: leader, reason: 'x' } },
    ],
  ])('refuses a correction of %s', (_label, corrected) => {
    expect(correct(corrected)).toEqual({
      ok: false,
      error: 'invalid_correction',
    })
  })

  it('refuses an entry on a closed case', () => {
    expect(
      addEntry(
        closed,
        { id: entryId, key: 'facts', content: { text: 'x' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })
})

describe('addPerson and removePerson (AC-13, AC-19)', () => {
  it('adds an active or deactivated member in an allowed role, with an event', () => {
    for (const status of ['active', 'deactivated'] as const) {
      expect(
        addPerson(
          state(),
          { memberId: leader, role: 'affected', member: { status } },
          ctx,
        ),
      ).toEqual({
        ok: true,
        value: {
          addPeople: [{ memberId: leader, role: 'affected' }],
          events: [
            {
              kind: 'person_added',
              actor: ctx.actor,
              body: { memberId: leader, role: 'affected' },
            },
          ],
        },
      })
    }
  })

  it('refuses a role the type does not allow before looking at the member', () => {
    expect(
      addPerson(state(), { memberId: leader, role: 'observer' }, ctx),
    ).toEqual({ ok: false, error: 'role_not_allowed' })
  })

  it.each([
    ['not found', undefined],
    ['only invited', { status: 'invited' as const }],
    ['without a login', { status: 'no_login' as const }],
  ])('refuses a member who is %s', (_label, member) => {
    expect(
      addPerson(state(), { memberId: leader, role: 'affected', member }, ctx),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('gives an empty change for a person already on the case in that role', () => {
    const again = addPerson(
      state(),
      { memberId: teacher, role: 'reporter', member: { status: 'active' } },
      ctx,
    )
    expect(again.ok && isEmptyChange(again.value)).toBe(true)
  })

  it('removes a person with an event, but never the reporter', () => {
    const withAffected: CaseState = {
      ...state(),
      people: [...state().people, { memberId: leader, role: 'affected' }],
    }
    expect(
      removePerson(withAffected, { memberId: leader, role: 'affected' }, ctx),
    ).toMatchObject({
      ok: true,
      value: {
        removePeople: [{ memberId: leader, role: 'affected' }],
        events: [{ kind: 'person_removed' }],
      },
    })
    expect(
      removePerson(withAffected, { memberId: teacher, role: 'reporter' }, ctx),
    ).toEqual({ ok: false, error: 'reporter_fixed' })
  })

  it('refuses to remove someone who is not on the case in that role', () => {
    expect(
      removePerson(state(), { memberId: teacher, role: 'affected' }, ctx),
    ).toEqual({ ok: false, error: 'person_not_found' })
  })

  it('refuses both on a closed case', () => {
    expect(
      addPerson(
        closed,
        { memberId: leader, role: 'affected', member: { status: 'active' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
    expect(
      removePerson(closed, { memberId: teacher, role: 'reporter' }, ctx),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })
})

describe('redact (AC-8)', () => {
  const note = {
    kind: 'note_added',
    body: { text: 'Navn på eleven' },
    reason: undefined,
    redaction: undefined,
  } as const

  it('clears the body of a free text event and records who, when and why', () => {
    expect(redact(note, { reason: ' Feil elev ' }, ctx)).toEqual({
      ok: true,
      value: {
        at: now,
        byMemberId: leader,
        reason: 'Feil elev',
        clearsBody: true,
      },
    })
  })

  it('keeps the body of a step change and takes only its reason', () => {
    const event = {
      kind: 'cancelled',
      body: { from: 'reported', to: 'cancelled' },
      reason: 'Eleven het Ola',
      redaction: undefined,
    } as const
    expect(redact(event, { reason: 'Navn' }, ctx)).toMatchObject({
      ok: true,
      value: { clearsBody: false },
    })
  })

  it('refuses an event with no free text: no redactable body and no reason', () => {
    const step = {
      kind: 'step_changed',
      body: { from: 'reported', to: 'handling' },
      reason: undefined,
      redaction: undefined,
    } as const
    expect(redact(step, { reason: 'x' }, ctx)).toEqual({
      ok: false,
      error: 'not_redactable',
    })
  })

  it('refuses a second redaction', () => {
    const done = {
      ...note,
      body: undefined,
      redaction: { at: now, byMemberId: leader, reason: 'x' },
    }
    expect(redact(done, { reason: 'Igjen' }, ctx)).toEqual({
      ok: false,
      error: 'already_redacted',
    })
  })

  it('needs a member actor, before anything else', () => {
    expect(redact(note, { reason: 'x' }, system)).toEqual({
      ok: false,
      error: 'actor_required',
    })
  })

  it('needs a reason that is not blank', () => {
    expect(redact(note, { reason: '  ' }, ctx)).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(redact(note, {}, ctx)).toEqual({
      ok: false,
      error: 'reason_required',
    })
  })
})

describe('redactable (spec 0024, AC-2)', () => {
  const base = { reason: undefined, redaction: undefined } as const

  it('holds for free text and for a reason, the same events redact accepts', () => {
    expect(
      redactable({ ...base, kind: 'note_added', body: { text: 'x' } }),
    ).toBe(true)
    expect(
      redactable({
        ...base,
        kind: 'cancelled',
        body: { from: 'reported', to: 'cancelled' },
        reason: 'Eleven het Ola',
      }),
    ).toBe(true)
  })

  it('is false with nothing left to remove', () => {
    expect(
      redactable({
        ...base,
        kind: 'step_changed',
        body: { from: 'reported', to: 'handling' },
      }),
    ).toBe(false)
    expect(
      redactable({
        kind: 'note_added',
        body: undefined,
        reason: undefined,
        redaction: { at: now, byMemberId: leader, reason: 'x' },
      }),
    ).toBe(false)
  })
})

describe('isEmptyChange', () => {
  it('is true only when a change writes nothing at all', () => {
    expect(isEmptyChange({ events: [] })).toBe(true)
    expect(isEmptyChange({ addPeople: [], removePeople: [], events: [] })).toBe(
      true,
    )
    expect(
      isEmptyChange({ patch: { expectedVersion: 1, values: {} }, events: [] }),
    ).toBe(false)
    expect(
      isEmptyChange({
        addPeople: [{ memberId: leader, role: 'affected' }],
        events: [],
      }),
    ).toBe(false)
  })
})

describe('the category (spec 0018, AC-1)', () => {
  const nearMiss = state({ category: 'near_miss' })

  it('writes it on the case and on the created event', () => {
    const change = createCase(
      {
        id: caseId,
        type: 'deviation',
        title: 'Ny sak',
        category: 'equipment',
        activeLeaderId: leader,
      },
      ctx,
    )
    expect(change.ok && change.value.insert?.category).toBe('equipment')
    expect(change.ok && change.value.events[0]?.body).toMatchObject({
      category: 'equipment',
    })
  })

  it('changes it with category_changed, from and to', () => {
    expect(
      changeFields(
        nearMiss,
        { expectedVersion: 3, category: 'student_incident' },
        ctx,
      ),
    ).toEqual({
      ok: true,
      value: {
        patch: { expectedVersion: 3, values: { category: 'student_incident' } },
        events: [
          {
            kind: 'category_changed',
            actor: ctx.actor,
            body: { from: 'near_miss', to: 'student_incident' },
          },
        ],
      },
    })
  })

  it('sets one on a case from before spec 0018, which has none', () => {
    expect(
      changeFields(state(), { expectedVersion: 3, category: 'other' }, ctx),
    ).toMatchObject({
      ok: true,
      value: {
        events: [{ kind: 'category_changed', body: { to: 'other' } }],
      },
    })
  })

  it('keeps it when left out or unchanged, refuses clearing a required one and an unlisted key', () => {
    expect(changeFields(nearMiss, { expectedVersion: 3 }, ctx)).toEqual({
      ok: true,
      value: { events: [] },
    })
    expect(
      changeFields(
        nearMiss,
        { expectedVersion: 3, category: 'near_miss' },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
    expect(
      changeFields(nearMiss, { expectedVersion: 3, category: null }, ctx),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      changeFields(nearMiss, { expectedVersion: 3, category: 'speeding' }, ctx),
    ).toEqual({ ok: false, error: 'invalid_category' })
  })
})
