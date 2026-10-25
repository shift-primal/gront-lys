import { describe, expect, it } from 'vitest'
import {
  coveringClasses,
  type ReadinessAuthorisation,
  type ReadinessFacts,
  type ReadinessMember,
  readiness,
} from '../../src/readiness/index.ts'

const today = '2026-10-16'
let n = 0

// An authorisation in `code`, checked valid until `until`, or waiting with `'waiting'`.
function auth(
  code: string,
  until = '2029-12-31',
  endedOn?: string,
  specialEducationOn?: string,
): ReadinessAuthorisation {
  n += 1
  return {
    id: `a-${n}`,
    classCode: code,
    version: 1,
    endedOn,
    specialEducationOn,
    checks:
      until !== 'waiting'
        ? [
            {
              id: `c-${n}`,
              confirmedAt: new Date('2026-10-01T10:00:00Z'),
              validUntil: until,
            },
          ]
        : [],
  }
}

function member(
  id: string,
  over: Partial<ReadinessMember> = {},
): ReadinessMember {
  return {
    id,
    role: 'teacher',
    status: 'active',
    employmentStatus: 'active',
    teachesFirstAid: false,
    // A period far enough ahead that nothing is due yet (spec 0023).
    approvalPeriod: { startsOn: '2027-01-01', endsOn: '2031-12-31' },
    continuingEducation: [],
    competences: [],
    authorisations: [],
    ...over,
  }
}

const course = {
  kind: 'faglig_leder_training',
  validFrom: '2020-01-01',
  validTo: undefined,
} as const

function leader(...authorisations: ReadinessAuthorisation[]) {
  return member('leader', {
    role: 'faglig_leder',
    authorisations,
    competences: [course],
  })
}

const licenceClasses: ReadinessFacts['licenceClasses'] = [
  { code: 'AM146', deputyArea: 'am146', sortOrder: 1 },
  { code: 'A2', deputyArea: 'mc', sortOrder: 4 },
  { code: 'A', deputyArea: 'mc', sortOrder: 5 },
  { code: 'B', deputyArea: undefined, sortOrder: 6 },
  { code: 'B78', deputyArea: undefined, sortOrder: 7 },
  { code: 'B96', deputyArea: undefined, sortOrder: 8 },
  { code: 'BE', deputyArea: undefined, sortOrder: 9 },
  { code: 'C', deputyArea: undefined, sortOrder: 12 },
  { code: 'S', deputyArea: undefined, sortOrder: 18 },
]

// Every member has a plan line unless a test says otherwise (spec 0025, AC-14).
function facts(
  offered: readonly string[],
  members: readonly ReadinessMember[],
  areaHolders: ReadinessFacts['areaHolders'] = {},
  planLineMembers: readonly string[] = members.map((m) => m.id),
): ReadinessFacts {
  return {
    licenceClasses,
    offered: offered.map((code) => ({ code, teaConfirmedOn: '2026-01-10' })),
    members,
    areaHolders,
    planLineMembers,
    notice: undefined,
  }
}

const classOf = (f: ReadinessFacts, code: string) =>
  readiness(f, today).classes.find((c) => c.code === code)
const kinds = (gaps: readonly { readonly kind: string }[]) =>
  gaps.map((g) => g.kind)

