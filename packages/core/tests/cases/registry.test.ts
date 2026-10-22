import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  addEntry,
  type CaseChange,
  type CaseContext,
  type CaseState,
  changeFields,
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
  caseTypeCategories,
  caseTypeKeys,
  caseTypeOf,
  caseTypeSteps,
  parseReference,
  registerCaseTypes,
  validateCaseType,
} from '../../src/cases/registry.ts'
import { deviation } from '../../src/cases/types/deviation.ts'
import { followUp } from '../../src/cases/types/follow-up.ts'
import { hospitering } from '../../src/cases/types/hospitering.ts'
import { meeting } from '../../src/cases/types/meeting.ts'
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
  sectionRequired: [{ from: 'reviewing', to: 'done', section: 'plan' }],
  categories: [],
  fields: {
    title: 'required',
    severity: 'absent',
    class: 'required',
    due: 'optional',
    category: 'absent',
  },
  personRoles: ['reporter', 'observed', 'observer'],
  defaultOwner: 'faglig_leder',
  creators: ['faglig_leder', 'deputy_lead'],
  defaultAudience: 'restricted',
  notesReaders: ['leader'],
  peopleReaders: ['everyone'],
  sections: {
    plan: {
      kind: 'document',
      schema: z.object({ text: caseText(2000) }),
      readers: ['everyone'],
      writers: ['owner'],
    },
    findings: {
      kind: 'entries',
      schema: z.object({ text: caseText(2000) }),
      readers: ['leader', 'owner', 'observer'],
      writers: ['owner', 'observer'],
    },
  },
})

const types = registerCaseTypes([deviation, followUp, meeting, inspection])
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
    area: undefined,
    sections: [],
    people: [],
  }
  const section = change.sections?.[0]
  return {
    area: base.area,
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

    // The fixture's own sectionRequired rule, checked before its reason (spec 0018, AC-11).
    const noPlan = { ...state, sections: [] }
    const reviewing = {
      ...noPlan,
      case: {
        ...noPlan.case,
        step: 'reviewing',
        stage: 'in_progress' as const,
      },
    }
    expect(
      changeStep(reviewing, { to: 'done', expectedVersion: 4 }, ctx),
    ).toEqual({ ok: false, error: 'section_required' })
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
    expect(
      validateCaseType(deviation, [deviation, followUp, meeting]),
    ).toMatchObject({
      ok: true,
    })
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

  it('refuses a sectionRequired rule on a move that does not exist or a section that is not a document (spec 0018, AC-11)', () => {
    expect(
      problems({
        sectionRequired: [{ from: 'planned', to: 'done', section: 'plan' }],
      }),
    ).toEqual(['sectionRequired names planned to done, which is not a move'])
    expect(
      problems({
        sectionRequired: [{ from: 'ghost', to: 'done', section: 'plan' }],
      }),
    ).toEqual(['sectionRequired names ghost to done, which is not a move'])
    expect(
      problems({
        sectionRequired: [
          { from: 'reviewing', to: 'done', section: 'findings' },
        ],
      }),
    ).toEqual([
      'sectionRequired names findings, which is not a document section',
    ])
    expect(
      problems({
        sectionRequired: [
          { from: 'reviewing', to: 'done', section: 'summary' },
        ],
      }),
    ).toEqual([
      'sectionRequired names summary, which is not a document section',
    ])
    expect(problems({ sectionRequired: [] })).toEqual([])
  })

  it('refuses keys that are not snake_case, since they end up in SQL and message keys', () => {
    const steps = inspection.steps as CaseTypeDefinition['steps']
    const sections = inspection.sections as CaseTypeDefinition['sections']
    expect(problems({ key: 'Inspection' })).toEqual([
      'key Inspection is not snake_case',
    ])
    expect(
      problems({
        steps: { ...steps, 'in-review': { stage: 'in_progress', next: [] } },
      }),
    ).toEqual(['step in-review is not snake_case'])
    expect(
      problems({
        sections: { ...sections, "x'); drop": inspection.sections.plan },
      }),
    ).toEqual(["section x'); drop is not snake_case"])
  })

  it('refuses a broken permission declaration (spec 0004, AC-10)', () => {
    const sections = inspection.sections as CaseTypeDefinition['sections']
    expect(
      problems({
        defaultAudience: 'public' as CaseTypeDefinition['defaultAudience'],
      }),
    ).toEqual(['default audience public is unknown'])
    expect(problems({ creators: [] })).toEqual(['no role may create it'])
    expect(
      problems({
        sections: {
          ...sections,
          findings: { ...inspection.sections.findings, readers: ['leader'] },
        },
      }),
    ).toEqual([
      'section findings has writer owner outside its readers',
      'section findings has writer observer outside its readers',
    ])
    expect(
      problems({
        sections: {
          ...sections,
          plan: { ...inspection.sections.plan, shareTo: 'affected' },
        },
      }),
    ).toEqual([
      'section plan shares, but only entries sections can',
      'section plan shares to affected, not a person role',
    ])
  })

  it('stops the process when a registered type is broken', () => {
    expect(() =>
      registerCaseTypes([deviation, { ...deviation, key: 'copy' }]),
    ).toThrow('copy: prefix AVV is used by another type')
  })
})

