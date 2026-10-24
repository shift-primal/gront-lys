import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can, canChange } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import { caseView, offeredActions } from '../../../src/access/view.ts'
import {
  addPerson,
  type CaseChange,
  type CaseContext,
  type CasePerson,
  type CaseState,
  changeStep,
  saveSection,
} from '../../../src/cases/case.ts'
import type { CaseTypeDefinition } from '../../../src/cases/define.ts'
import { startTeaCorrection } from '../../../src/cases/flows.ts'
import { teaDeviationCreate } from '../../../src/cases/tea.ts'
import type { CaseTrail } from '../../../src/cases/trail.ts'
import {
  teaCorrection,
  teaDeviation,
} from '../../../src/cases/types/tea-deviation.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

// Spec 0035, AC-2 to AC-4 and AC-6: "Start retting" names who fixes it in TSK, that person reads
// the report and writes the fix while the case is at `correcting`, and only the faglig leder
// closes. Checked through the same `can` and `canChange` the database helpers run.

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const reporterId = '0199a1b2-0000-7000-8000-00000000000b'
const correctorId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const officeId = '0199a1b2-0000-7000-8000-00000000000e'
const otherId = '0199a1b2-0000-7000-8000-00000000000f'
const caseId = '0199a1b2-0000-7000-8000-000000000100'

function member(
  role: MemberRole,
  memberId: string,
  deputyAreas: MemberActor['deputyAreas'] = [],
): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas }
}

const leader = member('faglig_leder', leaderId)
const corrector = member('teacher', correctorId)
const office = member('office', officeId)
const other = member('teacher', otherId)
const areaDeputy = member('deputy_lead', deputyId, ['mc'])

// Monday 5 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-05T10:00:00Z')
const ctxOf = (memberId: string): CaseContext => ({
  now,
  actor: { kind: 'member', memberId },
})
const facts = { links: [], entries: [] }

const report = {
  studentReference: '40213',
  trainingOn: '2026-10-01',
  foundOn: '2026-10-02',
  foundWhere: 'reporting',
  registrationType: 'ordinary',
}
const correction = { action: 'Meldt inn i TSK.', registeredOn: '2026-10-04' }

// The case as written, at `step`, in the area the deputy leads, with `people` besides the reporter.
function stateOf(
  step = 'reported',
  people: readonly CasePerson[] = [],
  savedSinceEntry: readonly string[] = [],
): CaseState {
  const created = teaDeviationCreate(
    {
      id: caseId,
      title: 'Ikke meldt inn, B, 01.10.2026',
      reporterMemberId: reporterId,
      activeLeaderId: leaderId,
      classCode: 'B',
      category: 'not_registered',
      report,
    },
    ctxOf(reporterId),
  )
  if (!created.ok) throw new Error(created.error)
  const insert = created.value.insert
  if (!insert) throw new Error('no case')
  const steps: CaseTypeDefinition['steps'] = teaDeviation.steps
  const stage = steps[step]?.stage ?? 'new'
  const trail: CaseTrail = { savedSinceEntry, leftStep: undefined }
  return {
    case: {
      ...insert,
      step,
      stage,
      number: 1,
      closedAt: undefined,
      version: 1,
    },
    area: 'mc',
    sections: (created.value.sections ?? []).map((s) => ({
      key: s.key,
      content: s.content,
      version: 1,
    })),
    people: [...(created.value.addPeople ?? []), ...people],
    trail,
  }
}

const asCorrector = (memberId = correctorId): CasePerson => ({
  memberId,
  role: 'corrector',
})
const active = (role: MemberRole) => ({ status: 'active' as const, role })

function start(
  state: CaseState,
  input: { readonly memberId?: string; readonly role?: MemberRole } = {},
  reason?: string,
  actorId = leaderId,
) {
  return startTeaCorrection(
    state,
    {
      expectedVersion: 1,
      correctorMemberId: input.memberId ?? correctorId,
      corrector: active(input.role ?? 'teacher'),
      facts,
      ...(reason !== undefined ? { reason } : {}),
    },
    ctxOf(actorId),
  )
}

function allowed(actor: MemberActor, state: CaseState, change: CaseChange) {
  return canChange(actor, caseTarget(state), change).ok
}