describe('class cover (spec 0022, AC-4, AC-5)', () => {
  it('is the leader’s own active authorisation', () => {
    const c = classOf(facts(['B'], [leader(auth('B'))]), 'B')
    expect(c?.cover).toEqual({ by: 'leader', memberId: 'leader' })
    expect(c?.tone).toBe('ok')
    expect(c?.teacherCount).toBe(1)
  })

  it('never comes from an ordinary teacher, in a heavy class too', () => {
    const c = classOf(
      facts(['C'], [leader(), member('t', { authorisations: [auth('C')] })]),
      'C',
    )
    expect(c?.cover).toEqual({ by: 'none' })
    expect(c?.gaps[0]).toMatchObject({
      kind: 'not_covered',
      tone: 'danger',
      rule: 'tof_6_6_1_j',
      fix: {
        kind: 'card',
        memberId: 'leader',
        section: 'klassegodkjenninger',
      },
    })
  })

  // The leader's own authorisation clears both gaps at once, so a class with no cover and no
  // teacher shows the one red that names the fix.
  it('shows not covered alone when nobody holds the class', () => {
    const c = classOf(facts(['C'], [leader()]), 'C')
    expect(kinds(c?.gaps ?? [])).toEqual(['not_covered'])
    expect(c?.teacherCount).toBe(0)
  })

  it('needs no leader for S, and asks in yellow for someone qualified to teach it', () => {
    const none = classOf(facts(['S'], [leader()]), 'S')
    expect(none?.cover).toEqual({ by: 'not_required' })
    expect(kinds(none?.gaps ?? [])).toEqual(['no_teacher'])
    expect(none?.tone).toBe('warning')
    const taught = classOf(
      facts(['S'], [leader(), member('t', { authorisations: [auth('S')] })]),
      'S',
    )
    expect(taught?.tone).toBe('ok')
  })

  // The right to teach is the person's approval, not their account (issue 164).
  it('counts a teacher not signed in yet, but not a deactivated one or a leaver', () => {
    const count = (over: Partial<ReadinessMember>) =>
      classOf(
        facts(
          ['S'],
          [leader(), member('t', { authorisations: [auth('S')], ...over })],
        ),
        'S',
      )?.teacherCount
    expect(count({ status: 'invited' })).toBe(1)
    expect(count({ status: 'no_login' })).toBe(1)
    expect(count({ status: 'deactivated' })).toBe(0)
    expect(count({ employmentStatus: 'left' })).toBe(0)
  })

  it('counts B for B78, and only BE for B96 (tlf § 9 (1))', () => {
    expect(coveringClasses('B78')).toEqual(['B'])
    expect(coveringClasses('B96')).toEqual(['BE'])
    const f = facts(['B78', 'B96'], [leader(auth('B'), auth('BE'))])
    expect(classOf(f, 'B78')?.cover.by).toBe('leader')
    expect(classOf(f, 'B96')?.cover.by).toBe('leader')
    expect(classOf(facts(['B96'], [leader(auth('B'))]), 'B96')?.cover.by).toBe(
      'none',
    )
    const b96Only = classOf(
      facts(
        ['B96'],
        [leader(auth('B96')), member('t', { authorisations: [auth('B96')] })],
      ),
      'B96',
    )
    expect(b96Only?.cover.by).toBe('none')
    expect(b96Only?.teacherCount).toBe(0)
  })

  it('lets the area holder cover the area’s classes', () => {
    const holder = member('d', {
      role: 'deputy_lead',
      authorisations: [auth('A2')],
    })
    const f = facts(['A2', 'A'], [leader(), holder], { mc: 'd' })
    expect(classOf(f, 'A2')?.cover).toEqual({ by: 'deputy', memberId: 'd' })
    expect(classOf(f, 'A')?.gaps[0]).toMatchObject({
      kind: 'not_covered',
      memberId: 'd',
      fix: { kind: 'card', memberId: 'd' },
    })
  })

  it('offers to confirm the holder’s expired row', () => {
    const expired = auth('A2', '2026-01-01')
    const f = facts(
      ['A2'],
      [
        leader(),
        member('d', { role: 'deputy_lead', authorisations: [expired] }),
      ],
      { mc: 'd' },
    )
    expect(classOf(f, 'A2')?.gaps[0]?.fix).toEqual({
      kind: 'confirm',
      authorisationId: expired.id,
    })
  })

  it('prefers the leader over the holder', () => {
    const f = facts(
      ['A2'],
      [
        leader(auth('A2')),
        member('d', { role: 'deputy_lead', authorisations: [auth('A2')] }),
      ],
      { mc: 'd' },
    )
    expect(classOf(f, 'A2')?.cover.by).toBe('leader')
  })

  it('warns when the cover expires within 90 days', () => {
    const soon = auth('B', '2026-12-31')
    const c = classOf(facts(['B'], [leader(soon)]), 'B')
    expect(c?.gaps).toEqual([
      expect.objectContaining({
        kind: 'cover_expiring',
        tone: 'warning',
        date: '2026-12-31',
        fix: { kind: 'confirm', authorisationId: soon.id },
      }),
    ])
    expect(c?.tone).toBe('warning')
  })

  it('reads an ended or a leaver’s authorisation as no cover', () => {
    expect(
      classOf(
        facts(['B'], [leader(auth('B', '2029-12-31', '2026-10-01'))]),
        'B',
      )?.cover.by,
    ).toBe('none')
    const left = member('d', {
      role: 'deputy_lead',
      employmentStatus: 'left',
      authorisations: [auth('A2')],
    })
    expect(
      classOf(facts(['A2'], [leader(), left], { mc: 'd' }), 'A2')?.cover.by,
    ).toBe('none')
  })

  it('says the school has no leader when nobody could cover it', () => {
    const c = classOf(facts(['B'], [member('t')]), 'B')
    expect(c?.gaps[0]).toMatchObject({
      kind: 'no_leader',
      rule: 'tof_5_3_1',
      fix: { kind: 'people' },
    })
  })

  it('warns when the class is not confirmed in TEA', () => {
    const f: ReadinessFacts = {
      ...facts([], [leader(auth('B'))]),
      offered: [{ code: 'B', teaConfirmedOn: undefined }],
    }
    expect(classOf(f, 'B')?.gaps).toEqual([
      expect.objectContaining({
        kind: 'tea_missing',
        tone: 'warning',
        fix: { kind: 'tea', classCode: 'B' },
      }),
    ])
  })

  it('lists the classes in class order', () => {
    const r = readiness(facts(['S', 'B', 'AM146'], [leader()]), today)
    expect(r.classes.map((c) => c.code)).toEqual(['AM146', 'B', 'S'])
  })
})

