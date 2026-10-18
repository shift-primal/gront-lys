import { describe, expect, it } from 'vitest'
import {
  type CaseContext,
  type CaseEvent,
  type CaseState,
  changeFields,
  changeStep,
  reopen,
} from '../../src/cases/case.ts'
import {
  addMeetingDecision,
  followUpCreate,
  meetingMove,
  meetingSaveMinutes,
} from '../../src/cases/flows.ts'
import {
  decisionSource,
  decisionStates,
  meetingInFuture,
  meetingReopenStep,
  openDecisions,
} from '../../src/cases/meeting.ts'
import { meeting } from '../../src/cases/types/meeting.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const officeId = '0199a1b2-0000-7000-8000-00000000000b'
const teacherId = '0199a1b2-0000-7000-8000-00000000000c'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const otherCaseId = '0199a1b2-0000-7000-8000-000000000101'
const followUpId = '0199a1b2-0000-7000-8000-000000000200'
const d1 = '0199a1b2-0000-7000-8000-0000000000d1'
const d1b = '0199a1b2-0000-7000-8000-0000000000d2'
const d1c = '0199a1b2-0000-7000-8000-0000000000d3'
const d2 = '0199a1b2-0000-7000-8000-0000000000e1'
const newEntryId = '0199a1b2-0000-7000-8000-0000000000f1'

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')
const ctx: CaseContext = { now, actor: { kind: 'member', memberId: leaderId } }
const today = '2026-10-03'

const minutes = { summary: 'Vi gikk gjennom speilrutinene.' }
const plan = { startsAt: '14:30', durationMinutes: 60 }

function stateOf(
  step: 'planned' | 'held' | 'closed' | 'cancelled',
  overrides: Partial<CaseState['case']> = {},
  sections: CaseState['sections'] = [],
): CaseState {
  const stage = meeting.steps[step].stage
  return {
    case: {
      id: caseId,
      type: 'meeting',
      number: 4,
      title: 'Veiledning 3.10.2026',
      stage,
      step,
      severity: undefined,
      ownerMemberId: leaderId,
      classCode: undefined,
      dueOn: today,
      category: 'guidance',
      closedAt: stage === 'closed' ? now : undefined,
      audience: 'standard',
      version: 5,
      ...overrides,
    },
    area: undefined,
    sections: [{ key: 'plan', content: plan, version: 1 }, ...sections],
    people: [
      { memberId: leaderId, role: 'reporter' },
      { memberId: teacherId, role: 'participant' },
    ],
  }
}

const withMinutes = [{ key: 'minutes', content: minutes, version: 1 }]

function decision(
  id: string,
  at: string,
  content: { text?: string; needsFollowUp: boolean },
  overrides: Partial<CaseEvent> = {},
): CaseEvent {
  return {
    id,
    caseId,
    createdAt: new Date(at),
    kind: 'entry_added',
    actor: { kind: 'member', memberId: leaderId },
    sectionKey: 'decisions',
    reason: undefined,
    body: { content: { text: 'Vedtak', ...content } },
    correctsEventId: undefined,
    redaction: undefined,
    ...overrides,
  }
}

const redaction = {
  at: new Date('2026-10-03T11:00:00Z'),
  byMemberId: leaderId,
  reason: 'Navn på elev',
}

describe('meetingInFuture (spec 0020, AC-7)', () => {
  it('is true only for a date after today', () => {
    expect(meetingInFuture({ dueOn: '2026-10-04' }, today)).toBe(true)
    expect(meetingInFuture({ dueOn: today }, today)).toBe(false)
    expect(meetingInFuture({ dueOn: '2026-10-02' }, today)).toBe(false)
    expect(meetingInFuture({ dueOn: undefined }, today)).toBe(false)
  })
})

