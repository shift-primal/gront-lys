import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { AccessActor, MemberActor } from '../../src/access/actor.ts'
import { type CaseAction, can, canSpawn } from '../../src/access/can.ts'
import type { CaseTarget } from '../../src/access/case.ts'
import { caseView } from '../../src/access/view.ts'
import type { CasePerson, CaseState } from '../../src/cases/case.ts'
import {
  type CaseAudience,
  type CaseTypeDefinition,
  defineCaseType,
} from '../../src/cases/define.ts'
import { registerCaseTypes } from '../../src/cases/registry.ts'
import { deviation } from '../../src/cases/types/deviation.ts'
import { followUp } from '../../src/cases/types/follow-up.ts'
import { hospitering } from '../../src/cases/types/hospitering.ts'
import { meeting as realMeeting } from '../../src/cases/types/meeting.ts'
import { teaDeviation } from '../../src/cases/types/tea-deviation.ts'
import { caseText } from '../../src/cases/values.ts'
import type { DeputyArea, MemberRole } from '../../src/tenancy/values.ts'

// Spec 0004, AC-17: every row of the role table
// (docs/domain-research/roles-and-data.md), expressed with fixture types and the school
// action keys. Rows the table leaves open follow this spec's defaults, named below.

const text = z.object({ text: caseText(2000) })
const section = (
  kind: 'document' | 'entries',
  readers: readonly CaseAudience[],
  writers: readonly CaseAudience[],
) => ({ kind, schema: text, readers, writers })

const baseSteps = {
  planned: { stage: 'new', next: ['running'] },
  running: { stage: 'in_progress', next: ['done'] },
  done: { stage: 'closed', next: [] },
  cancelled: { stage: 'cancelled', next: [] },
} as const

function fixture(
  def: Pick<
    CaseTypeDefinition,
    | 'key'
    | 'prefix'
    | 'personRoles'
    | 'creators'
    | 'defaultAudience'
    | 'notesReaders'
    | 'peopleReaders'
    | 'sections'
  >,
): CaseTypeDefinition {
  return defineCaseType({
    ...def,
    steps: baseSteps,
    initialStep: 'planned',
    reopenStep: 'running',
    reasonRequired: [],
    sectionRequired: [],
    categories: [],
    fields: {
      title: 'required',
      severity: 'optional',
      class: 'optional',
      due: 'optional',
      category: 'absent',
    },
    defaultOwner: 'faglig_leder',
  })
}

const meeting = fixture({
  key: 'meeting',
  prefix: 'MØT',
  personRoles: ['reporter', 'participant'],
  creators: ['faglig_leder', 'deputy_lead'],
  defaultAudience: 'standard',
  notesReaders: ['leader', 'owner'],
  peopleReaders: ['everyone'],
  sections: {
    minutes: section('document', ['everyone'], ['leader', 'owner']),
    administrative: section('document', ['everyone'], ['leader', 'owner']),
    leader_note: section('document', ['leader', 'owner'], ['leader', 'owner']),
  },
})

const officeMeeting = fixture({
  key: 'office_meeting',
  prefix: 'KMØ',
  personRoles: ['reporter', 'participant'],
  creators: ['faglig_leder', 'deputy_lead', 'office'],
  defaultAudience: 'standard',
  notesReaders: ['leader', 'owner'],
  peopleReaders: ['everyone'],
  sections: {
    minutes: section('document', ['everyone'], ['leader', 'owner']),
  },
})

const tea = fixture({
  key: 'tea_deviation',
  prefix: 'TEA',
  personRoles: ['reporter', 'affected'],
  creators: ['faglig_leder', 'deputy_lead', 'teacher'],
  defaultAudience: 'standard',
  notesReaders: ['leader'],
  peopleReaders: ['leader'],
  sections: {
    report: section('document', ['leader', 'reporter'], ['leader', 'reporter']),
    handling: section('document', ['leader'], ['leader']),
  },
})

