import {
  type MemberAction,
  type MemberChange,
  memberTransition,
} from '@gront-lys/core/tenancy'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mapConstraintError } from '../../src/errors.ts'
import { member } from '../../src/schema/index.ts'
import { withSchool } from '../../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

// MemberChange uses `undefined` for "set to null"; Drizzle's `.set()` would skip it instead.
function toColumns(change: MemberChange): Partial<typeof member.$inferInsert> {
  return Object.fromEntries(
    Object.entries(change).map(([key, value]) => [key, value ?? null]),
  )
}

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

  describe('the rest of the member rules (AC-7)', () => {
    const insert = `insert into member (school_id, user_id, given_name, family_name, role, status, anonymised_at)
      values ($1, $2, $3, $4, 'teacher', $5, $6)`

    it('rejects a member without names that is not anonymised', async () => {
      const s = await fx.school()

      expect(
        await constraintOf(
          dbs.owner.query(insert, [s.id, null, null, null, 'no_login', null]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_named_unless_anonymised',
      })
    })

    it('rejects an anonymised member that keeps its login', async () => {
      const s = await fx.school()
      const account = await fx.user()

      expect(
        await constraintOf(
          dbs.owner.query(insert, [
            s.id,
            account,
            null,
            null,
            'deactivated',
            new Date(),
          ]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_login_matches_status',
      })
    })

    it('rejects an anonymised member that is still active', async () => {
      const s = await fx.school()

      expect(
        await constraintOf(
          dbs.owner.query(insert, [
            s.id,
            null,
            null,
            null,
            'active',
            new Date(),
          ]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_anonymised_is_deactivated',
      })
    })
  })

  describe('who counts as the faglig leder (AC-6)', () => {
    it('ignores a no_login or deactivated faglig leder when a new one is added', async () => {
      const s = await fx.school()
      await fx.member({ schoolId: s.id, role: 'faglig_leder' })
      await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'deactivated',
      })

      const current = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })

      expect(current).toEqual(expect.any(String))
    })

    it('counts an invited faglig leder, so a second one is rejected', async () => {
      const s = await fx.school()
      await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'invited',
      })
      const account = await fx.user()

      expect(
        await constraintOf(
          fx.member({ schoolId: s.id, userId: account, role: 'faglig_leder' }),
        ),
      ).toEqual({ kind: 'conflict', constraint: 'member_one_faglig_leder' })
    })
  })

  describe('core transitions written as the app role (state transitions, AC-7)', () => {
    const now = new Date('2026-09-25T10:00:00.123Z')
    let s: { id: string; slug: string }
    let lead: string

    beforeAll(async () => {
      s = await fx.school()
      lead = await fx.user()
      await fx.member({ schoolId: s.id, userId: lead, role: 'faglig_leder' })
    })

    it.each([
      ['invite', 'no_login'],
      ['accept', 'invited'],
      ['revoke', 'invited'],
      ['deactivate', 'active'],
      ['reactivate', 'deactivated'],
      ['anonymise', 'no_login'],
      ['anonymise', 'invited'],
      ['anonymise', 'active'],
    ] as const)(
      'stores %s from %s within every constraint',
      async (kind, from) => {
        const userId = from === 'no_login' ? undefined : await fx.user()
        const id = await fx.member({ schoolId: s.id, userId, status: from })
        const action: MemberAction =
          kind === 'invite' ? { kind, userId: await fx.user() } : { kind }
        const change = memberTransition(
          { status: from, userId, anonymisedAt: undefined },
          action,
          now,
        )
        if (!change.ok) throw new Error(`core refused ${kind} from ${from}`)

        const result = await withSchool(
          dbs.app.db,
          { userId: lead, slug: s.slug },
          (tx) =>
            tx
              .update(member)
              .set(toColumns(change.value))
              .where(eq(member.id, id))
              .returning({ status: member.status }),
        )

        expect(result).toEqual({
          ok: true,
          value: [{ status: change.value.status }],
        })
      },
    )

    it('leaves an anonymised member with no names, no login and the time passed in', async () => {
      const id = await fx.member({ schoolId: s.id, userId: await fx.user() })
      const change = memberTransition(
        { status: 'active', userId: 'linked', anonymisedAt: undefined },
        { kind: 'anonymise' },
        now,
      )
      if (!change.ok) throw new Error('core refused anonymise')

      await withSchool(dbs.app.db, { userId: lead, slug: s.slug }, (tx) =>
        tx.update(member).set(toColumns(change.value)).where(eq(member.id, id)),
      )

      const { rows } = await dbs.owner.query(
        'select status, user_id, given_name, family_name, anonymised_at from member where id = $1',
        [id],
      )
      expect(rows).toEqual([
        {
          status: 'deactivated',
          user_id: null,
          given_name: null,
          family_name: null,
          anonymised_at: now,
        },
      ])
    })
  })
})
