import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can, canChange } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import {
  allowedActions,
  caseView,
  offeredActions,
} from '../../../src/access/view.ts'
import {
  type CaseContext,
  type CaseEvent,
  type CasePerson,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  removePerson,
} from '../../../src/cases/case.ts'
import { stepRoles } from '../../../src/cases/define.ts'
import {
  addAffectedPerson,
  moveWithNote,
  sendToControl,
} from '../../../src/cases/flows.ts'
import { deviation } from '../../../src/cases/types/deviation.ts'
import {
  followUp,
  followUpControl,
} from '../../../src/cases/types/follow-up.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

// Spec 0019, AC-6 and AC-7: "Send til kontroll", the two moves out of control, and who may make
// them, through the same `can` and `canChange` the database helpers run.

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const ownerId = '0199a1b2-0000-7000-8000-00000000000b'
const controllerId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const affectedId = '0199a1b2-0000-7000-8000-00000000000e'
const otherId = '0199a1b2-0000-7000-8000-00000000000f'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const noteId = '0199a1b2-0000-7000-8000-000000000200'

function member(
  role: MemberRole,
  memberId: string,
  deputyAreas: MemberActor['deputyAreas'] = [],
): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas }
}

const leader = member('faglig_leder', leaderId)
const owner = member('teacher', ownerId)
const controller = member('teacher', controllerId)
const affected = member('teacher', affectedId)
const other = member('teacher', otherId)
// A deputy who leads the case's area, and one who does not.
const areaDeputy = member('deputy_lead', deputyId, ['mc'])
const outsideDeputy = member('deputy_lead', deputyId, ['tractor'])

const now = new Date('2026-10-03T10:00:00Z')

function ctxOf(memberId: string): CaseContext {
  return { now, actor: { kind: 'member', memberId } }
}

const base: readonly CasePerson[] = [
  { memberId: leaderId, role: 'reporter' },
  { memberId: affectedId, role: 'affected' },
]
const withController: readonly CasePerson[] = [
  ...base,
  { memberId: controllerId, role: 'controller' },
]

function state(
  step: string,
  people: readonly CasePerson[] = base,
  stage: CaseState['case']['stage'] = step === 'open'
    ? 'new'
    : step === 'closed'
      ? 'closed'
      : 'in_progress',
): CaseState {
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
      classCode: 'A',
      dueOn: '2026-10-20',
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 2,
    },
    area: 'mc',
    sections: [],
    people,
  }
}

const working = state('in_progress')
const inControl = state('for_control', withController)
const active = { status: 'active' as const }

describe('stepRoles (the places held only at a step)', () => {
  it('names the controller in control and nowhere else', () => {
    expect(stepRoles(followUp)).toEqual(['controller'])
    expect(stepRoles(followUp, 'for_control')).toEqual(['controller'])
    expect(stepRoles(followUp, 'in_progress')).toEqual([])
    expect(stepRoles(deviation)).toEqual([])
  })

  it('matches the follow up’s control step', () => {
    expect(followUp.steps[followUpControl.from].next).not.toContain(
      followUpControl.to,
    )
    expect(followUp.stepMovers?.[followUpControl.to]).toContain(
      followUpControl.role,
    )
  })
})