describe('people (spec 0022, AC-6)', () => {
  const peopleOf = (members: readonly ReadinessMember[], holders = {}) =>
    readiness(facts([], members, holders), today).people

  it('flags expired, expiring and waiting rows, red first', () => {
    const expired = auth('B', '2026-06-30')
    const [p] = peopleOf([
      leader(),
      member('t', {
        authorisations: [
          auth('C', '2026-12-01'),
          expired,
          auth('BE', 'waiting'),
          auth('A', '2020-01-01', '2021-01-01'),
        ],
      }),
    ])
    expect(p?.memberId).toBe('t')
    expect(p?.tone).toBe('danger')
    expect(kinds(p?.gaps ?? [])).toEqual([
      'authorisation_expired',
      'authorisation_expiring',
      'authorisation_waiting',
    ])
    expect(p?.gaps[0]).toMatchObject({
      date: '2026-06-30',
      fix: { kind: 'confirm', authorisationId: expired.id },
    })
  })

  it('flags first aid without an instructor approval as red', () => {
    const [p] = peopleOf([leader(), member('t', { teachesFirstAid: true })])
    expect(p?.gaps.map((g) => [g.kind, g.tone])).toEqual([
      ['first_aid_instructor_missing', 'danger'],
    ])
  })

  it('flags a deputy with no area, and the leader with no course', () => {
    const people = peopleOf(
      [
        member('leader', { role: 'faglig_leder' }),
        member('d', { role: 'deputy_lead' }),
        member('held', { role: 'deputy_lead' }),
      ],
      { mc: 'held' },
    )
    expect(people.map((p) => [p.memberId, kinds(p.gaps)])).toEqual([
      ['leader', ['leader_course_missing']],
      ['d', ['deputy_without_area']],
    ])
  })

  it('leaves out office, leavers and the deactivated, and anyone with no gap', () => {
    const people = peopleOf([
      leader(),
      member('o', { role: 'office', teachesFirstAid: true }),
      member('l', { employmentStatus: 'left', teachesFirstAid: true }),
      member('x', { status: 'deactivated', teachesFirstAid: true }),
      member('ok', { authorisations: [auth('B')] }),
    ])
    expect(people).toEqual([])
  })
})

