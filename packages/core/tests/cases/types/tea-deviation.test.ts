import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget, inAudience } from '../../../src/access/case.ts'
import { caseView, offeredActions } from '../../../src/access/view.ts'
import {
  type CaseChange,
  type CaseContext,
  type CaseEvent,
  type CaseState,
  changeFields,
  reopenStepOf,
  sectionPhase,
} from '../../../src/cases/case.ts'
import type { CaseTypeDefinition } from '../../../src/cases/define.ts'
import {
  caseReference,
  parseReference,
  validateCaseType,
} from '../../../src/cases/registry.ts'
import { saveTeaDocument, teaDeviationCreate } from '../../../src/cases/tea.ts'
import {
  teaDeviation,
  teaDue,
  teaErrorTypes,
} from '../../../src/cases/types/tea-deviation.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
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
const teacher = member('teacher', teacherId)
const deputy = member('deputy_lead', deputyId)

// Monday 5 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-05T10:00:00Z')
const ctxOf = (memberId: string, at = now): CaseContext => ({
  now: at,
  actor: { kind: 'member', memberId },
})

const report = {
  studentReference: '40213',
  trainingOn: '2026-10-01',
  foundOn: '2026-10-02',
  foundWhere: 'reporting',
  registrationType: 'ordinary',
}

function created(overrides: Record<string, unknown> = {}) {
  return teaDeviationCreate(
    {
      id: caseId,
      title: 'Ikke meldt inn, B, 01.10.2026',
      reporterMemberId: teacherId,
      activeLeaderId: leaderId,
      classCode: 'B',
      category: 'not_registered',
      report,
      ...overrides,
    },
    ctxOf(teacherId),
  )
}