describe('startTeaCorrection (spec 0035, AC-2)', () => {
  it('names the corrector and moves to correcting in one change, with no section needed', () => {
    const result = start(stateOf('reported'))
    if (!result.ok) throw new Error(result.error)
    expect(result.value.patch?.values).toEqual({
      step: 'correcting',
      stage: 'in_progress',
    })
    expect(result.value.addPeople).toEqual([asCorrector()])
    expect(result.value.events.map((e) => [e.kind, e.body])).toEqual([
      ['person_added', asCorrector()],
      ['step_changed', { from: 'reported', to: 'correcting' }],
    ])
    expect(allowed(leader, stateOf('reported'), result.value)).toBe(true)
    expect(allowed(areaDeputy, stateOf('reported'), result.value)).toBe(true)
    // A teacher on the case in no leading place may not hand it on.
    expect(allowed(other, stateOf('reported'), result.value)).toBe(false)
  })

  it('takes the office, a teacher or the leader, active only', () => {
    expect(start(stateOf('reported'), { role: 'office' }).ok).toBe(true)
    expect(
      start(stateOf('reported'), { memberId: leaderId, role: 'faglig_leder' })
        .ok,
    ).toBe(true)
    expect(
      startTeaCorrection(
        stateOf('reported'),
        {
          expectedVersion: 1,
          correctorMemberId: correctorId,
          corrector: { status: 'deactivated', role: 'teacher' },
          facts,
        },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
    expect(
      startTeaCorrection(
        stateOf('reported'),
        { expectedVersion: 1, correctorMemberId: correctorId, facts },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('sends back from verifying only with a reason, and only as the faglig leder', () => {
    expect(start(stateOf('verifying'))).toEqual({
      ok: false,
      error: 'reason_required',
    })
    const back = start(stateOf('verifying'), {}, 'Feil trinn i TSK.')
    if (!back.ok) throw new Error(back.error)
    expect(back.value.events.at(-1)?.reason).toBe('Feil trinn i TSK.')
    expect(allowed(leader, stateOf('verifying'), back.value)).toBe(true)
    expect(allowed(areaDeputy, stateOf('verifying'), back.value)).toBe(false)
  })

  it('replaces another corrector, and starts from a case already investigating', () => {
    const investigating = {
      ...stateOf('investigating', [asCorrector(otherId)], ['investigation']),
      sections: [
        ...stateOf('investigating').sections,
        {
          key: 'investigation',
          content: { cause: 'human_error', text: 'Glemt.' },
          version: 1,
        },
      ],
    }
    const result = start(investigating)
    if (!result.ok) throw new Error(result.error)
    expect(result.value.removePeople).toEqual([asCorrector(otherId)])
    expect(result.value.events.map((e) => e.kind)).toEqual([
      'person_removed',
      'person_added',
      'step_changed',
    ])
  })

  it('refuses a case that is closed, not a TEA deviation, or already correcting', () => {
    expect(start(stateOf('correcting'))).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    const closed = stateOf('closed')
    expect(
      start({ ...closed, case: { ...closed.case, stage: 'closed' } }),
    ).toEqual({ ok: false, error: 'case_frozen' })
    const other = stateOf('reported')
    expect(
      start({ ...other, case: { ...other.case, type: 'deviation' } }),
    ).toEqual({ ok: false, error: 'invalid_transition' })
  })

  it('is the only way to name a corrector', () => {
    const added = addPerson(
      stateOf('correcting'),
      {
        memberId: correctorId,
        role: 'corrector',
        member: active('teacher'),
      },
      ctxOf(leaderId),
    )
    if (!added.ok) throw new Error(added.error)
    expect(allowed(leader, stateOf('correcting'), added.value)).toBe(false)
  })
})

describe('the corrector at correcting (spec 0035, AC-3, AC-4)', () => {
  const at = (step: string, saved: readonly string[] = []) =>
    stateOf(step, [asCorrector()], saved)

  it('reads the report and the fix, and nothing else of the handling', () => {
    const view = caseView(corrector, {
      state: at('correcting'),
      events: [],
      shareEvents: [],
      everPersonIds: [correctorId],
    })
    expect(view.readsSections).toEqual(['report', 'correction'])
    // Who else is on it stays hidden: only their own place.
    expect(view.people).toEqual([asCorrector()])
  })

  it('writes the fix and sends it to the faglig leder, but never closes or cancels', () => {
    const saved = saveSection(
      at('correcting'),
      { key: 'correction', content: correction },
      ctxOf(correctorId),
    )
    if (!saved.ok) throw new Error(saved.error)
    expect(allowed(corrector, at('correcting'), saved.value)).toBe(true)
    const withFix: CaseState = {
      ...at('correcting', ['correction']),
      sections: [
        ...at('correcting').sections,
        { key: 'correction', content: correction, version: 1 },
      ],
    }
    const sent = changeStep(
      withFix,
      { to: 'verifying', expectedVersion: 1, facts },
      ctxOf(correctorId),
    )
    if (!sent.ok) throw new Error(sent.error)
    expect(allowed(corrector, withFix, sent.value)).toBe(true)
    // Leaving the step takes the corrector off the case (spec 0019's `leavingStep`).
    expect(sent.value.removePeople).toEqual([asCorrector()])
    expect(
      can(corrector, {
        kind: 'case',
        target: caseTarget(withFix),
        key: 'cancel',
      }).ok,
    ).toBe(false)
    expect(
      offeredActions(
        caseView(corrector, {
          state: withFix,
          events: [],
          shareEvents: [],
          everPersonIds: [correctorId],
        }),
      ).steps,
    ).toEqual(['verifying'])
  })

  it('lets the office write the fix, never the cause or the varsling', () => {
    const view = caseView(office, {
      state: stateOf('correcting', [asCorrector(officeId)]),
      events: [],
      shareEvents: [],
      everPersonIds: [officeId],
    })
    expect(offeredActions(view).sections.correction).toContain('saveSection')
    expect(offeredActions(view).sections.investigation ?? []).toEqual([])
    expect(offeredActions(view).sections.notification ?? []).toEqual([])
    expect(teaCorrection.role).toBe('corrector')
  })
})

describe('the faglig leder closes (spec 0035, AC-6)', () => {
  it('closes with no check in TEA, and nobody else may', () => {
    const closing = changeStep(
      stateOf('verifying'),
      { to: 'closed', expectedVersion: 1, facts },
      ctxOf(leaderId),
    )
    if (!closing.ok) throw new Error(closing.error)
    expect(allowed(leader, stateOf('verifying'), closing.value)).toBe(true)
    expect(allowed(areaDeputy, stateOf('verifying'), closing.value)).toBe(false)
  })
})