describe('counts (spec 0022, AC-9, AC-10)', () => {
  it('counts classes and people by their worst tone', () => {
    const f: ReadinessFacts = {
      ...facts(
        ['B', 'C'],
        [leader(auth('B')), member('t', { teachesFirstAid: true })],
      ),
      offered: [
        { code: 'B', teaConfirmedOn: undefined },
        { code: 'C', teaConfirmedOn: '2026-01-01' },
      ],
    }
    // B lacks TEA (yellow), C has no cover (red), the teacher lacks first aid (red).
    expect(readiness(f, today).counts).toEqual({ red: 2, yellow: 1 })
  })

  it('is all clear for a ready school', () => {
    expect(readiness(facts(['B'], [leader(auth('B'))]), today).counts).toEqual({
      red: 0,
      yellow: 0,
    })
  })
})

describe('approval period (spec 0023, AC-7 to AC-10, AC-19 to AC-22)', () => {
  const end = '2026-12-31'
  const group1 = { startsOn: '2025-01-01', endsOn: end }
  const peopleOn = (day: string, members: readonly ReadinessMember[]) =>
    readiness(facts([], members), day).people
  const done = (part: string, completedOn = '2025-03-01') => ({
    id: `ce-${part}-${completedOn}`,
    part: part as 'general',
    completedOn,
  })
  const ready = { competences: [course] }

  it('gives one yellow gap and nothing else without a period', () => {
    const [p] = peopleOn('2027-03-01', [
      member('t', { approvalPeriod: undefined }),
    ])
    expect(p?.gaps).toEqual([
      {
        kind: 'approval_period_missing',
        tone: 'warning',
        rule: 'tlf_18',
        fix: { kind: 'card', memberId: 't', section: 'godkjenning' },
        memberId: 't',
      },
    ])
  })

  it('reminds about the health certificate from the window start, and turns red after the end', () => {
    const t = member('t', {
      approvalPeriod: group1,
      continuingEducation: [done('general')],
    })
    expect(peopleOn('2026-06-30', [leader(), t])).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ memberId: 't' })]),
    )
    for (const day of ['2026-07-01', end]) {
      const p = peopleOn(day, [t]).find((x) => x.memberId === 't')
      expect(p?.gaps.map((g) => [g.kind, g.tone, g.rule, g.date])).toEqual([
        ['health_due', 'warning', 'tlf_18_5', end],
      ])
      expect(p?.gaps[0]?.fix).toEqual({
        kind: 'card',
        memberId: 't',
        section: 'godkjenning',
      })
    }
    const late = peopleOn('2027-01-01', [t]).find((x) => x.memberId === 't')
    expect(late?.gaps.map((g) => [g.kind, g.tone, g.rule])).toEqual([
      ['health_unconfirmed', 'danger', 'tlf_21'],
    ])
  })

  it('turns each missing part yellow twelve months ahead and red after the end, with its rule', () => {
    const t = member('t', {
      approvalPeriod: group1,
      authorisations: [auth('B'), auth('A2'), auth('C')],
    })
    expect(peopleOn('2025-12-31', [t])).toEqual([])
    const due = peopleOn('2026-01-01', [t])[0]
    expect(due?.gaps.map((g) => [g.kind, g.part, g.rule, g.tone])).toEqual([
      ['continuing_education_due', 'general', 'tlf_19_1', 'warning'],
      ['continuing_education_due', 'mc', 'tlf_19_2', 'warning'],
      ['continuing_education_due', 'heavy', 'tlf_19_2', 'warning'],
    ])
    const missing = peopleOn('2027-01-01', [
      member('t', {
        ...t,
        authorisations: [auth('B', '2031-12-31'), auth('A2', '2031-12-31')],
        continuingEducation: [done('general', '2025-01-01')],
      }),
    ])[0]
    expect(missing?.gaps.map((g) => [g.kind, g.part, g.tone])).toEqual([
      ['health_unconfirmed', undefined, 'danger'],
      ['continuing_education_missing', 'mc', 'danger'],
    ])
  })

  it('counts from the stored start, not one derived from the end', () => {
    const t = member('t', {
      approvalPeriod: { startsOn: '2026-01-01', endsOn: '2030-12-31' },
      continuingEducation: [done('general', '2027-05-01')],
    })
    expect(peopleOn('2030-03-01', [t])).toEqual([])
  })

  it('asks the faglig leder for the leader part and a deputy lead not', () => {
    const at = '2026-06-01'
    const leaderGaps = peopleOn(at, [
      member('leader', {
        role: 'faglig_leder',
        approvalPeriod: group1,
        continuingEducation: [done('general')],
        ...ready,
      }),
    ])[0]
    expect(leaderGaps?.gaps.map((g) => [g.part, g.rule])).toEqual([
      ['leader', 'tlf_19_3'],
    ])
    const deputy = peopleOn(at, [
      member('d', {
        role: 'deputy_lead',
        approvalPeriod: group1,
        continuingEducation: [done('general')],
      }),
    ])
    expect(deputy).toEqual([
      expect.objectContaining({
        gaps: [expect.objectContaining({ kind: 'deputy_without_area' })],
      }),
    ])
  })

  it('owes nothing this period for a new approval, and puts it on hold without the general part', () => {
    const t = (rows: readonly ReturnType<typeof done>[]) =>
      member('t', {
        approvalPeriod: group1,
        authorisations: [auth('BE', '2031-12-31', undefined, '2025-06-01')],
        continuingEducation: rows,
      })
    expect(
      peopleOn('2026-03-01', [t([])])[0]?.gaps.map((g) => [g.kind, g.part]),
    ).toEqual([['continuing_education_due', 'general']])
    const after = peopleOn('2027-01-01', [t([])])[0]
    expect(after?.gaps.map((g) => [g.kind, g.part, g.tone, g.rule])).toEqual([
      ['health_unconfirmed', undefined, 'danger', 'tlf_21'],
      ['continuing_education_missing', 'general', 'danger', 'tlf_19_1'],
      ['continuing_education_on_hold', 'be', 'warning', 'svv_new_approval'],
    ])
    expect(
      kinds(peopleOn('2027-01-01', [t([done('general')])])[0]?.gaps ?? []),
    ).toEqual(['health_unconfirmed'])
  })

  it('covers the leader part from a faglig leder education taken in 2025', () => {
    const gaps = peopleOn('2026-06-01', [
      member('leader', {
        role: 'faglig_leder',
        approvalPeriod: group1,
        continuingEducation: [done('general')],
        competences: [{ ...course, validFrom: '2025-04-01' }],
      }),
    ])
    expect(gaps).toEqual([])
  })

  it('flags B96 without BE in yellow, and owes no BE part for it (AC-22)', () => {
    const p = peopleOn('2026-03-01', [
      member('t', {
        authorisations: [auth('B'), auth('B96')],
      }),
    ])[0]
    expect(p?.gaps).toEqual([
      {
        kind: 'b96_without_be',
        tone: 'warning',
        rule: 'tlf_9_1',
        fix: { kind: 'card', memberId: 't', section: 'klassegodkjenninger' },
        memberId: 't',
        classCode: 'B96',
      },
    ])
    expect(
      peopleOn('2026-03-01', [
        member('t', { authorisations: [auth('B96'), auth('BE')] }),
      ]),
    ).toEqual([])
  })

  it('never counts a row from an earlier period, so a new period asks again (AC-10)', () => {
    const t = (period: { startsOn: string; endsOn: string }) =>
      member('t', {
        approvalPeriod: period,
        continuingEducation: [done('general', '2025-02-01')],
      })
    expect(kinds(peopleOn('2027-01-02', [t(group1)])[0]?.gaps ?? [])).toEqual([
      'health_unconfirmed',
    ])
    const next = peopleOn('2031-07-01', [
      t({ startsOn: '2027-01-01', endsOn: '2031-12-31' }),
    ])[0]
    expect(kinds(next?.gaps ?? [])).toEqual([
      'health_due',
      'continuing_education_due',
    ])
  })
})

