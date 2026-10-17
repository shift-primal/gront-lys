import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import {
  allowedActions,
  caseView,
  offeredActions,
} from '../../../src/access/view.ts'
import {
  type CaseContext,
  type CaseState,
  changeFields,
  changeStep,
  createCase,
} from '../../../src/cases/case.ts'
import { followUpCreate } from '../../../src/cases/flows.ts'
import { newFollowUpFormFor } from '../../../src/cases/forms.ts'
import { caseReference, validateCaseType } from '../../../src/cases/registry.ts'
import { followUp } from '../../../src/cases/types/follow-up.ts'
import { picksCase } from '../../../src/inbox/items.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const ownerId = '0199a1b2-0000-7000-8000-00000000000b'
const controllerId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const affectedId = '0199a1b2-0000-7000-8000-00000000000e'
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
const owner = member('teacher', ownerId)
const controller = member('teacher', controllerId)
const affected = member('teacher', affectedId)
const deputy = member('deputy_lead', deputyId)

// Saturday 3 October 2026, 12:00 in Oslo; 23:30 on 3 October in UTC is already the 4th in Oslo.
const now = new Date('2026-10-03T10:00:00Z')
const ctx: CaseContext = {
  now,
  actor: { kind: 'member', memberId: leaderId },
}

function state(step: string, stage: CaseState['case']['stage']): CaseState {
  return {
    case: {
      id: caseId,
      type: 'follow_up',
      number: 3,
      title: 'Veiledning i speilrutiner',
      stage,
      step,
      severity: undefined,
      ownerMemberId: ownerId,
      classCode: undefined,
      dueOn: '2026-10-20',
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 2,
    },
    area: undefined,
    sections: [],
    people: [
      { memberId: leaderId, role: 'reporter' },
      { memberId: affectedId, role: 'affected' },
      { memberId: controllerId, role: 'controller' },
    ],
  }
}

const open = state('open', 'new')
const working = state('in_progress', 'in_progress')
const inControl = state('for_control', 'in_progress')

describe('the follow up type (spec 0019, AC-1)', () => {
  it('passes the registry check and is referenced as TIL', () => {
    expect(validateCaseType(followUp).ok).toBe(true)
    expect(caseReference('follow_up', 4)).toBe('TIL-4')
  })

  it('declares its steps, fields, roles and rules', () => {
    expect(Object.keys(followUp.steps)).toEqual([
      'open',
      'in_progress',
      'for_control',
      'closed',
      'cancelled',
    ])
    expect(followUp.fields).toEqual({
      title: 'required',
      severity: 'optional',
      class: 'optional',
      due: 'required',
      category: 'optional',
    })
    expect(followUp.personRoles).toEqual(['reporter', 'affected', 'controller'])
    expect(followUp.creators).toEqual(['faglig_leder', 'deputy_lead'])
    expect(followUp.defaultOwner).toBe('creator')
    expect(followUp.inboxLeadersSeeNew).toBe(false)
    expect(followUp.peopleReaders).toEqual(['leader', 'owner', 'controller'])
  })

  it('never enters control by a plain step move (AC-6)', () => {
    expect(
      changeStep(working, { to: 'for_control', expectedVersion: 2 }, ctx),
    ).toEqual({ ok: false, error: 'invalid_transition' })
    expect(
      changeStep(open, { to: 'for_control', expectedVersion: 2 }, ctx),
    ).toEqual({ ok: false, error: 'invalid_transition' })
  })

  it('closes straight from open or in progress, with no control (AC-7)', () => {
    for (const s of [open, working]) {
      const moved = changeStep(s, { to: 'closed', expectedVersion: 2 }, ctx)
      expect(moved.ok && moved.value.events[0]?.kind).toBe('closed')
    }
  })

  it('asks why when sending back from control', () => {
    expect(
      changeStep(inControl, { to: 'in_progress', expectedVersion: 2 }, ctx),
    ).toEqual({ ok: false, error: 'reason_required' })
    const back = changeStep(
      inControl,
      {
        to: 'in_progress',
        expectedVersion: 2,
        reason: 'Mangler dokumentasjon',
      },
      ctx,
    )
    expect(back.ok && back.value.events[0]?.kind).toBe('step_changed')
  })
})