function createdOk(overrides: Record<string, unknown> = {}): CaseChange {
  const result = created(overrides)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

// The case as it will be once written, at `step`, in the deputy's area so a deputy leads it.
function stateOf(
  step = 'reported',
  overrides: Record<string, unknown> = {},
): CaseState {
  const change = createdOk(overrides)
  const insert = change.insert
  if (!insert) throw new Error('no case')
  const steps: CaseTypeDefinition['steps'] = teaDeviation.steps
  const stage = steps[step]?.stage ?? 'new'
  return {
    case: {
      ...insert,
      step,
      stage,
      number: 1,
      closedAt: stage === 'closed' || stage === 'cancelled' ? now : undefined,
      version: 1,
    },
    area: 'mc',
    sections: (change.sections ?? []).map((s) => ({
      key: s.key,
      content: s.content,
      version: 1,
    })),
    people: change.addPeople ?? [],
  }
}

function withSection(
  state: CaseState,
  key: string,
  content: Record<string, unknown>,
): CaseState {
  return {
    ...state,
    sections: [
      ...state.sections.filter((s) => s.key !== key),
      { key, content, version: 1 },
    ],
  }
}

function event(e: Partial<CaseEvent> & Pick<CaseEvent, 'kind'>): CaseEvent {
  return {
    id: '0199a1b2-0000-7000-8000-000000000200',
    caseId,
    createdAt: now,
    actor: { kind: 'member', memberId: leaderId },
    sectionKey: undefined,
    reason: undefined,
    body: undefined,
    correctsEventId: undefined,
    redaction: undefined,
    ...e,
  }
}

describe('the TEA deviation type (spec 0021, AC-1)', () => {
  it('passes the registry check and is referenced as TEA', () => {
    expect(validateCaseType(teaDeviation).ok).toBe(true)
    expect(caseReference('tea_deviation', 3)).toBe('TEA-3')
    expect(parseReference('tea-3')).toEqual({
      type: 'tea_deviation',
      number: 3,
    })
  })

  it('declares its steps, fields, categories and roles', () => {
    expect(
      Object.fromEntries(
        Object.entries(teaDeviation.steps).map(([k, s]) => [
          k,
          [s.stage, s.next],
        ]),
      ),
    ).toEqual({
      reported: ['new', ['investigating']],
      investigating: ['in_progress', ['correcting']],
      correcting: ['in_progress', ['notifying']],
      notifying: ['in_progress', ['verifying']],
      verifying: ['in_progress', ['closed', 'correcting']],
      closed: ['closed', []],
      cancelled: ['cancelled', []],
    })
    expect(teaDeviation.fields).toEqual({
      title: 'derived',
      severity: 'optional',
      class: 'required',
      due: 'derived',
      category: 'required',
    })
    expect(teaErrorTypes).toEqual([
      'not_registered',
      'wrong_date',
      'wrong_course',
      'wrong_student',
      'wrong_teacher',
      'wrong_class',
      'duplicate',
      'other',
    ])
    expect(teaDeviation.categories).toEqual(teaErrorTypes)
    expect(teaDeviation.personRoles).toEqual(['reporter', 'affected'])
    expect(teaDeviation.creators).toEqual([
      'faglig_leder',
      'deputy_lead',
      'teacher',
      'office',
    ])
    expect(teaDeviation.defaultOwner).toBe('faglig_leder')
    expect(teaDeviation.defaultAudience).toBe('standard')
    expect(teaDeviation.spawns).toEqual(['follow_up', 'meeting'])
    expect(teaDeviation.reasonRequired).toEqual([
      { from: 'verifying', to: 'correcting' },
    ])
    expect(teaDeviation.stepMovers).toEqual({ verifying: ['faglig_leder'] })
    expect(teaDeviation.reasonReaders).toBe('notes')
  })

  it('reopens to reported after triage, to investigating with nothing investigated, else to correcting', () => {
    const cancelled = stateOf('cancelled')
    expect(reopenStepOf(teaDeviation, cancelled, { now })).toBe('reported')
    const notTea = withSection(cancelled, 'triage', {
      isTeaError: false,
      text: 'Ikke en TEA-feil.',
    })
    expect(reopenStepOf(teaDeviation, notTea, { now })).toBe('reported')
    const triaged = withSection(cancelled, 'triage', {
      isTeaError: true,
      text: 'TEA-feil.',
    })
    expect(reopenStepOf(teaDeviation, triaged, { now })).toBe('investigating')
    const investigated = withSection(triaged, 'investigation', {
      cause: 'human_error',
      text: 'Glemt.',
    })
    expect(reopenStepOf(teaDeviation, investigated, { now })).toBe('correcting')
  })
})

describe('the four day deadline (spec 0021, AC-5)', () => {
  const sections = (extra: Record<string, unknown> = {}) => ({
    report: { ...report, ...extra },
  })

  it('is the training date plus four calendar days, with no weekend roll', () => {
    expect(teaDue({ category: 'not_registered', sections: sections() })).toBe(
      '2026-10-05',
    )
    // Tuesday 29 September: Saturday 3 October, not the Monday after.
    expect(
      teaDue({
        category: 'not_registered',
        sections: sections({ trainingOn: '2026-09-29' }),
      }),
    ).toBe('2026-10-03')
  })

  it('is empty for a duplicate, and once the correction is registered', () => {
    expect(teaDue({ category: 'duplicate', sections: sections() })).toBe(
      undefined,
    )
    expect(
      teaDue({
        category: 'not_registered',
        sections: {
          ...sections(),
          correction: { action: 'Meldt inn.', registeredOn: '2026-10-04' },
        },
      }),
    ).toBe(undefined)
    expect(teaDue({ category: 'not_registered', sections: {} })).toBe(undefined)
  })

  it('keeps the due date for a wrong student with a TSK date, and drops it for other types', () => {
    const tsk = sections({ tskReportedOn: '2026-10-02' })
    expect(teaDue({ category: 'wrong_student', sections: tsk })).toBe(
      '2026-10-05',
    )
    expect(teaDue({ category: 'wrong_date', sections: tsk })).toBe(undefined)
    expect(teaDue({ category: 'wrong_date', sections: sections() })).toBe(
      '2026-10-05',
    )
  })

  it('takes the create due date from the report, written in the created event only', () => {
    const change = createdOk()
    expect(change.insert?.dueOn).toBe('2026-10-05')
    expect(change.insert?.title).toBe('Ikke meldt inn, B, 01.10.2026')
    expect(change.insert?.ownerMemberId).toBe(leaderId)
    expect(change.events.map((e) => e.kind)).toEqual([
      'created',
      'section_saved',
    ])
    expect(change.events.some((e) => e.kind === 'due_set')).toBe(false)
    expect(change.sections?.map((s) => s.key)).toEqual(['report'])
  })

  it('refuses a due date or a title typed by hand', () => {
    expect(created({ dueOn: '2026-10-09' })).toEqual({
      ok: false,
      error: 'field_not_allowed',
    })
    const state = stateOf()
    const ctx = ctxOf(leaderId)
    expect(
      changeFields(state, { expectedVersion: 1, dueOn: '2026-10-09' }, ctx),
    ).toEqual({ ok: false, error: 'field_not_allowed' })
    expect(
      changeFields(state, { expectedVersion: 1, title: 'Annen tittel' }, ctx),
    ).toEqual({ ok: false, error: 'field_not_allowed' })
    const target = caseTarget(state)
    for (const key of ['changeDue', 'changeTitle'] as const) {
      expect(can(leader, { kind: 'case', target, key }).ok).toBe(false)
    }
    expect(
      can(leader, { kind: 'case', target, key: 'changeSeverity' }).ok,
    ).toBe(true)
  })

  it('re-derives the due date on a category change, marked as derived', () => {
    const state = stateOf()
    const ctx = ctxOf(leaderId)
    const toDuplicate = changeFields(
      state,
      { expectedVersion: 1, category: 'duplicate' },
      ctx,
    )
    if (!toDuplicate.ok) throw new Error(toDuplicate.error)
    expect(toDuplicate.value.patch?.values.dueOn).toBe(undefined)
    expect(Object.hasOwn(toDuplicate.value.patch?.values ?? {}, 'dueOn')).toBe(
      true,
    )
    const changed = toDuplicate.value.events.find(
      (e) => e.kind === 'due_changed',
    )
    expect(changed?.body).toEqual({ from: '2026-10-05', derived: true })
    expect(changed?.reason).toBe(undefined)

    // From no due date, the first derived one is `due_set`.
    const none = stateOf('reported', { category: 'duplicate' })
    expect(none.case.dueOn).toBe(undefined)
    const back = changeFields(
      none,
      { expectedVersion: 1, category: 'wrong_date' },
      ctx,
    )
    if (!back.ok) throw new Error(back.error)
    const set = back.value.events.find((e) => e.kind === 'due_set')
    expect(set?.body).toEqual({ to: '2026-10-05', derived: true })
  })

  it('re-derives it on a report save, and writes nothing about the due date when it stays', () => {
    const state = stateOf('investigating')
    const ctx = ctxOf(leaderId)
    const moved = saveTeaDocument(
      state,
      {
        key: 'report',
        content: { ...report, trainingOn: '2026-09-30' },
        expectedVersion: 1,
      },
      ctx,
    )
    if (!moved.ok) throw new Error(moved.error)
    expect(moved.value.patch?.values.dueOn).toBe('2026-10-04')
    expect(
      moved.value.events.find((e) => e.kind === 'due_changed')?.body,
    ).toEqual({ from: '2026-10-05', to: '2026-10-04', derived: true })

    const same = saveTeaDocument(
      state,
      {
        key: 'report',
        content: { ...report, text: 'Mer om saken.' },
        expectedVersion: 1,
      },
      ctx,
    )
    if (!same.ok) throw new Error(same.error)
    expect(same.value.events.map((e) => e.kind)).toEqual(['section_saved'])
  })
})

describe('the report (spec 0021, AC-2, AC-14)', () => {
  it('refuses an elevnummer that is not 1 to 9 digits', () => {
    for (const studentReference of ['4021a', '12345678901', '', 'Ola']) {
      expect(created({ report: { ...report, studentReference } })).toEqual({
        ok: false,
        error: 'student_reference_invalid',
      })
    }
    expect(created({ report: { ...report, studentReference: ' 7 ' } }).ok).toBe(
      true,
    )
  })

  it('refuses dates after today, and found or TSK dates before the training', () => {
    expect(
      created({ report: { ...report, trainingOn: '2026-10-06' } }),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(created({ report: { ...report, foundOn: '2026-09-30' } })).toEqual({
      ok: false,
      error: 'date_before_training',
    })
    expect(
      created({
        category: 'wrong_date',
        report: { ...report, tskReportedOn: '2026-09-30' },
      }),
    ).toEqual({ ok: false, error: 'date_before_training' })
  })

  it('refuses a TSK date on training never reported', () => {
    expect(
      created({ report: { ...report, tskReportedOn: '2026-10-02' } }),
    ).toEqual({ ok: false, error: 'tsk_date_not_allowed' })
  })

  it('names only an active teaching member as the teacher', () => {
    const named = { ...report, teacherMemberId: otherId }
    expect(created({ report: named })).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(
      created({
        report: named,
        teacher: { status: 'active', role: 'office' },
      }),
    ).toEqual({ ok: false, error: 'member_not_found' })
    expect(
      created({
        report: named,
        teacher: { status: 'active', role: 'teacher' },
      }).ok,
    ).toBe(true)
  })

  it('needs an active faglig leder to own it, never the reporter', () => {
    expect(created({ activeLeaderId: undefined })).toEqual({
      ok: false,
      error: 'no_owner',
    })
  })
})

describe('one step at a time (spec 0021, AC-4)', () => {
  it('writes a section only at its own steps', () => {
    const ctx = ctxOf(leaderId)
    const investigation = { cause: 'human_error', text: 'Glemt.' }
    expect(
      saveTeaDocument(
        stateOf('reported'),
        { key: 'investigation', content: investigation },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      saveTeaDocument(
        stateOf('correcting'),
        { key: 'investigation', content: investigation },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      saveTeaDocument(
        stateOf('investigating'),
        { key: 'investigation', content: investigation },
        ctx,
      ).ok,
    ).toBe(true)
    expect(
      saveTeaDocument(
        stateOf('correcting'),
        { key: 'report', content: report, expectedVersion: 1 },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      saveTeaDocument(
        stateOf('closed'),
        { key: 'report', content: report, expectedVersion: 1 },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('refuses a correction date before the training or after today', () => {
    const ctx = ctxOf(leaderId)
    const state = stateOf('correcting')
    expect(
      saveTeaDocument(
        state,
        {
          key: 'correction',
          content: { action: 'Meldt inn.', registeredOn: '2026-09-30' },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'date_before_training' })
    expect(
      saveTeaDocument(
        state,
        {
          key: 'correction',
          content: { action: 'Meldt inn.', registeredOn: '2026-10-06' },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'date_in_future' })
  })

  it('places each section before, at or after the current step', () => {
    expect(sectionPhase(teaDeviation, 'report', 'investigating')).toBe('open')
    expect(sectionPhase(teaDeviation, 'triage', 'investigating')).toBe('done')
    expect(sectionPhase(teaDeviation, 'investigation', 'reported')).toBe(
      'later',
    )
    expect(sectionPhase(teaDeviation, 'notification', 'verifying')).toBe('open')
    expect(sectionPhase(teaDeviation, 'verification', 'closed')).toBe('done')
  })

  it('offers a section save only at its steps', () => {
    const atReported = caseView(leader, {
      state: stateOf('reported'),
      events: [],
      shareEvents: [],
      everPersonIds: [teacherId],
    })
    const offered = offeredActions(atReported)
    expect(offered.sections.triage).toContain('saveSection')
    expect(offered.sections.report).toContain('saveSection')
    expect(offered.sections.investigation).toEqual([])
    expect(offered.sections.verification).toEqual([])
  })
})

describe('the faglig leder audience (spec 0021, AC-8)', () => {
  it('is the active faglig leder only, never a deputy who leads the case', () => {
    const target = caseTarget(stateOf('verifying'))
    expect(inAudience(leader, target, ['faglig_leder'])).toBe(true)
    expect(inAudience(deputy, target, ['faglig_leder'])).toBe(false)
    expect(inAudience(deputy, target, ['leader'])).toBe(true)
    expect(
      inAudience({ ...leader, access: 'read_only' }, target, ['faglig_leder']),
    ).toBe(true)
  })

  it('lets only the faglig leder write the verification, though a deputy reads it', () => {
    const target = caseTarget(stateOf('verifying'))
    const save = {
      kind: 'case',
      target,
      key: 'saveSection',
      section: 'verification',
    } as const
    expect(can(leader, save).ok).toBe(true)
    expect(can(deputy, save).ok).toBe(false)
    const reads = (actor: MemberActor) =>
      caseView(actor, {
        state: stateOf('verifying'),
        events: [],
        shareEvents: [],
        everPersonIds: [teacherId],
      }).readsSections
    expect(reads(deputy)).toContain('verification')
    expect(reads(teacher)).not.toContain('verification')
  })

  it('lets only the faglig leder move out of verifying', () => {
    const target = caseTarget(stateOf('verifying'))
    const move = { kind: 'case', target, key: 'changeStep' } as const
    expect(can(leader, move).ok).toBe(true)
    expect(can(deputy, move).ok).toBe(false)
    expect(
      can(deputy, { ...move, target: caseTarget(stateOf('notifying')) }).ok,
    ).toBe(true)
  })
})

describe('what the reporter sees (spec 0021, AC-3, AC-13)', () => {
  const triaged = withSection(stateOf('cancelled'), 'triage', {
    isTeaError: false,
    text: 'Opplæringen var meldt inn.',
  })
  const cancelled = event({
    kind: 'cancelled',
    reason: 'Ikke en TEA-feil: allerede meldt inn.',
    body: { from: 'reported', to: 'cancelled' },
  })
  const view = (actor: MemberActor) =>
    caseView(actor, {
      state: triaged,
      events: [
        cancelled,
        event({
          id: '0199a1b2-0000-7000-8000-000000000201',
          kind: 'section_saved',
          sectionKey: 'triage',
          body: { version: 1 },
        }),
      ],
      shareEvents: [],
      everPersonIds: [teacherId],
    })

  it('reads the report and the spine, never a handling section', () => {
    const mine = view(teacher)
    expect(mine.readsSections).toEqual(['report'])
    expect(mine.sections.map((s) => s.key)).toEqual(['report'])
    expect(mine.events.map((e) => e.kind)).toEqual(['cancelled'])
  })

  it('sees a move without its reason, which the leader reads', () => {
    const [hidden] = view(teacher).events
    expect(hidden?.reason).toBe(undefined)
    expect(hidden?.reasonHidden).toBe(true)
    const [shown] = view(leader).events
    expect(shown?.reason).toBe('Ikke en TEA-feil: allerede meldt inn.')
    expect(shown?.reasonHidden).toBe(undefined)
  })
})