describe('cover after a lost right (spec 0023 amended, AC-23 and AC-24)', () => {
  const ended = { startsOn: '2025-01-01', endsOn: '2025-12-31' }
  const general = {
    id: 'ce-general',
    part: 'general',
    completedOn: '2025-03-01',
  } as const

  it('drops every class when the general part is missing after the end', () => {
    const lost = member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: ended,
      authorisations: [auth('B')],
    })
    const c = classOf(facts(['B'], [lost]), 'B')
    expect(c?.cover).toEqual({ by: 'none' })
    expect(c?.teacherCount).toBe(0)
    expect(c?.gaps).toEqual([
      expect.objectContaining({
        kind: 'not_covered',
        tone: 'danger',
        fix: { kind: 'card', memberId: 'leader', section: 'godkjenning' },
      }),
    ])
  })

  it('drops every class once the period has ended, even with every part done (AC-24)', () => {
    const done = member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: ended,
      continuingEducation: [
        general,
        { id: 'ce-leader', part: 'leader', completedOn: '2025-03-01' },
      ],
      authorisations: [auth('B')],
    })
    const f = facts(['B'], [done])
    expect(classOf(f, 'B')?.cover).toEqual({ by: 'none' })
    expect(classOf(f, 'B')?.teacherCount).toBe(0)
    expect(classOf(f, 'B')?.gaps).toEqual([
      expect.objectContaining({
        kind: 'not_covered',
        fix: { kind: 'card', memberId: 'leader', section: 'godkjenning' },
      }),
    ])
    expect(
      readiness(f, today)
        .people.find((p) => p.memberId === 'leader')
        ?.gaps.map((g) => [g.kind, g.tone, g.rule]),
    ).toEqual([['health_unconfirmed', 'danger', 'tlf_21']])
  })

  it('gives the cover back once the leader types the new period (AC-10)', () => {
    const renewed = member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: { startsOn: '2026-01-01', endsOn: '2030-12-31' },
      continuingEducation: [general],
      authorisations: [auth('B')],
    })
    expect(classOf(facts(['B'], [renewed]), 'B')?.cover).toEqual({
      by: 'leader',
      memberId: 'leader',
    })
  })

  it('stops counting a teacher who lost the right', () => {
    const t = member('t', {
      approvalPeriod: ended,
      authorisations: [auth('B')],
    })
    const c = classOf(facts(['B'], [leader(auth('B')), t]), 'B')
    expect(c?.cover).toEqual({ by: 'leader', memberId: 'leader' })
    expect(c?.teacherCount).toBe(1)
  })
})

