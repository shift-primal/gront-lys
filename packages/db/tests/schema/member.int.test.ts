import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mapConstraintError } from '../../src/errors.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

async function constraintOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return mapConstraintError(error)
  }
  throw new Error('expected the statement to fail')
}

describe.skipIf(!testEnv)('member constraints', () => {
  let dbs: TestDbs
  let fx: Fixture

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('rejects a reference to a member of another school through the composite key (AC-4)', async () => {
    const a = await fx.school()
    const b = await fx.school()
    const inA = await fx.member({ schoolId: a.id })
    const inB = await fx.member({ schoolId: b.id })
    const client = await dbs.owner.connect()
    try {
      await client.query('begin')
      // Stands in for any later school table that points at a member.
      await client.query(
        `create table probe_member_ref (
           school_id uuid not null,
           member_id uuid not null,
           constraint probe_member_fk foreign key (school_id, member_id) references member (school_id, id)
         )`,
      )
      await client.query('insert into probe_member_ref values ($1, $2)', [
        a.id,
        inA,
      ])
      await client.query('savepoint cross_link')

      const error = await constraintOf(
        client.query('insert into probe_member_ref values ($1, $2)', [
          a.id,
          inB,
        ]),
      )

      expect(error).toEqual({
        kind: 'invalid_reference',
        constraint: 'probe_member_fk',
      })
    } finally {
      await client.query('rollback')
      client.release()
    }
  })

  it('allows one faglig leder per school, and a handover in one transaction (AC-6)', async () => {
    const s = await fx.school()
    const first = await fx.member({ schoolId: s.id, userId: await fx.user() })
    const second = await fx.member({ schoolId: s.id, userId: await fx.user() })
    const promote = 'update member set role = $2 where id = $1'
    const c1 = await dbs.owner.connect()
    const c2 = await dbs.owner.connect()
    try {
      await c1.query('begin')
      await c2.query('begin')
      await c1.query(promote, [first, 'faglig_leder'])
      // Blocks on the unique index until the first transaction commits, then fails.
      const racing = constraintOf(c2.query(promote, [second, 'faglig_leder']))
      await c1.query('commit')

      expect(await racing).toEqual({
        kind: 'conflict',
        constraint: 'member_one_faglig_leder',
      })
      await c2.query('rollback')

      await c1.query('begin')
      await c1.query(promote, [first, 'teacher'])
      await c1.query(promote, [second, 'faglig_leder'])
      await c1.query('commit')
    } finally {
      c1.release()
      c2.release()
    }

    const { rows } = await dbs.owner.query(
      `select id from member where school_id = $1 and role = 'faglig_leder'`,
      [s.id],
    )
    expect(rows).toEqual([{ id: second }])
  })

  it('keeps a member without a login, and ties user_id to status (AC-7)', async () => {
    const s = await fx.school()
    const account = await fx.user()
    await fx.member({ schoolId: s.id })
    await fx.member({ schoolId: s.id, userId: account })
    const insert = `insert into member (school_id, user_id, given_name, family_name, role, status, anonymised_at)
      values ($1, $2, $3, $4, 'teacher', $5, $6)`

    expect(
      await constraintOf(
        dbs.owner.query(insert, [s.id, account, 'A', 'B', 'no_login', null]),
      ),
    ).toEqual({
      kind: 'check_failed',
      constraint: 'member_login_matches_status',
    })
    expect(
      await constraintOf(
        dbs.owner.query(insert, [s.id, null, 'A', 'B', 'active', null]),
      ),
    ).toEqual({
      kind: 'check_failed',
      constraint: 'member_login_matches_status',
    })
    expect(
      await constraintOf(
        dbs.owner.query(insert, [s.id, account, 'A', 'B', 'invited', null]),
      ),
    ).toEqual({ kind: 'conflict', constraint: 'member_one_per_account' })
    expect(
      await constraintOf(
        dbs.owner.query(insert, [
          s.id,
          null,
          'A',
          'B',
          'deactivated',
          new Date(),
        ]),
      ),
    ).toEqual({
      kind: 'check_failed',
      constraint: 'member_named_unless_anonymised',
    })
  })
})
