import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import { allowedActions, caseView } from '../../../src/access/view.ts'
import {
  type CaseContext,
  type CaseState,
  changeStep,
  saveSection,
} from '../../../src/cases/case.ts'
import { meetingCreate } from '../../../src/cases/flows.ts'
import { newMeetingForm } from '../../../src/cases/forms.ts'
import {
  caseReference,
  parseReference,
  validateCaseType,
} from '../../../src/cases/registry.ts'
import {
  isPedagogicalMeeting,
  meeting,
  meetingCategories,
  meetingPlanSchema,
  minutesMissing,
} from '../../../src/cases/types/meeting.ts'
import { picksCase } from '../../../src/inbox/items.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const officeId = '0199a1b2-0000-7000-8000-00000000000b'
const teacherId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const otherId = '0199a1b2-0000-7000-8000-00000000000e'
const caseId = '0199a1b2-0000-7000-8000-000000000100'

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
const other = member('teacher', otherId)

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')
const ctxOf = (memberId: string): CaseContext => ({
  now,
  actor: { kind: 'member', memberId },
})

const active = { status: 'active', role: 'teacher' } as const

function base(organiser: MemberActor) {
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
  }
}

function created(organiser: MemberActor, overrides = {}) {
  const result = meetingCreate(
    { ...base(organiser), ...overrides },
    ctxOf(organiser.memberId),
  )
  if (!result.ok) throw new Error(result.error)
  return result.value
}

// The meeting as it will be once written, with its people and plan.
function stateOf(
  organiser: MemberActor,
  step: 'planned' | 'held' | 'closed' = 'planned',
): CaseState {
  const change = created(organiser)
  const insert = change.insert
  if (!insert) throw new Error('no case')
  const stage = meeting.steps[step].stage
  return {
    case: {
      ...insert,
      step,
      stage,
      number: 1,
      closedAt: stage === 'closed' ? now : undefined,
      version: 1,
    },
    area: undefined,
    sections: (change.sections ?? []).map((s) => ({
      key: s.key,
      content: s.content,
      version: 1,
    })),
    people: change.addPeople ?? [],
  }
}