describe('a class that hangs on one lapsing approval (issue 238)', () => {
  // Kristian at Nord: medansvarlig for MC and its only cover, his MC part missing.
  const end = '2026-12-31'
  const period = { startsOn: '2025-01-01', endsOn: end }
  const general = {
    id: 'ce-general',
    part: 'general',
    completedOn: '2025-03-01',
  } as const
  const deputy = (over: Partial<ReadinessMember> = {}) =>
    member('k', {
      role: 'deputy_lead',
      approvalPeriod: period,
      continuingEducation: [general],
      authorisations: [auth('A', end), auth('A2', end)],
      ...over,
    })
  const onDay = (day: string, members: readonly ReadinessMember[]) =>
    readiness(facts(['A', 'A2', 'B'], members, { mc: 'k' }), day)
  const gapsOf = (day: string, members: readonly ReadinessMember[]) =>
    onDay(day, members).classes.map((c) => [
      c.code,
      c.tone,
      c.gaps.filter((g) => g.kind === 'cover_lapsing').map((g) => g.part),
    ])

  it('turns red 90 days before the end, naming the part, the person and the end', () => {
    const k = deputy()
    expect(gapsOf('2026-10-01', [leader(auth('B')), k])).toEqual([
      ['A2', 'ok', []],
      ['A', 'ok', []],
      ['B', 'ok', []],
    ])
    const red = onDay('2026-10-02', [leader(auth('B')), k])
    expect(red.classes.map((c) => [c.code, c.tone])).toEqual([
      ['A2', 'danger'],
      ['A', 'danger'],
      ['B', 'ok'],
    ])
    expect(red.classes[1]?.gaps[0]).toEqual({
      kind: 'cover_lapsing',
      tone: 'danger',
      rule: 'tlf_19_2',
      fix: { kind: 'card', memberId: 'k', section: 'godkjenning' },
      memberId: 'k',
      classCode: 'A',
      date: end,
      part: 'mc',
    })
    expect(red.counts.red).toBe(2)
  })

  it('names the general part first, which takes every class', () => {
    const k = deputy({ continuingEducation: [] })
    const c = onDay('2026-12-01', [leader(auth('B')), k]).classes[1]
    expect(c?.gaps[0]).toMatchObject({
      kind: 'cover_lapsing',
      part: 'general',
      rule: 'tlf_19_1',
    })
  })

  it('stays away once the part is done, or when the leader covers the class too', () => {
    const done = deputy({
      continuingEducation: [
        general,
        { id: 'ce-mc', part: 'mc', completedOn: '2026-10-20' },
      ],
    })
    expect(gapsOf('2026-11-01', [leader(auth('B')), done])).toEqual([
      ['A2', 'warning', []],
      ['A', 'warning', []],
      ['B', 'ok', []],
    ])
    const both = gapsOf('2026-11-01', [leader(auth('A'), auth('A2')), deputy()])
    expect(both.map(([code, , lapsing]) => [code, lapsing])).toEqual([
      ['A2', []],
      ['A', []],
      ['B', []],
    ])
  })

  // A leader of their own, with the MC part owed and a period ending `endsOn`.
  const mcLeader = (endsOn: string, parts: readonly string[] = ['general']) =>
    member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: { startsOn: '2025-01-01', endsOn },
      continuingEducation: parts.map((part) => ({
        id: `ce-${part}`,
        part: part as 'general',
        completedOn: '2025-03-01',
      })),
      authorisations: [auth('A', '2031-12-31'), auth('A2', '2031-12-31')],
    })

  it('names the person whose end comes last, and both, when every cover lapses', () => {
    const c = onDay('2026-11-01', [
      mcLeader('2026-11-30', ['general', 'leader']),
      deputy(),
    ]).classes.find((x) => x.code === 'A')
    expect(c?.cover).toEqual({ by: 'leader', memberId: 'leader' })
    expect(c?.gaps[0]).toMatchObject({
      kind: 'cover_lapsing',
      memberId: 'k',
      date: end,
      part: 'mc',
      count: 2,
    })
  })

  it('stays away while one of the two keeps the class past their end', () => {
    const leaderDone = mcLeader('2026-11-30', ['general', 'leader', 'mc'])
    const leaderLapses = mcLeader('2026-11-30', ['general', 'leader'])
    const k = deputy({
      continuingEducation: [
        general,
        { id: 'ce-mc', part: 'mc', completedOn: '2026-03-01' },
      ],
    })
    for (const members of [
      [leaderDone, deputy()],
      [leaderLapses, k],
    ]) {
      const c = onDay('2026-11-01', members).classes.find((x) => x.code === 'A')
      expect(kinds(c?.gaps ?? [])).not.toContain('cover_lapsing')
    }
  })

  it('counts B78 through the leader’s B', () => {
    const own = member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: period,
      continuingEducation: [
        { id: 'ce-leader', part: 'leader', completedOn: '2025-03-01' },
      ],
      authorisations: [auth('B', '2031-12-31')],
    })
    const c = readiness(facts(['B78'], [own]), '2026-11-01').classes[0]
    expect(c?.gaps[0]).toMatchObject({ kind: 'cover_lapsing', part: 'general' })
  })

  it('hands over to not covered once the end has passed', () => {
    const k = deputy({
      authorisations: [auth('A', '2031-12-31'), auth('A2', '2031-12-31')],
    })
    const c = onDay('2027-01-02', [leader(auth('B')), k]).classes[1]
    expect(kinds(c?.gaps ?? [])).toEqual(['not_covered'])
  })

  it('also flags the leader as the only cover of their own classes', () => {
    const own = member('leader', {
      role: 'faglig_leder',
      competences: [course],
      approvalPeriod: period,
      continuingEducation: [
        { id: 'ce-leader', part: 'leader', completedOn: '2025-03-01' },
      ],
      authorisations: [auth('B')],
    })
    const c = onDay('2026-11-01', [own]).classes.find((x) => x.code === 'B')
    expect(c?.gaps.map((g) => [g.kind, g.memberId, g.part])).toEqual([
      ['cover_lapsing', 'leader', 'general'],
    ])
  })
})

