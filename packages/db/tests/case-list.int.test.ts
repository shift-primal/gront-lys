import {
  type CaseListFilters,
  caseListFiltersFor,
  deviationCategories,
  followUpCaseListFilters,
  followUpListFilters,
  followUpListPresets,
} from '@gront-lys/core/cases'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anyCases, listCases } from '../src/case-list.ts'
import { withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

const parseFilters = caseListFiltersFor(deviationCategories).parse

// Spec 0018, AC-13 to AC-16: the deviation list on the app role, under RLS.
describe.skipIf(!testEnv)('the case list on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  let empty: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  let number = 0

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    empty = await fx.school()
    const roles = {
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      reporter: 'teacher',
      affected: 'teacher',
      outsider: 'teacher',
      office: 'office',
    } as const
    for (const [name, role] of Object.entries(roles)) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
    users.otherLeader = await fx.user()
    members.otherLeader = await fx.member({
      schoolId: b.id,
      userId: users.otherLeader,
      role: 'faglig_leder',
    })
    users.emptyLeader = await fx.user()
    await fx.member({
      schoolId: empty.id,
      userId: users.emptyLeader,
      role: 'faglig_leder',
    })
    members.gone = await fx.member({ schoolId: a.id, anonymised: true })
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [a.id, members.deputy],
    )

    // One case of every kind the filters and rules tell apart, numbered in this order.
    await seed({
      title: 'B high near miss',
      reporter: 'reporter',
      classCode: 'B',
      severity: 'high',
      category: 'near_miss',
    })
    await seed({
      title: 'MC office equipment',
      reporter: 'office',
      classCode: 'A',
      category: 'equipment',
    })
    await seed({
      title: 'MC restricted',
      reporter: 'leader',
      classCode: 'A',
      audience: 'restricted',
      severity: 'critical',
      category: 'other',
    })
    await seed({
      title: 'Affected low',
      reporter: 'leader',
      severity: 'low',
      category: 'other',
      affected: 'affected',
    })
    await seed({
      title: 'Closed high',
      reporter: 'reporter',
      severity: 'high',
      category: 'near_miss',
      stage: 'closed',
    })
    await seed({
      title: 'Handling no category',
      reporter: 'gone',
      stage: 'in_progress',
      owner: 'outsider',
    })
    await seed({
      title: 'Cancelled',
      reporter: 'reporter',
      category: 'other',
      stage: 'cancelled',
    })
    await seed({
      school: b,
      title: 'Other school',
      reporter: 'otherLeader',
      owner: 'otherLeader',
      category: 'other',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const steps = {
    new: 'reported',
    in_progress: 'handling',
    closed: 'closed',
    cancelled: 'cancelled',
  } as const

  function member(name: string): string {
    const id = members[name]
    if (!id) throw new Error(`no member ${name}`)
    return id
  }

  // Rows on the owner connection, as a case looks to the list: the spine and its people.
  async function seed(input: {
    school?: { id: string }
    title: string
    reporter: string
    owner?: string
    classCode?: string
    severity?: string
    category?: string
    audience?: string
    stage?: keyof typeof steps
    affected?: string
    createdAt?: string
  }): Promise<number> {
    const school = input.school ?? a
    const stage = input.stage ?? 'new'
    number += 1
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, severity,
         owner_member_id, class_code, closed_at, audience, category, created_at)
       values ($1, 'deviation', $2, $3, $4, $5, $6, $7, $8,
         case when $4 in ('closed', 'cancelled') then now() end, $9, $10, $11)
       returning id`,
      [
        school.id,
        number,
        input.title,
        stage,
        steps[stage],
        input.severity ?? null,
        member(input.owner ?? (school === a ? 'leader' : 'otherLeader')),
        input.classCode ?? null,
        input.audience ?? 'standard',
        input.category ?? null,
        input.createdAt ?? new Date().toISOString(),
      ],
    )
    const caseId = rows[0]?.id
    const person = (name: string, role: string) =>
      dbs.owner.query(
        `insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, $4)`,
        [school.id, caseId, member(name), role],
      )
    await person(input.reporter, 'reporter')
    if (input.affected) await person(input.affected, 'affected')
    return number
  }

  async function list(
    name: string,
    filters: Partial<Record<keyof CaseListFilters, unknown>> = {},
    options: { after?: number; limit?: number; slug?: string } = {},
  ) {
    const user = users[name]
    if (!user) throw new Error(`no user ${name}`)
    const r = await withSchool(
      dbs.app.db,
      { userId: user, slug: options.slug ?? a.slug },
      (tx) =>
        listCases(tx, {
          type: 'deviation',
          filters: parseFilters(filters),
          after: options.after,
          limit: options.limit ?? 50,
        }),
    )
    if (!r.ok) throw new Error(`cannot open school: ${r.error}`)
    return r.value
  }

  const titles = async (...args: Parameters<typeof list>) =>
    (await list(...args)).cases.map((c) => c.title)

  it('gives the faglig leder every open deviation of the school, newest first (AC-13)', async () => {
    expect(await titles('leader')).toEqual([
      'Handling no category',
      'Affected low',
      'MC restricted',
      'MC office equipment',
      'B high near miss',
    ])
    expect(await titles('leader', { status: 'all' })).toHaveLength(7)
  })

  it('gives a teacher only what they report, own or are on (AC-15)', async () => {
    expect(await titles('reporter', { status: 'all' })).toEqual([
      'Cancelled',
      'Closed high',
      'B high near miss',
    ])
    expect(await titles('affected', { status: 'all' })).toEqual([
      'Affected low',
    ])
    expect(await titles('outsider', { status: 'all' })).toEqual([
      'Handling no category',
    ])
  })

  it('gives a deputy their area too, but not a restricted case there (AC-15)', async () => {
    expect(await titles('deputy', { status: 'all' })).toEqual([
      'MC office equipment',
    ])
  })

  it('gives office only their own (AC-15)', async () => {
    expect(await titles('office', { status: 'all' })).toEqual([
      'MC office equipment',
    ])
  })

  it('never lists another school, whose leader sees only their own', async () => {
    expect(
      await titles('otherLeader', { status: 'all' }, { slug: b.slug }),
    ).toEqual(['Other school'])
  })

  it('filters by stage: in progress, closed, cancelled', async () => {
    expect(await titles('leader', { status: 'new' })).toHaveLength(4)
    expect(await titles('leader', { status: 'in_progress' })).toEqual([
      'Handling no category',
    ])
    expect(await titles('leader', { status: 'closed' })).toEqual([
      'Closed high',
    ])
    expect(await titles('leader', { status: 'cancelled' })).toEqual([
      'Cancelled',
    ])
  })

  it('filters by any number of levels, "Ikke satt" included (AC-14)', async () => {
    expect(
      await titles('leader', { status: 'all', severity: ['high', 'critical'] }),
    ).toEqual(['Closed high', 'MC restricted', 'B high near miss'])
    expect(
      await titles('leader', { status: 'all', severity: ['_none'] }),
    ).toEqual(['Cancelled', 'Handling no category', 'MC office equipment'])
    expect(
      await titles('leader', { status: 'all', severity: ['low', '_none'] }),
    ).toEqual([
      'Cancelled',
      'Handling no category',
      'Affected low',
      'MC office equipment',
    ])
  })

  it('filters by class and category, with the none sentinel (AC-14)', async () => {
    expect(await titles('leader', { classCode: 'A' })).toEqual([
      'MC restricted',
      'MC office equipment',
    ])
    expect(await titles('leader', { classCode: '_none' })).toEqual([
      'Handling no category',
      'Affected low',
    ])
    expect(await titles('leader', { category: '_none' })).toEqual([
      'Handling no category',
    ])
    expect(
      await titles('leader', { category: 'near_miss', status: 'all' }),
    ).toEqual(['Closed high', 'B high near miss'])
  })

  it('combines every filter, and still only within what RLS shows (AC-14, AC-16)', async () => {
    const filters = {
      status: 'all',
      severity: ['high', 'critical'],
      classCode: 'A',
      category: 'other',
    }
    expect(await titles('leader', filters)).toEqual(['MC restricted'])
    // The deputy holds the area, but the restricted case stays out of every filter.
    expect(await titles('deputy', filters)).toEqual([])
    expect(
      await titles('reporter', {
        status: 'all',
        severity: ['high'],
        category: 'near_miss',
      }),
    ).toEqual(['Closed high', 'B high near miss'])
  })

  it('pages by number and returns each row once across "Vis flere" (AC-13)', async () => {
    const all = await list('leader', { status: 'all' })
    const seen: string[] = []
    let after: number | undefined
    for (let i = 0; i < 10; i += 1) {
      const page = await list('leader', { status: 'all' }, { after, limit: 2 })
      seen.push(...page.cases.map((c) => c.title))
      expect(page.cases.length).toBeLessThanOrEqual(2)
      after = page.next
      if (after === undefined) break
    }
    expect(seen).toEqual(all.cases.map((c) => c.title))
    expect(new Set(seen).size).toBe(seen.length)
    expect(all.next).toBeUndefined()
  })

  it('pages within a filter and a teacher view alike', async () => {
    const first = await list('reporter', { status: 'all' }, { limit: 2 })
    expect(first.cases.map((c) => c.title)).toEqual([
      'Cancelled',
      'Closed high',
    ])
    const second = await list(
      'reporter',
      { status: 'all' },
      { limit: 2, after: first.next },
    )
    expect(second.cases.map((c) => c.title)).toEqual(['B high near miss'])
    expect(second.next).toBeUndefined()
  })

  it('carries each row’s full target and names: every person, the area, and none for the anonymised', async () => {
    const { cases } = await list('leader', { status: 'all' })
    const affected = cases.find((c) => c.title === 'Affected low')
    expect(affected?.people).toEqual([
      { memberId: member('leader'), role: 'reporter' },
      { memberId: member('affected'), role: 'affected' },
    ])
    expect(affected?.reporterName).toBe('Test Testesen')
    const mc = cases.find((c) => c.title === 'MC office equipment')
    expect(mc).toMatchObject({ area: 'mc', classLabel: 'Klasse A' })
    const handling = cases.find((c) => c.title === 'Handling no category')
    expect(handling).toMatchObject({
      reporterName: undefined,
      ownerName: 'Test Testesen',
      category: undefined,
      severity: undefined,
    })
  })

  it('narrows to "Gjelder meg": owned, or on the case as affected or controller (spec 0019, AC-12)', async () => {
    const involving = async (viewer: string, memberId: string) => {
      const r = await withSchool(
        dbs.app.db,
        { userId: users[viewer] ?? '', slug: a.slug },
        (tx) =>
          listCases(tx, {
            type: 'deviation',
            filters: {
              ...parseFilters({ status: 'all' }),
              involvingMemberId: memberId,
            },
            after: undefined,
            limit: 50,
          }),
      )
      if (!r.ok) throw new Error(r.error)
      return r.value.cases.map((c) => c.title)
    }
    expect(await involving('leader', member('outsider'))).toEqual([
      'Handling no category',
    ])
    expect(await involving('affected', member('affected'))).toEqual([
      'Affected low',
    ])
    // Reporting a case alone is not being on it.
    expect(await involving('reporter', member('reporter'))).toEqual([])
  })

  it('tells an empty school from a filter with no match, under RLS', async () => {
    const inSchool = (name: string, slug: string) =>
      withSchool(dbs.app.db, { userId: users[name] ?? '', slug }, (tx) =>
        anyCases(tx, { type: 'deviation' }),
      )
    expect(await inSchool('leader', a.slug)).toEqual({ ok: true, value: true })
    expect(await inSchool('emptyLeader', empty.slug)).toEqual({
      ok: true,
      value: false,
    })
  })
})

// Spec 0019, AC-12: the follow up list's filters and presets as SQL under RLS, on a fixed Oslo
// day passed in as a value (never the database clock).
describe.skipIf(!testEnv)('the follow up list on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let other: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const roles: Record<string, MemberRole> = {}
  let number = 0
  // Friday 30 October 2026 in Oslo; the week runs through Friday 6 November.
  const today = '2026-10-30'

  const steps = {
    open: 'new',
    in_progress: 'in_progress',
    for_control: 'in_progress',
    closed: 'closed',
    cancelled: 'cancelled',
  } as const

  function member(name: string): string {
    const id = members[name]
    if (!id) throw new Error(`no member ${name}`)
    return id
  }

  async function seed(input: {
    school?: { id: string }
    title: string
    owner: string
    dueOn: string
    step?: keyof typeof steps
    category?: string
    classCode?: string
    affected?: string
    controller?: string
  }): Promise<void> {
    const at = input.school ?? school
    const step = input.step ?? 'open'
    number += 1
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id,
         class_code, closed_at, audience, category, due_on)
       values ($1, 'follow_up', $2, $3, $4, $5, $6, $7,
         case when $4 in ('closed', 'cancelled') then now() end, 'standard', $8, $9)
       returning id`,
      [
        at.id,
        number,
        input.title,
        steps[step],
        step,
        member(input.owner),
        input.classCode ?? null,
        input.category ?? null,
        input.dueOn,
      ],
    )
    const caseId = rows[0]?.id
    const person = (name: string, role: string) =>
      dbs.owner.query(
        `insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, $4)`,
        [at.id, caseId, member(name), role],
      )
    await person(at === school ? 'leader' : 'otherLeader', 'reporter')
    if (input.affected) await person(input.affected, 'affected')
    if (input.controller) await person(input.controller, 'controller')
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    other = await fx.school()
    const cast = {
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      owner: 'teacher',
      affected: 'teacher',
      outsider: 'teacher',
      office: 'office',
    } as const
    for (const [name, role] of Object.entries(cast)) {
      users[name] = await fx.user()
      roles[name] = role
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    users.otherLeader = await fx.user()
    roles.otherLeader = 'faglig_leder'
    members.otherLeader = await fx.member({
      schoolId: other.id,
      userId: users.otherLeader,
      role: 'faglig_leder',
    })
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [school.id, members.deputy],
    )

    // TIL-1 to TIL-9, numbered in this order; the list shows them newest first.
    await seed({
      title: 'Overdue open',
      owner: 'owner',
      dueOn: '2026-10-20',
      category: 'training_guidance',
      affected: 'affected',
    })
    await seed({
      title: 'Week in progress',
      owner: 'owner',
      dueOn: '2026-11-03',
      step: 'in_progress',
      category: 'equipment',
    })
    await seed({
      title: 'In control overdue',
      owner: 'owner',
      dueOn: '2026-10-25',
      step: 'for_control',
      controller: 'office',
    })
    await seed({
      title: 'Closed overdue',
      owner: 'owner',
      dueOn: '2026-10-01',
      step: 'closed',
    })
    await seed({ title: 'Leader far', owner: 'leader', dueOn: '2026-12-24' })
    await seed({
      title: 'MC last week day',
      owner: 'leader',
      dueOn: '2026-11-06',
      classCode: 'A',
    })
    await seed({
      title: 'Day after the week',
      owner: 'leader',
      dueOn: '2026-11-07',
      affected: 'outsider',
    })
    await seed({
      title: 'Due today',
      owner: 'affected',
      dueOn: '2026-10-30',
      step: 'in_progress',
    })
    await seed({
      title: 'Cancelled in the week',
      owner: 'leader',
      dueOn: '2026-11-01',
      step: 'cancelled',
    })
    await seed({
      school: other,
      title: 'Other school overdue',
      owner: 'otherLeader',
      dueOn: '2026-10-01',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  // The list as the server function runs it: the URL's filters, through core, for this viewer.
  async function titles(
    name: string,
    raw: Record<string, unknown> = {},
    slug = school.slug,
  ): Promise<string[]> {
    const role = roles[name]
    if (!role) throw new Error(`no role for ${name}`)
    const filters = followUpCaseListFilters(
      followUpListFilters.parse(raw),
      { memberId: member(name), role },
      today,
    )
    const r = await withSchool(
      dbs.app.db,
      { userId: users[name] ?? '', slug },
      (tx) =>
        listCases(tx, {
          type: 'follow_up',
          filters,
          after: undefined,
          limit: 50,
        }),
    )
    if (!r.ok) throw new Error(`cannot open school: ${r.error}`)
    return r.value.cases.map((c) => c.title)
  }

  const preset = (name: string, key: string) => {
    const found = followUpListPresets(roles[name] ?? 'teacher').find(
      (p) => p.key === key,
    )
    if (!found) throw new Error(`no preset ${key}`)
    return found.filters
  }

  it('gives the faglig leder every open follow up by default, never another school’s', async () => {
    expect(await titles('leader')).toEqual([
      'Due today',
      'Day after the week',
      'MC last week day',
      'Leader far',
      'In control overdue',
      'Week in progress',
      'Overdue open',
    ])
    expect(await titles('otherLeader', {}, other.slug)).toEqual([
      'Other school overdue',
    ])
  })

  it('gives each other role only what RLS shows them, "Gjelder meg" by default', async () => {
    expect(await titles('owner')).toEqual([
      'In control overdue',
      'Week in progress',
      'Overdue open',
    ])
    expect(await titles('owner', { status: 'all' })).toEqual([
      'Closed overdue',
      'In control overdue',
      'Week in progress',
      'Overdue open',
    ])
    // Owner of one, affected on another.
    expect(await titles('affected')).toEqual(['Due today', 'Overdue open'])
    // "Alle" for a teacher is still only what RLS shows them.
    expect(await titles('affected', { involving: 'alle' })).toEqual([
      'Due today',
      'Overdue open',
    ])
    expect(await titles('outsider')).toEqual(['Day after the week'])
    // Office controls one and sees only that.
    expect(await titles('office')).toEqual(['In control overdue'])
    // The deputy sees their area's case, and "Alle" is their default as a leader.
    expect(await titles('deputy')).toEqual(['MC last week day'])
    expect(await titles('deputy', { involving: 'meg' })).toEqual([])
  })

  it('"Forfalt" lists exactly the open follow ups due before today in Oslo', async () => {
    expect(await titles('leader', { due: 'overdue' })).toEqual([
      'In control overdue',
      'Overdue open',
    ])
    // A closed follow up is never overdue, whatever the status filter says.
    expect(await titles('leader', { due: 'overdue', status: 'all' })).toEqual([
      'In control overdue',
      'Overdue open',
    ])
    expect(
      await titles('leader', { due: 'overdue', status: 'closed' }),
    ).toEqual([])
  })

  it('"Neste 7 dager" runs from today through 7 days on, open follow ups only', async () => {
    expect(await titles('leader', { due: 'week' })).toEqual([
      'Due today',
      'MC last week day',
      'Week in progress',
    ])
    expect(await titles('leader', { due: 'week', status: 'all' })).toEqual([
      'Due today',
      'MC last week day',
      'Week in progress',
    ])
    expect(await titles('deputy', { due: 'week' })).toEqual([
      'MC last week day',
    ])
  })

  it('"Til kontroll" is the step, not the whole in progress stage', async () => {
    expect(await titles('leader', { status: 'for_control' })).toEqual([
      'In control overdue',
    ])
    expect(await titles('leader', { status: 'in_progress' })).toEqual([
      'Due today',
      'In control overdue',
      'Week in progress',
    ])
    expect(await titles('leader', { status: 'new' })).toEqual([
      'Day after the week',
      'MC last week day',
      'Leader far',
      'Overdue open',
    ])
  })

  it('"Ansvarlig" narrows to the viewer or to one member', async () => {
    expect(await titles('leader', { owner: 'meg' })).toEqual([
      'Day after the week',
      'MC last week day',
      'Leader far',
    ])
    expect(await titles('leader', { owner: member('owner') })).toEqual([
      'In control overdue',
      'Week in progress',
      'Overdue open',
    ])
    expect(await titles('owner', { owner: 'meg' })).toEqual([
      'In control overdue',
      'Week in progress',
      'Overdue open',
    ])
    // Another owner's id still shows only what RLS lets the teacher see.
    expect(await titles('affected', { owner: member('owner') })).toEqual([
      'Overdue open',
    ])
  })

  it('"Hva slags" takes a category or "Ikke satt"', async () => {
    expect(await titles('leader', { category: 'equipment' })).toEqual([
      'Week in progress',
    ])
    expect(await titles('leader', { category: '_none' })).toEqual([
      'Due today',
      'Day after the week',
      'MC last week day',
      'Leader far',
      'In control overdue',
    ])
  })

  it('combines every filter, and still only within what RLS shows', async () => {
    const filters = {
      owner: member('owner'),
      due: 'overdue',
      category: 'training_guidance',
      involving: 'alle',
    }
    expect(await titles('leader', filters)).toEqual(['Overdue open'])
    expect(await titles('affected', filters)).toEqual(['Overdue open'])
    expect(await titles('outsider', filters)).toEqual([])
    expect(
      await titles('leader', {
        status: 'for_control',
        due: 'overdue',
        owner: member('owner'),
      }),
    ).toEqual(['In control overdue'])
    expect(
      await titles('leader', { status: 'for_control', due: 'week' }),
    ).toEqual([])
  })

  it('runs each preset: "Forfalt", "Mine" and "Til kontroll" per role', async () => {
    expect(await titles('leader', preset('leader', 'overdue'))).toEqual([
      'In control overdue',
      'Overdue open',
    ])
    expect(await titles('owner', preset('owner', 'overdue'))).toEqual([
      'In control overdue',
      'Overdue open',
    ])
    expect(await titles('affected', preset('affected', 'mine'))).toEqual([
      'Due today',
    ])
    // A leader sees every follow up in control; a non-leader only those they control.
    expect(await titles('leader', preset('leader', 'control'))).toEqual([
      'In control overdue',
    ])
    expect(await titles('office', preset('office', 'control'))).toEqual([
      'In control overdue',
    ])
    // The owner sees the case, but does not control it.
    expect(await titles('owner', preset('owner', 'control'))).toEqual([])
    expect(
      await titles('leader', { status: 'for_control', controller: 'meg' }),
    ).toEqual([])
    // `kontroll=meg` holds only with "Til kontroll" as the status, since no filter shows it.
    expect(await titles('leader', { controller: 'meg' })).toEqual(
      await titles('leader'),
    )
  })

  it('falls back to the defaults on values it does not know', async () => {
    expect(
      await titles('leader', {
        status: 'gammel',
        due: 'igår',
        owner: 'noen',
        controller: 'deg',
        category: 'near_miss',
      }),
    ).toEqual(await titles('leader'))
  })
})