describe('the registered types (AC-1, AC-15)', () => {
  it('references a deviation as AVV and its number', () => {
    expect(caseReference('deviation', 1)).toBe('AVV-1')
    expect(caseReference('deviation', 42)).toBe('AVV-42')
  })

  it('lists every step with its stage for the generated CHECK', () => {
    expect(caseTypeKeys).toEqual([
      'deviation',
      'follow_up',
      'meeting',
      'tea_deviation',
      'hospitering',
    ])
    expect(caseTypeSteps).toEqual([
      ['deviation', 'reported', 'new'],
      ['deviation', 'handling', 'in_progress'],
      ['deviation', 'closed', 'closed'],
      ['deviation', 'cancelled', 'cancelled'],
      ['follow_up', 'open', 'new'],
      ['follow_up', 'in_progress', 'in_progress'],
      ['follow_up', 'for_control', 'in_progress'],
      ['follow_up', 'closed', 'closed'],
      ['follow_up', 'cancelled', 'cancelled'],
      ['meeting', 'planned', 'new'],
      ['meeting', 'held', 'in_progress'],
      ['meeting', 'closed', 'closed'],
      ['meeting', 'cancelled', 'cancelled'],
      ['tea_deviation', 'reported', 'new'],
      ['tea_deviation', 'investigating', 'in_progress'],
      ['tea_deviation', 'correcting', 'in_progress'],
      ['tea_deviation', 'notifying', 'in_progress'],
      ['tea_deviation', 'verifying', 'in_progress'],
      ['tea_deviation', 'closed', 'closed'],
      ['tea_deviation', 'cancelled', 'cancelled'],
      ['hospitering', 'planned', 'new'],
      ['hospitering', 'observed', 'in_progress'],
      ['hospitering', 'closed', 'closed'],
      ['hospitering', 'cancelled', 'cancelled'],
    ])
  })

  it('treats an unknown type as a bug and throws', () => {
    expect(() => caseTypeOf('inspection')).toThrow(
      'Unknown case type inspection',
    )
    expect(() => caseReference('inspection', 1)).toThrow()
  })
})

