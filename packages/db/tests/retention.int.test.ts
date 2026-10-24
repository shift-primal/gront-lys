import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { globalTablesWithSchoolId } from '../src/catalog.ts'
import {
  anonymiseLeavers,
  purgeClosedSchools,
  purgeOrder,
} from '../src/retention.ts'
import { demoAccounts } from '../src/seed/demo-data.ts'
import { demoSlugs, seedDemo } from '../src/seed/seed-demo.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0024: the nightly retention on the owner connection.
describe.skipIf(!testEnv)('retention (spec 0024)', () => {
  let dbs: TestDbs
  let fx: Fixture
  const now = new Date('2026-10-18T12:00:00Z')

  // The demo seed refuses a database holding other schools, so it runs before the fixture's.
  let seeded = false
  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    if (!testEnv) return
    const result = await seedDemo({
      ownerUrl: testEnv.TEST_DATABASE_URL_UNPOOLED,
      appUrl: testEnv.TEST_DATABASE_URL,
      demoPassword: 'passord-for-utvikling',
      authSecret: 'en-hemmelighet-bare-for-tester-0123456789',
      now: new Date(),
    })
    seeded = result.ok
  })

  afterAll(async () => {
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

  async function memberRow(id: string) {
    const { rows } = await dbs.owner.query<{
      user_id: string | null
      given_name: string | null
      family_name: string | null
      anonymised_at: Date | null
    }>(
      'select user_id, given_name, family_name, anonymised_at from member where id = $1',
      [id],
    )
    return rows[0]
  }

  async function cardRows(memberId: string): Promise<number> {
    const { rows } = await dbs.owner.query<{ n: number }>(
      `select (select count(*) from teacher_profile where member_id = $1)
            + (select count(*) from teacher_competence where member_id = $1) as n`,
      [memberId],
    )
    return Number(rows[0]?.n)
  }

  it('lists every school owned table in the purge order (AC-7)', async () => {
    const { rows } = await dbs.owner.query<{ table_name: string }>(
      `select c.table_name from information_schema.columns c
         join information_schema.tables t using (table_schema, table_name)
        where c.table_schema = 'public' and c.column_name = 'school_id'
          and t.table_type = 'BASE TABLE'`,
    )
    const owned = rows
      .map((r) => r.table_name)
      .filter((t) => !globalTablesWithSchoolId.includes(t))
    expect([...purgeOrder].sort()).toEqual(owned.sort())
  })

  it('pseudonymises a leaver after their five years, in an open or closed school (AC-5, AC-6)', async () => {
    const open = await fx.school()
    const closed = await fx.school('closed')
    const due = await fx.member({
      schoolId: open.id,
      userId: await fx.user(),
      status: 'deactivated',
      deactivatedAt: new Date('2020-03-14T10:00:00Z'),
    })
    const dueClosed = await fx.member({
      schoolId: closed.id,
      status: 'deactivated',
      deactivatedAt: new Date('2019-06-01T10:00:00Z'),
    })
    // 31 December 2031 is still inside the five years.
    const notYet = await fx.member({
      schoolId: open.id,
      status: 'deactivated',
      deactivatedAt: new Date('2026-03-14T10:00:00Z'),
    })
    const active = await fx.member({
      schoolId: open.id,
      userId: await fx.user(),
    })
    for (const id of [due, notYet]) {
      await dbs.owner.query(
        `insert into teacher_profile (school_id, member_id, mobile) values ($1, $2, '91234567')`,
        [open.id, id],
      )
      await dbs.owner.query(
        `insert into teacher_competence (school_id, member_id, kind, valid_from)
         values ($1, $2, 'teacher_training', '2019-01-01')`,
        [open.id, id],
      )
    }

    // Report only: counts, writes nothing.
    expect(
      await anonymiseLeavers(dbs.owner, { now, apply: false }),
    ).toBeGreaterThanOrEqual(2)
    expect((await memberRow(due))?.given_name).toBe('Test')
    expect(await cardRows(due)).toBe(2)

    await anonymiseLeavers(dbs.owner, { now, apply: true })
    for (const id of [due, dueClosed]) {
      expect(await memberRow(id)).toEqual({
        user_id: null,
        given_name: null,
        family_name: null,
        anonymised_at: now,
      })
    }
    expect(await cardRows(due)).toBe(0)
    expect((await memberRow(notYet))?.given_name).toBe('Test')
    expect(await cardRows(notYet)).toBe(2)
    expect((await memberRow(active))?.anonymised_at).toBeNull()

    // A second run finds nothing more of these.
    await anonymiseLeavers(dbs.owner, { now, apply: true })
    expect((await memberRow(due))?.anonymised_at).toEqual(now)
  })

  it('purges a closed school after its five years, every table, and keeps one not yet due (AC-7)', async () => {
    expect(seeded).toBe(true)
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from school where slug = $1',
      [demoSlugs[0]],
    )
    const demo = rows[0]?.id
    if (!demo) throw new Error('no demo school')
    // Some account lands on it, so its last school must be cleared first.
    await dbs.owner.query(
      `update "user" set last_school_id = $1
        where id = (select user_id from member where school_id = $1 and user_id is not null limit 1)`,
      [demo],
    )
    // Printouts point at the plan and a case (spec 0036, AC-15): `audit_event` goes first.
    const printed = await dbs.owner.query(
      `insert into audit_event (school_id, actor_member_id, kind, session_id, subject_plan_id,
         subject_case_id, with_notes)
       select $1, m.id, k.kind, gen_random_uuid(),
         case when k.kind = 'plan_printed' then (select id from annual_plan where school_id = $1 limit 1) end,
         case when k.kind = 'case_printed' then (select id from case_file where school_id = $1 limit 1) end,
         case when k.kind = 'case_printed' then true end
       from (select id from member where school_id = $1 and role = 'faglig_leder' limit 1) m,
         (values ('plan_printed'), ('case_printed')) k(kind)`,
      [demo],
    )
    expect(printed.rowCount).toBe(2)
    await dbs.owner.query(
      `update school set status = 'closed', closed_at = '2020-05-01T10:00:00Z' where id = $1`,
      [demo],
    )
    const recent = await fx.school('closed')

    const counts = async (schoolId: string) => {
      let total = 0
      for (const table of purgeOrder) {
        const { rows: r } = await dbs.owner.query<{ n: string }>(
          `select count(*) as n from ${table} where school_id = $1`,
          [schoolId],
        )
        total += Number(r[0]?.n)
      }
      return total
    }
    const before = await counts(demo)
    expect(before).toBeGreaterThan(0)

    expect(
      (await purgeClosedSchools(dbs.owner, { now, apply: false })).purged,
    ).toContain(demo)
    expect(await counts(demo)).toBe(before)

    const { purged, failed } = await purgeClosedSchools(dbs.owner, {
      now,
      apply: true,
    })
    expect(failed).toEqual([])
    expect(purged).toContain(demo)
    expect(purged).not.toContain(recent.id)
    expect(await counts(demo)).toBe(0)
    const { rows: left } = await dbs.owner.query(
      'select 1 from school where id = $1',
      [demo],
    )
    expect(left).toEqual([])
    const { rows: kept } = await dbs.owner.query(
      'select 1 from school where id = $1',
      [recent.id],
    )
    expect(kept).toHaveLength(1)
  })
})
