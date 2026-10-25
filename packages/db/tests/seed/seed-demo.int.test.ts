import { addDays, osloDay } from '@gront-lys/core/oslo'
import { readiness } from '@gront-lys/core/readiness'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readReadinessFacts } from '../../src/readiness.ts'
import { demoAccounts } from '../../src/seed/demo-data.ts'
import { demoSlugs, seedDemo } from '../../src/seed/seed-demo.ts'
import { withSchool } from '../../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

const demoPassword = 'passord-for-utvikling'

describe.skipIf(!testEnv)('the demo seed (spec 0017)', () => {
  let dbs: TestDbs
  let fx: Fixture
  // One clock for the whole file: the seed stamps with it and every check compares to it, never
  // the database clock (issue 134).
  const now = new Date()

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    // Everything the seed made goes the way the fixture's own rows go.
    const { rows: schools } = await dbs.owner.query<{ id: string }>(
      'select id from school where slug = any ($1)',
      [demoSlugs],
    )
    for (const { id } of schools) fx.adoptSchool(id)
    const { rows: users } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = any ($1)',
      [demoAccounts.map((a) => a.email)],
    )
    for (const { id } of users) fx.adopt(id)
    await fx?.cleanup()
    await dbs?.end()
  })

  function seed(at = now) {
    if (!testEnv) throw new Error('no test database')
    return seedDemo({
      ownerUrl: testEnv.TEST_DATABASE_URL_UNPOOLED,
      appUrl: testEnv.TEST_DATABASE_URL,
      demoPassword,
      authSecret: 'en-hemmelighet-bare-for-tester-0123456789',
      now: at,
    })
  }

  async function counts() {
    const { rows } = await dbs.owner.query<Record<string, number>>(
      `select
         (select count(*)::int from school where slug = any ($1)) as schools,
         (select count(*)::int from member m join school s on s.id = m.school_id
           where s.slug = any ($1)) as members,
         (select count(*)::int from system_admin a join "user" u on u.id = a.user_id
           where u.email like '%@example.no') as admins,
         (select count(*)::int from case_file c join school s on s.id = c.school_id
           where s.slug = any ($1)) as cases,
         (select count(*)::int from case_event e join school s on s.id = e.school_id
           where s.slug = any ($1)) as events,
         (select count(*)::int from teacher_profile t join school s on s.id = t.school_id
           where s.slug = any ($1)) as cards,
         (select count(*)::int from class_authorisation a join school s on s.id = a.school_id
           where s.slug = any ($1)) as authorisations,
         (select count(*)::int from two_factor f join "user" u on u.id = f.user_id
           where u.email = any ($2)) as two_factor`,
      [demoSlugs, demoAccounts.map((a) => a.email)],
    )
    return rows[0]
  }

  it('refuses a database holding a school it did not make, writing nothing (AC-1)', async () => {
    const other = await fx.school()
    expect(await seed()).toEqual({ ok: false, error: 'foreign_schools' })
    expect((await counts())?.schools).toBe(0)
    await dbs.owner.query('delete from school where id = $1', [other.id])
  })

  // Nord's story (spec 0039) depends on the day it runs (a step after today is not written), so
  // only the fixed parts are exact; the second run must match the first, row for row.
  it('fills in the demo, and a second run adds nothing (AC-2, AC-4 to AC-10)', async () => {
    const first = await seed()
    if (!first.ok) throw new Error(first.error)
    expect(first.value.added).toMatchObject({
      schools: 6,
      'system admins': 2,
      'two factor': 6,
      'deputy areas': 1,
    })
    expect(first.value.added.cases).toBeGreaterThan(20)
    const after = await counts()
    expect(after).toMatchObject({
      schools: 6,
      members: 19,
      admins: 2,
      cards: 14,
      authorisations: 27,
      two_factor: 6,
    })

    const second = await seed()
    if (!second.ok) throw new Error(second.error)
    expect(Object.values(second.value.added).every((n) => n === 0)).toBe(true)
    expect(await counts()).toEqual(after)
  })

  it('runs again on another day of the year, adding nothing (AC-2)', async () => {
    // The plan's lock date comes from the day it was made, so a rerun the next day once failed
    // with id_conflict. The next day, or the day before on 31 December, keeps the plan's year.
    const day = 24 * 60 * 60 * 1000
    const next = new Date(now.getTime() + day)
    const other =
      osloDay(next).slice(0, 4) === osloDay(now).slice(0, 4)
        ? next
        : new Date(now.getTime() - day)
    const before = await counts()
    const again = await seed(other)
    if (!again.ok) throw new Error(again.error)
    expect(Object.values(again.value.added).every((n) => n === 0)).toBe(true)
    expect(await counts()).toEqual(before)
  })

  it('fills only blank school details, keeping a change made while demoing (AC-2)', async () => {
    await dbs.owner.query(
      `update school set contact_name = 'Endret i demo', legal_name = null
       where slug = 'trafikkskole-nord'`,
    )
    const again = await seed()
    if (!again.ok) throw new Error(again.error)
    const { rows } = await dbs.owner.query(
      `select contact_name, legal_name from school where slug = 'trafikkskole-nord'`,
    )
    expect(rows[0]).toEqual({
      contact_name: 'Endret i demo',
      legal_name: 'Trafikkskole Nord AS',
    })
  })

  it('closes last year’s plan at Nord with one gap reason (spec 0039, AC-6)', async () => {
    const { rows } = await dbs.owner.query(
      `select p.year, p.closed_at is not null as closed,
         count(*) filter (where l.gap_reason is not null)::int as gaps
       from annual_plan p
       join school s on s.id = p.school_id
       join plan_line l on l.plan_id = p.id
       where s.slug = 'trafikkskole-nord' and p.year = $1
       group by p.year, p.closed_at`,
      [Number(osloDay(now).slice(0, 4)) - 1],
    )
    expect(rows).toEqual([
      expect.objectContaining({ closed: true, gaps: expect.any(Number) }),
    ])
    expect(rows[0]?.gaps).toBeGreaterThanOrEqual(1)
  })

  it('makes Kristian the MC medansvarlig, and gives Silje no A (spec 0039, AC-5)', async () => {
    const { rows } = await dbs.owner.query(
      `select m.role, d.area, d.practice_confirmed_by_member_id is not null as confirmed
       from member m
       join school s on s.id = m.school_id
       join "user" u on u.id = m.user_id
       join deputy_area_assignment d on d.member_id = m.id and d.ended_on is null
       where s.slug = 'trafikkskole-nord' and u.email = 'kristian@example.no'`,
    )
    expect(rows).toEqual([{ role: 'deputy_lead', area: 'mc', confirmed: true }])
    const { rows: silje } = await dbs.owner.query(
      `select a.class_code from class_authorisation a
       join member m on m.id = a.member_id
       join school s on s.id = a.school_id
       join "user" u on u.id = m.user_id
       where s.slug = 'trafikkskole-nord' and u.email = 'silje@example.no'
       order by a.class_code`,
    )
    expect(silje.map((r) => r.class_code)).toEqual(['B', 'BE'])
    // Mats left in August: a leaver without login is deactivated (spec 0039, AC-4).
    const { rows: mats } = await dbs.owner.query(
      `select m.status from member m join school s on s.id = m.school_id
       where s.slug = 'trafikkskole-nord' and m.given_name = 'Mats'`,
    )
    expect(mats).toEqual([{ status: 'deactivated' }])
  })

  it('dates Nord’s cases on their story days, numbered in that order (spec 0039, AC-3)', async () => {
    const { rows } = await dbs.owner.query<{
      type: string
      number: number
      created: Date
      events_after: boolean
    }>(
      `select c.type, c.number, c.created_at as created,
         exists (select 1 from case_event e where e.case_id = c.id
           and e.created_at > $1) as events_after
       from case_file c join school s on s.id = c.school_id
       where s.slug = 'trafikkskole-nord'
       order by c.type, c.number`,
      [now],
    )
    // Only the two spec 0017 cases are stamped by the seed's own run.
    expect(rows.filter((r) => r.created < now).length).toBe(rows.length - 2)
    for (const type of new Set(rows.map((r) => r.type))) {
      const ofType = rows.filter((r) => r.type === type)
      const sorted = [...ofType].sort(
        (a, b) => a.created.getTime() - b.created.getTime(),
      )
      expect(ofType.map((r) => r.number)).toEqual(sorted.map((r) => r.number))
    }
    // A TEA fix is never the office's (spec 0039, AC-9).
    const { rows: office } = await dbs.owner.query(
      `select count(*)::int as n from case_person p
       join member m on m.id = p.member_id
       join school s on s.id = p.school_id
       where s.slug = 'trafikkskole-nord' and p.role = 'corrector' and m.role = 'office'`,
    )
    expect(office[0]?.n).toBe(0)
  })

  it('shows the readiness board one class of each tone at Nord (spec 0022)', async () => {
    const seeded = await seed()
    if (!seeded.ok) throw new Error(seeded.error)
    const { rows } = await dbs.owner.query<{ id: string }>(
      `select id from "user" where email = 'silje@example.no'`,
    )
    const today = osloDay(now)
    const result = await withSchool(
      dbs.app.db,
      { userId: rows[0]?.id ?? '', slug: 'trafikkskole-nord' },
      async (tx) =>
        readiness(
          (await readReadinessFacts(tx, { year: Number(today.slice(0, 4)) }))
            .facts,
          today,
        ),
    )
    if (!result.ok) throw new Error(result.error)
    // Kristian's A and A2 run to 31 December, and he is their only cover with his MC part
    // missing: "Må fikses" within 90 days of it (issue 238).
    const ending = addDays(today, 90) >= `${today.slice(0, 4)}-12-31`
    const mc = ending ? 'danger' : 'ok'
    expect(result.value.classes.map((c) => [c.code, c.tone])).toEqual([
      ['A2', mc],
      ['A', mc],
      ['B', 'ok'],
      ['B78', 'ok'],
      ['BE', 'ok'],
      ['C1', 'danger'],
    ])
    // Spec 0023: Maria's period ends this year with nothing done (no period can have ended
    // yet, tlf § 36), Anders owes his class A part this year, Per has no period end, and Silje
    // has every part.
    const { rows: people } = await dbs.owner.query<{
      id: string
      name: string
    }>(
      `select m.id, m.given_name as name from member m join school s on s.id = m.school_id
       where s.slug = 'trafikkskole-nord'`,
    )
    const gapsOf = (name: string) =>
      result.value.people
        .find((p) => p.memberId === people.find((r) => r.name === name)?.id)
        ?.gaps.map((g) => (g.part ? `${g.kind}:${g.part}` : g.kind)) ?? []
    expect(gapsOf('Maria')).toEqual(
      expect.arrayContaining([
        'health_due',
        'continuing_education_due:general',
      ]),
    )
    expect(gapsOf('Anders')).toContain('continuing_education_due:mc')
    expect(gapsOf('Kristian')).toContain('continuing_education_due:mc')
    expect(gapsOf('Per')).toContain('approval_period_missing')
    expect(
      gapsOf('Silje').filter((k) => k.startsWith('continuing_education')),
    ).toEqual([])
  })
})