describe('categories (spec 0018, AC-1, AC-2)', () => {
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      [deviation],
    )
    return check.ok ? [] : check.error
  }
  const rules = inspection.fields

  it('refuses categories on a type without the field, and the field without categories', () => {
    expect(problems({ categories: ['planned_visit'] })).toEqual([
      'category is absent, but categories are listed',
    ])
    expect(problems({ fields: { ...rules, category: 'required' } })).toEqual([
      'category is required, but no categories are listed',
    ])
    expect(problems({ fields: { ...rules, category: 'optional' } })).toEqual([
      'category is optional, but no categories are listed',
    ])
    expect(
      problems({
        categories: ['planned_visit'],
        fields: { ...rules, category: 'optional' },
      }),
    ).toEqual([])
  })

  it('refuses a category key that is not snake_case, or listed twice', () => {
    const fields = { ...rules, category: 'optional' } as const
    expect(problems({ categories: ['Planned'], fields })).toEqual([
      'category Planned is not snake_case',
    ])
    expect(problems({ categories: ['a', 'a'], fields })).toEqual([
      'a category is listed twice',
    ])
  })

  it('declares the six deviation categories, required, for the generated CHECK', () => {
    expect(deviation.fields.category).toBe('required')
    expect(caseTypeCategories).toEqual([
      ['deviation', 'vehicle_incident'],
      ['deviation', 'equipment'],
      ['deviation', 'student_incident'],
      ['deviation', 'broken_routine'],
      ['deviation', 'near_miss'],
      ['deviation', 'other'],
      ['follow_up', 'training_guidance'],
      ['follow_up', 'process_change'],
      ['follow_up', 'documentation'],
      ['follow_up', 'equipment'],
      ['follow_up', 'other'],
      ['meeting', 'guidance'],
      ['meeting', 'follow_up'],
      ['meeting', 'debrief'],
      ['meeting', 'clarification'],
      ['meeting', 'escalated_deviation'],
      ['meeting', 'all_staff'],
      ['meeting', 'other'],
      ['tea_deviation', 'not_registered'],
      ['tea_deviation', 'wrong_date'],
      ['tea_deviation', 'wrong_course'],
      ['tea_deviation', 'wrong_student'],
      ['tea_deviation', 'wrong_teacher'],
      ['tea_deviation', 'wrong_class'],
      ['tea_deviation', 'duplicate'],
      ['tea_deviation', 'other'],
      ['hospitering', 'leader'],
      ['hospitering', 'collegial'],
    ])
  })

  it('refuses a category on a type with none, and one the type does not list', () => {
    const base = {
      id: caseId,
      type: 'inspection',
      title: 'Kontroll',
      classCode: 'B',
      activeLeaderId: leader,
    }
    expect(createCase({ ...base, category: 'near_miss' }, ctx)).toEqual({
      ok: false,
      error: 'field_not_allowed',
    })
    const deviationBase = {
      id: caseId,
      type: 'deviation',
      title: 'Avvik',
      activeLeaderId: leader,
    }
    expect(createCase(deviationBase, ctx)).toEqual({
      ok: false,
      error: 'field_required',
    })
    expect(createCase({ ...deviationBase, category: 'speeding' }, ctx)).toEqual(
      { ok: false, error: 'invalid_category' },
    )
  })
})

