import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import {
  type CaseAction,
  can,
  canChange,
  canSpawn,
} from '../../../src/access/can.ts'
import { caseTarget, isCaseLeader } from '../../../src/access/case.ts'
import { allowedActions, caseView } from '../../../src/access/view.ts'
import {
  addEntry,
  addPerson,
  type CaseContext,
  type CaseState,
  changeStep,
  moveNeeds,
  reopen,
  saveSection,
  stepMoveNeeds,
} from '../../../src/cases/case.ts'
import {
  hospiteringPeopleFormFor,
  moveHospiteringFormFor,
  newHospiteringFormChecked,
} from '../../../src/cases/forms.ts'
import {
  hospiteringChangePeople,
  hospiteringCreate,
  hospiteringMove,
  hospiteringPeople,
  saveHospiteringDocument,
} from '../../../src/cases/hospitering.ts'
import {
  caseReference,
  parseReference,
  validateCaseType,
} from '../../../src/cases/registry.ts'
import {
  hospitering,
  hospiteringDefaultAudience,
  hospiteringReopenStep,
  hospiteringStepCheck,
} from '../../../src/cases/types/hospitering.ts'
import type { DeputyArea, MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const teacherId = '0199a1b2-0000-7000-8000-00000000000b'
const colleagueId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const officeId = '0199a1b2-0000-7000-8000-00000000000e'
const caseId = '0199a1b2-0000-7000-8000-000000000100'

function member(
  role: MemberRole,
  memberId: string,
  areas: readonly DeputyArea[] = ['mc'],
): MemberActor {
  return {
    kind: 'member',
    memberId,
    role,
    access: 'full',
    deputyAreas: role === 'deputy_lead' ? areas : [],
  }
}

const leader = member('faglig_leder', leaderId)
const teacher = member('teacher', teacherId)
const deputy = member('deputy_lead', deputyId)
const office = member('office', officeId)

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')
const ctxOf = (memberId: string): CaseContext => ({
  now,
  actor: { kind: 'member', memberId },
})

const members = {
  [leaderId]: { status: 'active', role: 'faglig_leder' },
  [teacherId]: { status: 'active', role: 'teacher' },
  [colleagueId]: { status: 'active', role: 'teacher' },
  [deputyId]: { status: 'active', role: 'deputy_lead' },
  [officeId]: { status: 'active', role: 'office' },
} as const

const plan = {
  startsAt: '09:00',
  arena: 'driving',
  purpose: 'Se på kjøretimen i bytrafikk',
  origin: 'planned',
} as const

// The faglig leder's own hospitering of a teacher on 3 October 2026, today.
function base(creator: MemberActor = leader) {
  return {
    id: caseId,
    title: 'Faglig leders hospitering 03.10.2026',
    creatorMemberId: creator.memberId,
    creator: { role: creator.role, deputyAreas: creator.deputyAreas },
    category: 'leader' as 'leader' | 'collegial',
    audience: 'standard' as 'standard' | 'restricted',
    observedMemberId: teacherId,
    observerMemberIds: [leaderId],
    activeLeaderId: leaderId,
    members,
    dueOn: '2026-10-03',
    plan,
  }
}

function created(
  creator: MemberActor = leader,
  overrides: Partial<ReturnType<typeof base>> = {},
) {
  const result = hospiteringCreate(
    { ...base(creator), ...overrides },
    ctxOf(creator.memberId),
  )
  if (!result.ok) throw new Error(result.error)
  return result.value
}

// The hospitering as written, at a step, with the saved sections and the trail the edge folds.
function stateOf(
  step: 'planned' | 'observed' | 'closed' | 'cancelled' = 'observed',
  extra: {
    readonly sections?: readonly string[]
    readonly savedSinceEntry?: readonly string[]
    readonly dueOn?: string
    readonly creator?: MemberActor
    readonly overrides?: Partial<ReturnType<typeof base>>
    readonly area?: DeputyArea
  } = {},
): CaseState {
  const change = created(extra.creator ?? leader, extra.overrides)
  const insert = change.insert
  if (!insert) throw new Error('no case')
  const stage = hospitering.steps[step].stage
  const sections = extra.sections ?? []
  return {
    case: {
      ...insert,
      step,
      stage,
      dueOn: extra.dueOn ?? insert.dueOn,
      number: 1,
      closedAt: stage === 'closed' || stage === 'cancelled' ? now : undefined,
      version: 1,
    },
    area: extra.area ?? 'mc',
    sections: [
      ...(change.sections ?? []).map((s) => ({
        key: s.key,
        content: s.content,
        version: 1,
      })),
      ...sections.map((key) => ({ key, content: { text: 'x' }, version: 1 })),
    ],
    people: change.addPeople ?? [],
    trail: {
      savedSinceEntry: extra.savedSinceEntry ?? sections,
      leftStep: stage === 'closed' ? 'observed' : undefined,
    },
  }
}

const facts = { entries: [], links: [] }

describe('the hospitering type (spec 0026, AC-1)', () => {
  it('passes the registry check and is referenced as HOS', () => {
    expect(validateCaseType(hospitering).ok).toBe(true)
    expect(caseReference('hospitering', 4)).toBe('HOS-4')
    expect(parseReference('hos-4')).toEqual({ type: 'hospitering', number: 4 })
  })

  it('declares its steps, fields, roles and rules', () => {
    expect(
      Object.fromEntries(
        Object.entries(hospitering.steps).map(([k, s]) => [k, s.stage]),
      ),
    ).toEqual({
      planned: 'new',
      observed: 'in_progress',
      closed: 'closed',
      cancelled: 'cancelled',
    })
    // Never straight from planned to closed.
    expect(hospitering.steps.planned.next).toEqual(['observed'])
    expect(hospitering.categories).toEqual(['leader', 'collegial'])
    expect(hospitering.fields).toEqual({
      title: 'required',
      severity: 'absent',
      class: 'optional',
      due: 'required',
      category: 'required',
    })
    expect(hospitering.personRoles).toEqual([
      'reporter',
      'observer',
      'observed',
    ])
    expect(hospitering.flowRoles).toEqual(['observer', 'observed'])
    expect(hospitering.allowedAudiences).toEqual(['standard', 'restricted'])
    expect(hospitering.creatorCategories).toEqual({ teacher: ['collegial'] })
    expect(hospitering.refusePastDue).toBeUndefined()
    expect(hospitering.reasonReaders).toBeUndefined()
    expect(hospitering.inboxLeadersSeeNew).toBe(false)
  })

  it('reopens to planned while its date is ahead, else to observed', () => {
    const ahead = stateOf('cancelled', { dueOn: '2026-10-10' })
    expect(hospiteringReopenStep(ahead, '2026-10-03')).toBe('planned')
    expect(hospiteringReopenStep(ahead, '2026-10-10')).toBe('observed')
    expect(
      reopen(ahead, { expectedVersion: 1, reason: 'Ny dato' }, ctxOf(leaderId)),
    ).toMatchObject({
      ok: true,
      value: { patch: { values: { step: 'planned' } } },
    })
    const past = stateOf('closed', { dueOn: '2026-10-01' })
    expect(
      reopen(past, { expectedVersion: 1, reason: 'Mer' }, ctxOf(leaderId)),
    ).toMatchObject({
      ok: true,
      value: { patch: { values: { step: 'observed' } } },
    })
  })

  it('starts restricted for a colleague and standard for the faglig leder (AC-2)', () => {
    expect(hospiteringDefaultAudience('leader')).toBe('standard')
    expect(hospiteringDefaultAudience('collegial')).toBe('restricted')
  })
})

describe('the date rule (AC-5)', () => {
  it('is not observed before its date in Europe/Oslo', () => {
    const tomorrow = stateOf('planned', { dueOn: '2026-10-04' })
    expect(hospiteringStepCheck(tomorrow, 'observed', { ...facts, now })).toBe(
      'hospitering_in_future',
    )
    expect(
      changeStep(
        tomorrow,
        { to: 'observed', expectedVersion: 1, facts },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'hospitering_in_future' })
    const today = stateOf('planned')
    expect(
      changeStep(
        today,
        { to: 'observed', expectedVersion: 1, facts },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })
})

describe('closing with the joint closing or a reason (AC-5, AC-12 orReason)', () => {
  const close = (state: CaseState, reason?: string) =>
    changeStep(
      state,
      { to: 'closed', expectedVersion: 1, reason, facts },
      ctxOf(leaderId),
    )

  it('answers reason_required, not section_required, without a joint closing', () => {
    const open = stateOf('observed')
    expect(stepMoveNeeds(hospitering, open, 'closed')).toEqual({
      missingSection: 'joint_closing',
      reasonForSection: true,
      reason: false,
    })
    expect(close(open)).toEqual({ ok: false, error: 'reason_required' })
    expect(close(open, '   ')).toEqual({ ok: false, error: 'reason_required' })
  })

  it('closes with a reason, which the closed event carries', () => {
    const closed = close(stateOf('observed'), 'Læreren ble syk')
    expect(closed).toMatchObject({
      ok: true,
      value: {
        events: [{ kind: 'closed', reason: 'Læreren ble syk' }],
      },
    })
  })

  it('closes with a joint closing saved since it was observed, and drops a reason sent with it', () => {
    const done = stateOf('observed', { sections: ['joint_closing'] })
    const closed = close(done, 'Unødvendig')
    expect(closed.ok).toBe(true)
    if (!closed.ok) return
    expect(closed.value.events[0]).toMatchObject({ kind: 'closed' })
    expect(closed.value.events[0]?.reason).toBeUndefined()
  })

  it('needs a new joint closing after a reopen (sectionRequiredSinceEntry)', () => {
    const reopened = stateOf('observed', {
      sections: ['joint_closing'],
      savedSinceEntry: [],
    })
    expect(close(reopened)).toEqual({ ok: false, error: 'reason_required' })
    // Saving it unchanged confirms it, so the next close passes.
    const resaved = saveSection(
      reopened,
      { key: 'joint_closing', content: { text: 'x' }, expectedVersion: 1 },
      ctxOf(teacherId),
    )
    expect(resaved).toMatchObject({ ok: true })
    if (resaved.ok) expect(resaved.value.sections).toHaveLength(1)
  })

  it('keeps every other type’s missing section as section_required', () => {
    expect(
      moveNeeds(hospitering, { from: 'observed', to: 'closed' }, [
        'joint_closing',
      ]),
    ).toEqual({
      missingSection: undefined,
      reasonForSection: false,
      reason: false,
    })
  })
})

describe('hospiteringPeople (AC-2, AC-4)', () => {
  const people = (
    overrides: Partial<Parameters<typeof hospiteringPeople>[0]>,
  ) =>
    hospiteringPeople({
      category: 'leader',
      observedMemberId: teacherId,
      observerMemberIds: [leaderId],
      activeLeaderId: leaderId,
      members,
      ...overrides,
    })

  it('makes the observed and each observer', () => {
    expect(people({ observerMemberIds: [leaderId, deputyId] })).toEqual({
      ok: true,
      value: [
        { memberId: teacherId, role: 'observed' },
        { memberId: leaderId, role: 'observer' },
        { memberId: deputyId, role: 'observer' },
      ],
    })
    expect(
      people({
        category: 'collegial',
        observerMemberIds: [colleagueId],
        activeLeaderId: undefined,
      }),
    ).toMatchObject({ ok: true })
  })

  it('refuses each broken rule with its own error', () => {
    expect(people({ observedMemberId: undefined })).toEqual({
      ok: false,
      error: 'observed_required',
    })
    expect(people({ activeLeaderId: undefined })).toEqual({
      ok: false,
      error: 'no_owner',
    })
    expect(people({ observerMemberIds: [] })).toEqual({
      ok: false,
      error: 'observer_required',
    })
    // The faglig leder is always among the observers of their own hospitering.
    expect(people({ observerMemberIds: [deputyId] })).toEqual({
      ok: false,
      error: 'observer_required',
    })
    expect(people({ observerMemberIds: [leaderId, teacherId] })).toEqual({
      ok: false,
      error: 'same_person',
    })
    // The medansvarlig is a deputy lead, and only one.
    expect(people({ observerMemberIds: [leaderId, colleagueId] })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(
      people({
        observerMemberIds: [leaderId, deputyId, colleagueId],
      }),
    ).toEqual({ ok: false, error: 'invalid_content' })
    // The observed teacher teaches: never office or the faglig leder.
    expect(people({ observedMemberId: officeId })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(
      people({
        category: 'collegial',
        observedMemberId: leaderId,
        observerMemberIds: [teacherId],
      }),
    ).toEqual({ ok: false, error: 'member_not_found' })
    // A collegial hospitering has exactly one observer, never office.
    expect(
      people({
        category: 'collegial',
        observerMemberIds: [colleagueId, deputyId],
      }),
    ).toEqual({ ok: false, error: 'invalid_content' })
    expect(
      people({ category: 'collegial', observerMemberIds: [officeId] }),
    ).toEqual({ ok: false, error: 'member_not_found' })
    // A member who left is no member.
    expect(
      people({
        members: {
          ...members,
          [teacherId]: { status: 'deactivated', role: 'teacher' },
        },
      }),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })
})

describe('hospiteringCreate (AC-2)', () => {
  it('writes the case, its creator as owner and reporter, its people and its plan in one change', () => {
    const change = created()
    expect(change.insert).toMatchObject({
      id: caseId,
      type: 'hospitering',
      step: 'planned',
      stage: 'new',
      category: 'leader',
      audience: 'standard',
      ownerMemberId: leaderId,
      dueOn: '2026-10-03',
    })
    expect(change.addPeople).toEqual([
      { memberId: leaderId, role: 'reporter' },
      { memberId: teacherId, role: 'observed' },
      { memberId: leaderId, role: 'observer' },
    ])
    expect(change.sections).toEqual([
      { key: 'plan', content: plan, expectedVersion: undefined },
    ])
    expect(change.events.map((e) => e.kind)).toEqual([
      'created',
      'person_added',
      'person_added',
      'section_saved',
    ])
  })

  it('may be recorded afterwards, with a past date', () => {
    expect(created(leader, { dueOn: '2026-09-01' }).insert?.dueOn).toBe(
      '2026-09-01',
    )
  })

  it('lets a teacher plan a collegial one they take part in, never one without them', () => {
    const own = created(teacher, {
      category: 'collegial',
      audience: 'restricted',
      observedMemberId: colleagueId,
      observerMemberIds: [teacherId],
      activeLeaderId: undefined,
    })
    expect(own.insert).toMatchObject({
      ownerMemberId: teacherId,
      audience: 'restricted',
    })
    expect(
      hospiteringCreate(
        {
          ...base(teacher),
          category: 'collegial',
          observedMemberId: colleagueId,
          observerMemberIds: [deputyId],
        },
        ctxOf(teacherId),
      ),
    ).toEqual({ ok: false, error: 'creator_not_involved' })
  })

  it('needs a deputy lead planning the faglig leder’s own to give a class in their area', () => {
    expect(
      hospiteringCreate(
        { ...base(deputy), observerMemberIds: [leaderId, deputyId] },
        ctxOf(deputyId),
      ),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      hospiteringCreate(
        { ...base(deputy), classCode: 'T', classArea: 'tractor' },
        ctxOf(deputyId),
      ),
    ).toEqual({ ok: false, error: 'forbidden' })
    expect(
      hospiteringCreate(
        { ...base(deputy), classCode: 'A', classArea: 'mc' },
        ctxOf(deputyId),
      ).ok,
    ).toBe(true)
    // A collegial one needs no class.
    expect(
      hospiteringCreate(
        {
          ...base(deputy),
          category: 'collegial',
          observerMemberIds: [colleagueId],
        },
        ctxOf(deputyId),
      ).ok,
    ).toBe(true)
  })

  it('needs a reason for a spot check, and keeps none on any other origin', () => {
    expect(
      hospiteringCreate(
        { ...base(), plan: { ...plan, origin: 'spot_check' } },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    const spot = created(leader, {
      plan: { ...plan, origin: 'spot_check', spotCheckReason: ' Klage ' },
    } as never)
    expect(spot.sections?.[0]?.content).toMatchObject({
      origin: 'spot_check',
      spotCheckReason: 'Klage',
    })
    const planned = created(leader, {
      plan: { ...plan, spotCheckReason: 'Glemt' },
    } as never)
    expect(planned.sections?.[0]?.content).not.toHaveProperty('spotCheckReason')
  })

  it('refuses a category off the list', () => {
    expect(
      hospiteringCreate(
        { ...base(), category: 'peer' as never },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'invalid_category' })
  })
})

describe('the create check (AC-2, AC-10, AC-12)', () => {
  const creates = (
    actor: MemberActor,
    category: string,
    audience: 'standard' | 'restricted' | 'team' = 'standard',
  ) =>
    can(actor, {
      kind: 'create',
      type: 'hospitering',
      audience,
      area: undefined,
      ownerIsDefault: true,
      category,
    }).ok

  it('lets leaders create both kinds and a teacher only a collegial one; office none', () => {
    expect(creates(leader, 'leader')).toBe(true)
    expect(creates(deputy, 'leader')).toBe(true)
    expect(creates(teacher, 'collegial')).toBe(true)
    expect(creates(teacher, 'leader')).toBe(false)
    expect(creates(office, 'collegial')).toBe(false)
  })

  it('never makes one the whole staff reads', () => {
    expect(creates(leader, 'leader', 'restricted')).toBe(true)
    expect(creates(leader, 'leader', 'team')).toBe(false)
  })
})

describe('who writes what (AC-3, AC-10)', () => {
  // A deputy lead in `mc` observed on a hospitering with a class in their area.
  const deputyObserved = (step: 'planned' | 'observed' = 'observed') =>
    stateOf(step, {
      overrides: { observedMemberId: deputyId },
    })

  const allowed = (actor: MemberActor, state: CaseState, action: CaseAction) =>
    can(actor, { kind: 'case', target: caseTarget(state), ...action } as never)
      .ok

  it('lets each voice write only its own section', () => {
    const state = stateOf('observed')
    const save = (section: string) => ({ key: 'saveSection', section }) as const
    expect(allowed(leader, state, save('observation'))).toBe(true)
    expect(allowed(teacher, state, save('observation'))).toBe(false)
    expect(allowed(teacher, state, save('reflection'))).toBe(true)
    expect(allowed(leader, state, save('reflection'))).toBe(false)
    expect(
      allowed(teacher, state, { key: 'addEntry', section: 'fact_corrections' }),
    ).toBe(true)
    expect(
      allowed(leader, state, { key: 'addEntry', section: 'fact_corrections' }),
    ).toBe(false)
    expect(allowed(teacher, state, save('joint_closing'))).toBe(true)
    expect(allowed(leader, state, save('joint_closing'))).toBe(true)
    expect(allowed(deputy, state, save('joint_closing'))).toBe(false)
    expect(allowed(leader, state, save('leader_comment'))).toBe(true)
    expect(allowed(deputy, state, save('leader_comment'))).toBe(true)
    expect(allowed(teacher, state, save('leader_comment'))).toBe(false)
    expect(allowed(leader, state, save('plan'))).toBe(true)
    expect(allowed(teacher, state, save('plan'))).toBe(false)
  })

  it('writes each section only at its steps, the leader comment also once closed', () => {
    const planned = stateOf('planned')
    expect(
      saveSection(
        planned,
        { key: 'observation', content: { text: 'Så godt' } },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      addEntry(
        planned,
        {
          id: '0199a1b2-0000-7000-8000-000000000200',
          key: 'fact_corrections',
          content: { text: 'Det var 45 minutter' },
        },
        ctxOf(teacherId),
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    const closed = stateOf('closed')
    expect(
      saveSection(
        closed,
        { key: 'leader_comment', content: { text: 'Bra' } },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
    expect(
      saveSection(
        closed,
        { key: 'reflection', content: { text: 'Sent' } },
        ctxOf(teacherId),
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
    const offered = allowedActions(leader, closed)
    expect(offered.sections.leader_comment).toEqual(['saveSection'])
  })

  it('never lets a deputy lead lead their own hospitering, in their own area', () => {
    const state = deputyObserved()
    const target = caseTarget(state)
    expect(isCaseLeader(deputy, target)).toBe(false)
    // The same deputy leads a colleague's hospitering in their area.
    expect(isCaseLeader(deputy, caseTarget(stateOf('observed')))).toBe(true)
    expect(
      allowed(deputy, state, {
        key: 'saveSection',
        section: 'leader_comment',
      }),
    ).toBe(false)
    expect(allowed(deputy, state, { key: 'cancel' })).toBe(false)
    expect(allowed(deputy, state, { key: 'changeStep' })).toBe(false)
    expect(
      allowed(deputy, state, {
        key: 'changeAudience',
        toAudience: 'restricted',
      }),
    ).toBe(false)
    expect(allowed(deputy, state, { key: 'addNote' })).toBe(false)
    // They still write their own voice.
    expect(
      allowed(deputy, state, { key: 'saveSection', section: 'reflection' }),
    ).toBe(true)
  })

  it('sets the observer and the observed only through its own flows', () => {
    const state = stateOf('planned')
    for (const key of ['addPerson', 'removePerson'] as const) {
      for (const role of ['observer', 'observed'] as const) {
        expect(allowed(leader, state, { key, role }), `${key} ${role}`).toBe(
          false,
        )
      }
    }
    // Core adds them as any person for the flows that may.
    expect(
      addPerson(
        state,
        {
          memberId: deputyId,
          role: 'observer',
          member: { status: 'active' },
        },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })

  it('never opens a hospitering to the whole staff', () => {
    const state = stateOf('observed')
    expect(
      allowed(leader, state, { key: 'changeAudience', toAudience: 'team' }),
    ).toBe(false)
    expect(
      allowed(leader, state, {
        key: 'changeAudience',
        toAudience: 'restricted',
      }),
    ).toBe(true)
  })

  it('shows every section to everyone on it, the leader’s comment to the observed teacher too', () => {
    const state = stateOf('closed', {
      sections: ['observation', 'reflection', 'leader_comment'],
    })
    const view = caseView(teacher, {
      state,
      events: [],
      shareEvents: [],
      everPersonIds: [],
    })
    expect(view.readsSections).toEqual([
      'plan',
      'observation',
      'reflection',
      'fact_corrections',
      'joint_closing',
      'leader_comment',
    ])
    expect(view.people).toHaveLength(3)
  })
})

describe('saveHospiteringDocument (AC-3)', () => {
  it('saves the plan through its own rule, the spot check’s reason', () => {
    const state = stateOf('planned')
    expect(
      saveHospiteringDocument(
        state,
        {
          key: 'plan',
          content: { ...plan, origin: 'spot_check' },
          expectedVersion: 1,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      saveHospiteringDocument(
        state,
        { key: 'plan', content: { ...plan }, expectedVersion: 1 },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
    expect(
      saveHospiteringDocument(
        stateOf('observed'),
        { key: 'observation', content: { text: 'Rolig og tydelig' } },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })
})

describe('the browser’s create form (AC-2)', () => {
  const form = {
    id: caseId,
    category: 'collegial',
    observedMemberId: teacherId,
    observerMemberId: '',
    dueOn: '2026-10-03',
    startsAt: '',
    classCode: '',
    arena: 'theory',
    arenaDetail: '',
    place: '',
    purpose: 'Lære av hverandre',
    origin: 'planned',
    spotCheckReason: '',
    audience: 'restricted',
    title: 'Kollegahospitering 03.10.2026',
  }
  const messages = (value: Record<string, unknown>) => {
    const parsed = newHospiteringFormChecked.safeParse(value)
    return parsed.success
      ? []
      : parsed.error.issues.map((i) => `${i.path.join('.')}:${i.message}`)
  }

  it('names the observer of a collegial one, never the observed, and a spot check’s reason', () => {
    expect(messages(form)).toEqual(['observerMemberId:observer_required'])
    expect(messages({ ...form, observerMemberId: teacherId })).toEqual([
      'observerMemberId:same_person',
    ])
    expect(
      messages({
        ...form,
        observerMemberId: colleagueId,
        origin: 'spot_check',
      }),
    ).toEqual(['spotCheckReason:required'])
    expect(messages({ ...form, observerMemberId: colleagueId })).toEqual([])
    expect(messages({ ...form, observedMemberId: '' })[0]).toBe(
      'observedMemberId:observed_required',
    )
  })
})

describe('"Flytt hospiteringen" (AC-5)', () => {
  const move = (
    state: CaseState,
    input: { dueOn: string; reason?: string; counted?: boolean },
    by = leaderId,
  ) =>
    hospiteringMove(
      state,
      {
        expectedVersion: state.case.version,
        dueOn: input.dueOn,
        reason: input.reason,
        counted: input.counted ?? false,
      },
      ctxOf(by),
    )

  it('moves the date with its reason, as a moved date on the timeline', () => {
    const result = move(stateOf('planned'), {
      dueOn: '2026-11-04',
      reason: 'Eleven var syk.',
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.patch).toEqual({
      expectedVersion: 1,
      values: { dueOn: '2026-11-04' },
    })
    expect(result.value.events).toMatchObject([
      {
        kind: 'due_changed',
        reason: 'Eleven var syk.',
        body: { from: '2026-10-03', to: '2026-11-04' },
      },
    ])
  })

  it('needs a reason for a new date', () => {
    expect(move(stateOf('planned'), { dueOn: '2026-11-04' })).toEqual({
      ok: false,
      error: 'reason_required',
    })
  })

  it('never puts an observed one after today, in Europe/Oslo', () => {
    expect(
      move(stateOf('observed'), { dueOn: '2026-10-04', reason: 'Feil dato' }),
    ).toEqual({ ok: false, error: 'hospitering_in_future' })
    expect(
      move(stateOf('observed'), { dueOn: '2026-10-01', reason: 'Feil dato' })
        .ok,
    ).toBe(true)
  })

  it('keeps the date of one counted on a plan line, and of a closed one', () => {
    expect(
      move(stateOf('planned'), {
        dueOn: '2026-11-04',
        reason: 'Flyttet',
        counted: true,
      }),
    ).toEqual({ ok: false, error: 'hospitering_counted' })
    expect(
      move(stateOf('closed'), { dueOn: '2026-10-01', reason: 'Flyttet' }),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('is a date change only a leader or the owner may make', () => {
    const state = stateOf('planned')
    const result = move(state, { dueOn: '2026-11-04', reason: 'Flyttet' })
    if (!result.ok) throw new Error(result.error)
    const target = caseTarget(state)
    expect(canChange(leader, target, result.value).ok).toBe(true)
    expect(canChange(teacher, target, result.value).ok).toBe(false)
  })

  it('checks the same rules in the browser', () => {
    const observed = moveHospiteringFormFor({
      dueOn: '2026-10-01',
      observed: true,
      today: '2026-10-03',
    })
    expect(
      observed.safeParse({ dueOn: '2026-10-04', reason: 'x' }).error?.issues,
    ).toMatchObject([{ path: ['dueOn'], message: 'hospitering_in_future' }])
    expect(
      observed.safeParse({ dueOn: '2026-10-02', reason: '' }).error?.issues,
    ).toMatchObject([{ path: ['reason'], message: 'required' }])
    expect(
      observed.safeParse({ dueOn: '2026-10-01', reason: '' }).success,
    ).toBe(true)
  })
})

describe('"Endre deltakere" (AC-4)', () => {
  const change = (
    state: CaseState,
    input: {
      observedMemberId?: string
      observerMemberIds: readonly string[]
      ownerRole?: MemberRole
    },
    by = leaderId,
  ) =>
    hospiteringChangePeople(
      state,
      {
        ...input,
        activeLeaderId: leaderId,
        members,
      },
      ctxOf(by),
    )

  it('swaps the observed teacher and adds a medansvarlig in one change', () => {
    const state = stateOf('planned')
    const result = change(state, {
      observedMemberId: colleagueId,
      observerMemberIds: [leaderId, deputyId],
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.removePeople).toEqual([
      { memberId: teacherId, role: 'observed' },
    ])
    expect(result.value.addPeople).toEqual([
      { memberId: colleagueId, role: 'observed' },
      { memberId: deputyId, role: 'observer' },
    ])
    expect(result.value.events.map((e) => e.kind)).toEqual([
      'person_removed',
      'person_added',
      'person_added',
    ])
    // Checked as the type's own flow: a leader or the owner, never the observed teacher.
    const target = caseTarget(state)
    expect(canChange(leader, target, result.value).ok).toBe(true)
    expect(canChange(teacher, target, result.value).ok).toBe(false)
    expect(
      can(leader, { kind: 'case', target, key: 'changeFlowPeople' }).ok,
    ).toBe(true)
    expect(
      can(teacher, { kind: 'case', target, key: 'changeFlowPeople' }).ok,
    ).toBe(false)
  })

  it('writes nothing when the same people are named', () => {
    expect(
      change(stateOf('planned'), {
        observedMemberId: teacherId,
        observerMemberIds: [leaderId],
      }),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('keeps AC-2’s rules', () => {
    const state = stateOf('planned')
    expect(
      change(state, { observedMemberId: teacherId, observerMemberIds: [] }),
    ).toEqual({ ok: false, error: 'observer_required' })
    expect(
      change(state, {
        observedMemberId: deputyId,
        observerMemberIds: [leaderId, deputyId],
      }),
    ).toEqual({ ok: false, error: 'same_person' })
    expect(
      change(state, {
        observedMemberId: undefined,
        observerMemberIds: [leaderId],
      }),
    ).toEqual({ ok: false, error: 'observed_required' })
  })

  it('changes people only while planned', () => {
    const people = {
      observedMemberId: colleagueId,
      observerMemberIds: [leaderId],
    }
    expect(change(stateOf('observed'), people)).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    expect(change(stateOf('closed'), people)).toEqual({
      ok: false,
      error: 'case_frozen',
    })
  })

  it('keeps a teacher who owns a collegial one on it', () => {
    const state = stateOf('planned', {
      creator: teacher,
      overrides: {
        category: 'collegial',
        audience: 'restricted',
        observedMemberId: colleagueId,
        observerMemberIds: [teacherId],
      },
    })
    expect(
      change(
        state,
        {
          observedMemberId: colleagueId,
          observerMemberIds: [deputyId],
          ownerRole: 'teacher',
        },
        teacherId,
      ),
    ).toEqual({ ok: false, error: 'creator_not_involved' })
    const swapped = change(
      state,
      {
        observedMemberId: deputyId,
        observerMemberIds: [teacherId],
        ownerRole: 'teacher',
      },
      teacherId,
    )
    if (!swapped.ok) throw new Error(swapped.error)
    // The owner may change them; the colleague observed may not.
    const target = caseTarget(state)
    expect(canChange(teacher, target, swapped.value).ok).toBe(true)
    expect(
      canChange(member('teacher', colleagueId), target, swapped.value).ok,
    ).toBe(false)
  })

  it('checks the same rules in the browser', () => {
    const collegial = hospiteringPeopleFormFor('collegial')
    expect(
      collegial.safeParse({ observedMemberId: teacherId, observerMemberId: '' })
        .error?.issues,
    ).toMatchObject([
      { path: ['observerMemberId'], message: 'observer_required' },
    ])
    expect(
      hospiteringPeopleFormFor('leader').safeParse({
        observedMemberId: deputyId,
        observerMemberId: deputyId,
      }).error?.issues,
    ).toMatchObject([{ path: ['observerMemberId'], message: 'same_person' }])
    expect(
      hospiteringPeopleFormFor('leader').safeParse({
        observedMemberId: teacherId,
        observerMemberId: '',
      }).success,
    ).toBe(true)
  })
})

describe('"Opprett tiltak" and "Ta opp i møte" (AC-9)', () => {
  it('lets a leader of the case make a follow up or a meeting from it, open or closed', () => {
    for (const step of ['observed', 'closed'] as const) {
      const target = caseTarget(stateOf(step))
      expect(canSpawn(leader, target, 'follow_up').ok).toBe(true)
      expect(canSpawn(leader, target, 'meeting').ok).toBe(true)
      expect(canSpawn(deputy, target, 'follow_up').ok).toBe(true)
    }
  })

  it('refuses the observed teacher, a deputy observed in their own area, and office', () => {
    const target = caseTarget(stateOf('observed'))
    expect(canSpawn(teacher, target, 'follow_up')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    const own = caseTarget(
      stateOf('observed', { overrides: { observedMemberId: deputyId } }),
    )
    expect(canSpawn(deputy, own, 'meeting').ok).toBe(false)
    expect(canSpawn(office, target, 'meeting').ok).toBe(false)
  })
})