describe('annual plan line (spec 0025, AC-14)', () => {
  const gapsOf = (f: ReadinessFacts, id: string) =>
    readiness(f, today).people.find((p) => p.memberId === id)?.gaps ?? []

  it('warns about a teacher or deputy lead with no line in this year’s plan', () => {
    const f = facts(
      ['B'],
      [
        leader(auth('B')),
        member('t', { authorisations: [auth('B')] }),
        member('d', { role: 'deputy_lead', authorisations: [auth('B')] }),
      ],
      {},
      ['leader'],
    )
    const [gap] = gapsOf(f, 't')
    expect(gap).toEqual({
      kind: 'plan_line_missing',
      tone: 'warning',
      rule: 'tof_6_6_2',
      fix: { kind: 'plan', memberId: 't' },
      memberId: 't',
      year: 2026,
    })
    expect(kinds(gapsOf(f, 'd'))).toContain('plan_line_missing')
  })

  it('never warns about the faglig leder, and clears once the teacher has a line', () => {
    const f = facts(
      ['B'],
      [leader(auth('B')), member('t', { authorisations: [auth('B')] })],
      {},
      ['t'],
    )
    expect(kinds(gapsOf(f, 'leader'))).not.toContain('plan_line_missing')
    expect(gapsOf(f, 't')).toEqual([])
  })

  it('leaves out a teacher who left or was deactivated', () => {
    const f = facts(
      ['B'],
      [
        leader(auth('B')),
        member('t', { employmentStatus: 'left' }),
        member('x', { status: 'deactivated' }),
      ],
      {},
      ['leader'],
    )
    expect(gapsOf(f, 't')).toEqual([])
    expect(gapsOf(f, 'x')).toEqual([])
  })

  it('counts as yellow on its own', () => {
    const f = facts(
      ['B'],
      [leader(auth('B')), member('t', { authorisations: [auth('B')] })],
      {},
      [],
    )
    expect(readiness(f, today).counts).toEqual({ red: 0, yellow: 1 })
  })
})

