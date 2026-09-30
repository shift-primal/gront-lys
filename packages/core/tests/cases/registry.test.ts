import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  addEntry,
  type CaseChange,
  type CaseContext,
  type CaseState,
  changeStep,
  createCase,
  saveSection,
} from '../../src/cases/case.ts'
import {
  type CaseTypeDefinition,
  defineCaseType,
} from '../../src/cases/define.ts'
import {
  caseReference,
  caseTypeSteps,
  registerCaseTypes,
  validateCaseType,
} from '../../src/cases/registry.ts'
import { deviation } from '../../src/cases/types/deviation.ts'
import { caseText } from '../../src/cases/values.ts'

// Declared only here: a new type needs nothing but this declaration.
const inspection = defineCaseType({
  key: 'inspection',
  prefix: 'KTR',
  steps: {
    planned: { stage: 'new', next: ['running'] },
    running: { stage: 'in_progress', next: ['reviewing'] },
    reviewing: { stage: 'in_progress', next: ['done'] },
    done: { stage: 'closed', next: [] },
    dropped: { stage: 'cancelled', next: [] },
  },
  initialStep: 'planned',
  reopenStep: 'reviewing',
  reasonRequired: [{ from: 'reviewing', to: 'done' }],
  fields: { severity: 'absent', class: 'required', due: 'optional' },
  personRoles: ['reporter', 'observed', 'observer'],
  defaultOwner: 'faglig_leder',
  sections: {
    plan: {
      kind: 'document',
      schema: z.object({ text: caseText(2000) }),
      writers: ['owner'],
    },
    findings: {
      kind: 'entries',
      schema: z.object({ text: caseText(2000) }),
      writers: ['owner', 'observer'],
    },
  },
})

const types = registerCaseTypes([deviation, inspection])
const leader = '0199a1b2-0000-7000-8000-00000000000a'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const ctx: CaseContext = {
  now: new Date('2026-09-30T10:00:00Z'),
  actor: { kind: 'member', memberId: leader },
  types,
}

// What applyCaseChange does, in memory.
function apply(state: CaseState | undefined, change: CaseChange): CaseState {
  const base: CaseState = state ?? {
    case: {
      ...(change.insert ??
        (() => {
          throw new Error('no case')
        })()),
      number: 1,
      closedAt: undefined,
      version: 1,
    },
    sections: [],
    people: [],
  }
  const section = change.section
  return {
    case: change.patch
      ? { ...base.case, ...change.patch.values, version: base.case.version + 1 }
      : base.case,
    sections: section
      ? [
          ...base.sections.filter((s) => s.key !== section.key),
          {
            key: section.key,
            content: section.content,
            version: (section.expectedVersion ?? 0) + 1,
          },
        ]
      : base.sections,
    people: [...base.people, ...(change.addPeople ?? [])],
  }
}

function must<T>(
  result: { ok: true; value: T } | { ok: false; error: unknown },
): T {
  if (!result.ok) throw new Error(`refused: ${String(result.error)}`)
  return result.value
}

