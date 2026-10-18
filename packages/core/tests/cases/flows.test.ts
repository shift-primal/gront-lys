import { describe, expect, it } from 'vitest'
import type { CaseContext, CaseState } from '../../src/cases/case.ts'
import {
  addAffectedPerson,
  affectedSuggestion,
  deviationReport,
  moveWithNote,
  partyMemberIds,
  saveDeviationDocument,
} from '../../src/cases/flows.ts'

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
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 3,
    },
    area: undefined,
    sections: [],
    people: [{ memberId: teacher, role: 'reporter' }],
  }
}

const conclusion = {
  key: 'conclusion',
  content: { text: 'Bekreftet etter samtale.', outcome: 'confirmed' },
  version: 1,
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
        category: 'near_miss',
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
    expect(result.value.sections?.[0]).toEqual({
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
      {
        id: caseId,
        title: 'T',
        text: 'X',
        reporterMemberId: teacher,
        category: 'other',
      },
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
        category: 'other',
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
      { ...state('handling', 'in_progress'), sections: [conclusion] },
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

  it('refuses a close with no conclusion or no reason before the note, writing nothing (spec 0018, AC-11)', () => {
    const note = { id: noteId, text: 'Tatt opp på møtet.' }
    const close = { kind: 'step', to: 'closed' } as const
    expect(
      moveWithNote(
        state('handling', 'in_progress'),
        { target: close, expectedVersion: 3, note },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_required' })
    expect(
      moveWithNote(
        state('reported', 'new'),
        { target: close, expectedVersion: 3, note },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    const unhandled = moveWithNote(
      state('reported', 'new'),
      { target: close, expectedVersion: 3, reason: ' Meldt to ganger ', note },
      ctx,
    )
    expect(unhandled.ok && unhandled.value.events).toMatchObject([
      { kind: 'closed', reason: 'Meldt to ganger' },
      { kind: 'note_added' },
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

describe('deviationReport with the spec 0018 fields (AC-3)', () => {
  const colleague = '0199a1b2-0000-7000-8000-00000000000c'
  const asTeacher = {
    now,
    actor: { kind: 'member', memberId: teacher },
  } as const
  const report = {
    id: caseId,
    title: 'Bil 3 fikk en bulk',
    text: 'Rygget inn i en stolpe.',
    reporterMemberId: teacher,
    activeLeaderId: leader,
    category: 'vehicle_incident',
  }

  it('writes the category on the case and the details in the description', () => {
    const result = deviationReport(
      {
        ...report,
        occurredOn: '2026-10-02',
        foundBy: 'own_observation',
        vehicle: 'Bil 3',
        suggestedAffectedMemberId: colleague,
        suggested: { status: 'active', role: 'teacher' },
      },
      asTeacher,
    )
    expect(result.ok && result.value.insert?.category).toBe('vehicle_incident')
    expect(result.ok && result.value.sections?.[0]?.content).toEqual({
      text: 'Rygget inn i en stolpe.',
      occurredOn: '2026-10-02',
      foundBy: 'own_observation',
      vehicle: 'Bil 3',
      suggestedAffectedMemberId: colleague,
    })
  })

  it('needs a category, and refuses one deviations do not list', () => {
    expect(
      deviationReport({ ...report, category: undefined }, asTeacher),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      deviationReport({ ...report, category: 'speeding' }, asTeacher),
    ).toEqual({ ok: false, error: 'invalid_category' })
  })

  it('drops a vehicle when the category is not a vehicle incident', () => {
    const result = deviationReport(
      { ...report, category: 'equipment', vehicle: 'Bil 3' },
      asTeacher,
    )
    expect(result.ok && result.value.sections?.[0]?.content).toEqual({
      text: 'Rygget inn i en stolpe.',
    })
  })

  it('refuses a date after today in Europe/Oslo, by the clock it is given', () => {
    expect(
      deviationReport({ ...report, occurredOn: '2026-10-04' }, asTeacher),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(
      deviationReport({ ...report, occurredOn: '2026-10-03' }, asTeacher).ok,
    ).toBe(true)
    // 22.30 UTC is already the next day in Oslo.
    const lateEvening = {
      ...asTeacher,
      now: new Date('2026-10-03T22:30:00Z'),
    }
    expect(
      deviationReport({ ...report, occurredOn: '2026-10-04' }, lateEvening).ok,
    ).toBe(true)
  })

  it('takes only an active teaching member as the suggested teacher, yourself included', () => {
    const suggest = (suggested?: {
      status: 'active' | 'deactivated'
      role: 'teacher' | 'office' | 'faglig_leder' | 'deputy_lead'
    }) =>
      deviationReport(
        { ...report, suggestedAffectedMemberId: colleague, suggested },
        asTeacher,
      )
    expect(suggest()).toEqual({ ok: false, error: 'member_not_found' })
    expect(suggest({ status: 'deactivated', role: 'teacher' })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(suggest({ status: 'active', role: 'office' })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(suggest({ status: 'active', role: 'faglig_leder' }).ok).toBe(true)
    expect(suggest({ status: 'active', role: 'deputy_lead' }).ok).toBe(true)
    expect(
      deviationReport(
        {
          ...report,
          suggestedAffectedMemberId: teacher,
          suggested: { status: 'active', role: 'teacher' },
        },
        asTeacher,
      ).ok,
    ).toBe(true)
  })
})

describe('saveDeviationDocument (spec 0018, AC-4)', () => {
  const colleague = '0199a1b2-0000-7000-8000-00000000000c'
  const saved: CaseState = {
    ...state('reported', 'new'),
    sections: [
      {
        key: 'description',
        content: { text: 'Før', suggestedAffectedMemberId: colleague },
        version: 2,
      },
    ],
  }
  const asTeacher = {
    now,
    actor: { kind: 'member', memberId: teacher },
  } as const

  it('saves the details as a new version of the description', () => {
    const result = saveDeviationDocument(
      saved,
      {
        key: 'description',
        content: { text: 'Etter', occurredOn: '2026-10-01', foundBy: 'other' },
        expectedVersion: 2,
      },
      asTeacher,
    )
    expect(result.ok && result.value.sections?.[0]).toEqual({
      key: 'description',
      content: { text: 'Etter', occurredOn: '2026-10-01', foundBy: 'other' },
      expectedVersion: 2,
    })
  })

  it('refuses a date after today, and content the schema refuses', () => {
    expect(
      saveDeviationDocument(
        saved,
        {
          key: 'description',
          content: { text: 'X', occurredOn: '2026-10-04' },
          expectedVersion: 2,
        },
        asTeacher,
      ),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(
      saveDeviationDocument(
        saved,
        {
          key: 'description',
          content: { text: 'X', foundBy: 'rumour' },
          expectedVersion: 2,
        },
        asTeacher,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('keeps a saved suggestion whose member left, and checks a new one', () => {
    const keep = saveDeviationDocument(
      saved,
      {
        key: 'description',
        content: { text: 'Ny tekst', suggestedAffectedMemberId: colleague },
        expectedVersion: 2,
        suggested: { status: 'deactivated', role: 'teacher' },
      },
      asTeacher,
    )
    expect(keep.ok).toBe(true)
    expect(
      saveDeviationDocument(
        saved,
        {
          key: 'description',
          content: { text: 'X', suggestedAffectedMemberId: leader },
          expectedVersion: 2,
          suggested: { status: 'active', role: 'office' },
        },
        asTeacher,
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('keeps a vehicle whatever the category (it is never cleared for them)', () => {
    const result = saveDeviationDocument(
      { ...saved, case: { ...saved.case, category: 'equipment' } },
      {
        key: 'description',
        content: { text: 'X', vehicle: 'Bil 3' },
        expectedVersion: 2,
      },
      asTeacher,
    )
    expect(result.ok && result.value.sections?.[0]?.content).toEqual({
      text: 'X',
      vehicle: 'Bil 3',
    })
  })
})

describe('saveDeviationDocument for "Parter" (spec 0018, AC-8)', () => {
  const colleague = '0199a1b2-0000-7000-8000-00000000000c'
  const gone = '0199a1b2-0000-7000-8000-00000000000d'
  const handling = state('handling', 'in_progress')
  const content = {
    parties: [
      { role: 'other_teacher', memberId: colleague },
      { role: 'affected_teacher', memberId: gone },
      { role: 'student', label: 'E-4821' },
    ],
  }

  it('saves parties whose members are active or deactivated, anonymised included', () => {
    const result = saveDeviationDocument(
      handling,
      {
        key: 'parties',
        content,
        partyMembers: {
          [colleague]: { status: 'active' },
          [gone]: { status: 'deactivated' },
        },
      },
      ctx,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.sections?.[0]).toEqual({
      key: 'parties',
      content,
      expectedVersion: undefined,
    })
    // A party is never a person on the case.
    expect(result.value.addPeople).toBeUndefined()
  })

  it('answers member_not_found for a member the edge did not find, or one only invited', () => {
    expect(
      saveDeviationDocument(
        handling,
        {
          key: 'parties',
          content,
          partyMembers: { [colleague]: { status: 'active' } },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
    expect(
      saveDeviationDocument(
        handling,
        {
          key: 'parties',
          content,
          partyMembers: {
            [colleague]: { status: 'invited' },
            [gone]: { status: 'deactivated' },
          },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('answers invalid_content for a label on a member party or a member on a student', () => {
    for (const party of [
      { role: 'other_teacher', label: 'Kari' },
      { role: 'student', memberId: colleague },
    ]) {
      expect(
        saveDeviationDocument(
          handling,
          { key: 'parties', content: { parties: [party] }, partyMembers: {} },
          ctx,
        ),
      ).toEqual({ ok: false, error: 'invalid_content' })
    }
  })

  it('saves the assessment and the conclusion through the same path', () => {
    expect(
      saveDeviationDocument(
        handling,
        {
          key: 'assessment',
          content: {
            text: 'Rutinen ble ikke fulgt',
            finding: 'deviation',
            immediateAction: true,
          },
        },
        ctx,
      ).ok,
    ).toBe(true)
    expect(
      saveDeviationDocument(
        handling,
        { key: 'conclusion', content: { text: 'Ferdig', outcome: 'x' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
    // An entries section never saves as a document.
    expect(
      saveDeviationDocument(
        handling,
        { key: 'statements', content: { text: 'x', givenBy: 'office' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'wrong_section_kind' })
  })
})

describe('partyMemberIds', () => {
  it('reads the member ids of any shape, and nothing from content that is no list', () => {
    expect(
      partyMemberIds({
        parties: [
          { role: 'office', memberId: 'a' },
          { role: 'student', label: 'E-1' },
          null,
          { memberId: 3 },
        ],
      }),
    ).toEqual(['a'])
    expect(partyMemberIds(undefined)).toEqual([])
    expect(partyMemberIds({ parties: 'x' })).toEqual([])
  })
})

describe('addAffectedPerson (spec 0018, AC-5)', () => {
  const colleague = '0199a1b2-0000-7000-8000-00000000000c'
  const reported = state('reported', 'new')

  it('adds an active teaching member as affected, with its event', () => {
    const result = addAffectedPerson(
      reported,
      {
        memberId: colleague,
        member: { status: 'active', role: 'deputy_lead' },
      },
      ctx,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.addPeople).toEqual([
      { memberId: colleague, role: 'affected' },
    ])
    expect(result.value.events).toMatchObject([
      {
        kind: 'person_added',
        body: { memberId: colleague, role: 'affected' },
      },
    ])
  })

  it('lets the reporter be affected too', () => {
    const result = addAffectedPerson(
      reported,
      { memberId: teacher, member: { status: 'active', role: 'teacher' } },
      ctx,
    )
    expect(result.ok && result.value.addPeople).toEqual([
      { memberId: teacher, role: 'affected' },
    ])
  })

  it('refuses a deactivated member, an office member and none, as member_not_found', () => {
    for (const member of [
      { status: 'deactivated', role: 'teacher' },
      { status: 'active', role: 'office' },
      undefined,
    ] as const) {
      expect(
        addAffectedPerson(reported, { memberId: colleague, member }, ctx),
      ).toEqual({ ok: false, error: 'member_not_found' })
    }
  })

  it('writes nothing when the member is already affected', () => {
    const already: CaseState = {
      ...reported,
      people: [...reported.people, { memberId: colleague, role: 'affected' }],
    }
    expect(
      addAffectedPerson(
        already,
        { memberId: colleague, member: { status: 'active', role: 'teacher' } },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })
})

describe('affectedSuggestion (spec 0018, AC-5)', () => {
  const colleague = '0199a1b2-0000-7000-8000-00000000000c'
  const description = { text: 'X', suggestedAffectedMemberId: colleague }

  it('offers an active suggested member who is not yet affected', () => {
    expect(
      affectedSuggestion({
        description,
        people: [{ memberId: teacher, role: 'reporter' }],
        suggested: { status: 'active' },
      }),
    ).toBe(colleague)
  })

  it('offers nothing once added, for a member who left, or with no suggestion', () => {
    expect(
      affectedSuggestion({
        description,
        people: [{ memberId: colleague, role: 'affected' }],
        suggested: { status: 'active' },
      }),
    ).toBeUndefined()
    expect(
      affectedSuggestion({
        description,
        people: [],
        suggested: { status: 'deactivated' },
      }),
    ).toBeUndefined()
    expect(
      affectedSuggestion({
        description: { text: 'X' },
        people: [],
        suggested: { status: 'active' },
      }),
    ).toBeUndefined()
  })

  it('still offers a member who is on the case in another role', () => {
    expect(
      affectedSuggestion({
        description,
        people: [{ memberId: colleague, role: 'reporter' }],
        suggested: { status: 'active' },
      }),
    ).toBe(colleague)
  })
})