describe('the school row: the change notice (spec 0038, AC-3, AC-13)', () => {
  const base = facts(['B'], [leader(auth('B'))])
  const line = (date: string, kind: 'org_number_changed' | 'staff_left') =>
    kind === 'org_number_changed'
      ? ({ kind, key: `org|${date}`, date, from: '1', to: '2' } as const)
      : ({
          kind,
          key: `left|${date}`,
          date,
          memberId: '01900000-0000-7000-8000-000000000001',
        } as const)

  it('has no row for a viewer who may not read the notice', () => {
    expect(readiness(base, today).school).toEqual({ gaps: [], tone: 'ok' })
  })

  it('reminds to set it up, in yellow', () => {
    const r = readiness({ ...base, notice: { started: false } }, today)
    expect(r.school.gaps.map((g) => [g.kind, g.tone])).toEqual([
      ['change_notice_not_started', 'warning'],
    ])
    expect(r.counts).toEqual({ red: 0, yellow: 1 })
  })

  it('counts every pending line in yellow, and only the overdue ones in red', () => {
    const due = readiness(
      {
        ...base,
        notice: {
          started: true,
          pending: [
            line(today, 'org_number_changed'),
            line(today, 'staff_left'),
          ],
        },
      },
      today,
    )
    expect(due.school.gaps).toEqual([
      expect.objectContaining({ kind: 'change_notice_due', count: 2 }),
    ])
    const late = readiness(
      {
        ...base,
        notice: {
          started: true,
          pending: [
            line('2020-01-01', 'org_number_changed'),
            line(today, 'staff_left'),
          ],
        },
      },
      today,
    )
    expect(late.school.gaps).toEqual([
      expect.objectContaining({
        kind: 'change_notice_overdue',
        tone: 'danger',
        count: 1,
        rule: 'tof_5_3_6',
        fix: { kind: 'change_notice' },
      }),
    ])
    expect(late.counts).toEqual({ red: 1, yellow: 0 })
  })

  it('has no row when nothing waits', () => {
    const r = readiness(
      { ...base, notice: { started: true, pending: [] } },
      today,
    )
    expect(r.school.tone).toBe('ok')
    expect(r.counts).toEqual({ red: 0, yellow: 0 })
  })
})
