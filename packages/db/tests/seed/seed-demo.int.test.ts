import { osloDay } from '@gront-lys/core/oslo'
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

  // Cases nine to fourteen are spec 0021's TEA deviations, one at each step: each has its create
  // and its report (two events), then a section save and a move per step it was worked through
  // (two more each: 0, 2, 4, 6, 8 and 10), and the closed one also its derived due date ending with
  // the correction (`due_changed`) and its shared final report entry (two), 45 events in all.
  // Case fifteen is spec 0026's hospitering: its create, its two people and its plan, then the
  // move to `observed` and the observation (six events).
  it('fills in the demo, and a second run adds nothing (AC-2, AC-4 to AC-10)', async () => {
    const first = await seed()
    if (!first.ok) throw new Error(first.error)
    expect(first.value.added).toMatchObject({
      schools: 6,
      'system admins': 2,
      cases: 15,
      'two factor': 6,
      'plan lines': 3,
    })
    const after = await counts()
    expect(after).toEqual({
      schools: 6,
      members: 16,
      admins: 2,
      cases: 15,
      events: 74,
      cards: 11,
      authorisations: 20,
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
    expect(again.value.added['plan lines'] ?? 0).toBe(0)
    expect(await counts()).toEqual(before)
  })

  it('gives Nord a faglig leder’s hospitering with the observation written (spec 0026)', async () => {
    const { rows } = await dbs.owner.query(
      `select c.step, c.category, c.audience,
         (select array_agg(p.role order by p.role) from case_person p
           where p.case_id = c.id) as roles,
         (select array_agg(x.section_key order by x.section_key) from case_section x
           where x.case_id = c.id) as sections
       from case_file c join school s on s.id = c.school_id
       where s.slug = 'trafikkskole-nord' and c.type = 'hospitering'`,
    )
    expect(rows).toEqual([
      {
        step: 'observed',
        category: 'leader',
        audience: 'standard',
        roles: ['observed', 'observer', 'reporter'],
        sections: ['observation', 'plan'],
      },
    ])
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

  it('gives Nord this year’s plan with a line per teacher and one guidance (spec 0025)', async () => {
    const { rows } = await dbs.owner.query(
      `select p.year, m.given_name as teacher, l.kind, l.source,
         (select count(*)::int from plan_execution e where e.line_id = l.id) as executions
       from annual_plan p
       join school s on s.id = p.school_id
       join plan_line l on l.plan_id = p.id
       join member m on m.id = l.member_id
       where s.slug = 'trafikkskole-nord'
       order by m.given_name`,
    )
    const year = Number(osloDay(now).slice(0, 4))
    expect(rows).toEqual([
      {
        year,
        teacher: 'Anders',
        kind: 'both',
        source: 'by_hand',
        executions: 1,
      },
      {
        year,
        teacher: 'Maria',
        kind: 'control',
        source: 'by_hand',
        executions: 0,
      },
      {
        year,
        teacher: 'Per',
        kind: 'guidance',
        source: 'by_hand',
        executions: 0,
      },
    ])
  })

  it('gives a Nord teacher a follow up from the faglig leder, due ahead (spec 0019)', async () => {
    const { rows } = await dbs.owner.query(
      // Today in Europe/Oslo from the seed's own clock, never the database clock.
      `select c.number, c.step, c.due_on > $1::date as ahead, u.email as owner
       from case_file c
       join school s on s.id = c.school_id
       join member m on m.id = c.owner_member_id
       join "user" u on u.id = m.user_id
       where s.slug = 'trafikkskole-nord' and c.type = 'follow_up'`,
      [osloDay(now)],
    )
    expect(rows).toEqual([
      { number: 1, step: 'open', ahead: true, owner: 'anders@example.no' },
    ])
  })

  it('walks the Nord TEA deviations on the short path, the fix handed to the office (spec 0035)', async () => {
    const { rows } = await dbs.owner.query(
      `select c.number, c.step, u.email as corrector
       from case_file c
       join school s on s.id = c.school_id
       left join case_person p on p.case_id = c.id and p.role = 'corrector'
       left join member m on m.id = p.member_id
       left join "user" u on u.id = m.user_id
       where s.slug = 'trafikkskole-nord' and c.type = 'tea_deviation'
       order by c.number`,
    )
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          step: 'correcting',
          corrector: 'line@example.no',
        }),
        expect.objectContaining({ step: 'verifying', corrector: null }),
        expect.objectContaining({ step: 'closed', corrector: null }),
      ]),
    )
  })

  it('lands Nord cases in every inbox group, written as their reporters (AC-9)', async () => {
    const { rows } = await dbs.owner.query<{
      step: string
      overdue: boolean
      reporter: string
    }>(
      // Today in Europe/Oslo from the seed's own clock, never the database clock.
      `select c.step, c.due_on < $1::date as overdue, u.email as reporter
       from case_file c
       join school s on s.id = c.school_id
       join case_person p on p.case_id = c.id and p.role = 'reporter'
       join member m on m.id = p.member_id
       join "user" u on u.id = m.user_id
       where s.slug = 'trafikkskole-nord' and c.type = 'deviation'
       order by c.number`,
      [osloDay(now)],
    )
    expect(rows.map((r) => r.step)).toEqual([
      'reported',
      'handling',
      'handling',
      'closed',
      'reported',
    ])
    expect(rows[1]?.overdue).toBe(true)
    expect(rows[0]?.reporter).toBe('anders@example.no')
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
    expect(result.value.classes.map((c) => [c.code, c.tone])).toEqual([
      ['A', 'warning'],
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
    expect(gapsOf('Per')).toContain('approval_period_missing')
    expect(
      gapsOf('Silje').filter((k) => k.startsWith('continuing_education')),
    ).toEqual([])
  })
})