describe('open decisions (AC-8)', () => {
  it('is open while the current entry needs a follow up and none is linked to its root', () => {
    const entries = [
      decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
      decision(d2, '2026-10-03T10:01:00Z', { needsFollowUp: false }),
    ]
    expect(openDecisions(entries, []).map((d) => d.rootId)).toEqual([d1])
    expect(openDecisions(entries, [d1])).toEqual([])
    const [first, second] = decisionStates(entries, [d1])
    expect(first).toMatchObject({ rootId: d1, linked: true, open: false })
    expect(second).toMatchObject({ rootId: d2, linked: false, open: false })
  })

  it('closes a decision when a correction clears "Trenger tiltak"', () => {
    const entries = [
      decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
      decision(
        d1b,
        '2026-10-03T10:05:00Z',
        { needsFollowUp: false },
        { correctsEventId: d1 },
      ),
    ]
    expect(openDecisions(entries, [])).toEqual([])
  })

  it('takes the later of two forked corrections', () => {
    const entries = [
      decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: false }),
      decision(
        d1c,
        '2026-10-03T10:09:00Z',
        { needsFollowUp: true },
        { correctsEventId: d1 },
      ),
      decision(
        d1b,
        '2026-10-03T10:05:00Z',
        { needsFollowUp: false },
        { correctsEventId: d1 },
      ),
    ]
    const open = openDecisions(entries, [])
    expect(open.map((d) => [d.rootId, d.current.id])).toEqual([[d1, d1c]])
  })

  it('counts a redacted latest entry as open, until a follow up is linked or a leader corrects it', () => {
    const redacted = [
      decision(
        d1,
        '2026-10-03T10:00:00Z',
        { needsFollowUp: false },
        { redaction },
      ),
    ]
    expect(openDecisions(redacted, []).map((d) => d.redacted)).toEqual([true])
    expect(openDecisions(redacted, [d1])).toEqual([])
    const corrected = [
      ...redacted,
      decision(
        d1b,
        '2026-10-03T11:05:00Z',
        { needsFollowUp: false },
        { correctsEventId: d1 },
      ),
    ]
    expect(openDecisions(corrected, [])).toEqual([])
  })
})

describe('decisionSource (AC-9)', () => {
  const entries = [
    decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
    decision(
      d1b,
      '2026-10-03T10:05:00Z',
      { needsFollowUp: true },
      { correctsEventId: d1 },
    ),
    decision(d2, '2026-10-03T10:01:00Z', { needsFollowUp: true }),
  ]

  it('normalises a corrected entry to its root', () => {
    expect(
      decisionSource({
        sourceCaseId: caseId,
        eventId: d1b,
        entries,
        links: [],
      }),
    ).toEqual({ ok: true, value: d1 })
  })

  it('refuses a decision that has its follow up, an event of another case or another section, and an unknown id', () => {
    const refused = { ok: false, error: 'invalid_source' }
    expect(
      decisionSource({
        sourceCaseId: caseId,
        eventId: d1b,
        entries,
        links: [d1],
      }),
    ).toEqual(refused)
    expect(
      decisionSource({
        sourceCaseId: otherCaseId,
        eventId: d2,
        entries,
        links: [],
      }),
    ).toEqual(refused)
    const fact = decision(
      newEntryId,
      '2026-10-03T10:02:00Z',
      { needsFollowUp: true },
      { sectionKey: 'facts' },
    )
    expect(
      decisionSource({
        sourceCaseId: caseId,
        eventId: newEntryId,
        entries: [...entries, fact],
        links: [],
      }),
    ).toEqual(refused)
    expect(
      decisionSource({
        sourceCaseId: caseId,
        eventId: followUpId,
        entries,
        links: [],
      }),
    ).toEqual(refused)
  })
})

describe("the meeting's stepCheck (AC-7, AC-10)", () => {
  const facts = { entries: [], links: [] }

  it('refuses holding or closing a meeting dated after today', () => {
    const future = stateOf('planned', { dueOn: '2026-10-04' }, withMinutes)
    for (const to of ['held', 'closed']) {
      expect(
        changeStep(future, { to, expectedVersion: 5, facts }, ctx),
      ).toEqual({ ok: false, error: 'meeting_in_future' })
    }
  })

  it('reads today in Europe/Oslo from the passed in now', () => {
    // 00:30 on Sunday 4 October in Oslo, still the 3rd in UTC.
    const lateCtx = { ...ctx, now: new Date('2026-10-03T22:30:00Z') }
    const meeting4th = stateOf('planned', { dueOn: '2026-10-04' })
    expect(
      changeStep(meeting4th, { to: 'held', expectedVersion: 5, facts }, lateCtx)
        .ok,
    ).toBe(true)
    expect(
      changeStep(meeting4th, { to: 'held', expectedVersion: 5, facts }, ctx),
    ).toEqual({ ok: false, error: 'meeting_in_future' })
  })

  it('needs the minutes first, then no open decision, to close', () => {
    const held = stateOf('held')
    expect(
      changeStep(held, { to: 'closed', expectedVersion: 5, facts }, ctx),
    ).toEqual({ ok: false, error: 'section_required' })
    const open = {
      entries: [decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true })],
      links: [],
    }
    const written = stateOf('held', {}, withMinutes)
    expect(
      changeStep(
        written,
        { to: 'closed', expectedVersion: 5, facts: open },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'decisions_open' })
    expect(
      changeStep(
        written,
        { to: 'closed', expectedVersion: 5, facts: { ...open, links: [d1] } },
        ctx,
      ).ok,
    ).toBe(true)
    // Straight from planned too.
    expect(
      changeStep(
        stateOf('planned', {}, withMinutes),
        { to: 'closed', expectedVersion: 5, facts },
        ctx,
      ).ok,
    ).toBe(true)
  })

  it('throws when the edge passes no facts', () => {
    expect(() =>
      changeStep(stateOf('planned'), { to: 'held', expectedVersion: 5 }, ctx),
    ).toThrow()
  })
})

