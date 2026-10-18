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
): ReadinessAuthorisation {
  n += 1
  return {
    id: `a-${n}`,
    classCode: code,
    version: 1,
    endedOn,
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
    healthValidUntil: undefined,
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

function facts(
  offered: readonly string[],
  members: readonly ReadinessMember[],
  areaHolders: ReadinessFacts['areaHolders'] = {},
): ReadinessFacts {
  return {
    licenceClasses,
    offered: offered.map((code) => ({ code, teaConfirmedOn: '2026-01-10' })),
    members,
    areaHolders,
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

  it('needs no leader for S, but someone qualified to teach it', () => {
    const none = classOf(facts(['S'], [leader()]), 'S')
    expect(none?.cover).toEqual({ by: 'not_required' })
    expect(kinds(none?.gaps ?? [])).toEqual(['no_teacher'])
    const taught = classOf(
      facts(['S'], [leader(), member('t', { authorisations: [auth('S')] })]),
      'S',
    )
    expect(taught?.tone).toBe('ok')
  })

  it('counts B for B78, and BE or B96 for B96', () => {
    expect(coveringClasses('B78')).toEqual(['B'])
    expect(coveringClasses('B96')).toEqual(['B96', 'BE'])
    const f = facts(['B78', 'B96'], [leader(auth('B'), auth('BE'))])
    expect(classOf(f, 'B78')?.cover.by).toBe('leader')
    expect(classOf(f, 'B96')?.cover.by).toBe('leader')
    expect(classOf(facts(['B96'], [leader(auth('B'))]), 'B96')?.cover.by).toBe(
      'none',
    )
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

  it('flags first aid without an instructor approval and an expired health certificate as red, an expiring one as yellow', () => {
    const [p] = peopleOf([
      leader(),
      member('t', { teachesFirstAid: true, healthValidUntil: '2026-01-01' }),
    ])
    expect(p?.gaps.map((g) => [g.kind, g.tone])).toEqual([
      ['first_aid_instructor_missing', 'danger'],
      ['health_expired', 'danger'],
    ])
    const [soon] = peopleOf([
      leader(),
      member('t', { healthValidUntil: '2027-02-01' }),
    ])
    expect(kinds(soon?.gaps ?? [])).toEqual(['health_expiring'])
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