describe('a fixture type’s field rules on change (AC-1)', () => {
  const inspectionCase: CaseState = {
    case: {
      id: caseId,
      type: 'inspection',
      number: 1,
      title: 'Kontroll',
      stage: 'new',
      step: 'planned',
      severity: undefined,
      ownerMemberId: leader,
      classCode: 'B',
      dueOn: undefined,
      category: undefined,
      closedAt: undefined,
      audience: 'restricted',
      version: 1,
    },
    area: undefined,
    sections: [],
    people: [],
  }

  it('refuses a severity the type leaves out and clearing a class it requires', () => {
    expect(
      changeFields(
        inspectionCase,
        { expectedVersion: 1, severity: 'low' },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'field_not_allowed' })
    expect(
      changeFields(
        inspectionCase,
        { expectedVersion: 1, classCode: null },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      changeFields(
        inspectionCase,
        { expectedVersion: 1, classCode: 'BE' },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      value: { events: [{ kind: 'class_changed' }] },
    })
  })
})

describe('parseReference (spec 0007, AC-9)', () => {
  it('reads a reference in any letter case', () => {
    expect(parseReference('AVV-17')).toEqual({ type: 'deviation', number: 17 })
    expect(parseReference('avv-17')).toEqual({ type: 'deviation', number: 17 })
    // The kind badge's form, from a link typed by hand (spec 0032, AC-12).
    expect(parseReference('TEA 3')).toEqual({
      type: 'tea_deviation',
      number: 3,
    })
    expect(parseReference('AVV-999999999')).toEqual({
      type: 'deviation',
      number: 999999999,
    })
  })

  it('gives nothing for a leading zero, non digits, too many digits or an unknown prefix', () => {
    for (const text of [
      'AVV-017',
      'AVV-0',
      'AVV-1e3',
      'AVV-99999999999',
      'AVV-1000000000',
      'XYZ-1',
      'AVV  17',
      'AVV_17',
      'AVV-',
      '-17',
      ' AVV-17',
      'AVV-17 ',
      'AVV--17',
      'AVV-١٧',
      '',
    ]) {
      expect(parseReference(text), text).toBeUndefined()
    }
  })
})

describe('stepMovers (spec 0019, AC-6)', () => {
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      [deviation],
    )
    return check.ok ? [] : check.error
  }

  it('takes known steps and audiences, a person role of the type included', () => {
    expect(
      problems({ stepMovers: { reviewing: ['leader', 'observer'] } }),
    ).toEqual([])
  })

  it('refuses an unknown step, an unknown audience, a role the type lacks, and an empty list', () => {
    expect(problems({ stepMovers: { judging: ['leader'] } })).toEqual([
      'stepMovers names unknown step judging',
    ])
    expect(
      problems({ stepMovers: { reviewing: ['boss' as 'leader'] } }),
    ).toEqual(['stepMovers for reviewing names unknown audience boss'])
    expect(problems({ stepMovers: { reviewing: ['controller'] } })).toEqual([
      'stepMovers for reviewing names unknown audience controller',
    ])
    expect(problems({ stepMovers: { reviewing: [] } })).toEqual([
      'stepMovers for reviewing lets nobody move',
    ])
  })
})

describe('spawns (spec 0019, AC-10)', () => {
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      [deviation, followUp],
    )
    return check.ok ? [] : check.error
  }

  it('takes the types it may make, or none', () => {
    expect(problems({ spawns: ['follow_up', 'deviation'] })).toEqual([])
    expect(problems({ spawns: [] })).toEqual([])
    expect(problems({})).toEqual([])
  })

  it('refuses an unknown type and the type itself', () => {
    expect(problems({ spawns: ['meeting'] })).toEqual([
      'spawns names unknown type meeting',
    ])
    expect(problems({ spawns: ['inspection'] })).toEqual([
      'spawns names the type itself',
    ])
  })

  it('lets a deviation spawn follow ups and meetings (spec 0020, AC-13), and a follow up nothing', () => {
    expect(deviation.spawns).toEqual(['follow_up', 'meeting'])
    expect(followUp.spawns).toEqual([])
    expect(validateCaseType(deviation, [deviation])).toMatchObject({
      ok: false,
      error: [
        'spawns names unknown type follow_up',
        'spawns names unknown type meeting',
      ],
    })
  })
})