describe('the meeting type (spec 0020, AC-1)', () => {
  it('passes the registry check and is referenced as MØT, in any letter case', () => {
    expect(validateCaseType(meeting).ok).toBe(true)
    expect(caseReference('meeting', 7)).toBe('MØT-7')
    expect(parseReference('møt-7')).toEqual({ type: 'meeting', number: 7 })
    expect(parseReference('MØT-7')).toEqual({ type: 'meeting', number: 7 })
  })

  it('declares its steps, fields, roles and rules', () => {
    expect(
      Object.fromEntries(
        Object.entries(meeting.steps).map(([k, s]) => [k, s.stage]),
      ),
    ).toEqual({
      planned: 'new',
      held: 'in_progress',
      closed: 'closed',
      cancelled: 'cancelled',
    })
    expect(meeting.steps.planned.next).toEqual(['held', 'closed'])
    expect(meeting.steps.held.next).toEqual(['closed'])
    expect(meeting.fields).toEqual({
      title: 'required',
      severity: 'absent',
      class: 'optional',
      due: 'required',
      category: 'required',
    })
    expect(meeting.categories).toEqual([
      'guidance',
      'follow_up',
      'debrief',
      'clarification',
      'escalated_deviation',
      'all_staff',
      'other',
    ])
    expect(meeting.personRoles).toEqual(['reporter', 'participant'])
    expect(meeting.creators).toEqual(['faglig_leder', 'deputy_lead', 'office'])
    expect(meeting.creatorCategories).toEqual({
      office: ['all_staff', 'other'],
    })
    expect(meeting.defaultOwner).toBe('creator')
    expect(meeting.defaultAudience).toBe('standard')
    expect(meeting.spawns).toEqual(['follow_up'])
    expect(meeting.inboxLeadersSeeNew).toBe(false)
    expect(meeting.refusePastDue).toBeUndefined()
    expect(meeting.peopleReaders).toEqual(['everyone'])
    expect(meeting.notesReaders).toEqual(['leader', 'owner'])
  })

  it('tells the pedagogical kinds from staff meetings and "other" (AC-2)', () => {
    expect(meetingCategories.filter(isPedagogicalMeeting)).toEqual([
      'guidance',
      'follow_up',
      'debrief',
      'clarification',
      'escalated_deviation',
    ])
  })

  it('moves from planned to held or straight to closed, and from held to closed', () => {
    // Held today, with its minutes saved (AC-7, AC-10).
    const minutes = { key: 'minutes', content: { summary: 'Ok' }, version: 1 }
    const today = (step: 'planned' | 'held'): CaseState => {
      const state = stateOf(leader, step)
      return {
        ...state,
        case: { ...state.case, dueOn: '2026-10-03' },
        sections: [...state.sections, minutes],
      }
    }
    const facts = { links: [], entries: [] }
    for (const to of ['held', 'closed']) {
      expect(
        changeStep(
          today('planned'),
          { to, expectedVersion: 1, facts },
          ctxOf(leaderId),
        ).ok,
      ).toBe(true)
    }
    expect(
      changeStep(
        today('held'),
        { to: 'closed', expectedVersion: 1, facts },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
    expect(
      changeStep(
        stateOf(leader, 'held'),
        { to: 'planned', expectedVersion: 1, facts },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_transition' })
  })

  it('keeps "Tid og sted" to a 24 hour time, 15 to 480 minutes and short texts (AC-4)', () => {
    const plan = { startsAt: '08:05', durationMinutes: 15 }
    expect(meetingPlanSchema.safeParse(plan).success).toBe(true)
    for (const bad of [
      { ...plan, startsAt: '24:00' },
      { ...plan, startsAt: '8:05' },
      { ...plan, durationMinutes: 14 },
      { ...plan, durationMinutes: 481 },
      { ...plan, durationMinutes: 60.5 },
      { ...plan, place: 'x'.repeat(201) },
      { ...plan, purpose: 'x'.repeat(501) },
      { ...plan, place: '   ' },
    ]) {
      expect(
        meetingPlanSchema.safeParse(bad).success,
        JSON.stringify(bad),
      ).toBe(false)
    }
  })
})

describe('creating a meeting (AC-2, AC-3)', () => {
  it('makes the meeting with the organiser as owner and reporter, each participant, and the plan', () => {
    const change = created(leader, {
      plan: {
        startsAt: '14:30',
        durationMinutes: 45,
        place: 'Kontoret',
        purpose: 'Gå gjennom kjøretimene',
      },
    })
    expect(change.insert).toMatchObject({
      type: 'meeting',
      step: 'planned',
      stage: 'new',
      ownerMemberId: leaderId,
      dueOn: '2026-11-12',
      category: 'guidance',
      severity: undefined,
      audience: 'standard',
    })
    expect(change.addPeople).toEqual([
      { memberId: leaderId, role: 'reporter' },
      { memberId: teacherId, role: 'participant' },
    ])
    expect(change.sections?.[0]).toEqual({
      key: 'plan',
      content: {
        startsAt: '14:30',
        durationMinutes: 45,
        place: 'Kontoret',
        purpose: 'Gå gjennom kjøretimene',
      },
      expectedVersion: undefined,
    })
    expect(change.events.map((e) => e.kind)).toEqual([
      'created',
      'person_added',
      'section_saved',
    ])
  })

  it('lets office, a deputy lead and the faglig leder own the meeting they organise', () => {
    expect(
      created(office, { category: 'all_staff' }).insert?.ownerMemberId,
    ).toBe(officeId)
    expect(
      created(deputy, { classCode: 'A1', classArea: 'mc' }).insert
        ?.ownerMemberId,
    ).toBe(deputyId)
  })

  it('accepts a date in the past, for a meeting recorded after it was held', () => {
    expect(created(leader, { dueOn: '2026-09-01' }).insert?.dueOn).toBe(
      '2026-09-01',
    )
  })

  it('needs a participant besides the organiser, and leaves the organiser out of the list', () => {
    const run = (ids: readonly string[]) =>
      meetingCreate(
        { ...base(leader), participantMemberIds: ids },
        ctxOf(leaderId),
      )
    expect(run([])).toEqual({ ok: false, error: 'participant_required' })
    expect(run([leaderId])).toEqual({
      ok: false,
      error: 'participant_required',
    })
    const both = run([leaderId, teacherId, teacherId])
    expect(both.ok && both.value.addPeople).toEqual([
      { memberId: leaderId, role: 'reporter' },
      { memberId: teacherId, role: 'participant' },
    ])
  })

  it('takes only active members as participants', () => {
    const run = (participants: Record<string, unknown>) =>
      meetingCreate(
        {
          ...base(leader),
          participants: participants as never,
        },
        ctxOf(leaderId),
      )
    expect(run({})).toEqual({ ok: false, error: 'member_not_found' })
    expect(
      run({ [teacherId]: { status: 'deactivated', role: 'teacher' } }),
    ).toEqual({ ok: false, error: 'member_not_found' })
    // Office and leaders take part too: any active member.
    expect(run({ [teacherId]: { status: 'active', role: 'office' } }).ok).toBe(
      true,
    )
  })

  it('needs the date, the kind and a known kind', () => {
    const run = (overrides: object) =>
      meetingCreate({ ...base(leader), ...overrides }, ctxOf(leaderId))
    expect(run({ dueOn: undefined })).toEqual({
      ok: false,
      error: 'field_required',
    })
    expect(run({ category: undefined })).toEqual({
      ok: false,
      error: 'field_required',
    })
    expect(run({ category: 'training_guidance' })).toEqual({
      ok: false,
      error: 'invalid_category',
    })
  })

  it('refuses a plan outside its schema', () => {
    expect(
      meetingCreate(
        { ...base(leader), plan: { startsAt: '25:00', durationMinutes: 60 } },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('makes a deputy lead give a class in their area for a pedagogical meeting (AC-2)', () => {
    const run = (overrides: object) =>
      meetingCreate({ ...base(deputy), ...overrides }, ctxOf(deputyId))
    expect(run({})).toEqual({ ok: false, error: 'field_required' })
    expect(run({ classCode: 'B', classArea: undefined })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(run({ classCode: 'T', classArea: 'tractor' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(run({ classCode: 'A1', classArea: 'mc' }).ok).toBe(true)
    // A staff meeting or "other" needs no class.
    expect(run({ category: 'all_staff' }).ok).toBe(true)
    expect(run({ category: 'other' }).ok).toBe(true)
  })

  it('asks no class of the faglig leder or office', () => {
    expect(created(leader).insert?.classCode).toBeUndefined()
    expect(created(office, { category: 'other' }).insert?.classCode).toBe(
      undefined,
    )
  })
})

describe('who creates which meeting (AC-2, AC-15)', () => {
  const create = (actor: MemberActor, category?: string) =>
    can(actor, {
      kind: 'create',
      type: 'meeting',
      audience: 'standard',
      area: undefined,
      ownerIsDefault: true,
      category,
    })

  it('lets office create only staff meetings and "other"', () => {
    expect(create(office).ok).toBe(true)
    expect(create(office, 'all_staff').ok).toBe(true)
    expect(create(office, 'other').ok).toBe(true)
    for (const category of ['guidance', 'follow_up', 'escalated_deviation']) {
      expect(create(office, category), category).toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
  })

  it('lets the faglig leder and a deputy lead create every kind, and a teacher none', () => {
    for (const category of meetingCategories) {
      expect(create(leader, category).ok).toBe(true)
      expect(create(deputy, category).ok).toBe(true)
      expect(create(teacher, category)).toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
  })
})

describe('what a meeting lets each viewer do (AC-15)', () => {
  const officeMeeting = () => {
    const change = created(office, { category: 'all_staff' })
    const s = stateOf(leader)
    return {
      ...s,
      case: { ...s.case, ownerMemberId: officeId, category: 'all_staff' },
      people: change.addPeople ?? [],
    }
  }

  it('lets the participants read every section but the leader note, and every person on it, and write nothing but their receipt', () => {
    const state = stateOf(leader)
    const view = caseView(teacher, {
      state,
      events: [],
      shareEvents: [],
      everPersonIds: [],
    })
    expect(view.readsSections).toEqual([
      'plan',
      'agenda',
      'decisions',
      'minutes',
    ])
    expect(view.sections.map((s) => s.key)).toEqual(['plan'])
    expect(view.people).toEqual(state.people)
    const allowed = allowedActions(teacher, state)
    // A participant only confirms reading the minutes (AC-11, AC-15).
    expect(allowed.case).toEqual(['confirmMinutes'])
    expect(allowed.sections).toEqual({
      plan: [],
      agenda: [],
      decisions: [],
      minutes: [],
    })
  })

  it('lets the organiser write every section but the leader note and move the steps, and only leaders cancel and reopen', () => {
    const state = officeMeeting()
    const allowed = allowedActions(office, state)
    expect(allowed.sections).toEqual({
      plan: ['saveSection'],
      agenda: ['saveSection'],
      decisions: ['addEntry'],
      minutes: ['saveSection'],
    })
    expect(allowed.case).toContain('changeStep')
    expect(allowed.case).toContain('changeDue')
    expect(allowed.case).not.toContain('cancel')
    expect(allowed.case).not.toContain('reopen')
    expect(allowed.case).not.toContain('changeCategory')
    expect(allowed.case).not.toContain('changeOwner')
    const leaderAllowed = allowedActions(leader, state)
    expect(leaderAllowed.case).toEqual(
      expect.arrayContaining(['cancel', 'reopen', 'changeCategory']),
    )
  })

  it('refuses a plan save from a participant', () => {
    const state = stateOf(leader)
    expect(
      can(teacher, {
        kind: 'case',
        target: caseTarget(state),
        key: 'saveSection',
        section: 'plan',
      }),
    ).toEqual({ ok: false, error: 'forbidden' })
    // The organiser's own save passes core.
    expect(
      saveSection(
        state,
        {
          key: 'plan',
          content: { startsAt: '15:00', durationMinutes: 30 },
          expectedVersion: 1,
        },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })

  it('keeps the notes for the organiser and leaders', () => {
    const state = officeMeeting()
    const note = (actor: MemberActor) =>
      can(actor, { kind: 'case', target: caseTarget(state), key: 'addNote' }).ok
    expect(note(office)).toBe(true)
    expect(note(leader)).toBe(true)
    expect(note(teacher)).toBe(false)
    expect(note(other)).toBe(false)
  })

  it("reaches the organiser's inbox as their own, never another leader's as new", () => {
    const state = stateOf(office)
    const inboxCase = {
      id: caseId,
      type: 'meeting',
      number: 1,
      title: state.case.title,
      stage: state.case.stage,
      step: state.case.step,
      audience: state.case.audience,
      dueOn: state.case.dueOn,
      ownerMemberId: officeId,
      reporterMemberId: officeId,
      createdAt: now,
      stepChangedAt: now,
      viewerRoles: [],
    }
    expect(picksCase(inboxCase, office, now)).toBe(true)
    expect(picksCase(inboxCase, leader, now)).toBe(false)
  })
})

describe('"Referat mangler" (AC-14)', () => {
  it('marks an open meeting dated before today in Oslo, and nothing else', () => {
    const today = '2026-10-03'
    expect(minutesMissing({ stage: 'new', dueOn: '2026-10-02' }, today)).toBe(
      true,
    )
    expect(
      minutesMissing({ stage: 'in_progress', dueOn: '2026-10-02' }, today),
    ).toBe(true)
    expect(minutesMissing({ stage: 'new', dueOn: today }, today)).toBe(false)
    expect(minutesMissing({ stage: 'new', dueOn: '2026-10-04' }, today)).toBe(
      false,
    )
    expect(
      minutesMissing({ stage: 'closed', dueOn: '2026-10-02' }, today),
    ).toBe(false)
    expect(
      minutesMissing({ stage: 'cancelled', dueOn: '2026-10-02' }, today),
    ).toBe(false)
    expect(minutesMissing({ stage: 'new', dueOn: undefined }, today)).toBe(
      false,
    )
  })
})

describe('the "Nytt møte" form (AC-3)', () => {
  const form = {
    id: caseId,
    category: 'guidance',
    participantMemberIds: [teacherId],
    dueOn: '2026-11-12',
    startsAt: '14:30',
    durationMinutes: '60',
    place: '',
    purpose: '  ',
    classCode: '',
    title: 'Veiledning 12.11.2026',
  }

  it('reads the number field and leaves blank texts out', () => {
    expect(newMeetingForm.parse(form)).toEqual({
      ...form,
      durationMinutes: 60,
      place: undefined,
      purpose: undefined,
      classCode: undefined,
      agenda: [],
    })
  })

  it('names each missing field, and an empty participant list by its own rule', () => {
    const parsed = newMeetingForm.safeParse({
      ...form,
      category: '',
      participantMemberIds: [],
      dueOn: '',
      startsAt: '',
      durationMinutes: '',
      title: '',
    })
    if (parsed.success) throw new Error('parsed')
    const byPath = Object.fromEntries(
      parsed.error.issues.map((i) => [i.path.join('.'), i.message]),
    )
    expect(byPath.category).toBe('required')
    expect(byPath.participantMemberIds).toBe('participant_required')
    expect(byPath.dueOn).toBe('required')
    expect(byPath.startsAt).toBe('required')
    expect(byPath.durationMinutes).toBe('required')
    expect(Object.keys(byPath)).toContain('title')
  })

  it('refuses an unknown kind, a bad time and a length out of range', () => {
    for (const bad of [
      { category: 'training_guidance' },
      { startsAt: '7:30' },
      { durationMinutes: '10' },
      { durationMinutes: '500' },
    ]) {
      expect(newMeetingForm.safeParse({ ...form, ...bad }).success).toBe(false)
    }
  })
})

describe('"Ta opp i møte" (AC-13)', () => {
  const deviationId = '0199a1b2-0000-7000-8000-000000000200'

  it('links the meeting to the deviation it is made from, with `link_added` on both', () => {
    const change = created(leader, {
      category: 'escalated_deviation',
      source: { caseId: deviationId, audience: 'standard' },
    })
    expect(change.insert?.audience).toBe('standard')
    expect(change.links).toEqual([
      {
        fromCaseId: caseId,
        toCaseId: deviationId,
        kind: 'created_from',
        events: [
          {
            caseId,
            kind: 'link_added',
            actor: { kind: 'member', memberId: leaderId },
            body: { caseId: deviationId, kind: 'created_from' },
          },
          {
            caseId: deviationId,
            kind: 'link_added',
            actor: { kind: 'member', memberId: leaderId },
            body: { caseId, kind: 'created_from' },
          },
        ],
      },
    ])
  })

  it('makes a meeting from a restricted deviation restricted, and the `created` event says so', () => {
    const change = created(leader, {
      category: 'escalated_deviation',
      source: { caseId: deviationId, audience: 'restricted' },
    })
    expect(change.insert?.audience).toBe('restricted')
    expect(change.events[0]).toMatchObject({
      kind: 'created',
      body: { audience: 'restricted' },
    })
  })

  it('keeps the default audience from a team deviation, and links nothing without a source', () => {
    expect(
      created(leader, { source: { caseId: deviationId, audience: 'team' } })
        .insert?.audience,
    ).toBe('standard')
    expect(created(leader).links).toBeUndefined()
  })

  it('refuses a link to the meeting itself', () => {
    expect(
      meetingCreate(
        { ...base(leader), source: { caseId, audience: 'standard' } },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_link' })
  })
})
