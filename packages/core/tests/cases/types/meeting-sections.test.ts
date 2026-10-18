import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import { allowedActions, caseView } from '../../../src/access/view.ts'
import {
  addEntry,
  type CaseContext,
  type CaseEvent,
  type CaseState,
  sameContent,
  saveSection,
} from '../../../src/cases/case.ts'
import { meetingCreate, saveMeetingDocument } from '../../../src/cases/flows.ts'
import {
  agendaForm,
  decisionEntryForm,
  minutesForm,
  newMeetingForm,
} from '../../../src/cases/forms.ts'
import { validateCaseType } from '../../../src/cases/registry.ts'
import {
  maxMeetingAgendaItems,
  meeting,
  meetingAgendaSchema,
  meetingDecisionSchema,
  meetingLeaderNoteSchema,
  meetingMinutesSchema,
} from '../../../src/cases/types/meeting.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const officeId = '0199a1b2-0000-7000-8000-00000000000b'
const teacherId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const outsiderId = '0199a1b2-0000-7000-8000-00000000000e'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const itemA = '0199a1b2-0000-7000-8000-0000000000a1'
const itemB = '0199a1b2-0000-7000-8000-0000000000a2'
const itemC = '0199a1b2-0000-7000-8000-0000000000a3'
const decisionId = '0199a1b2-0000-7000-8000-0000000000d1'
const correctionId = '0199a1b2-0000-7000-8000-0000000000d2'

function member(role: MemberRole, memberId: string): MemberActor {
  return {
    kind: 'member',
    memberId,
    role,
    access: 'full',
    deputyAreas: role === 'deputy_lead' ? ['mc'] : [],
  }
}

const leader = member('faglig_leder', leaderId)
const office = member('office', officeId)
const teacher = member('teacher', teacherId)
const deputy = member('deputy_lead', deputyId)

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')
const ctxOf = (memberId: string): CaseContext => ({
  now,
  actor: { kind: 'member', memberId },
})

const active = { status: 'active', role: 'teacher' } as const

function createInput(
  organiser: MemberActor,
  overrides: Partial<Parameters<typeof meetingCreate>[0]> = {},
): Parameters<typeof meetingCreate>[0] {
  return {
    id: caseId,
    title: 'Veiledning 12.11.2026',
    organiserMemberId: organiser.memberId,
    organiser: { role: organiser.role, deputyAreas: organiser.deputyAreas },
    category: 'guidance',
    dueOn: '2026-11-12',
    plan: { startsAt: '14:30', durationMinutes: 60 },
    participantMemberIds: [teacherId],
    participants: { [teacherId]: active },
    ...overrides,
  }
}

// A held meeting as written: its people, and each section the create saved at version 1.
function meetingState(
  organiser: MemberActor,
  extra: {
    readonly sections?: CaseState['sections']
    readonly area?: CaseState['area']
    readonly audience?: CaseState['case']['audience']
    readonly category?: string
  } = {},
): CaseState {
  const created = meetingCreate(
    createInput(organiser, { category: extra.category ?? 'guidance' }),
    ctxOf(organiser.memberId),
  )
  if (!created.ok) throw new Error(created.error)
  const insert = created.value.insert
  if (!insert) throw new Error('no case')
  return {
    case: {
      ...insert,
      step: 'held',
      stage: 'in_progress',
      number: 1,
      closedAt: undefined,
      version: 1,
      audience: extra.audience ?? insert.audience,
    },
    area: extra.area,
    sections: [
      ...(created.value.sections ?? []).map((s) => ({
        key: s.key,
        content: s.content,
        version: 1,
      })),
      ...(extra.sections ?? []),
    ],
    people: created.value.addPeople ?? [],
  }
}

function event(
  over: Partial<CaseEvent> & Pick<CaseEvent, 'id' | 'kind'>,
): CaseEvent {
  return {
    caseId,
    createdAt: now,
    actor: { kind: 'member', memberId: leaderId },
    sectionKey: undefined,
    reason: undefined,
    body: undefined,
    correctsEventId: undefined,
    redaction: undefined,
    ...over,
  }
}