describe('creatorCategories and refusePastDue (spec 0020, AC-1, AC-3)', () => {
  const withCategories = {
    categories: ['planned_visit', 'spot_check'],
    fields: { ...inspection.fields, category: 'required' },
  } as const
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...withCategories, ...patch },
      [deviation],
    )
    return check.ok ? [] : check.error
  }

  it('takes a creator narrowed to categories the type lists', () => {
    expect(
      problems({ creatorCategories: { deputy_lead: ['spot_check'] } }),
    ).toEqual([])
  })

  it('refuses a role that does not create, an unknown category, and an empty list', () => {
    expect(problems({ creatorCategories: { office: ['spot_check'] } })).toEqual(
      ['creatorCategories names office, which is not a creator'],
    )
    expect(
      problems({ creatorCategories: { deputy_lead: ['coffee'] } }),
    ).toEqual([
      'creatorCategories for deputy_lead names unknown category coffee',
    ])
    expect(problems({ creatorCategories: { deputy_lead: [] } })).toEqual([
      'creatorCategories for deputy_lead lets it create nothing',
    ])
  })

  it('refuses creatorCategories on a type whose category is not required (issue 161)', () => {
    expect(
      problems({
        creatorCategories: { deputy_lead: ['spot_check'] },
        fields: { ...withCategories.fields, category: 'optional' },
      }),
    ).toEqual(['creatorCategories is set, but category is optional'])
  })

  it('refuses refusePastDue on a type without a due date', () => {
    expect(problems({ refusePastDue: true })).toEqual([])
    expect(
      problems({
        refusePastDue: true,
        fields: { ...withCategories.fields, due: 'absent' },
      }),
    ).toEqual(['refusePastDue is set, but due is absent'])
  })

  it('refuses a past due date only on a type that asks for it', () => {
    const base = {
      id: caseId,
      type: 'inspection',
      title: 'Kontroll',
      classCode: 'B',
      activeLeaderId: leader,
      dueOn: '2026-09-29',
    }
    const strict = registerCaseTypes([
      followUp,
      deviation,
      meeting,
      { ...(inspection as CaseTypeDefinition), refusePastDue: true },
    ])
    expect(createCase(base, { ...ctx, types: strict })).toEqual({
      ok: false,
      error: 'due_in_past',
    })
    expect(
      createCase({ ...base, dueOn: '2026-09-30' }, { ...ctx, types: strict })
        .ok,
    ).toBe(true)
    expect(createCase(base, ctx).ok).toBe(true)
  })
})

describe('derived fields, sectionSteps and the faglig leder audience (spec 0021, AC-4, AC-5, AC-8)', () => {
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      [deviation],
    )
    return check.ok ? [] : check.error
  }
  const fields = inspection.fields as CaseTypeDefinition['fields']
  const derivedDue = () => '2026-10-05'

  it('accepts a derived title and a derived due date with its derivedDue', () => {
    expect(
      problems({
        fields: { ...fields, title: 'derived', due: 'derived' },
        derivedDue,
      }),
    ).toEqual([])
  })

  it('refuses a derived field it cannot compute, and a derivedDue without one', () => {
    expect(problems({ fields: { ...fields, due: 'derived' } })).toEqual([
      'due is derived, but there is no derivedDue',
    ])
    expect(problems({ derivedDue })).toEqual([
      'derivedDue is set, but due is optional',
    ])
    expect(problems({ fields: { ...fields, class: 'derived' } })).toEqual([
      'class is derived, but only title and due can be',
    ])
    expect(problems({ fields: { ...fields, title: 'optional' } })).toEqual([
      'title is optional, but a case always has one',
    ])
    expect(
      problems({
        fields: { ...fields, due: 'derived' },
        derivedDue,
        refusePastDue: true,
      }),
    ).toEqual(['refusePastDue is set, but due is derived'])
  })

  it('refuses sectionSteps naming an unknown section or step, or no step', () => {
    expect(
      problems({ sectionSteps: { plan: ['planned', 'running'] } }),
    ).toEqual([])
    expect(problems({ sectionSteps: { notes: ['planned'] } })).toEqual([
      'sectionSteps names unknown section notes',
    ])
    expect(problems({ sectionSteps: { plan: ['waiting'] } })).toEqual([
      'sectionSteps for plan names unknown step waiting',
    ])
    expect(problems({ sectionSteps: { plan: [] } })).toEqual([
      'sectionSteps for plan names no step',
    ])
  })

  it('accepts faglig_leder as a section reader and writer and as a step mover', () => {
    const sections = inspection.sections as CaseTypeDefinition['sections']
    expect(
      problems({
        sections: {
          ...sections,
          plan: {
            ...(sections.plan as CaseTypeDefinition['sections'][string]),
            readers: ['leader', 'faglig_leder'],
            writers: ['faglig_leder'],
          },
        },
        stepMovers: { reviewing: ['faglig_leder'] },
      }),
    ).toEqual([])
  })

  it('writes at a closed step only a section marked writableWhenFrozen, which must name one (spec 0021, AC-9)', () => {
    const sections = inspection.sections as CaseTypeDefinition['sections']
    const plan = sections.plan as CaseTypeDefinition['sections'][string]
    expect(problems({ sectionSteps: { plan: ['reviewing', 'done'] } })).toEqual(
      ['sectionSteps for plan names done, but it is not writableWhenFrozen'],
    )
    const frozenPlan = {
      ...sections,
      plan: { ...plan, writableWhenFrozen: true },
    }
    expect(
      problems({
        sections: frozenPlan,
        sectionSteps: { plan: ['reviewing', 'done'] },
      }),
    ).toEqual([])
    expect(
      problems({ sections: frozenPlan, sectionSteps: { plan: ['reviewing'] } }),
    ).toEqual([
      'section plan is writableWhenFrozen, but its sectionSteps name no closed or cancelled step',
    ])
  })

  it('refuses sectionRequiredSinceEntry with no section rule, and categoryCheck with no categories (spec 0021, AC-6, AC-7)', () => {
    expect(problems({ sectionRequiredSinceEntry: true })).toEqual([])
    expect(
      problems({ sectionRequiredSinceEntry: true, sectionRequired: [] }),
    ).toEqual(['sectionRequiredSinceEntry is set, but no move needs a section'])
    expect(problems({ categoryCheck: () => undefined })).toEqual([
      'categoryCheck is set, but there are no categories',
    ])
  })
})