describe('a fixture type through the same core functions (AC-1)', () => {
  it('goes from create to closed, with its own steps, fields, sections and reasons', () => {
    expect(
      createCase(
        {
          id: caseId,
          type: 'inspection',
          title: 'Kontroll',
          activeLeaderId: leader,
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      createCase(
        {
          id: caseId,
          type: 'inspection',
          title: 'Kontroll',
          classCode: 'B',
          severity: 'low',
          activeLeaderId: leader,
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'field_not_allowed' })

    let state = apply(
      undefined,
      must(
        createCase(
          {
            id: caseId,
            type: 'inspection',
            title: 'Kontroll',
            classCode: 'B',
            activeLeaderId: leader,
          },
          ctx,
        ),
      ),
    )
    expect(state.case).toMatchObject({ step: 'planned', stage: 'new' })
    state = apply(
      state,
      must(saveSection(state, { key: 'plan', content: { text: 'Plan' } }, ctx)),
    )
    state = apply(
      state,
      must(changeStep(state, { to: 'running', expectedVersion: 1 }, ctx)),
    )
    state = apply(
      state,
      must(
        addEntry(
          state,
          { id: caseId, key: 'findings', content: { text: 'Funn' } },
          ctx,
        ),
      ),
    )
    state = apply(
      state,
      must(changeStep(state, { to: 'reviewing', expectedVersion: 2 }, ctx)),
    )
    expect(changeStep(state, { to: 'done', expectedVersion: 3 }, ctx)).toEqual({
      ok: false,
      error: 'reason_required',
    })
    state = apply(
      state,
      must(
        changeStep(
          state,
          { to: 'done', expectedVersion: 3, reason: 'Ferdig' },
          ctx,
        ),
      ),
    )

    expect(state.case).toMatchObject({
      step: 'done',
      stage: 'closed',
      closedAt: ctx.now,
    })
    expect(caseReference('inspection', 4, types)).toBe('KTR-4')
    expect(caseTypeSteps.some(([type]) => type === 'inspection')).toBe(false)
  })
})

describe('validateCaseType (AC-1)', () => {
  const broken = (patch: Partial<CaseTypeDefinition>, others = [deviation]) =>
    validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      others,
    )
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = broken(patch)
    return check.ok ? [] : check.error
  }

  it('accepts the fixture and every registered type', () => {
    expect(broken({})).toMatchObject({ ok: true })
    expect(validateCaseType(deviation, [deviation])).toMatchObject({ ok: true })
  })

  it('refuses each malformed piece with its own problem', () => {
    const steps = inspection.steps as CaseTypeDefinition['steps']
    expect(problems({ initialStep: 'running' })).toEqual([
      'initial step running is not a step in new',
    ])
    expect(problems({ reopenStep: 'planned' })).toEqual([
      'reopen step planned is not a step in in_progress',
    ])
    expect(problems({ personRoles: ['observer'] })).toEqual([
      'reporter is missing from personRoles',
    ])
    expect(
      problems({ steps: { ...steps, gone: { stage: 'cancelled', next: [] } } }),
    ).toEqual(['there must be exactly one step in cancelled'])
    expect(
      problems({
        steps: { ...steps, done: { stage: 'in_progress', next: [] } },
      }),
    ).toContain('there is no step in closed')
    expect(
      problems({
        steps: { ...steps, planned: { stage: 'new', next: ['nowhere'] } },
      }),
    ).toEqual(['planned moves to unknown step nowhere'])
    expect(
      problems({
        steps: {
          ...steps,
          running: { stage: 'in_progress', next: ['planned'] },
        },
      }),
    ).toEqual(['running moves back to an earlier stage (planned)'])
    expect(
      problems({
        steps: {
          ...steps,
          running: { stage: 'in_progress', next: ['dropped'] },
        },
      }),
    ).toEqual([
      'running moves into cancelled step dropped, only cancel goes there',
    ])
    expect(
      problems({
        steps: { ...steps, done: { stage: 'closed', next: ['reviewing'] } },
      }),
    ).toEqual(['done is closed, only reopen leaves it'])
    expect(problems({ prefix: 'Ktr' })).toEqual([
      'prefix Ktr is not 2 to 4 capital letters',
    ])
    expect(problems({ prefix: 'ÅRSK' })).toEqual([])
    expect(problems({ prefix: 'AVV' })).toEqual([
      'prefix AVV is used by another type',
    ])
    expect(problems({ key: 'deviation', prefix: 'KTR' })).toEqual([
      'key deviation is used by another type',
    ])
    expect(
      problems({ reasonRequired: [{ from: 'planned', to: 'done' }] }),
    ).toEqual(['reasonRequired names planned to done, which is not a move'])
  })

  it('stops the process when a registered type is broken', () => {
    expect(() =>
      registerCaseTypes([deviation, { ...deviation, key: 'copy' }]),
    ).toThrow('copy: prefix AVV is used by another type')
  })
})