describe('creating a follow up (AC-2)', () => {
  const base = {
    id: caseId,
    title: 'Veiledning i speilrutiner',
    reporterMemberId: leaderId,
    ownerMemberId: ownerId,
    owner: { status: 'active' as const },
    dueOn: '2026-10-20',
  }

  it('makes the case with its owner and deadline, the creator as reporter', () => {
    const created = followUpCreate(base, ctx)
    if (!created.ok) throw new Error(created.error)
    expect(created.value.insert).toMatchObject({
      type: 'follow_up',
      step: 'open',
      stage: 'new',
      ownerMemberId: ownerId,
      dueOn: '2026-10-20',
      audience: 'standard',
    })
    expect(created.value.addPeople).toEqual([
      { memberId: leaderId, role: 'reporter' },
    ])
  })

  it('refuses a deadline before today in Oslo, and takes today', () => {
    expect(followUpCreate({ ...base, dueOn: '2026-10-02' }, ctx)).toEqual({
      ok: false,
      error: 'due_in_past',
    })
    expect(followUpCreate({ ...base, dueOn: '2026-10-03' }, ctx).ok).toBe(true)
    // Late in the evening UTC is already the next day in Oslo.
    const late = { ...ctx, now: new Date('2026-10-03T22:30:00Z') }
    expect(followUpCreate({ ...base, dueOn: '2026-10-03' }, late)).toEqual({
      ok: false,
      error: 'due_in_past',
    })
  })

  it('needs a deadline and an active owner', () => {
    expect(followUpCreate({ ...base, dueOn: undefined }, ctx)).toEqual({
      ok: false,
      error: 'field_required',
    })
    expect(
      followUpCreate({ ...base, owner: { status: 'deactivated' } }, ctx),
    ).toEqual({ ok: false, error: 'owner_not_active' })
    expect(followUpCreate({ ...base, owner: undefined }, ctx)).toEqual({
      ok: false,
      error: 'owner_not_active',
    })
  })

  it('takes the creator as the owner when none is named', () => {
    const created = createCase(
      {
        id: caseId,
        type: 'follow_up',
        title: 'Egen oppfølging',
        reporterMemberId: deputyId,
        activeLeaderId: leaderId,
        dueOn: '2026-10-20',
      },
      ctx,
    )
    expect(created.ok && created.value.insert?.ownerMemberId).toBe(deputyId)
  })

  it('lets a leader or deputy create; a deputy owns one with no class, but names another owner only in their area', () => {
    const create = (actor: MemberActor, ownerIsDefault: boolean, area?: 'mc') =>
      can(actor, {
        kind: 'create',
        type: 'follow_up',
        audience: 'standard',
        area,
        ownerIsDefault,
      }).ok
    expect(create(leader, true)).toBe(true)
    expect(create(leader, false)).toBe(true)
    expect(create(deputy, true)).toBe(true)
    expect(create(deputy, false)).toBe(false)
    expect(create(deputy, false, 'mc')).toBe(true)
    expect(create(owner, true)).toBe(false)
    expect(create(member('office', ownerId), true)).toBe(false)
  })
})

describe('a follow up made from a deviation (AC-9, AC-10)', () => {
  const sourceId = '0199a1b2-0000-7000-8000-000000000200'
  const base = {
    id: caseId,
    title: 'Veiledning i speilrutiner',
    reporterMemberId: leaderId,
    ownerMemberId: ownerId,
    owner: { status: 'active' as const },
    dueOn: '2026-10-20',
  }

  it('links the follow up to its source, with link_added on both, in the same change', () => {
    const created = followUpCreate({ ...base, sourceCaseId: sourceId }, ctx)
    if (!created.ok) throw new Error(created.error)
    expect(created.value.links).toEqual([
      {
        fromCaseId: caseId,
        toCaseId: sourceId,
        kind: 'created_from',
        events: [
          {
            caseId,
            kind: 'link_added',
            actor: ctx.actor,
            body: { caseId: sourceId, kind: 'created_from' },
          },
          {
            caseId: sourceId,
            kind: 'link_added',
            actor: ctx.actor,
            body: { caseId, kind: 'created_from' },
          },
        ],
      },
    ])
    // The case's own events stay its own; the link carries both of its events.
    expect(created.value.events.map((e) => e.kind)).toEqual(['created'])
  })

  it('writes no link without a source, and refuses a source that is the case itself', () => {
    const plain = followUpCreate(base, ctx)
    expect(plain.ok && plain.value.links).toBeUndefined()
    expect(followUpCreate({ ...base, sourceCaseId: caseId }, ctx)).toEqual({
      ok: false,
      error: 'invalid_link',
    })
  })

  it('still checks the follow up itself first', () => {
    expect(
      followUpCreate(
        { ...base, dueOn: '2026-10-02', sourceCaseId: sourceId },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'due_in_past' })
  })
})