const officeReport = fixture({
  key: 'office_report',
  prefix: 'KON',
  personRoles: ['reporter', 'affected'],
  creators: ['office'],
  defaultAudience: 'standard',
  notesReaders: ['leader'],
  peopleReaders: ['leader'],
  sections: {
    description: section('document', ['leader', 'reporter'], ['reporter']),
  },
})

const types = registerCaseTypes([
  deviation,
  followUp,
  meeting,
  officeMeeting,
  hospitering,
  tea,
  officeReport,
])

const ids = {
  faglig_leder: '0199a1b2-0000-7000-8000-00000000000a',
  deputy_lead: '0199a1b2-0000-7000-8000-00000000000d',
  teacher: '0199a1b2-0000-7000-8000-00000000000b',
  office: '0199a1b2-0000-7000-8000-00000000000c',
} as const

function actor(
  role: MemberRole,
  areas: readonly DeputyArea[] = [],
): MemberActor {
  return {
    kind: 'member',
    memberId: ids[role],
    role,
    access: 'full',
    deputyAreas: role === 'deputy_lead' ? (areas.length ? areas : ['mc']) : [],
  }
}

const fl = actor('faglig_leder')
const deputy = actor('deputy_lead')
const teacher = actor('teacher')
const office = actor('office')

function target(type: string, extra: Partial<CaseTarget> = {}): CaseTarget {
  return {
    type,
    step: type === 'deviation' ? 'handling' : 'running',
    ownerMemberId: ids.faglig_leder,
    audience: 'standard',
    area: 'mc',
    people: [],
    ...extra,
  }
}

function allowed(a: AccessActor, action: CaseAction, t: CaseTarget): boolean {
  return can(a, { kind: 'case', target: t, ...action } as never, types).ok
}

function creates(a: AccessActor, type: string, area?: DeputyArea): boolean {
  return can(
    a,
    { kind: 'create', type, audience: 'standard', area, ownerIsDefault: true },
    types,
  ).ok
}

function school(
  a: AccessActor,
  key: Parameters<typeof can>[1] & { kind: 'school' },
): boolean {
  return can(a, key, types).ok
}

function reads(a: AccessActor, t: CaseTarget, key: string): boolean {
  const state: CaseState = {
    case: {
      id: '0199a1b2-0000-7000-8000-000000000100',
      type: t.type,
      number: 1,
      title: 'x',
      stage: 'in_progress',
      step: 'running',
      severity: undefined,
      ownerMemberId: t.ownerMemberId,
      classCode: undefined,
      dueOn: undefined,
      category: undefined,
      closedAt: undefined,
      audience: t.audience,
      version: 1,
    },
    area: t.area,
    sections: [{ key, content: { text: 'x' }, version: 1 }],
    people: t.people,
  }
  const v = caseView(
    a,
    { state, events: [], shareEvents: [], everPersonIds: [] },
    types,
  )
  return v.sections.some((s) => s.key === key)
}

function person(role: MemberRole, as: CasePerson['role']): CasePerson {
  return { memberId: ids[role], role: as }
}

