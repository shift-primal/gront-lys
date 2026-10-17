import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withSchool } from '../../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

// Spec 0019, AC-1 and AC-9: migration 0029's follow up values and the `case_link` table on the
// app role. A link is visible, insertable and deletable only when both ends are visible, and
// only a `related` link is ever deleted.
describe.skipIf(!testEnv)('case links and the follow up values', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const cases: Record<string, string> = {}
  let number = 0

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  async function newCase(input: {
    school?: { id: string }
    type?: 'deviation' | 'follow_up'
    owner: string
    reporter: string
    audience?: string
  }): Promise<string> {
    const school = input.school ?? a
    const type = input.type ?? 'deviation'
    number += 1
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id,
         audience, due_on)
       values ($1, $2, $3, 'Sak', 'new', $4, $5, $6, $7) returning id`,
      [
        school.id,
        type,
        number,
        type === 'deviation' ? 'reported' : 'open',
        input.owner,
        input.audience ?? 'standard',
        type === 'follow_up' ? '2026-12-01' : null,
      ],
    )
    const caseId = rows[0]?.id
    if (!caseId) throw new Error('no case')
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'reporter')`,
      [school.id, caseId, input.reporter],
    )
    return caseId
  }

  function as<T>(
    name: string,
    fn: Parameters<typeof withSchool<T>>[2],
    slug = a.slug,
  ) {
    return withSchool(dbs.app.db, { userId: id(users, name), slug }, fn)
  }

  const link = (from: string, to: string, kind: string) =>
    sql`insert into case_link (school_id, from_case_id, to_case_id, kind)
        values (${a.id}, ${from}, ${to}, ${kind})`

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    for (const [name, role] of [
      ['leader', 'faglig_leder'],
      ['teacher', 'teacher'],
      ['outsider', 'teacher'],
    ] as const) {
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
    const leader = id(members, 'leader')
    const teacher = id(members, 'teacher')
    // The teacher reported the deviation and owns the follow up; the restricted case is hidden.
    cases.deviation = await newCase({ owner: leader, reporter: teacher })
    cases.followUp = await newCase({
      type: 'follow_up',
      owner: teacher,
      reporter: leader,
    })
    cases.hidden = await newCase({
      owner: leader,
      reporter: leader,
      audience: 'restricted',
    })
    cases.other = await newCase({
      school: b,
      owner: id(members, 'otherLeader'),
      reporter: id(members, 'otherLeader'),
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('takes the follow up type, its steps, categories, the controller and the link events (AC-1)', async () => {
    const followUp = id(cases, 'followUp')
    await dbs.owner.query(
      `update case_file set step = 'for_control', stage = 'in_progress', category = 'documentation'
       where id = $1`,
      [followUp],
    )
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'controller')`,
      [a.id, followUp, id(members, 'leader')],
    )
    await dbs.owner.query(
      `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
       values ($1, $2, 'link_added', 'member', $3, $4)`,
      [
        a.id,
        followUp,
        id(members, 'leader'),
        { caseId: id(cases, 'deviation'), kind: 'created_from' },
      ],
    )
    // A deviation step on a follow up, or a deviation category, is no triple the registry lists.
    expect(
      await sqlState(
        dbs.owner.query(
          `update case_file set step = 'handling' where id = $1`,
          [followUp],
        ),
      ),
    ).toBe('23514')
    expect(
      await sqlState(
        dbs.owner.query(
          `update case_file set category = 'near_miss' where id = $1`,
          [followUp],
        ),
      ),
    ).toBe('23514')
    await dbs.owner.query(
      `update case_file set step = 'open', stage = 'new', category = null where id = $1`,
      [followUp],
    )
    await dbs.owner.query(
      `delete from case_person where case_id = $1 and role = 'controller'`,
      [followUp],
    )
  })

  it('lets a leader who sees both ends link them, and shows the link only to who sees both (AC-9)', async () => {
    const deviation = id(cases, 'deviation')
    const followUp = id(cases, 'followUp')
    const hidden = id(cases, 'hidden')
    const made = await as('leader', async (tx) => {
      await tx.execute(link(followUp, deviation, 'created_from'))
      await tx.execute(link(followUp, hidden, 'related'))
      return true
    })
    expect(made).toEqual({ ok: true, value: true })

    const seen = (name: string, slug = a.slug) =>
      as(
        name,
        async (tx) => {
          const { rows } = await tx.execute<{ to_case_id: string }>(
            sql`select to_case_id from case_link order by kind`,
          )
          return rows.map((r) => r.to_case_id)
        },
        slug,
      )
    expect(await seen('leader')).toEqual({
      ok: true,
      value: [deviation, hidden],
    })
    // The teacher sees the deviation and the follow up, never the restricted case or its link.
    expect(await seen('teacher')).toEqual({ ok: true, value: [deviation] })
    expect(await seen('outsider')).toEqual({ ok: true, value: [] })
    expect(await seen('otherLeader', b.slug)).toEqual({ ok: true, value: [] })
  })

  it('refuses a link to a case the member cannot see, as no row, not a key error', async () => {
    const answer = await as('teacher', (tx) =>
      sqlState(
        tx.execute(link(id(cases, 'followUp'), id(cases, 'hidden'), 'related')),
      ),
    )
    expect(answer).toEqual({ ok: true, value: '42501' })
  })

  it('deletes only a related link, never one a follow up was made from', async () => {
    const deleted = await as('leader', async (tx) => {
      const createdFrom = await tx.execute(
        sql`delete from case_link where kind = 'created_from'`,
      )
      const related = await tx.execute(
        sql`delete from case_link where kind = 'related'`,
      )
      return [createdFrom.rowCount, related.rowCount]
    })
    expect(deleted).toEqual({ ok: true, value: [0, 1] })
  })

  it('never updates a link on the app role, and gives the platform role nothing', async () => {
    const updated = await as('leader', (tx) =>
      sqlState(tx.execute(sql`update case_link set kind = 'related'`)),
    )
    expect(updated).toEqual({ ok: true, value: '42501' })
    expect(
      await sqlState(dbs.platform.pool.query('select 1 from case_link')),
    ).toBe('42501')
  })

  it('keeps a link inside one school, off itself, and once per pair', async () => {
    const deviation = id(cases, 'deviation')
    const followUp = id(cases, 'followUp')
    const insert = (from: string, to: string, kind = 'related') =>
      dbs.owner.query(
        `insert into case_link (school_id, from_case_id, to_case_id, kind)
         values ($1, $2, $3, $4)`,
        [a.id, from, to, kind],
      )
    // Another school's case, even with its correct id, fails the composite key.
    expect(await sqlState(insert(followUp, id(cases, 'other')))).toBe('23503')
    expect(await sqlState(insert(followUp, followUp))).toBe('23514')
    expect(await sqlState(insert(followUp, deviation, 'copied'))).toBe('23514')
    // The created_from link of the test before is still there.
    expect(await sqlState(insert(followUp, deviation))).toBe('23505')
  })
})