describe('reopening a meeting (AC-1, AC-7)', () => {
  it('lands on planned while the date is after today, else on held', () => {
    expect(
      meetingReopenStep(stateOf('cancelled', { dueOn: '2026-10-10' }), today),
    ).toBe('planned')
    expect(meetingReopenStep(stateOf('cancelled'), today)).toBe('held')
    const cancelled = reopen(
      stateOf('cancelled', { dueOn: '2026-10-10' }),
      { expectedVersion: 5, reason: 'Likevel' },
      ctx,
    )
    expect(cancelled.ok && cancelled.value.patch?.values).toMatchObject({
      step: 'planned',
      stage: 'new',
    })
    const closed = reopen(
      stateOf('closed', {}, withMinutes),
      { expectedVersion: 5, reason: 'Mangler et vedtak' },
      ctx,
    )
    expect(closed.ok && closed.value.patch?.values).toMatchObject({
      step: 'held',
      stage: 'in_progress',
    })
    expect(closed.ok && closed.value.events[0]?.body).toEqual({
      from: 'closed',
      to: 'held',
    })
  })
})

describe('meetingMove, "Flytt møtet" (AC-7)', () => {
  const moved = (
    state: CaseState,
    input: Partial<Parameters<typeof meetingMove>[1]> = {},
  ) =>
    meetingMove(
      state,
      {
        expectedVersion: 5,
        expectedPlanVersion: 1,
        dueOn: state.case.dueOn ?? today,
        plan,
        ...input,
      },
      ctx,
    )

  it('saves only the plan when the time or length changes, with no reason', () => {
    const result = moved(stateOf('planned'), {
      plan: { startsAt: '15:00', durationMinutes: 90 },
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.patch).toBeUndefined()
    expect(result.value.sections).toEqual([
      {
        key: 'plan',
        content: { startsAt: '15:00', durationMinutes: 90 },
        expectedVersion: 1,
      },
    ])
    expect(result.value.events.map((e) => e.kind)).toEqual(['section_saved'])
  })

  it('needs a reason for a new date, and writes the due change and the plan in one change', () => {
    const state = stateOf('planned', { dueOn: '2026-10-10' })
    expect(moved(state, { dueOn: '2026-10-12' })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    const result = moved(state, {
      dueOn: '2026-10-12',
      reason: 'Sykdom',
      plan: { startsAt: '09:00', durationMinutes: 60 },
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.patch).toEqual({
      expectedVersion: 5,
      values: { dueOn: '2026-10-12' },
    })
    expect(result.value.events.map((e) => [e.kind, e.reason])).toEqual([
      ['due_changed', 'Sykdom'],
      ['section_saved', undefined],
    ])
  })

  it('writes nothing when nothing changed', () => {
    const result = moved(stateOf('planned'))
    expect(result.ok && result.value.events).toEqual([])
    expect(result.ok && result.value.sections).toBeUndefined()
  })

  it('refuses a date after today once the meeting is held, and a closed meeting', () => {
    expect(
      moved(stateOf('held'), { dueOn: '2026-10-04', reason: 'Feil dato' }),
    ).toEqual({ ok: false, error: 'meeting_in_future' })
    expect(
      moved(stateOf('held'), { dueOn: '2026-10-01', reason: 'Feil dato' }).ok,
    ).toBe(true)
    expect(
      moved(stateOf('closed', {}, withMinutes), {
        dueOn: '2026-10-04',
        reason: 'Feil dato',
      }),
    ).toEqual({ ok: false, error: 'meeting_in_future' })
    expect(
      moved(stateOf('closed', {}, withMinutes), {
        dueOn: '2026-10-01',
        reason: 'Feil dato',
      }),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('accepts a past date for a planned meeting, and refuses a plan outside its schema', () => {
    expect(
      moved(stateOf('planned'), { dueOn: '2026-09-01', reason: 'Ført etterpå' })
        .ok,
    ).toBe(true)
    expect(
      moved(stateOf('planned'), {
        plan: { startsAt: '25:00', durationMinutes: 60 },
      }),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('moves only a meeting', () => {
    const deviation = stateOf('planned', { type: 'deviation' })
    expect(moved(deviation)).toEqual({ ok: false, error: 'invalid_transition' })
  })
})

describe('meetingSaveMinutes, "Lagre referat og lukk" (AC-10)', () => {
  const save = (
    state: CaseState,
    facts: { entries: readonly CaseEvent[]; links: readonly string[] },
    close = true,
  ) =>
    meetingSaveMinutes(
      state,
      { content: minutes, expectedVersion: 5, close },
      facts,
      ctx,
    )

  it('saves the first minutes and closes in one change when nothing blocks', () => {
    const result = save(stateOf('held'), { entries: [], links: [] })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.openDecisions).toEqual([])
    expect(result.value.change.sections).toEqual([
      { key: 'minutes', content: minutes, expectedVersion: undefined },
    ])
    expect(result.value.change.patch?.values).toMatchObject({
      step: 'closed',
      stage: 'closed',
    })
    expect(result.value.change.events.map((e) => e.kind)).toEqual([
      'section_saved',
      'closed',
    ])
  })

  it('closes on unchanged minutes too', () => {
    const result = meetingSaveMinutes(
      stateOf('held', {}, withMinutes),
      {
        content: minutes,
        expectedSectionVersion: 1,
        expectedVersion: 5,
        close: true,
      },
      { entries: [], links: [] },
      ctx,
    )
    if (!result.ok) throw new Error(result.error)
    expect(result.value.change.sections).toBeUndefined()
    expect(result.value.change.events.map((e) => e.kind)).toEqual(['closed'])
  })

  it('saves alone and answers the open decisions while one is open', () => {
    const entries = [
      decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
    ]
    const result = save(stateOf('held'), { entries, links: [] })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.openDecisions.map((d) => d.rootId)).toEqual([d1])
    expect(result.value.change.patch).toBeUndefined()
    expect(result.value.change.events.map((e) => e.kind)).toEqual([
      'section_saved',
    ])
  })

  it('saves nothing for a meeting dated after today, and only saves when not asked to close', () => {
    expect(
      save(stateOf('planned', { dueOn: '2026-10-04' }), {
        entries: [],
        links: [],
      }),
    ).toEqual({ ok: false, error: 'meeting_in_future' })
    const only = save(stateOf('held'), { entries: [], links: [] }, false)
    expect(only.ok && only.value.change.events.map((e) => e.kind)).toEqual([
      'section_saved',
    ])
  })
})

describe('correcting a decision (AC-8)', () => {
  const redacted = {
    caseId,
    kind: 'entry_added' as const,
    sectionKey: 'decisions',
    redaction,
  }
  const correct = (byLeader: boolean) =>
    addMeetingDecision(
      stateOf('held'),
      {
        id: newEntryId,
        content: { text: 'Nytt vedtak', needsFollowUp: true },
        correctsEventId: d1,
        corrected: redacted,
        byLeader,
        entries: [
          decision(
            d1,
            '2026-10-03T10:00:00Z',
            { needsFollowUp: true },
            {
              redaction,
            },
          ),
        ],
      },
      ctx,
    )

  it('lets a leader of the meeting correct a redacted decision, and nobody else', () => {
    const byLeader = correct(true)
    expect(byLeader.ok && byLeader.value.events[0]).toMatchObject({
      kind: 'entry_added',
      sectionKey: 'decisions',
      correctsEventId: d1,
    })
    expect(correct(false)).toEqual({ ok: false, error: 'invalid_correction' })
  })

  // An older entry of the chain is not redacted itself, but a correction of it would become the
  // chain's current state (the latest by time) and settle the redacted decision.
  it('refuses a non leader correcting an older entry of a chain whose current entry is redacted', () => {
    const entries = [
      decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
      decision(
        d1b,
        '2026-10-03T10:05:00Z',
        { needsFollowUp: true },
        { correctsEventId: d1, redaction },
      ),
    ]
    const fromOlder = (byLeader: boolean) =>
      addMeetingDecision(
        stateOf('held'),
        {
          id: newEntryId,
          content: { text: 'Ikke noe tiltak likevel', needsFollowUp: false },
          correctsEventId: d1,
          corrected: {
            caseId,
            kind: 'entry_added',
            sectionKey: 'decisions',
            redaction: undefined,
          },
          byLeader,
          entries,
        },
        ctx,
      )
    expect(fromOlder(false)).toEqual({
      ok: false,
      error: 'invalid_correction',
    })
    expect(fromOlder(true).ok).toBe(true)
    // A chain whose current entry is not redacted takes a non leader's correction as before.
    expect(
      addMeetingDecision(
        stateOf('held'),
        {
          id: newEntryId,
          content: { text: 'Rettet', needsFollowUp: false },
          correctsEventId: d1,
          corrected: {
            caseId,
            kind: 'entry_added',
            sectionKey: 'decisions',
            redaction: undefined,
          },
          byLeader: false,
          entries: entries.slice(0, 1),
        },
        ctx,
      ).ok,
    ).toBe(true)
  })
})

describe('the owner and the kind of meeting (AC-2)', () => {
  it('refuses a kind the owner may not create, as owner_category_mismatch', () => {
    const office = stateOf('planned', {
      ownerMemberId: officeId,
      category: 'all_staff',
    })
    expect(
      changeFields(
        office,
        { expectedVersion: 5, category: 'guidance', ownerRole: 'office' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'owner_category_mismatch' })
    expect(
      changeFields(
        office,
        { expectedVersion: 5, category: 'other', ownerRole: 'office' },
        ctx,
      ).ok,
    ).toBe(true)
    expect(
      changeFields(
        office,
        { expectedVersion: 5, category: 'guidance', ownerRole: 'faglig_leder' },
        ctx,
      ).ok,
    ).toBe(true)
  })

  // The invariant: office never owns a meeting of a kind it may not create, whichever field moves.
  it('refuses handing a pedagogical meeting to an owner who may not create its kind', () => {
    const guidance = stateOf('planned')
    const handTo = (ownerRole: 'office' | 'teacher') =>
      changeFields(
        guidance,
        {
          expectedVersion: 5,
          ownerMemberId: officeId,
          owner: { status: 'active' },
          ownerRole,
        },
        ctx,
      )
    expect(handTo('office')).toEqual({
      ok: false,
      error: 'owner_category_mismatch',
    })
    // A role with no list may create every kind (AC-2).
    expect(handTo('teacher').ok).toBe(true)
    // An administrative meeting may go to office.
    expect(
      changeFields(
        stateOf('planned', { category: 'all_staff' }),
        {
          expectedVersion: 5,
          ownerMemberId: officeId,
          owner: { status: 'active' },
          ownerRole: 'office',
        },
        ctx,
      ).ok,
    ).toBe(true)
  })
})

describe('a follow up made from a decision (AC-8, AC-9)', () => {
  const base = {
    id: followUpId,
    title: 'Øv på speilrutiner',
    reporterMemberId: leaderId,
    ownerMemberId: leaderId,
    owner: { status: 'active' as const },
    dueOn: '2026-10-20',
    sourceCaseId: caseId,
  }
  const entries = [
    decision(d1, '2026-10-03T10:00:00Z', { needsFollowUp: true }),
    decision(
      d1b,
      '2026-10-03T10:05:00Z',
      { needsFollowUp: true },
      { correctsEventId: d1 },
    ),
  ]

  it('links to the decision root, on the link and both of its events', () => {
    const result = followUpCreate(
      { ...base, sourceEventId: d1b, sourceDecisions: { entries, links: [] } },
      ctx,
    )
    if (!result.ok) throw new Error(result.error)
    const [link] = result.value.links ?? []
    expect(link).toMatchObject({
      fromCaseId: followUpId,
      toCaseId: caseId,
      kind: 'created_from',
      sourceEventId: d1,
    })
    expect(link?.events.map((e) => e.body)).toEqual([
      { caseId, kind: 'created_from', sourceEventId: d1 },
      { caseId: followUpId, kind: 'created_from', sourceEventId: d1 },
    ])
  })

  it('refuses a second follow up for the decision, and a decision without its facts', () => {
    expect(
      followUpCreate(
        {
          ...base,
          sourceEventId: d1,
          sourceDecisions: { entries, links: [d1] },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_source' })
    expect(followUpCreate({ ...base, sourceEventId: d1 }, ctx)).toEqual({
      ok: false,
      error: 'invalid_source',
    })
  })
})