describe('the meeting sections (spec 0020, AC-4, AC-5)', () => {
  it('declares the plan, agenda, decisions, minutes and the leader note with their readers and writers', () => {
    expect(validateCaseType(meeting).ok).toBe(true)
    const declared = Object.fromEntries(
      Object.entries(meeting.sections).map(([key, s]) => [
        key,
        { kind: s.kind, readers: s.readers, writers: s.writers },
      ]),
    )
    const shared = { readers: ['everyone'], writers: ['leader', 'owner'] }
    expect(declared).toEqual({
      plan: { kind: 'document', ...shared },
      agenda: { kind: 'document', ...shared },
      decisions: { kind: 'entries', ...shared },
      minutes: { kind: 'document', ...shared },
      leader_note: {
        kind: 'document',
        readers: ['leader'],
        writers: ['leader'],
      },
    })
    expect(meeting.notesReaders).toEqual(['leader', 'owner'])
    expect(meeting.peopleReaders).toEqual(['everyone'])
  })

  it('keeps an agenda to 30 items with uuid ids, each once, short texts and an optional owner', () => {
    const item = (id: string, text = 'Observasjoner') => ({ id, text })
    expect(
      meetingAgendaSchema.safeParse({
        items: [item(itemA), { ...item(itemB), ownerMemberId: teacherId }],
      }).success,
    ).toBe(true)
    const thirty = Array.from({ length: maxMeetingAgendaItems }, (_, n) =>
      item(`0199a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`),
    )
    expect(meetingAgendaSchema.safeParse({ items: thirty }).success).toBe(true)
    for (const bad of [
      [...thirty, item(itemA)],
      [item(itemA), item(itemA, 'Neste steg')],
      [item('not-a-uuid')],
      [item(itemA, '')],
      [item(itemA, '   ')],
      [item(itemA, 'x'.repeat(501))],
      [{ ...item(itemA), ownerMemberId: 'nobody' }],
    ]) {
      expect(meetingAgendaSchema.safeParse({ items: bad }).success).toBe(false)
    }
  })

  it('keeps a decision to 2000 characters and an explicit answer on follow up', () => {
    expect(
      meetingDecisionSchema.safeParse({
        text: 'Ny øvingskjøring',
        needsFollowUp: true,
      }).success,
    ).toBe(true)
    for (const bad of [
      { text: 'Ny øvingskjøring' },
      { text: 'Ny øvingskjøring', needsFollowUp: 'ja' },
      { text: '', needsFollowUp: false },
      { text: 'x'.repeat(2001), needsFollowUp: false },
    ]) {
      expect(meetingDecisionSchema.safeParse(bad).success).toBe(false)
    }
  })

  it('needs a summary in the minutes, and bounds every part of them and of the leader note', () => {
    expect(
      meetingMinutesSchema.safeParse({ summary: 'Gikk greit' }).success,
    ).toBe(true)
    expect(
      meetingMinutesSchema.safeParse({
        summary: 'x'.repeat(10000),
        mainPoints: 'x'.repeat(10000),
        conclusion: 'x'.repeat(4000),
      }).success,
    ).toBe(true)
    for (const bad of [
      {},
      { summary: '' },
      { summary: 'x'.repeat(10001) },
      { summary: 'Ok', mainPoints: 'x'.repeat(10001) },
      { summary: 'Ok', conclusion: 'x'.repeat(4001) },
    ]) {
      expect(meetingMinutesSchema.safeParse(bad).success).toBe(false)
    }
    expect(meetingLeaderNoteSchema.safeParse({ text: '' }).success).toBe(false)
    expect(
      meetingLeaderNoteSchema.safeParse({ text: 'x'.repeat(10001) }).success,
    ).toBe(false)
  })
})