describe('"Flere detaljer" on a new follow up (AC-2)', () => {
  const base = {
    id: caseId,
    title: 'Veiledning i speilrutiner',
    reporterMemberId: leaderId,
    ownerMemberId: ownerId,
    owner: { status: 'active' as const },
    dueOn: '2026-10-20',
  }
  const teacher = { status: 'active' as const, role: 'teacher' as const }

  it('writes the details, each affected teacher and the description in the one change', () => {
    const created = followUpCreate(
      {
        ...base,
        category: 'training_guidance',
        severity: 'high',
        classCode: 'B',
        text: ' Tre økter med speil. ',
        foundOn: '2026-10-03',
        affectedMemberIds: [affectedId, controllerId, affectedId],
        affected: {
          [affectedId]: teacher,
          [controllerId]: { status: 'active', role: 'deputy_lead' },
        },
      },
      ctx,
    )
    if (!created.ok) throw new Error(created.error)
    expect(created.value.insert).toMatchObject({
      category: 'training_guidance',
      severity: 'high',
      classCode: 'B',
    })
    expect(created.value.addPeople).toEqual([
      { memberId: leaderId, role: 'reporter' },
      { memberId: affectedId, role: 'affected' },
      { memberId: controllerId, role: 'affected' },
    ])
    expect(created.value.sections?.[0]).toEqual({
      key: 'description',
      content: { text: 'Tre økter med speil.', foundOn: '2026-10-03' },
      expectedVersion: undefined,
    })
    expect(created.value.events.map((e) => e.kind)).toEqual([
      'created',
      'person_added',
      'person_added',
      'section_saved',
    ])
  })

  it('writes no description and nobody affected when the details are left out', () => {
    const created = followUpCreate(base, ctx)
    expect(created.ok && created.value.sections?.[0]).toBeUndefined()
    expect(created.ok && created.value.addPeople).toHaveLength(1)
  })

  it('takes only an active teaching member as affected', () => {
    const refused = { ok: false, error: 'member_not_found' }
    const one = (member?: {
      status: 'active' | 'deactivated'
      role: 'teacher' | 'office'
    }) =>
      followUpCreate(
        {
          ...base,
          affectedMemberIds: [affectedId],
          affected: member ? { [affectedId]: member } : {},
        },
        ctx,
      )
    expect(one()).toEqual(refused)
    expect(one({ status: 'active', role: 'office' })).toEqual(refused)
    expect(one({ status: 'deactivated', role: 'teacher' })).toEqual(refused)
    expect(one({ status: 'active', role: 'teacher' }).ok).toBe(true)
  })

  it('refuses a found date after today in Oslo, a found date with no text, and an unknown kind', () => {
    // 22:30 UTC on 3 October is already the 4th in Oslo, so the 4th is today.
    const late = { ...ctx, now: new Date('2026-10-03T22:30:00Z') }
    expect(
      followUpCreate({ ...base, text: 'x', foundOn: '2026-10-04' }, late).ok,
    ).toBe(true)
    expect(
      followUpCreate({ ...base, text: 'x', foundOn: '2026-10-04' }, ctx),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(followUpCreate({ ...base, foundOn: '2026-10-01' }, ctx)).toEqual({
      ok: false,
      error: 'invalid_content',
    })
    expect(
      followUpCreate({ ...base, category: 'vehicle_incident' }, ctx),
    ).toEqual({ ok: false, error: 'invalid_category' })
  })

  it('checks the same in the browser form', () => {
    const form = newFollowUpFormFor('2026-10-03')
    const ok = {
      id: caseId,
      title: 'x',
      ownerMemberId: ownerId,
      dueOn: '2026-10-20',
      text: '',
      foundOn: '',
      category: '',
      severity: '',
      classCode: '',
      affectedMemberIds: [],
    }
    expect(form.parse(ok)).toMatchObject({
      text: undefined,
      foundOn: undefined,
      category: undefined,
      affectedMemberIds: [],
    })
    expect(
      form.safeParse({ ...ok, foundOn: '2026-10-04', text: 'x' }).success,
    ).toBe(false)
    const noText = form.safeParse({ ...ok, foundOn: '2026-10-01' })
    expect(noText.success).toBe(false)
    expect(noText.error?.issues[0]?.path).toEqual(['text'])
  })
})

describe('the deadline (AC-5)', () => {
  it('needs a reason to move, refuses clearing, and allows a past date with a reason', () => {
    expect(
      changeFields(working, { expectedVersion: 2, dueOn: '2026-10-25' }, ctx),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      changeFields(
        working,
        { expectedVersion: 2, dueOn: null, reason: 'Ikke aktuelt' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'field_required' })
    const past = changeFields(
      working,
      { expectedVersion: 2, dueOn: '2026-09-01', reason: 'Ført opp feil' },
      ctx,
    )
    expect(past.ok && past.value.events[0]?.kind).toBe('due_changed')
  })
})

describe('who moves a follow up (AC-6, AC-13)', () => {
  const step = (actor: MemberActor, s: CaseState) =>
    can(actor, { kind: 'case', target: caseTarget(s), key: 'changeStep' }).ok

  it('out of control: the controller and a leader, never the owner or the affected teacher', () => {
    expect(step(controller, inControl)).toBe(true)
    expect(step(leader, inControl)).toBe(true)
    expect(step(owner, inControl)).toBe(false)
    expect(step(affected, inControl)).toBe(false)
  })

  it('elsewhere: the owner and a leader, not the controller', () => {
    expect(step(owner, working)).toBe(true)
    expect(step(leader, working)).toBe(true)
    expect(step(controller, working)).toBe(false)
    expect(step(affected, open)).toBe(false)
  })

  it('keeps cancel and reopen for leaders, even for the controller in control', () => {
    for (const key of ['cancel', 'reopen'] as const) {
      expect(
        can(controller, { kind: 'case', target: caseTarget(inControl), key })
          .ok,
      ).toBe(false)
      expect(
        can(leader, { kind: 'case', target: caseTarget(inControl), key }).ok,
      ).toBe(true)
    }
  })

  it('offers the owner no move in control, and the controller its two', () => {
    const offered = (actor: MemberActor, s: CaseState) =>
      offeredActions({ case: s.case, allowed: allowedActions(actor, s) })
    expect(offered(owner, inControl).steps).toEqual([])
    expect(offered(controller, inControl).steps).toEqual([
      'in_progress',
      'closed',
    ])
    expect(offered(owner, working).steps).toEqual(['closed'])
    expect(offered(affected, working).steps).toEqual([])
  })

  it('gives the affected teacher no notes and no other people, the controller every person', () => {
    const view = (actor: MemberActor) =>
      caseView(actor, {
        state: working,
        events: [],
        shareEvents: [],
        everPersonIds: [],
      })
    expect(view(affected).people).toEqual([
      { memberId: affectedId, role: 'affected' },
    ])
    expect(view(controller).people).toHaveLength(3)
    expect(
      can(affected, {
        kind: 'case',
        target: caseTarget(working),
        key: 'addNote',
      }).ok,
    ).toBe(false)
    expect(
      can(affected, {
        kind: 'case',
        target: caseTarget(working),
        key: 'changeDue',
      }).ok,
    ).toBe(false)
  })
})

describe('the inbox (AC-8, `inboxLeadersSeeNew`)', () => {
  it('keeps an open follow up owned by someone else out of a leader’s inbox, but the owner gets it', () => {
    const row = {
      id: caseId,
      type: 'follow_up',
      number: 3,
      title: 'x',
      stage: 'new' as const,
      step: 'open',
      audience: 'standard' as const,
      ownerMemberId: ownerId,
      reporterMemberId: deputyId,
      createdAt: now,
      stepChangedAt: now,
      viewerRoles: [],
    }
    expect(
      picksCase(
        row,
        {
          memberId: leaderId,
          role: 'faglig_leder',
          deputyAreas: [],
        },
        now,
      ),
    ).toBe(false)
    expect(
      picksCase(
        row,
        { memberId: ownerId, role: 'teacher', deputyAreas: [] },
        now,
      ),
    ).toBe(true)
    // A deviation still waits for the leader.
    expect(
      picksCase(
        { ...row, type: 'deviation', step: 'reported' },
        { memberId: leaderId, role: 'faglig_leder', deputyAreas: [] },
        now,
      ),
    ).toBe(true)
  })
})
