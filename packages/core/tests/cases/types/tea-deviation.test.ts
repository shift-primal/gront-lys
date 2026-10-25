import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget, inAudience } from '../../../src/access/case.ts'
import { caseView, offeredActions } from '../../../src/access/view.ts'
import {
  addEntry,
  type CaseChange,
  type CaseContext,
  type CaseEvent,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  type DerivedTitleInput,
  reopen,
  reopenStepOf,
  saveSection,
  sectionPhase,
  shareEntry,
} from '../../../src/cases/case.ts'
import type { CaseTypeDefinition } from '../../../src/cases/define.ts'
import {
  caseReference,
  parseReference,
  validateCaseType,
} from '../../../src/cases/registry.ts'
import { saveTeaDocument, teaDeviationCreate } from '../../../src/cases/tea.ts'
import type { CaseTrail } from '../../../src/cases/trail.ts'
import {
  teaDeadline,
  teaDeadlineView,
  teaDeviation,
  teaDue,
  teaDueEnd,
  teaErrorTypes,
  teaTiming,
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

// The state with its trail (AC-7): the sections saved since it entered its step, and the step a
// closed or cancelled case left.
function trailed(
  state: CaseState,
  savedSinceEntry: readonly string[],
  leftStep?: string,
): CaseState {
  const trail: CaseTrail = { savedSinceEntry, leftStep }
  return { ...state, trail }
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
      reported: ['new', ['correcting']],
      investigating: ['in_progress', ['correcting']],
      correcting: ['in_progress', ['verifying']],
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
    expect(teaDeviation.personRoles).toEqual([
      'reporter',
      'affected',
      'corrector',
    ])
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
    expect(teaDeviation.stepMovers).toEqual({
      correcting: ['leader', 'owner', 'corrector'],
      verifying: ['faglig_leder'],
    })
    expect(teaDeviation.reasonReaders).toBe('notes')
  })

  // Spec 0035, AC-2: the corrector left with the step, so a reopen goes back to `reported` and
  // "Start retting" names who fixes it again.
  it('reopens to reported, whatever step it was closed or cancelled from', () => {
    const left = (step: string) => trailed(stateOf('cancelled'), [], step)
    expect(reopenStepOf(teaDeviation, left('reported'), { now })).toBe(
      'reported',
    )
    expect(reopenStepOf(teaDeviation, left('correcting'), { now })).toBe(
      'reported',
    )
    const closed = trailed(stateOf('closed'), [], 'verifying')
    expect(reopenStepOf(teaDeviation, closed, { now })).toBe('reported')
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

  // Issue 237: a fixed case kept no deadline, so it printed "Ingen frist" and "Fristen ble fjernet".
  it('keeps the deadline after the fix, while the due date ends', () => {
    const fixed = {
      ...sections(),
      correction: { action: 'Meldt inn.', registeredOn: '2026-10-04' },
    }
    expect(teaDeadline({ category: 'not_registered', sections: fixed })).toBe(
      '2026-10-05',
    )
    expect(teaDue({ category: 'not_registered', sections: fixed })).toBe(
      undefined,
    )
    expect(teaDueEnd({ category: 'not_registered', sections: fixed })).toBe(
      'corrected',
    )
    const tsk = sections({ tskReportedOn: '2026-10-02' })
    expect(teaDeadline({ category: 'wrong_date', sections: tsk })).toBe(
      undefined,
    )
    expect(teaDueEnd({ category: 'wrong_date', sections: tsk })).toBe(
      'reported',
    )
    expect(teaDeadline({ category: 'duplicate', sections: sections() })).toBe(
      undefined,
    )
  })

  it('says whether the deadline was met, compared fresh with the training date', () => {
    const fix = (
      registeredOn: string,
      extra: Record<string, unknown> = {},
    ) => ({
      ...sections(extra),
      correction: { action: 'Meldt inn.', registeredOn },
    })
    expect(
      teaDeadlineView({ category: 'not_registered', sections: sections() }),
    ).toEqual({ kind: 'open', on: '2026-10-05' })
    expect(
      teaDeadlineView({
        category: 'not_registered',
        sections: fix('2026-10-05'),
      }),
    ).toEqual({ kind: 'met', on: '2026-10-05', registeredOn: '2026-10-05' })
    expect(
      teaDeadlineView({
        category: 'wrong_student',
        sections: fix('2026-10-06', { tskReportedOn: '2026-10-02' }),
      }),
    ).toEqual({ kind: 'missed', on: '2026-10-05', registeredOn: '2026-10-06' })
    // A training date moved after the fix counts, whatever timing was stored.
    expect(
      teaDeadlineView({
        category: 'not_registered',
        sections: fix('2026-10-05', { trainingOn: '2026-09-29' }),
      })?.kind,
    ).toBe('missed')
    expect(
      teaDeadlineView({
        category: 'wrong_date',
        sections: fix('2026-10-09', { tskReportedOn: '2026-10-02' }),
      }),
    ).toEqual({ kind: 'none' })
    expect(teaDeadlineView({ category: 'not_registered', sections: {} })).toBe(
      undefined,
    )
  })

  it('ends the due date on the fix with why, not as removed', () => {
    const fixed = saveTeaDocument(
      stateOf('correcting'),
      {
        key: 'correction',
        content: { action: 'Meldt inn.', registeredOn: '2026-10-04' },
      },
      ctxOf(leaderId),
    )
    if (!fixed.ok) throw new Error(fixed.error)
    expect(fixed.value.patch?.values.dueOn).toBe(undefined)
    expect(
      fixed.value.events.find((e) => e.kind === 'due_changed')?.body,
    ).toEqual({ from: '2026-10-05', derived: true, ended: 'corrected' })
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
    expect(changed?.body).toEqual({
      from: '2026-10-05',
      derived: true,
      ended: 'reported',
    })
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

  // The edge builds the words; core hands it the case as the change leaves it (issue 164).
  it('rebuilds the derived title after a category, class or training date change', () => {
    const state = stateOf('investigating')
    const derivedTitle = (input: DerivedTitleInput) =>
      `${input.category}|${input.classCode}|${
        (input.sections.report as { trainingOn?: string } | undefined)
          ?.trainingOn
      }`
    const ctx = { ...ctxOf(leaderId), derivedTitle }

    const category = changeFields(
      state,
      { expectedVersion: 1, category: 'duplicate' },
      ctx,
    )
    if (!category.ok) throw new Error(category.error)
    expect(category.value.patch?.values.title).toBe(
      `duplicate|${state.case.classCode}|${report.trainingOn}`,
    )
    expect(category.value.events.some((e) => e.kind === 'title_changed')).toBe(
      false,
    )

    const classCode = changeFields(
      state,
      { expectedVersion: 1, classCode: 'BE' },
      ctx,
    )
    if (!classCode.ok) throw new Error(classCode.error)
    expect(classCode.value.patch?.values.title).toBe(
      `${state.case.category}|BE|${report.trainingOn}`,
    )

    const date = saveTeaDocument(
      state,
      {
        key: 'report',
        content: { ...report, trainingOn: '2026-09-30' },
        expectedVersion: 1,
      },
      ctx,
    )
    if (!date.ok) throw new Error(date.error)
    expect(date.value.patch).toEqual({
      expectedVersion: state.case.version,
      values: {
        dueOn: '2026-10-04',
        title: `${state.case.category}|${state.case.classCode}|2026-09-30`,
      },
    })
  })

  it('leaves the title alone when it stays the same, or without the edge’s words', () => {
    const state = stateOf('investigating')
    const text = saveTeaDocument(
      state,
      {
        key: 'report',
        content: { ...report, text: 'Mer om saken.' },
        expectedVersion: 1,
      },
      { ...ctxOf(leaderId), derivedTitle: () => state.case.title },
    )
    if (!text.ok) throw new Error(text.error)
    expect(text.value.patch).toBe(undefined)

    const bare = changeFields(
      state,
      { expectedVersion: 1, category: 'duplicate' },
      ctxOf(leaderId),
    )
    if (!bare.ok) throw new Error(bare.error)
    expect(Object.hasOwn(bare.value.patch?.values ?? {}, 'title')).toBe(false)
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
    // The cause is a part the leader adds along the way (spec 0035, AC-6).
    for (const step of ['reported', 'correcting', 'verifying']) {
      expect(
        saveTeaDocument(
          stateOf(step),
          { key: 'investigation', content: investigation },
          ctx,
        ).ok,
      ).toBe(true)
    }
    expect(
      saveTeaDocument(
        stateOf('reported'),
        { key: 'correction', content: correction },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      saveTeaDocument(
        stateOf('reported'),
        { key: 'notification', content: notification },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'section_closed' })
    expect(
      saveTeaDocument(
        stateOf('correcting'),
        { key: 'notification', content: notification },
        ctx,
      ).ok,
    ).toBe(true)
    // The report stays fixable while the case is at correcting (spec 0035), not after.
    expect(
      saveTeaDocument(
        stateOf('correcting'),
        { key: 'report', content: report, expectedVersion: 1 },
        ctx,
      ).ok,
    ).toBe(true)
    expect(
      saveTeaDocument(
        stateOf('verifying'),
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
    expect(sectionPhase(teaDeviation, 'investigation', 'reported')).toBe('open')
    expect(sectionPhase(teaDeviation, 'correction', 'reported')).toBe('later')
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
    expect(offered.sections.investigation).toContain('saveSection')
    expect(offered.sections.correction).toEqual([])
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

  it('sees who removed a hidden reason, never why (spec 0024, AC-3)', () => {
    const redacted = {
      ...cancelled,
      reason: undefined,
      redaction: { at: new Date(), byMemberId: teacherId, reason: 'Navn' },
    }
    const read = (actor: MemberActor) =>
      caseView(actor, {
        state: triaged,
        events: [redacted],
        shareEvents: [],
        everPersonIds: [teacherId],
      }).events[0]
    expect(read(teacher)?.reasonHidden).toBe(true)
    expect(read(leader)?.reasonHidden).toBe(undefined)
  })
})

const investigation = { cause: 'human_error', text: 'Glemt.' }
const correction = { action: 'Meldt inn.', registeredOn: '2026-10-04' }
const notification = {
  decision: 'not_reportable',
  reason: 'Rettet samme uke.',
}
const facts = { links: [], entries: [] }

describe('the late flags (spec 0021, AC-6)', () => {
  it('is on time through the training date plus four days, late after, unknown without a day', () => {
    expect(teaTiming('2026-10-05', '2026-10-01')).toBe('on_time')
    expect(teaTiming('2026-10-06', '2026-10-01')).toBe('late')
    expect(teaTiming(undefined, '2026-10-01')).toBe('unknown')
    expect(teaTiming('2026-10-05', undefined)).toBe('unknown')
  })

  it('stores the report timing from the TSK date, ignoring what a client sent', () => {
    const late = createdOk({
      category: 'wrong_date',
      report: {
        ...report,
        trainingOn: '2026-09-28',
        foundOn: '2026-10-03',
        tskReportedOn: '2026-10-03',
        reportTiming: 'on_time',
      },
    })
    expect(late.sections?.[0]?.content).toMatchObject({ reportTiming: 'late' })
    expect(createdOk().sections?.[0]?.content).toMatchObject({
      reportTiming: 'unknown',
    })
  })

  it('stores the correction timing from its registration date and the report training date', () => {
    const at = new Date('2026-10-08T10:00:00Z')
    const save = (registeredOn: string) => {
      const result = saveTeaDocument(
        stateOf('correcting'),
        {
          key: 'correction',
          content: { ...correction, registeredOn, correctionTiming: 'on_time' },
        },
        ctxOf(leaderId, at),
      )
      if (!result.ok) throw new Error(result.error)
      return result.value.sections?.[0]?.content
    }
    expect(save('2026-10-05')).toMatchObject({ correctionTiming: 'on_time' })
    expect(save('2026-10-06')).toMatchObject({ correctionTiming: 'late' })
  })

  it('refuses a change to "Ikke meldt inn" while the report holds a TSK date', () => {
    const state = stateOf('investigating', {
      category: 'wrong_date',
      report: { ...report, tskReportedOn: '2026-10-02' },
    })
    expect(
      changeFields(
        state,
        { expectedVersion: 1, category: 'not_registered' },
        ctxOf(leaderId),
      ),
    ).toEqual({ ok: false, error: 'tsk_date_not_allowed' })
    expect(
      changeFields(
        state,
        { expectedVersion: 1, category: 'wrong_course' },
        ctxOf(leaderId),
      ).ok,
    ).toBe(true)
  })
})

describe('the moves (spec 0021, AC-7)', () => {
  const ctx = ctxOf(leaderId)
  const move = (state: CaseState, to: string, reason?: string) =>
    changeStep(state, { to, expectedVersion: 1, reason, facts }, ctx)

  it('starts the correction with no section, and needs the investigation from a case already investigating', () => {
    expect(move(trailed(stateOf('reported'), []), 'correcting').ok).toBe(true)
    // The short path never enters `investigating` or `notifying` (spec 0035, AC-1).
    expect(move(trailed(stateOf('reported'), []), 'investigating')).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    const investigating = withSection(
      stateOf('investigating'),
      'investigation',
      investigation,
    )
    expect(
      move(trailed(investigating, ['investigation']), 'correcting').ok,
    ).toBe(true)
    expect(move(trailed(stateOf('investigating'), []), 'correcting')).toEqual({
      ok: false,
      error: 'section_required',
    })
  })

  it('sends the correction to the faglig leder once saved since the case entered correcting', () => {
    const correcting = withSection(
      stateOf('correcting'),
      'correction',
      correction,
    )
    expect(move(trailed(correcting, ['correction']), 'verifying').ok).toBe(true)
    // A correction saved before the send back no longer counts.
    expect(move(trailed(correcting, []), 'verifying')).toEqual({
      ok: false,
      error: 'section_required',
    })
    expect(move(trailed(correcting, ['correction']), 'notifying')).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
  })

  it('closes with no check in TEA, and a case already notifying needs its notification', () => {
    expect(move(trailed(stateOf('verifying'), []), 'closed').ok).toBe(true)
    const notifying = withSection(
      stateOf('notifying'),
      'notification',
      notification,
    )
    expect(move(trailed(notifying, ['notification']), 'verifying').ok).toBe(
      true,
    )
    expect(move(trailed(stateOf('notifying'), []), 'verifying')).toEqual({
      ok: false,
      error: 'section_required',
    })
  })

  it('refuses to correct what triage found is no TEA error, and to close what is still wrong', () => {
    const notTea = withSection(stateOf('reported'), 'triage', {
      isTeaError: false,
      text: 'Ikke en TEA-feil.',
    })
    expect(move(trailed(notTea, ['triage']), 'correcting')).toEqual({
      ok: false,
      error: 'triage_not_tea',
    })
    const stillWrong = withSection(stateOf('verifying'), 'verification', {
      checkedOn: '2026-10-05',
      result: 'still_wrong',
    })
    expect(move(trailed(stillWrong, ['verification']), 'closed')).toEqual({
      ok: false,
      error: 'verification_failed',
    })
    expect(move(trailed(stillWrong, ['verification']), 'correcting')).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      move(trailed(stillWrong, ['verification']), 'correcting', 'Feil trinn.')
        .ok,
    ).toBe(true)
  })

  it('writes a new version when a needed section is saved unchanged after entry, and nothing otherwise', () => {
    const saved = withSection(stateOf('correcting'), 'correction', {
      ...correction,
      correctionTiming: 'on_time',
    })
    const again = (state: CaseState) =>
      saveSection(
        state,
        { key: 'correction', content: correction, expectedVersion: 1 },
        ctx,
      )
    const resaved = again(trailed(saved, []))
    if (!resaved.ok) throw new Error(resaved.error)
    expect(resaved.value.sections?.map((s) => s.key)).toEqual(['correction'])
    expect(resaved.value.events[0]?.kind).toBe('section_saved')
    const same = again(trailed(saved, ['correction']))
    if (!same.ok) throw new Error(same.error)
    expect(same.value.events).toEqual([])
  })
})

describe('the faglig leder at verifying (spec 0021, AC-7, AC-8)', () => {
  const at = (step: string, leftStep?: string) =>
    caseTarget(trailed(stateOf(step), [], leftStep))
  const allowed = (
    actor: MemberActor,
    step: string,
    key: 'cancel' | 'reopen',
    leftStep?: string,
  ) => can(actor, { kind: 'case', target: at(step, leftStep), key }).ok

  it('cancels at verifying only as the faglig leder, at other steps as any leader', () => {
    expect(allowed(leader, 'verifying', 'cancel')).toBe(true)
    expect(allowed(deputy, 'verifying', 'cancel')).toBe(false)
    expect(allowed(deputy, 'notifying', 'cancel')).toBe(true)
    expect(allowed(teacher, 'notifying', 'cancel')).toBe(false)
  })

  it('reopens a case left from verifying only as the faglig leder', () => {
    expect(allowed(leader, 'closed', 'reopen', 'verifying')).toBe(true)
    expect(allowed(deputy, 'closed', 'reopen', 'verifying')).toBe(false)
    expect(allowed(deputy, 'cancelled', 'reopen', 'verifying')).toBe(false)
    expect(allowed(deputy, 'cancelled', 'reopen', 'correcting')).toBe(true)
    expect(at('cancelled', 'correcting').leftStep).toBe('correcting')
  })

  it('cancels with a reason and reopens with one', () => {
    const ctx = ctxOf(leaderId)
    const cancelled = cancel(
      stateOf('verifying'),
      { expectedVersion: 1, reason: 'Feil sak.' },
      ctx,
    )
    if (!cancelled.ok) throw new Error(cancelled.error)
    expect(cancelled.value.events[0]?.body).toEqual({
      from: 'verifying',
      to: 'cancelled',
    })
    const reopened = reopen(
      trailed(stateOf('cancelled'), [], 'verifying'),
      { expectedVersion: 1, reason: 'Likevel en TEA-feil.' },
      ctx,
    )
    if (!reopened.ok) throw new Error(reopened.error)
    expect(reopened.value.patch?.values.step).toBe('reported')
  })
})

describe('the final report (spec 0021, AC-9)', () => {
  const ctx = ctxOf(leaderId)
  const entryId = '0199a1b2-0000-7000-8000-000000000300'
  const add = (state: CaseState) =>
    addEntry(
      state,
      { id: entryId, key: 'final_report', content: { text: 'Rettet i TSK.' } },
      ctx,
    )

  it('is written at verifying and on the closed case, never earlier or once cancelled', () => {
    expect(add(stateOf('verifying')).ok).toBe(true)
    expect(add(stateOf('closed')).ok).toBe(true)
    expect(add(stateOf('notifying'))).toEqual({
      ok: false,
      error: 'section_closed',
    })
    expect(add(stateOf('cancelled'))).toEqual({
      ok: false,
      error: 'section_closed',
    })
    expect(
      addEntry(
        stateOf('verifying'),
        { id: entryId, key: 'verification', content: { text: 'Nei.' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'wrong_section_kind' })
  })

  it('is still frozen for every other section on the closed case', () => {
    expect(
      saveSection(
        stateOf('closed'),
        {
          key: 'verification',
          content: { checkedOn: '2026-10-05', result: 'correct' },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('is written and shared by the faglig leder only, and read by the reporter only once shared', () => {
    const target = caseTarget(stateOf('closed'))
    const write = {
      kind: 'case',
      target,
      key: 'addEntry',
      section: 'final_report',
    } as const
    const share = {
      kind: 'case',
      target,
      key: 'shareEntry',
      section: 'final_report',
    } as const
    expect(can(leader, write).ok).toBe(true)
    expect(can(deputy, write).ok).toBe(false)
    expect(can(leader, share).ok).toBe(true)
    expect(can(deputy, share).ok).toBe(false)
    const entry = event({
      id: entryId,
      kind: 'entry_added',
      sectionKey: 'final_report',
      body: { text: 'Rettet i TSK.' },
    })
    const shared = shareEntry(
      stateOf('closed'),
      { key: 'final_report', entry, shared: true, isShared: false },
      ctx,
    )
    if (!shared.ok) throw new Error(shared.error)
    expect(shared.value.events.map((e) => e.kind)).toEqual(['entry_shared'])
    const reporterView = (isShared: boolean) =>
      caseView(teacher, {
        state: stateOf('closed'),
        events: [entry],
        shareEvents: isShared
          ? [{ kind: 'entry_shared', entryEventId: entryId }]
          : [],
        everPersonIds: [teacherId],
      })
    const entriesOf = (view: ReturnType<typeof reporterView>) =>
      view.events.filter((e) => e.kind === 'entry_added').map((e) => e.id)
    expect(reporterView(false).sharedSections).toEqual(['final_report'])
    expect(entriesOf(reporterView(false))).toEqual([])
    expect(entriesOf(reporterView(true))).toEqual([entryId])
  })

  it('is offered on the closed case, while every other section is not', () => {
    const offeredAt = (step: string) =>
      offeredActions(
        caseView(leader, {
          state: stateOf(step),
          events: [],
          shareEvents: [],
          everPersonIds: [teacherId],
        }),
      )
    const closed = offeredAt('closed')
    expect(closed.sections.final_report).toContain('addEntry')
    expect(closed.sections.verification).toEqual([])
    expect(closed.sections.report).toEqual([])
    expect(offeredAt('cancelled').sections.final_report).toEqual([])
  })
})