describe('saving a meeting section (AC-4)', () => {
  const agenda = (items: readonly Record<string, unknown>[]) => ({ items })

  it('saves the agenda when every owner is on the meeting, and refuses anyone else', () => {
    const state = meetingState(leader)
    const saved = saveMeetingDocument(
      state,
      {
        key: 'agenda',
        content: agenda([
          { id: itemA, text: 'Observasjoner', ownerMemberId: teacherId },
          { id: itemB, text: 'Neste steg', ownerMemberId: leaderId },
        ]),
      },
      ctxOf(leaderId),
    )
    expect(saved.ok && saved.value.sections?.[0]?.key).toBe('agenda')
    expect(
      saveMeetingDocument(
        state,
        {
          key: 'agenda',
          content: agenda([
            { id: itemA, text: 'Observasjoner', ownerMemberId: outsiderId },
          ]),
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it("keeps each item's id when items are edited, removed and moved", () => {
    const state = meetingState(leader, {
      sections: [
        {
          key: 'agenda',
          version: 1,
          content: agenda([
            { id: itemA, text: 'A' },
            { id: itemB, text: 'B' },
            { id: itemC, text: 'C' },
          ]),
        },
      ],
    })
    const saved = saveMeetingDocument(
      state,
      {
        key: 'agenda',
        content: agenda([
          { id: itemC, text: 'C' },
          { id: itemA, text: 'A, endret' },
        ]),
        expectedVersion: 1,
      },
      ctxOf(leaderId),
    )
    expect(saved.ok && saved.value.sections).toEqual([
      {
        key: 'agenda',
        content: agenda([
          { id: itemC, text: 'C' },
          { id: itemA, text: 'A, endret' },
        ]),
        expectedVersion: 1,
      },
    ])
  })

  it('keeps an owner the saved agenda names after they leave the meeting, but adds nobody else off it', () => {
    // The outsider brought item A while they were on the meeting (an earlier owner, say).
    const state = meetingState(leader, {
      sections: [
        {
          key: 'agenda',
          version: 2,
          content: agenda([
            { id: itemA, text: 'A', ownerMemberId: outsiderId },
            { id: itemB, text: 'B' },
          ]),
        },
      ],
    })
    // Saving it unchanged is an empty change, as on every type.
    expect(
      saveMeetingDocument(
        state,
        {
          key: 'agenda',
          content: agenda([
            { id: itemA, text: 'A', ownerMemberId: outsiderId },
            { id: itemB, text: 'B' },
          ]),
          expectedVersion: 2,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
    // Editing another item keeps the saved owner.
    const edited = saveMeetingDocument(
      state,
      {
        key: 'agenda',
        content: agenda([
          { id: itemA, text: 'A', ownerMemberId: outsiderId },
          { id: itemB, text: 'B, endret', ownerMemberId: teacherId },
        ]),
        expectedVersion: 2,
      },
      ctxOf(leaderId),
    )
    expect(edited.ok && edited.value.sections?.[0]?.key).toBe('agenda')
    // Someone the saved agenda does not name must still be on the meeting.
    expect(
      saveMeetingDocument(
        state,
        {
          key: 'agenda',
          content: agenda([
            { id: itemA, text: 'A', ownerMemberId: outsiderId },
            { id: itemB, text: 'B', ownerMemberId: deputyId },
          ]),
          expectedVersion: 2,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('saves the minutes with blank optional parts left out', () => {
    const state = meetingState(leader)
    const saved = saveMeetingDocument(
      state,
      { key: 'minutes', content: { summary: ' Gikk greit ' } },
      ctxOf(leaderId),
    )
    expect(saved.ok && saved.value.sections?.[0]).toEqual({
      key: 'minutes',
      content: { summary: 'Gikk greit' },
      expectedVersion: undefined,
    })
    expect(saved.ok && saved.value.events.map((e) => e.kind)).toEqual([
      'section_saved',
    ])
  })

  it('lets only the organiser and leaders write, and only leaders write the leader note', () => {
    const state = meetingState(office, { category: 'all_staff' })
    const target = caseTarget(state)
    const saves = (actor: MemberActor, section: string) =>
      can(actor, { kind: 'case', target, key: 'saveSection', section }).ok
    for (const section of ['agenda', 'minutes']) {
      expect(saves(office, section), section).toBe(true)
      expect(saves(leader, section), section).toBe(true)
      expect(saves(teacher, section), section).toBe(false)
    }
    expect(
      can(office, {
        kind: 'case',
        target,
        key: 'addEntry',
        section: 'decisions',
      }).ok,
    ).toBe(true)
    expect(
      can(teacher, {
        kind: 'case',
        target,
        key: 'addEntry',
        section: 'decisions',
      }).ok,
    ).toBe(false)
    expect(saves(leader, 'leader_note')).toBe(true)
    expect(saves(office, 'leader_note')).toBe(false)
    expect(saves(teacher, 'leader_note')).toBe(false)
  })
})

describe('decisions as entries (AC-4)', () => {
  const state = () => meetingState(leader)

  it("adds a decision with the form's id, and a correction that changes whether it needs a follow up", () => {
    const added = addEntry(
      state(),
      {
        id: decisionId,
        key: 'decisions',
        content: { text: 'Tor kjører en ekstra time', needsFollowUp: true },
      },
      ctxOf(leaderId),
    )
    expect(added.ok && added.value.events).toEqual([
      {
        id: decisionId,
        kind: 'entry_added',
        actor: { kind: 'member', memberId: leaderId },
        sectionKey: 'decisions',
        correctsEventId: undefined,
        body: {
          content: { text: 'Tor kjører en ekstra time', needsFollowUp: true },
        },
      },
    ])
    const corrected = addEntry(
      state(),
      {
        id: correctionId,
        key: 'decisions',
        content: { text: 'Tor kjører en ekstra time', needsFollowUp: false },
        correctsEventId: decisionId,
        corrected: {
          caseId,
          kind: 'entry_added',
          sectionKey: 'decisions',
          redaction: undefined,
        },
      },
      ctxOf(leaderId),
    )
    expect(corrected.ok && corrected.value.events[0]).toMatchObject({
      id: correctionId,
      correctsEventId: decisionId,
      body: { content: { needsFollowUp: false } },
    })
  })

  it('refuses a decision without its follow up answer, and a correction of a minutes save', () => {
    expect(
      addEntry(
        state(),
        { id: decisionId, key: 'decisions', content: { text: 'Uten svar' } },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
    expect(
      addEntry(
        state(),
        {
          id: correctionId,
          key: 'decisions',
          content: { text: 'Retting', needsFollowUp: false },
          correctsEventId: decisionId,
          corrected: {
            caseId,
            kind: 'section_saved',
            sectionKey: 'minutes',
            redaction: undefined,
          },
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_correction' })
  })
})

describe('an unchanged save is an empty change, for every section of every type (AC-4)', () => {
  const minutes = { summary: 'Gikk greit', conclusion: 'Ny time' }

  it('writes no event and no version for content equal to the saved version, whatever its key order', () => {
    const state = meetingState(leader, {
      sections: [{ key: 'minutes', version: 3, content: minutes }],
    })
    const again = saveSection(
      state,
      {
        key: 'minutes',
        content: { conclusion: ' Ny time ', summary: 'Gikk greit' },
        expectedVersion: 3,
      },
      ctxOf(leaderId),
    )
    expect(again).toEqual({ ok: true, value: { events: [] } })
    // A save against an older version that changes nothing is still nothing, never stale.
    expect(
      saveSection(
        state,
        { key: 'minutes', content: minutes, expectedVersion: 1 },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('saves a real change, and every first save', () => {
    const state = meetingState(leader, {
      sections: [{ key: 'minutes', version: 3, content: minutes }],
    })
    const changed = saveSection(
      state,
      {
        key: 'minutes',
        content: { ...minutes, mainPoints: 'Kjøring i mørket' },
        expectedVersion: 3,
      },
      ctxOf(leaderId),
    )
    expect(changed.ok && changed.value.sections?.[0]?.expectedVersion).toBe(3)
    expect(changed.ok && changed.value.events).toHaveLength(1)
    const first = saveSection(
      state,
      { key: 'leader_note', content: { text: 'Hold øye med dette' } },
      ctxOf(leaderId),
    )
    expect(first.ok && first.value.sections?.[0]?.key).toBe('leader_note')
  })

  it('applies to the plan the create saved and to a deviation section alike', () => {
    const state = meetingState(leader)
    const plan = state.sections.find((s) => s.key === 'plan')
    expect(
      saveSection(
        state,
        { key: 'plan', content: plan?.content, expectedVersion: 1 },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
    const deviation: CaseState = {
      ...state,
      case: { ...state.case, type: 'deviation', step: 'handling' },
      sections: [
        { key: 'description', version: 2, content: { text: 'Hva skjedde' } },
      ],
    }
    expect(
      saveSection(
        deviation,
        {
          key: 'description',
          content: { text: 'Hva skjedde' },
          expectedVersion: 2,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('compares contents by value, not by key order, with an undefined key as absent', () => {
    expect(
      sameContent({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 }),
    ).toBe(true)
    expect(sameContent({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(sameContent({ items: [1, 2] }, { items: [2, 1] })).toBe(false)
    expect(sameContent({ a: 1 }, { a: '1' })).toBe(false)
  })
})

describe('the private leader note (AC-5)', () => {
  const note = { key: 'leader_note', version: 1, content: { text: 'Privat' } }
  const noteSaved = event({
    id: '0199a1b2-0000-7000-8000-0000000000e1',
    kind: 'section_saved',
    sectionKey: 'leader_note',
    body: { content: { text: 'Privat' } },
  })
  const minutesSaved = event({
    id: '0199a1b2-0000-7000-8000-0000000000e2',
    kind: 'section_saved',
    sectionKey: 'minutes',
    body: { content: { summary: 'Gikk greit' } },
  })
  const viewOf = (actor: MemberActor, state: CaseState) =>
    caseView(actor, {
      state,
      events: [noteSaved, minutesSaved],
      shareEvents: [],
      everPersonIds: [],
    })

  it('shows the note, its timeline line and its key to the faglig leder', () => {
    const v = viewOf(
      leader,
      meetingState(office, { category: 'all_staff', sections: [note] }),
    )
    expect(v.readsSections).toContain('leader_note')
    expect(v.sections.map((s) => s.key)).toContain('leader_note')
    expect(v.events.map((e) => e.id)).toContain(noteSaved.id)
    expect(v.allowed.sections.leader_note).toEqual(['saveSection'])
  })

  it('hides the note, its line and its very key from an office organiser and a teacher participant', () => {
    const state = meetingState(office, {
      category: 'all_staff',
      sections: [note],
    })
    for (const actor of [office, teacher]) {
      const v = viewOf(actor, state)
      expect(v.readsSections).not.toContain('leader_note')
      expect(v.sections.map((s) => s.key)).not.toContain('leader_note')
      expect(v.events.map((e) => e.id)).toEqual([minutesSaved.id])
      expect(Object.keys(v.allowed.sections)).not.toContain('leader_note')
      expect(Object.keys(allowedActions(actor, state).sections)).toEqual([
        'plan',
        'agenda',
        'decisions',
        'minutes',
      ])
      expect(JSON.stringify(v)).not.toContain('Privat')
    }
  })

  it("shows it to the area's deputy lead, unless the meeting is restricted", () => {
    const open = meetingState(leader, { area: 'mc', sections: [note] })
    expect(viewOf(deputy, open).readsSections).toContain('leader_note')
    const restricted = meetingState(leader, {
      area: 'mc',
      audience: 'restricted',
      sections: [note],
    })
    expect(viewOf(deputy, restricted).readsSections).not.toContain(
      'leader_note',
    )
    // A deputy outside the area is no leader of it.
    const elsewhere = meetingState(leader, {
      area: 'tractor',
      sections: [note],
    })
    expect(viewOf(deputy, elsewhere).readsSections).not.toContain('leader_note')
  })
})

describe('the agenda at create (AC-3, AC-6)', () => {
  const items = [
    { id: itemA, text: 'Hvordan har det gått siden sist' },
    { id: itemB, text: 'Neste steg', ownerMemberId: teacherId },
  ]

  it('saves the plan and the agenda the form sent, with its ids, in the one change', () => {
    const change = meetingCreate(
      createInput(leader, { agenda: items }),
      ctxOf(leaderId),
    )
    if (!change.ok) throw new Error(change.error)
    expect(change.value.sections?.map((s) => s.key)).toEqual(['plan', 'agenda'])
    expect(change.value.sections?.[1]).toEqual({
      key: 'agenda',
      content: { items },
      expectedVersion: undefined,
    })
    expect(
      change.value.events
        .filter((e) => e.kind === 'section_saved')
        .map((e) => e.sectionKey),
    ).toEqual(['plan', 'agenda'])
    // The same form sent again makes the same writes, ids and all.
    expect(
      meetingCreate(createInput(leader, { agenda: items }), ctxOf(leaderId)),
    ).toEqual(change)
  })

  it('saves no agenda for an empty one', () => {
    const change = meetingCreate(
      createInput(leader, { agenda: [] }),
      ctxOf(leaderId),
    )
    expect(change.ok && change.value.sections?.map((s) => s.key)).toEqual([
      'plan',
    ])
  })

  it('refuses an item owner who is not on the meeting, and a bad item', () => {
    expect(
      meetingCreate(
        createInput(leader, {
          agenda: [{ id: itemA, text: 'Saker', ownerMemberId: outsiderId }],
        }),
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
    expect(
      meetingCreate(
        createInput(leader, { agenda: [{ id: itemA, text: '' }] }),
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })
})

describe('the meeting section forms (AC-3, AC-4)', () => {
  it('reads the agenda of "Nytt møte" with a blank owner as none, and none at all as empty', () => {
    const form = {
      id: caseId,
      category: 'all_staff',
      participantMemberIds: [teacherId],
      dueOn: '2026-11-12',
      startsAt: '14:30',
      durationMinutes: '60',
      title: 'Personalmøte 12.11.2026',
    }
    expect(newMeetingForm.parse(form).agenda).toEqual([])
    expect(
      newMeetingForm.parse({
        ...form,
        agenda: [{ id: itemA, text: 'Informasjon', ownerMemberId: '' }],
      }).agenda,
    ).toEqual([{ id: itemA, text: 'Informasjon', ownerMemberId: undefined }])
    expect(
      newMeetingForm.safeParse({
        ...form,
        agenda: [{ id: itemA, text: '  ', ownerMemberId: '' }],
      }).success,
    ).toBe(false)
  })

  it('bounds the agenda form, needs a decision text and a minutes summary', () => {
    const many = Array.from({ length: maxMeetingAgendaItems + 1 }, (_, n) => ({
      id: `0199a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`,
      text: 'Punkt',
      ownerMemberId: '',
    }))
    expect(agendaForm.safeParse({ items: many }).success).toBe(false)
    expect(
      decisionEntryForm.safeParse({
        id: decisionId,
        text: ' ',
        needsFollowUp: false,
      }).success,
    ).toBe(false)
    expect(
      minutesForm.parse({ summary: 'Ok', mainPoints: ' ', conclusion: '' }),
    ).toEqual({ summary: 'Ok', mainPoints: undefined, conclusion: undefined })
    expect(minutesForm.safeParse({ summary: '' }).success).toBe(false)
  })
})