describe('the role table (AC-17)', () => {
  it('accepts every fixture declaration', () => {
    expect(Object.keys(types)).toHaveLength(7)
  })

  it('Open the school: every role (spec 0006, AC-13)', () => {
    for (const a of [fl, deputy, teacher, office]) {
      expect(school(a, { kind: 'school', key: 'school.open' })).toBe(true)
    }
  })

  it('See the dashboard: everyone, the rows filtered by what they may see', () => {
    for (const a of [fl, deputy, teacher, office]) {
      expect(school(a, { kind: 'school', key: 'case.list' })).toBe(true)
    }
    // Own card only for a teacher, full access for the faglig leder.
    expect(
      school(teacher, {
        kind: 'school',
        key: 'teacher.viewCard',
        targetMemberId: ids.teacher,
      }),
    ).toBe(true)
    expect(
      school(teacher, {
        kind: 'school',
        key: 'teacher.viewCard',
        targetMemberId: ids.office,
      }),
    ).toBe(false)
    expect(
      school(fl, {
        kind: 'school',
        key: 'teacher.viewCard',
        targetMemberId: ids.teacher,
      }),
    ).toBe(true)
  })

  it('Change a deviation’s category: leader and deputy in own area only (spec 0018, AC-1)', () => {
    const category = { key: 'changeCategory' } as const
    const reported = target('deviation', {
      ownerMemberId: ids.teacher,
      people: [person('teacher', 'reporter'), person('office', 'affected')],
    })
    expect(allowed(fl, category, reported)).toBe(true)
    expect(allowed(deputy, category, reported)).toBe(true)
    expect(
      allowed(deputy, category, target('deviation', { area: 'tractor' })),
    ).toBe(false)
    // Owning or reporting the case is not enough.
    expect(allowed(teacher, category, reported)).toBe(false)
    expect(allowed(office, category, reported)).toBe(false)
  })

  it('Write and read a deviation’s statements, parties, assessment and conclusion: leader, deputy in own area, owner; never the reporter or the affected teacher (spec 0018, AC-15)', () => {
    const onCase = target('deviation', {
      people: [person('office', 'reporter'), person('teacher', 'affected')],
    })
    const ownedByTeacher = target('deviation', {
      ownerMemberId: ids.teacher,
      area: 'tractor',
    })
    for (const section of ['parties', 'assessment', 'conclusion'] as const) {
      const save = { key: 'saveSection', section } as const
      expect(allowed(fl, save, onCase), section).toBe(true)
      expect(allowed(deputy, save, onCase), section).toBe(true)
      expect(allowed(teacher, save, ownedByTeacher), section).toBe(true)
      expect(
        allowed(deputy, save, target('deviation', { area: 'tractor' })),
        section,
      ).toBe(false)
      expect(allowed(teacher, save, onCase), section).toBe(false)
      expect(allowed(office, save, onCase), section).toBe(false)
      expect(reads(fl, onCase, section), section).toBe(true)
      expect(reads(teacher, ownedByTeacher, section), section).toBe(true)
      expect(reads(teacher, onCase, section), section).toBe(false)
      expect(reads(office, onCase, section), section).toBe(false)
    }
    const add = { key: 'addEntry', section: 'statements' } as const
    expect(allowed(fl, add, onCase)).toBe(true)
    expect(allowed(teacher, add, ownedByTeacher)).toBe(true)
    expect(allowed(teacher, add, onCase)).toBe(false)
    expect(allowed(office, add, onCase)).toBe(false)
    // The affected teacher reads only what is shared with them, never the whole section.
    expect(reads(teacher, onCase, 'statements')).toBe(false)
    expect(reads(teacher, onCase, 'description')).toBe(false)
    expect(reads(office, onCase, 'description')).toBe(true)
  })

  it('Share a deviation’s facts and statements: leaders only, not the owner (spec 0018, AC-7)', () => {
    const ownedByTeacher = target('deviation', { ownerMemberId: ids.teacher })
    for (const section of ['facts', 'statements'] as const) {
      const share = { key: 'shareEntry', section } as const
      expect(allowed(fl, share, ownedByTeacher), section).toBe(true)
      expect(allowed(deputy, share, ownedByTeacher), section).toBe(true)
      expect(allowed(teacher, share, ownedByTeacher), section).toBe(false)
      expect(allowed(office, share, ownedByTeacher), section).toBe(false)
    }
  })

  it('Add or remove the affected teacher: leaders and the owner (spec 0018, AC-5)', () => {
    const onCase = target('deviation', {
      people: [person('teacher', 'reporter'), person('office', 'affected')],
    })
    const ownedByTeacher = target('deviation', {
      ownerMemberId: ids.teacher,
      area: 'tractor',
    })
    for (const key of ['addPerson', 'removePerson'] as const) {
      expect(allowed(fl, { key }, onCase), key).toBe(true)
      expect(allowed(deputy, { key }, onCase), key).toBe(true)
      expect(allowed(teacher, { key }, ownedByTeacher), key).toBe(true)
      // Reporting or being affected is not enough.
      expect(allowed(teacher, { key }, onCase), key).toBe(false)
      expect(allowed(office, { key }, onCase), key).toBe(false)
      expect(
        allowed(deputy, { key }, target('deviation', { area: 'tractor' })),
        key,
      ).toBe(false)
    }
  })

  it('Create a follow up: leader and deputy; a deputy owns one with no class, names another owner only in their area (spec 0019, AC-2)', () => {
    const create = (
      a: AccessActor,
      ownerIsDefault: boolean,
      area?: DeputyArea,
    ) =>
      can(
        a,
        {
          kind: 'create',
          type: 'follow_up',
          audience: 'standard',
          area,
          ownerIsDefault,
        },
        types,
      ).ok
    expect(create(fl, true)).toBe(true)
    expect(create(fl, false)).toBe(true)
    expect(create(deputy, true)).toBe(true)
    expect(create(deputy, false, 'mc')).toBe(true)
    expect(create(deputy, false)).toBe(false)
    expect(create(deputy, false, 'tractor')).toBe(false)
    expect(create(teacher, true)).toBe(false)
    expect(create(office, true)).toBe(false)
  })

  it('Move a follow up: owner and leader, but out of control only the controller and a leader (spec 0019, AC-6, AC-13)', () => {
    const step = { key: 'changeStep' } as const
    const people = [
      person('faglig_leder', 'reporter'),
      person('office', 'affected'),
      person('deputy_lead', 'controller'),
    ]
    const working = target('follow_up', {
      step: 'in_progress',
      ownerMemberId: ids.teacher,
      area: undefined,
      people,
    })
    const inControl = { ...working, step: 'for_control' }
    expect(allowed(teacher, step, working)).toBe(true)
    expect(allowed(fl, step, working)).toBe(true)
    // The controller has no move before control, and the deputy leads no case without a class.
    expect(allowed(deputy, step, working)).toBe(false)
    expect(allowed(office, step, working)).toBe(false)
    expect(allowed(teacher, step, inControl)).toBe(false)
    expect(allowed(deputy, step, inControl)).toBe(true)
    expect(allowed(fl, step, inControl)).toBe(true)
    expect(allowed(office, step, inControl)).toBe(false)
    // Cancel and reopen stay the leader's, whoever controls.
    for (const key of ['cancel', 'reopen'] as const) {
      expect(allowed(fl, { key }, inControl), key).toBe(true)
      expect(allowed(deputy, { key }, inControl), key).toBe(false)
      expect(allowed(teacher, { key }, inControl), key).toBe(false)
    }
    // Reopen reads the step a closed case left (spec 0021, AC-7). A leader is among the movers
    // of `for_control`, so a follow up closed from control still reopens for a leader only.
    const closedFromControl = {
      ...working,
      step: 'closed',
      leftStep: 'for_control',
    }
    expect(allowed(fl, { key: 'reopen' }, closedFromControl)).toBe(true)
    expect(allowed(deputy, { key: 'reopen' }, closedFromControl)).toBe(false)
    expect(allowed(teacher, { key: 'reopen' }, closedFromControl)).toBe(false)
  })

  it('The controller comes and goes only with the step move: no role adds or removes it by hand (spec 0019, AC-6)', () => {
    const people = [
      person('faglig_leder', 'reporter'),
      person('office', 'affected'),
      person('deputy_lead', 'controller'),
    ]
    for (const step of ['in_progress', 'for_control']) {
      const t = target('follow_up', {
        step,
        ownerMemberId: ids.teacher,
        area: undefined,
        people,
      })
      for (const key of ['addPerson', 'removePerson'] as const) {
        for (const a of [fl, deputy, teacher, office]) {
          expect(allowed(a, { key, role: 'controller' }, t), key).toBe(false)
        }
        // The affected teacher is still the owner's and the leader's to change.
        expect(allowed(fl, { key, role: 'affected' }, t), key).toBe(true)
        expect(allowed(teacher, { key, role: 'affected' }, t), key).toBe(true)
        expect(allowed(office, { key, role: 'affected' }, t), key).toBe(false)
        expect(allowed(deputy, { key, role: 'affected' }, t), key).toBe(false)
      }
    }
    // A type with no step roles keeps every role it declares open to leader or owner.
    const d = target('deviation', { ownerMemberId: ids.faglig_leder })
    expect(allowed(fl, { key: 'addPerson', role: 'affected' }, d)).toBe(true)
  })

  it('Change a follow up: title and deadline for the owner; priority, category, owner and class for leaders; nothing for the affected teacher or the controller (spec 0019, AC-13)', () => {
    const t = target('follow_up', {
      step: 'in_progress',
      ownerMemberId: ids.teacher,
      people: [
        person('faglig_leder', 'reporter'),
        person('office', 'affected'),
      ],
    })
    for (const key of ['changeTitle', 'changeDue'] as const) {
      expect(allowed(teacher, { key }, t), key).toBe(true)
      expect(allowed(office, { key }, t), key).toBe(false)
    }
    for (const key of [
      'changeSeverity',
      'changeCategory',
      'changeOwner',
    ] as const) {
      expect(allowed(fl, { key }, t), key).toBe(true)
      expect(allowed(deputy, { key }, t), key).toBe(true)
      expect(allowed(teacher, { key }, t), key).toBe(false)
      expect(allowed(office, { key }, t), key).toBe(false)
    }
    expect(allowed(teacher, { key: 'changeClass', toArea: 'mc' }, t)).toBe(
      false,
    )
    expect(allowed(office, { key: 'addNote' }, t)).toBe(false)
    expect(allowed(teacher, { key: 'addNote' }, t)).toBe(true)
    // Office can own a follow up (F-028): a follow up for office staff needs no class.
    const officeOwns = target('follow_up', {
      step: 'open',
      ownerMemberId: ids.office,
      area: undefined,
    })
    expect(allowed(office, { key: 'changeStep' }, officeOwns)).toBe(true)
  })

  it('Link a case: leaders and the owner, also on a closed case; nobody merely on it (spec 0019, AC-9)', () => {
    const link = { key: 'link' } as const
    const ownedByTeacher = target('deviation', {
      ownerMemberId: ids.teacher,
      area: 'tractor',
      people: [person('office', 'reporter')],
    })
    const closed = { ...ownedByTeacher, step: 'closed' }
    for (const t of [ownedByTeacher, closed]) {
      expect(allowed(fl, link, t)).toBe(true)
      expect(allowed(teacher, link, t)).toBe(true)
      expect(allowed(office, link, t)).toBe(false)
      expect(allowed(deputy, link, t)).toBe(false)
    }
    expect(allowed(deputy, link, target('deviation'))).toBe(true)
  })

  it('Create a follow up from a deviation: only a leader of it who creates follow ups (spec 0019, AC-10)', () => {
    const spawn = (a: AccessActor, t: CaseTarget, type = 'follow_up') =>
      canSpawn(a, t, type, types)
    const inArea = target('deviation', { ownerMemberId: ids.teacher })
    expect(spawn(fl, inArea)).toEqual({ ok: true, value: undefined })
    expect(spawn(deputy, inArea).ok).toBe(true)
    // The owner who leads nothing, a deputy outside the area, and a restricted case.
    expect(spawn(teacher, inArea)).toEqual({ ok: false, error: 'forbidden' })
    expect(spawn(office, inArea)).toEqual({ ok: false, error: 'forbidden' })
    expect(spawn(deputy, { ...inArea, area: 'tractor' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(spawn(deputy, { ...inArea, audience: 'restricted' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    // Forbidden comes first; then a type that spawns no follow ups, or a type it does not list.
    expect(spawn(teacher, target('follow_up'))).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(spawn(fl, target('follow_up', { step: 'open' }))).toEqual({
      ok: false,
      error: 'cannot_spawn',
    })
    expect(spawn(fl, inArea, 'deviation')).toEqual({
      ok: false,
      error: 'cannot_spawn',
    })
    // An unknown type is a refusal too, never a throw (issue 161).
    expect(spawn(fl, inArea, 'no_such_type')).toEqual({
      ok: false,
      error: 'cannot_spawn',
    })
    // "Ta opp i møte" (spec 0020, AC-13): a deviation spawns meetings too, for the same leaders.
    expect(spawn(fl, inArea, 'meeting').ok).toBe(true)
    expect(spawn(deputy, inArea, 'meeting').ok).toBe(true)
    expect(spawn(teacher, inArea, 'meeting')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(spawn(office, inArea, 'meeting')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(
      spawn(deputy, { ...inArea, audience: 'restricted' }, 'meeting'),
    ).toEqual({
      ok: false,
      error: 'forbidden',
    })
    // A closed deviation still spawns: "conclude, close, then create follow ups".
    expect(spawn(fl, { ...inArea, step: 'closed' }).ok).toBe(true)
    expect(spawn({ ...fl, access: 'read_only' }, inArea)).toEqual({
      ok: false,
      error: 'read_only',
    })
  })

  it('Create every meeting type: leader and deputy yes, teacher no, office only non sensitive', () => {
    expect(creates(fl, 'meeting')).toBe(true)
    expect(creates(deputy, 'meeting')).toBe(true)
    expect(creates(teacher, 'meeting')).toBe(false)
    expect(creates(office, 'meeting')).toBe(false)
    expect(creates(office, 'office_meeting')).toBe(true)
  })

  it('Mark a meeting as administrative, and read its private leader note: leader and deputy only', () => {
    const own = target('meeting', {
      ownerMemberId: ids.deputy_lead,
      area: undefined,
    })
    const save = { key: 'saveSection', section: 'administrative' } as const
    expect(allowed(fl, save, own)).toBe(true)
    expect(allowed(deputy, save, own)).toBe(true)
    const withTeacher = target('meeting', {
      people: [
        person('teacher', 'participant'),
        person('office', 'participant'),
      ],
    })
    expect(allowed(teacher, save, withTeacher)).toBe(false)
    expect(allowed(office, save, withTeacher)).toBe(false)
    expect(reads(fl, withTeacher, 'leader_note')).toBe(true)
    expect(reads(deputy, own, 'leader_note')).toBe(true)
    expect(reads(teacher, withTeacher, 'leader_note')).toBe(false)
    expect(reads(office, withTeacher, 'leader_note')).toBe(false)
  })

  it('Change hospitering status: leader, deputy in own area, teacher only as initiator', () => {
    const step = { key: 'changeStep' } as const
    const inArea = target('hospitering')
    expect(allowed(fl, step, inArea)).toBe(true)
    expect(allowed(deputy, step, inArea)).toBe(true)
    expect(
      allowed(deputy, step, target('hospitering', { area: 'tractor' })),
    ).toBe(false)
    const initiated = target('hospitering', { ownerMemberId: ids.teacher })
    expect(allowed(teacher, step, initiated)).toBe(true)
    expect(allowed(teacher, step, inArea)).toBe(false)
    expect(allowed(office, step, inArea)).toBe(false)
  })

  it('Write the observation as observer; the reflection and fact corrections as the observed teacher', () => {
    const t = target('hospitering', {
      people: [
        person('faglig_leder', 'observer'),
        person('teacher', 'observed'),
      ],
    })
    const observation = { key: 'saveSection', section: 'observation' } as const
    expect(allowed(fl, observation, t)).toBe(true)
    expect(allowed(teacher, observation, t)).toBe(false)
    expect(allowed(deputy, observation, t)).toBe(false)
    const reflection = { key: 'saveSection', section: 'reflection' } as const
    expect(allowed(teacher, reflection, t)).toBe(true)
    expect(allowed(fl, reflection, t)).toBe(false)
    expect(
      allowed(teacher, { key: 'addEntry', section: 'fact_corrections' }, t),
    ).toBe(true)
    expect(allowed(office, reflection, t)).toBe(false)
  })

  it('Never lead your own hospitering: a deputy observed in their own area writes no leader comment or note, moves, cancels, reopens or changes the audience (spec 0026, AC-10)', () => {
    const own = target('hospitering', {
      ownerMemberId: ids.faglig_leder,
      people: [
        person('faglig_leder', 'observer'),
        person('deputy_lead', 'observed'),
      ],
    })
    for (const action of [
      { key: 'saveSection', section: 'leader_comment' },
      { key: 'changeStep' },
      { key: 'cancel' },
      { key: 'reopen' },
      { key: 'addNote' },
      { key: 'changeAudience', toAudience: 'restricted' },
    ] as const) {
      expect(allowed(deputy, action, own), action.key).toBe(false)
      expect(allowed(fl, action, own), action.key).toBe(true)
    }
    // Their own voice stays theirs.
    expect(
      allowed(deputy, { key: 'saveSection', section: 'reflection' }, own),
    ).toBe(true)
  })

  it('Never open a hospitering to the whole staff, and set its observer and observed only through its own flows (spec 0026, AC-4, AC-10)', () => {
    const t = target('hospitering')
    expect(allowed(fl, { key: 'changeAudience', toAudience: 'team' }, t)).toBe(
      false,
    )
    expect(
      can(
        fl,
        {
          kind: 'create',
          type: 'hospitering',
          audience: 'team',
          area: undefined,
          ownerIsDefault: true,
        },
        types,
      ).ok,
    ).toBe(false)
    for (const key of ['addPerson', 'removePerson'] as const) {
      for (const role of ['observer', 'observed'] as const) {
        expect(allowed(fl, { key, role }, t), `${key} ${role}`).toBe(false)
      }
    }
  })

  it('Write the leader comment on a hospitering: leader, deputy in own area', () => {
    const comment = { key: 'saveSection', section: 'leader_comment' } as const
    expect(allowed(fl, comment, target('hospitering'))).toBe(true)
    expect(allowed(deputy, comment, target('hospitering'))).toBe(true)
    expect(
      allowed(deputy, comment, target('hospitering', { area: undefined })),
    ).toBe(false)
    expect(
      allowed(
        teacher,
        comment,
        target('hospitering', { ownerMemberId: ids.teacher }),
      ),
    ).toBe(false)
  })

  it('Handle TEA deviations: the leader handles, a teacher reports and sees the receipt only', () => {
    const reported = target('tea_deviation', {
      people: [person('teacher', 'reporter')],
    })
    expect(creates(teacher, 'tea_deviation')).toBe(true)
    for (const action of [
      { key: 'changeStep' },
      { key: 'cancel' },
      { key: 'saveSection', section: 'handling' },
    ] as const) {
      expect(allowed(fl, action, reported)).toBe(true)
      expect(allowed(teacher, action, reported)).toBe(false)
    }
    expect(reads(teacher, reported, 'report')).toBe(true)
    expect(reads(teacher, reported, 'handling')).toBe(false)
    // Left open, the spec's default: a deputy handles TEA deviations in their own area.
    expect(allowed(deputy, { key: 'changeStep' }, reported)).toBe(true)
    // Left open, the spec's default: office staff do not report TEA deviations.
    expect(creates(office, 'tea_deviation')).toBe(false)
  })

  it('File an office report: office only', () => {
    expect(creates(office, 'office_report')).toBe(true)
    expect(creates(fl, 'office_report')).toBe(false)
    // Left open, the spec's default: deputies and teachers do not file office reports.
    expect(creates(deputy, 'office_report')).toBe(false)
    expect(creates(teacher, 'office_report')).toBe(false)
  })

  it('Receive delegated office reports: a deputy in their area when not sensitive; read leader notes: leader, delegated deputy, never office', () => {
    const report = target('office_report', {
      people: [person('office', 'reporter')],
    })
    expect(allowed(deputy, { key: 'changeStep' }, report)).toBe(true)
    // Sensitive is `restricted`: the deputy neither leads nor, off the case, sees it (RLS).
    expect(
      allowed(
        deputy,
        { key: 'changeStep' },
        { ...report, audience: 'restricted' },
      ),
    ).toBe(false)
    expect(allowed(teacher, { key: 'changeStep' }, report)).toBe(false)
    expect(allowed(fl, { key: 'addNote' }, report)).toBe(true)
    expect(allowed(deputy, { key: 'addNote' }, report)).toBe(true)
    expect(allowed(office, { key: 'addNote' }, report)).toBe(false)
  })

  it('Read student feedback: the faglig leder only', () => {
    expect(school(fl, { kind: 'school', key: 'feedback.read' })).toBe(true)
    for (const a of [deputy, teacher, office]) {
      expect(school(a, { kind: 'school', key: 'feedback.read' })).toBe(false)
    }
  })

  it('Report a problem: every role, also in a closed school (spec 0031, AC-5)', () => {
    for (const a of [fl, deputy, teacher, office]) {
      expect(school(a, { kind: 'school', key: 'support.report' })).toBe(true)
    }
  })

  it('Generate reports: the faglig leder and the deputy', () => {
    expect(school(fl, { kind: 'school', key: 'report.generate' })).toBe(true)
    expect(school(deputy, { kind: 'school', key: 'report.generate' })).toBe(
      true,
    )
    expect(school(teacher, { kind: 'school', key: 'report.generate' })).toBe(
      false,
    )
    expect(school(office, { kind: 'school', key: 'report.generate' })).toBe(
      false,
    )
  })

  it('Verify a TEA deviation, close it or send it back: the faglig leder only, never a deputy who leads it (spec 0021, AC-7, AC-8)', () => {
    const real = registerCaseTypes([
      deviation,
      followUp,
      realMeeting,
      teaDeviation,
    ])
    const at = (step: string) =>
      target('tea_deviation', {
        step,
        people: [person('teacher', 'reporter')],
      })
    const on = (a: AccessActor, action: CaseAction, t: CaseTarget) =>
      can(a, { kind: 'case', target: t, ...action } as never, real).ok
    const verify = { key: 'saveSection', section: 'verification' } as const
    const move = { key: 'changeStep' } as const
    expect(on(fl, verify, at('verifying'))).toBe(true)
    expect(on(deputy, verify, at('verifying'))).toBe(false)
    expect(on(teacher, verify, at('verifying'))).toBe(false)
    expect(on(fl, move, at('verifying'))).toBe(true)
    expect(on(deputy, move, at('verifying'))).toBe(false)
    // Before verifying, the deputy who leads the case does every step.
    expect(on(deputy, move, at('notifying'))).toBe(true)
    expect(
      on(deputy, { key: 'saveSection', section: 'triage' }, at('reported')),
    ).toBe(true)
    // The reporter writes nothing after the report, not even the report itself.
    expect(
      on(teacher, { key: 'saveSection', section: 'report' }, at('reported')),
    ).toBe(false)
  })

  it('The annual plan: everyone but office reads, the faglig leder plans, teachers and deputies confirm (spec 0025, AC-17)', () => {
    const allowed = (
      a: AccessActor,
      key: 'plan.read' | 'plan.view' | 'plan.manage' | 'plan.confirm',
    ) => school(a, { kind: 'school', key })
    expect(
      [fl, deputy, teacher, office].map((a) => allowed(a, 'plan.read')),
    ).toEqual([true, true, true, false])
    expect(
      [fl, deputy, teacher, office].map((a) => allowed(a, 'plan.view')),
    ).toEqual([true, false, false, false])
    expect(
      [fl, deputy, teacher, office].map((a) => allowed(a, 'plan.manage')),
    ).toEqual([true, false, false, false])
    expect(
      [fl, deputy, teacher, office].map((a) => allowed(a, 'plan.confirm')),
    ).toEqual([false, true, true, false])
  })

  it('Confirm authorisations, set deputies, add staff, reset access, personal data, audit log: the faglig leder', () => {
    for (const key of [
      'authorisation.confirm',
      'deputyArea.assign',
      'member.list',
      'member.invite',
      'member.resetAccess',
      'personalData.manage',
      'auditLog.read',
    ] as const) {
      expect(school(fl, { kind: 'school', key })).toBe(true)
      // Left open for the deputy, the spec's default: no.
      expect(school(deputy, { kind: 'school', key })).toBe(false)
      expect(school(teacher, { kind: 'school', key })).toBe(false)
      expect(school(office, { kind: 'school', key })).toBe(false)
    }
  })
})