describe('sendToControl (AC-6)', () => {
  const input = {
    expectedVersion: 2,
    controllerMemberId: controllerId,
    controller: active,
  }

  it('adds the one controller and moves to control in one change', () => {
    const sent = sendToControl(working, input, ctxOf(ownerId))
    if (!sent.ok) throw new Error(sent.error)
    expect(sent.value.patch).toEqual({
      expectedVersion: 2,
      values: { step: 'for_control', stage: 'in_progress' },
    })
    expect(sent.value.addPeople).toEqual([
      { memberId: controllerId, role: 'controller' },
    ])
    expect(sent.value.removePeople).toBeUndefined()
    expect(sent.value.events.map((e) => e.kind)).toEqual([
      'person_added',
      'step_changed',
    ])
    expect(sent.value.events[1]?.body).toEqual({
      from: 'in_progress',
      to: 'for_control',
    })
  })

  it('refuses the owner as controller', () => {
    expect(
      sendToControl(
        working,
        { ...input, controllerMemberId: ownerId },
        ctxOf(ownerId),
      ),
    ).toEqual({ ok: false, error: 'controller_is_owner' })
  })

  it('needs an active member', () => {
    for (const controller of [undefined, { status: 'deactivated' as const }]) {
      expect(
        sendToControl(working, { ...input, controller }, ctxOf(ownerId)),
      ).toEqual({ ok: false, error: 'member_not_found' })
    }
    expect(
      sendToControl(
        working,
        { ...input, controller: { status: 'invited' } },
        ctxOf(ownerId),
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('goes only from in progress, on a follow up', () => {
    for (const s of [state('open'), inControl]) {
      expect(sendToControl(s, input, ctxOf(ownerId))).toEqual({
        ok: false,
        error: 'invalid_transition',
      })
    }
    const aDeviation: CaseState = {
      ...working,
      case: { ...working.case, type: 'deviation', step: 'handling' },
    }
    expect(sendToControl(aDeviation, input, ctxOf(ownerId))).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    expect(sendToControl(state('closed'), input, ctxOf(ownerId))).toEqual({
      ok: false,
      error: 'case_frozen',
    })
  })

  it('re-picking the controller already on the case writes no remove and add pair', () => {
    const stale = state('in_progress', withController)
    const sent = sendToControl(stale, input, ctxOf(ownerId))
    if (!sent.ok) throw new Error(sent.error)
    expect(sent.value.addPeople).toBeUndefined()
    expect(sent.value.removePeople).toBeUndefined()
    expect(sent.value.events.map((e) => e.kind)).toEqual(['step_changed'])
  })

  it('a new pick replaces any other controller, so there is exactly one', () => {
    const stale = state('in_progress', withController)
    const sent = sendToControl(
      stale,
      { ...input, controllerMemberId: otherId },
      ctxOf(ownerId),
    )
    if (!sent.ok) throw new Error(sent.error)
    expect(sent.value.removePeople).toEqual([
      { memberId: controllerId, role: 'controller' },
    ])
    expect(sent.value.addPeople).toEqual([
      { memberId: otherId, role: 'controller' },
    ])
    expect(sent.value.events.map((e) => e.kind)).toEqual([
      'person_removed',
      'person_added',
      'step_changed',
    ])
  })

  it('passes for the owner and a leader of the case, nobody else', () => {
    const sent = (memberId: string) => {
      const change = sendToControl(working, input, ctxOf(memberId))
      if (!change.ok) throw new Error(change.error)
      return change.value
    }
    const target = caseTarget(working)
    const step = { kind: 'case', target, key: 'changeStep' } as const
    const passes = (a: MemberActor) =>
      can(a, step).ok && canChange(a, target, sent(a.memberId)).ok
    expect(passes(owner)).toBe(true)
    expect(passes(leader)).toBe(true)
    expect(passes(areaDeputy)).toBe(true)
    expect(passes(outsideDeputy)).toBe(false)
    expect(passes(affected)).toBe(false)
    expect(passes(other)).toBe(false)
  })
})

describe('leaving control (AC-6)', () => {
  const back = {
    target: { kind: 'step', to: 'in_progress' },
    expectedVersion: 2,
    reason: 'Mangler dokumentasjon',
  } as const
  const close = {
    target: { kind: 'step', to: 'closed' },
    expectedVersion: 2,
  } as const
  const removed = { memberId: controllerId, role: 'controller' }

  it('"Send tilbake" needs a reason and removes the controller', () => {
    expect(
      changeStep(
        inControl,
        { to: 'in_progress', expectedVersion: 2 },
        ctxOf(controllerId),
      ),
    ).toEqual({ ok: false, error: 'reason_required' })
    const moved = moveWithNote(inControl, back, ctxOf(controllerId))
    if (!moved.ok) throw new Error(moved.error)
    expect(moved.value.removePeople).toEqual([removed])
    expect(moved.value.events.map((e) => [e.kind, e.body])).toEqual([
      ['step_changed', { from: 'for_control', to: 'in_progress' }],
      ['person_removed', removed],
    ])
    expect(moved.value.events[0]?.reason).toBe('Mangler dokumentasjon')
  })

  it('"Godkjenn og lukk" closes and removes the controller, with a note when given', () => {
    const moved = moveWithNote(
      inControl,
      { ...close, note: { id: noteId, text: 'Godkjent, fint arbeid' } },
      ctxOf(controllerId),
    )
    if (!moved.ok) throw new Error(moved.error)
    expect(moved.value.patch?.values).toMatchObject({
      step: 'closed',
      stage: 'closed',
    })
    expect(moved.value.removePeople).toEqual([removed])
    expect(moved.value.events.map((e) => e.kind)).toEqual([
      'closed',
      'person_removed',
      'note_added',
    ])
  })

  it('cancelling from control removes the controller too, so none is left outside control', () => {
    const cancelled = cancel(
      inControl,
      { expectedVersion: 2, reason: 'Ikke aktuelt lenger' },
      ctxOf(leaderId),
    )
    if (!cancelled.ok) throw new Error(cancelled.error)
    expect(cancelled.value.removePeople).toEqual([removed])
    expect(cancelled.value.events.map((e) => e.kind)).toEqual([
      'cancelled',
      'person_removed',
    ])
  })

  it('a move from any other step removes nobody', () => {
    const closed = changeStep(
      state('in_progress', withController),
      { to: 'closed', expectedVersion: 2 },
      ctxOf(ownerId),
    )
    if (!closed.ok) throw new Error(closed.error)
    expect(closed.value.removePeople).toBeUndefined()
    expect(closed.value.events.map((e) => e.kind)).toEqual(['closed'])
  })

  // The milestone 1 gap: the controller's move removes the controller and may carry a note, and
  // both must be checked as the move, not as "remove a person" or "add a note".
  it('both moves pass for the controller and a leader of the case, never for the owner or an affected teacher', () => {
    const target = caseTarget(inControl)
    for (const input of [
      { ...back, note: { id: noteId, text: 'Se på punkt 2' } },
      back,
      { ...close, note: { id: noteId, text: 'Godkjent' } },
      close,
    ]) {
      const passes = (a: MemberActor) => {
        const moved = moveWithNote(inControl, input, ctxOf(a.memberId))
        if (!moved.ok) throw new Error(moved.error)
        return (
          can(a, { kind: 'case', target, key: 'changeStep' }).ok &&
          canChange(a, target, moved.value).ok
        )
      }
      const to = input.target.to
      expect(passes(controller), to).toBe(true)
      expect(passes(leader), to).toBe(true)
      expect(passes(areaDeputy), to).toBe(true)
      expect(passes(outsideDeputy), to).toBe(false)
      expect(passes(owner), to).toBe(false)
      expect(passes(affected), to).toBe(false)
      expect(passes(other), to).toBe(false)
    }
  })

  it('a note on a move from a step without step movers stays the notes readers’ own', () => {
    const t = caseTarget(working)
    const moved = moveWithNote(
      working,
      { ...close, note: { id: noteId, text: 'Ferdig' } },
      ctxOf(ownerId),
    )
    if (!moved.ok) throw new Error(moved.error)
    expect(canChange(owner, t, moved.value).ok).toBe(true)
    // A controller left from an earlier round reads no notes here and writes none.
    const stale = state('in_progress', withController)
    expect(canChange(controller, caseTarget(stale), moved.value).ok).toBe(false)
  })

  it('the owner is not offered "Lukk" or "Send tilbake" in control; the controller is offered both', () => {
    const offered = (a: MemberActor) =>
      offeredActions({
        case: inControl.case,
        allowed: allowedActions(a, inControl),
      }).steps
    expect(offered(owner)).toEqual([])
    expect(offered(controller)).toEqual(['in_progress', 'closed'])
    expect(offered(leader)).toEqual(['in_progress', 'closed'])
    expect(offered(affected)).toEqual([])
  })
})

describe('the controller is set only by "Send til kontroll" (AC-6)', () => {
  it('a plain person change cannot remove the controller in control', () => {
    const t = caseTarget(inControl)
    const change = removePerson(
      inControl,
      { memberId: controllerId, role: 'controller' },
      ctxOf(leaderId),
    )
    if (!change.ok) throw new Error(change.error)
    for (const a of [leader, owner, controller]) {
      expect(canChange(a, t, change.value).ok).toBe(false)
    }
    expect(
      can(leader, {
        kind: 'case',
        target: t,
        key: 'removePerson',
        role: 'controller',
      }),
    ).toEqual({ ok: false, error: 'forbidden' })
  })

  it('a plain person change cannot add a controller', () => {
    const t = caseTarget(working)
    expect(
      can(owner, {
        kind: 'case',
        target: t,
        key: 'addPerson',
        role: 'controller',
      }),
    ).toEqual({ ok: false, error: 'forbidden' })
    // Adding the affected teacher still passes, the role carried by its event.
    const added = addAffectedPerson(
      working,
      {
        memberId: otherId,
        member: { status: 'active', role: 'teacher' },
      },
      ctxOf(ownerId),
    )
    if (!added.ok) throw new Error(added.error)
    expect(canChange(owner, t, added.value).ok).toBe(true)
  })

  it('the owner can never become the controller’s case: changeOwner to the controller is refused', () => {
    expect(
      changeFields(
        inControl,
        {
          expectedVersion: 2,
          ownerMemberId: controllerId,
          owner: active,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'controller_is_owner' })
    expect(
      changeFields(
        inControl,
        { expectedVersion: 2, ownerMemberId: otherId, owner: active },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })
})

describe('what the controller reads (AC-13)', () => {
  const event = (
    id: string,
    memberId: string,
    kind: CaseEvent['kind'] = 'note_added',
  ): CaseEvent => ({
    id,
    caseId,
    createdAt: now,
    kind,
    actor: { kind: 'member', memberId },
    sectionKey: undefined,
    reason: undefined,
    body: { text: 'x' },
    correctsEventId: undefined,
    redaction: undefined,
  })
  const own = '0199a1b2-0000-7000-8000-000000000301'
  const leaders = '0199a1b2-0000-7000-8000-000000000302'

  it('reads the note they wrote with their move, but no other note', () => {
    const view = caseView(controller, {
      state: inControl,
      events: [event(own, controllerId), event(leaders, leaderId)],
      shareEvents: [],
      everPersonIds: [controllerId],
    })
    expect(view.events.map((e) => e.id)).toEqual([own])
    // The owner and the leader read both.
    const ownerView = caseView(owner, {
      state: inControl,
      events: [event(own, controllerId), event(leaders, leaderId)],
      shareEvents: [],
      everPersonIds: [controllerId],
    })
    expect(ownerView.events).toHaveLength(2)
  })

  it('may add progress and move out of control, and nothing else on the case', () => {
    const allowed = allowedActions(controller, inControl)
    expect(allowed.case).toEqual(['changeStep'])
    expect(allowed.sections).toEqual({
      description: [],
      subtasks: [],
      progress: ['addEntry'],
    })
  })
})