describe('allowedAudiences, flowRoles, orReason and observedNotLeader (spec 0026, AC-12)', () => {
  const problems = (patch: Partial<CaseTypeDefinition>) => {
    const check = validateCaseType(
      { ...(inspection as CaseTypeDefinition), ...patch },
      [deviation],
    )
    return check.ok ? [] : check.error
  }

  it('takes a list holding the default audience, known flow roles and a role that never leads', () => {
    expect(
      problems({
        allowedAudiences: ['restricted', 'standard'],
        flowRoles: ['observer', 'observed'],
        observedNotLeader: 'observed',
        sectionRequired: [
          { from: 'reviewing', to: 'done', section: 'plan', orReason: true },
        ],
      }),
    ).toEqual([])
  })

  it('refuses a default audience outside the list, an unknown audience and an empty list', () => {
    expect(problems({ allowedAudiences: ['standard'] })).toEqual([
      'default audience restricted is not in allowedAudiences',
    ])
    expect(
      problems({
        allowedAudiences: ['restricted', 'everyone' as never],
      }),
    ).toEqual(['allowedAudiences names unknown audience everyone'])
    expect(problems({ allowedAudiences: [] })).toEqual([
      'allowedAudiences allows no audience',
      'default audience restricted is not in allowedAudiences',
    ])
  })

  it('refuses a flow role the type lacks, the reporter and a step role', () => {
    expect(problems({ flowRoles: ['controller'] })).toEqual([
      'flowRoles names controller, which is not a person role',
    ])
    expect(problems({ flowRoles: ['reporter'] })).toEqual([
      'flowRoles names reporter',
    ])
    expect(
      problems({
        flowRoles: ['observer'],
        stepMovers: { reviewing: ['observer'] },
      }),
    ).toEqual(['flowRoles names observer, which is a step role'])
  })

  it('refuses observedNotLeader naming a role the type lacks', () => {
    expect(problems({ observedNotLeader: 'affected' })).toEqual([
      'observedNotLeader names affected, which is not a person role',
    ])
  })

  it('accepts the hospitering declaration', () => {
    expect(validateCaseType(hospitering)).toMatchObject({ ok: true })
  })
})
