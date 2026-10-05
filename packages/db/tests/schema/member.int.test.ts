import {
  handover,
  type LeaderContext,
  type MemberAction,
  type MemberChange,
  type MemberState,
  memberTransition,
} from '@gront-lys/core/tenancy'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPooledDb, type Db } from '../../src/client.ts'
import { mapConstraintError } from '../../src/errors.ts'
import { lockLeaderContext, memberColumns } from '../../src/member.ts'
import { member } from '../../src/schema/index.ts'
import { type Tx, withSchool } from '../../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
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
  // The owner, standing in for flows later features build on the app role: the handover (#16)
  // and an accept or reactivation by a member who is not the faglig leder. member_app_guard
  // refuses those on the app role until #16 extends it (spec 0010), so these tests prove the
  // constraints only; tests/member-guard.int.test.ts proves the guard.
  let stand: ReturnType<typeof createPooledDb>
  let owner: Db

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    stand = createPooledDb(testEnv?.TEST_DATABASE_URL_UNPOOLED ?? '')
    owner = stand.db
  })

  afterAll(async () => {
    await fx?.cleanup()
    await stand?.pool.end()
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
    const insert = `insert into member (school_id, user_id, given_name, family_name, role, status, anonymised_at, deactivated_at)
      values ($1, $2, $3, $4, 'teacher', $5, $6, case when $5 = 'deactivated' then now() end)`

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
    const insert = `insert into member (school_id, user_id, given_name, family_name, role, status, anonymised_at, deactivated_at)
      values ($1, $2, $3, $4, 'teacher', $5, $6, case when $5 = 'deactivated' then now() end)`

    it('keeps a deactivated member who never had a login, named and not anonymised', async () => {
      const s = await fx.school()

      const { rows } = await dbs.owner.query<{ id: string }>(
        `${insert} returning id`,
        [s.id, null, 'Tidligere', 'Lærer', 'deactivated', null],
      )

      expect(rows).toEqual([{ id: expect.any(String) }])
    })

    it('sets deactivated_at exactly when the member is deactivated', async () => {
      const s = await fx.school()
      const raw = `insert into member (school_id, user_id, given_name, family_name, role, status, deactivated_at)
        values ($1, $2, 'A', 'B', 'teacher', $3, $4)`

      expect(
        await constraintOf(
          dbs.owner.query(raw, [s.id, null, 'deactivated', null]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_deactivated_at_matches_status',
      })
      expect(
        await constraintOf(
          dbs.owner.query(raw, [s.id, await fx.user(), 'active', new Date()]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_deactivated_at_matches_status',
      })
    })

    it('rejects an invited member without a login', async () => {
      const s = await fx.school()

      expect(
        await constraintOf(
          dbs.owner.query(insert, [s.id, null, 'A', 'B', 'invited', null]),
        ),
      ).toEqual({
        kind: 'check_failed',
        constraint: 'member_login_matches_status',
      })
    })

    it('rejects an inviting member from another school through the composite key', async () => {
      const a = await fx.school()
      const b = await fx.school()
      const inviterInB = await fx.member({ schoolId: b.id })

      expect(
        await constraintOf(
          fx.member({
            schoolId: a.id,
            userId: await fx.user(),
            status: 'invited',
            invitedByMemberId: inviterInB,
          }),
        ),
      ).toEqual({
        kind: 'invalid_reference',
        constraint: 'member_invited_by_fk',
      })
    })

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

    it('accepts an invited successor beside the active leader, but only one', async () => {
      const s = await fx.school()
      const lead = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      const successor = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'invited',
        invitedByMemberId: lead,
      })

      expect(successor).toEqual(expect.any(String))
      expect(
        await constraintOf(
          fx.member({
            schoolId: s.id,
            userId: await fx.user(),
            role: 'faglig_leder',
            status: 'invited',
          }),
        ),
      ).toEqual({
        kind: 'conflict',
        constraint: 'member_one_faglig_leder_invite',
      })
      expect(
        await constraintOf(
          fx.member({
            schoolId: s.id,
            userId: await fx.user(),
            role: 'faglig_leder',
          }),
        ),
      ).toEqual({ kind: 'conflict', constraint: 'member_one_faglig_leder' })
    })
  })

  describe('core transitions written as the app role (state transitions, AC-6, AC-7, AC-15)', () => {
    const now = new Date('2026-09-25T10:00:00.123Z')
    let s: { id: string; slug: string }
    let lead: string
    let leadMember: string

    beforeAll(async () => {
      s = await fx.school()
      lead = await fx.user()
      leadMember = await fx.member({
        schoolId: s.id,
        userId: lead,
        role: 'faglig_leder',
      })
    })

    async function leaderContext(
      tx: Tx,
      schoolId: string,
      at: Date,
    ): Promise<LeaderContext> {
      const ctx = await lockLeaderContext(tx, { schoolId, now: at })
      if (!ctx.ok) throw new Error(`school ${schoolId}: ${ctx.error}`)
      return ctx.value
    }

    // A school with an active leader who has invited a successor.
    async function leaderWithSuccessor() {
      const school = await fx.school()
      const leaderAccount = await fx.user()
      const leader = await fx.member({
        schoolId: school.id,
        userId: leaderAccount,
        role: 'faglig_leder',
      })
      const successor = await fx.member({
        schoolId: school.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'invited',
        invitedByMemberId: leader,
      })
      return { school, leaderAccount, leader, successor }
    }

    async function readMember(tx: Tx, id: string): Promise<MemberState> {
      const [row] = await tx.select().from(member).where(eq(member.id, id))
      if (!row) throw new Error(`no member ${id}`)
      return {
        id: row.id,
        role: row.role,
        status: row.status,
        userId: row.userId ?? undefined,
        invitedByMemberId: row.invitedByMemberId ?? undefined,
        deactivatedAt: row.deactivatedAt ?? undefined,
        anonymisedAt: row.anonymisedAt ?? undefined,
      }
    }

    function write(tx: Tx, id: string, change: MemberChange) {
      return tx
        .update(member)
        .set(memberColumns(change))
        .where(eq(member.id, id))
        .returning({ status: member.status, role: member.role })
    }

    // Runs one action the way an edge would, running a handover when core asks for one.
    function transition(id: string, action: MemberAction, at = now) {
      return withSchool(
        dbs.app.db,
        { userId: lead, slug: s.slug },
        async (tx) => {
          const ctx = await leaderContext(tx, s.id, at)
          const current = await readMember(tx, id)
          const change = memberTransition(current, action, ctx)
          if (change.ok)
            return { ok: true, rows: await write(tx, id, change.value) }
          if (change.error !== 'handover_required' || !ctx.activeLeaderId) {
            return { ok: false, error: change.error }
          }
          const outgoing = await readMember(tx, ctx.activeLeaderId)
          const both = handover(outgoing, current, ctx.pendingLeaderInviteId)
          if (!both.ok) return { ok: false, error: both.error }
          const { revoke } = both.value
          if (revoke) await write(tx, revoke.id, revoke.change)
          await write(tx, outgoing.id, both.value.outgoing)
          return { ok: true, rows: await write(tx, id, both.value.incoming) }
        },
      )
    }

    async function stored(id: string) {
      const { rows } = await dbs.owner.query(
        `select role, status, user_id, invited_by_member_id, deactivated_at, anonymised_at,
           given_name, family_name
         from member where id = $1`,
        [id],
      )
      return rows[0]
    }

    it('invites a no_login member with the inviting member recorded, then accepts', async () => {
      const id = await fx.member({ schoolId: s.id })
      const account = await fx.user()

      await transition(id, {
        kind: 'invite',
        userId: account,
        invitedByMemberId: leadMember,
      })
      expect(await stored(id)).toMatchObject({
        status: 'invited',
        user_id: account,
        invited_by_member_id: leadMember,
      })

      await transition(id, { kind: 'accept' })
      expect(await stored(id)).toMatchObject({
        status: 'active',
        user_id: account,
        invited_by_member_id: null,
      })
    })

    it('revokes an invite, unlinking the login and the inviter', async () => {
      const id = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        status: 'invited',
        invitedByMemberId: leadMember,
      })

      await transition(id, { kind: 'revoke' })

      expect(await stored(id)).toMatchObject({
        status: 'no_login',
        user_id: null,
        invited_by_member_id: null,
      })
    })

    it('deactivates an active or no_login member with deactivated_at from now, and reactivates', async () => {
      const active = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
      })
      const noLogin = await fx.member({ schoolId: s.id })

      await transition(active, { kind: 'deactivate' })
      await transition(noLogin, { kind: 'deactivate' })
      expect(await stored(active)).toMatchObject({
        status: 'deactivated',
        deactivated_at: now,
      })
      expect(await stored(noLogin)).toMatchObject({
        status: 'deactivated',
        user_id: null,
        deactivated_at: now,
      })

      await transition(active, { kind: 'reactivate' })
      expect(await stored(active)).toMatchObject({
        status: 'active',
        deactivated_at: null,
      })
    })

    it('refuses to deactivate the last faglig leder unless there is no successor (AC-15)', async () => {
      const school = await fx.school()
      const account = await fx.user()
      const only = await fx.member({
        schoolId: school.id,
        userId: account,
        role: 'faglig_leder',
      })
      const run = (action: MemberAction) =>
        withSchool(
          dbs.app.db,
          { userId: account, slug: school.slug },
          async (tx) => {
            const change = memberTransition(
              await readMember(tx, only),
              action,
              await leaderContext(tx, school.id, now),
            )
            if (change.ok) await write(tx, only, change.value)
            return change.ok ? 'written' : change.error
          },
        )

      expect(await run({ kind: 'deactivate' })).toEqual({
        ok: true,
        value: 'last_faglig_leder',
      })
      expect(await run({ kind: 'deactivate', noSuccessor: true })).toEqual({
        ok: true,
        value: 'written',
      })
      expect(await stored(only)).toMatchObject({
        role: 'faglig_leder',
        status: 'deactivated',
      })
    })

    it('anonymises a leaver once the retention date has passed, clearing names and login (AC-16)', async () => {
      const id = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        status: 'deactivated',
        deactivatedAt: new Date('2022-05-01T10:00:00Z'),
      })

      expect(await transition(id, { kind: 'anonymise' })).toEqual({
        ok: true,
        value: { ok: false, error: 'retention_not_reached' },
      })
      const later = new Date('2028-01-01T12:00:00.123Z')
      await transition(id, { kind: 'anonymise' }, later)

      expect(await stored(id)).toMatchObject({
        status: 'deactivated',
        user_id: null,
        given_name: null,
        family_name: null,
        anonymised_at: later,
        deactivated_at: new Date('2022-05-01T10:00:00Z'),
      })
    })

    describe('handing over the faglig leder role (AC-6)', () => {
      it('runs the accept of the invited successor as a handover', async () => {
        const school = await fx.school()
        const oldAccount = await fx.user()
        const newAccount = await fx.user()
        const oldLead = await fx.member({
          schoolId: school.id,
          userId: oldAccount,
          role: 'faglig_leder',
        })
        const successor = await fx.member({
          schoolId: school.id,
          userId: newAccount,
          role: 'faglig_leder',
          status: 'invited',
          invitedByMemberId: oldLead,
        })

        const result = await withSchool(
          owner,
          { userId: oldAccount, slug: school.slug },
          async (tx) => {
            const ctx = await leaderContext(tx, school.id, now)
            const current = await readMember(tx, successor)
            const accept = memberTransition(current, { kind: 'accept' }, ctx)
            if (accept.ok || accept.error !== 'handover_required') return accept
            const both = handover(
              await readMember(tx, oldLead),
              current,
              ctx.pendingLeaderInviteId,
            )
            if (!both.ok) return both
            await write(tx, oldLead, both.value.outgoing)
            await write(tx, successor, both.value.incoming)
            return both
          },
        )

        expect(result.ok && result.value.ok).toBe(true)
        expect(await stored(oldLead)).toMatchObject({
          role: 'teacher',
          status: 'active',
        })
        expect(await stored(successor)).toMatchObject({
          role: 'faglig_leder',
          status: 'active',
          invited_by_member_id: null,
        })
      })

      it('promotes an active teacher, the outgoing leader written first', async () => {
        const school = await fx.school()
        const account = await fx.user()
        const oldLead = await fx.member({
          schoolId: school.id,
          userId: account,
          role: 'faglig_leder',
        })
        const teacher = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
        })

        await withSchool(
          owner,
          { userId: account, slug: school.slug },
          async (tx) => {
            const ctx = await leaderContext(tx, school.id, now)
            const both = handover(
              await readMember(tx, oldLead),
              await readMember(tx, teacher),
              ctx.pendingLeaderInviteId,
            )
            if (!both.ok) throw new Error(both.error)
            await write(tx, oldLead, both.value.outgoing)
            await write(tx, teacher, both.value.incoming)
          },
        )

        expect(await stored(oldLead)).toMatchObject({ role: 'teacher' })
        expect(await stored(teacher)).toMatchObject({ role: 'faglig_leder' })
      })

      it('refuses an invite the platform made while a leader is active, and leaves both rows', async () => {
        const school = await fx.school()
        const account = await fx.user()
        const oldLead = await fx.member({
          schoolId: school.id,
          userId: account,
          role: 'faglig_leder',
        })
        const stale = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'invited',
        })

        const result = await withSchool(
          dbs.app.db,
          { userId: account, slug: school.slug },
          async (tx) =>
            memberTransition(
              await readMember(tx, stale),
              { kind: 'accept' },
              await leaderContext(tx, school.id, now),
            ),
        )

        expect(result).toEqual({
          ok: true,
          value: { ok: false, error: 'invalid_transition' },
        })
        expect(await stored(oldLead)).toMatchObject({
          role: 'faglig_leder',
          status: 'active',
        })
        expect(await stored(stale)).toMatchObject({ status: 'invited' })
      })
    })

    describe('a waiting leader invite never gets stuck (AC-19, AC-20, AC-21)', () => {
      // Runs `fn` inside withSchool as `account`, with the leader context locked first.
      function asMember<T>(
        account: string,
        slug: string,
        schoolId: string,
        fn: (tx: Tx, ctx: LeaderContext) => Promise<T>,
        db: Db = dbs.app.db,
      ) {
        return withSchool(db, { userId: account, slug }, async (tx) =>
          fn(tx, await leaderContext(tx, schoolId, now)),
        )
      }

      it('withdraws the waiting invite when the leader hands over to an active teacher, so the new leader can invite (AC-19)', async () => {
        const { school, leaderAccount, leader, successor } =
          await leaderWithSuccessor()
        const teacherAccount = await fx.user()
        const teacher = await fx.member({
          schoolId: school.id,
          userId: teacherAccount,
        })

        await asMember(
          leaderAccount,
          school.slug,
          school.id,
          async (tx, ctx) => {
            expect(ctx.pendingLeaderInviteId).toBe(successor)
            const both = handover(
              await readMember(tx, leader),
              await readMember(tx, teacher),
              ctx.pendingLeaderInviteId,
            )
            if (!both.ok || !both.value.revoke) throw new Error('no revoke')
            await write(tx, both.value.revoke.id, both.value.revoke.change)
            await write(tx, leader, both.value.outgoing)
            await write(tx, teacher, both.value.incoming)
          },
          owner,
        )

        expect(await stored(successor)).toMatchObject({
          status: 'no_login',
          user_id: null,
          invited_by_member_id: null,
        })
        expect(await stored(teacher)).toMatchObject({
          role: 'faglig_leder',
          status: 'active',
        })

        const next = await fx.member({
          schoolId: school.id,
          role: 'faglig_leder',
        })
        const invited = await asMember(
          teacherAccount,
          school.slug,
          school.id,
          async (tx, ctx) => {
            const change = memberTransition(
              await readMember(tx, next),
              {
                kind: 'invite',
                userId: await fx.user(),
                invitedByMemberId: teacher,
              },
              ctx,
            )
            if (!change.ok) return change.error
            await write(tx, next, change.value)
            return 'invited'
          },
        )
        expect(invited).toEqual({ ok: true, value: 'invited' })
      })

      it('lets the successor accept once the leader who invited them has left (AC-20)', async () => {
        const { school, leaderAccount, leader, successor } =
          await leaderWithSuccessor()
        const teacherAccount = await fx.user()
        await fx.member({ schoolId: school.id, userId: teacherAccount })

        await asMember(
          leaderAccount,
          school.slug,
          school.id,
          async (tx, ctx) => {
            const change = memberTransition(
              await readMember(tx, leader),
              { kind: 'deactivate', noSuccessor: true },
              ctx,
            )
            if (!change.ok) throw new Error(change.error)
            await write(tx, leader, change.value)
          },
        )
        // The accept flow is #10's; any active member's context stands in for it here.
        const accepted = await asMember(
          teacherAccount,
          school.slug,
          school.id,
          async (tx, ctx) => {
            const change = memberTransition(
              await readMember(tx, successor),
              { kind: 'accept' },
              ctx,
            )
            if (!change.ok) return change.error
            await write(tx, successor, change.value)
            return 'accepted'
          },
          owner,
        )

        expect(accepted).toEqual({ ok: true, value: 'accepted' })
        expect(await stored(successor)).toMatchObject({
          role: 'faglig_leder',
          status: 'active',
          invited_by_member_id: null,
        })
      })

      it('refuses to reactivate a former leader beside a waiting invite until it is withdrawn, and reactivates a teacher regardless (AC-21)', async () => {
        const school = await fx.school()
        const officeAccount = await fx.user()
        await fx.member({
          schoolId: school.id,
          userId: officeAccount,
          role: 'office',
        })
        const former = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'deactivated',
        })
        const formerTeacher = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          status: 'deactivated',
        })
        const platformInvite = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'invited',
        })
        const run = (id: string, action: MemberAction) =>
          asMember(
            officeAccount,
            school.slug,
            school.id,
            async (tx, ctx) => {
              const change = memberTransition(
                await readMember(tx, id),
                action,
                ctx,
              )
              if (!change.ok) return change.error
              await write(tx, id, change.value)
              return 'written'
            },
            owner,
          )

        expect(await run(former, { kind: 'reactivate' })).toEqual({
          ok: true,
          value: 'faglig_leder_invite_pending',
        })
        expect(await run(formerTeacher, { kind: 'reactivate' })).toEqual({
          ok: true,
          value: 'written',
        })
        expect(await run(platformInvite, { kind: 'revoke' })).toEqual({
          ok: true,
          value: 'written',
        })
        expect(await run(former, { kind: 'reactivate' })).toEqual({
          ok: true,
          value: 'written',
        })
        expect(await stored(former)).toMatchObject({
          role: 'faglig_leder',
          status: 'active',
        })
      })

      it('keeps faglig_leder_taken first, and lets the active leader withdraw a platform invite left beside them (AC-21)', async () => {
        const school = await fx.school()
        const leaderAccount = await fx.user()
        await fx.member({
          schoolId: school.id,
          userId: leaderAccount,
          role: 'faglig_leder',
        })
        const former = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'deactivated',
        })
        const platformInvite = await fx.member({
          schoolId: school.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'invited',
        })

        const result = await asMember(
          leaderAccount,
          school.slug,
          school.id,
          async (tx, ctx) => {
            const reactivate = memberTransition(
              await readMember(tx, former),
              { kind: 'reactivate' },
              ctx,
            )
            const revoke = memberTransition(
              await readMember(tx, platformInvite),
              { kind: 'revoke' },
              ctx,
            )
            if (revoke.ok) await write(tx, platformInvite, revoke.value)
            return [reactivate.ok || reactivate.error, revoke.ok]
          },
        )

        expect(result).toEqual({
          ok: true,
          value: ['faglig_leder_taken', true],
        })
        expect(await stored(platformInvite)).toMatchObject({
          status: 'no_login',
        })
      })
    })

    describe('lockLeaderContext', () => {
      it('reads the active leader and the waiting invite in one locked read', async () => {
        const { school, leaderAccount, leader, successor } =
          await leaderWithSuccessor()

        const ctx = await withSchool(
          dbs.app.db,
          { userId: leaderAccount, slug: school.slug },
          (tx) => lockLeaderContext(tx, { schoolId: school.id, now }),
        )

        expect(ctx).toEqual({
          ok: true,
          value: {
            ok: true,
            value: {
              now,
              activeFagligLeders: 1,
              activeLeaderId: leader,
              pendingLeaderInviteId: successor,
            },
          },
        })
      })

      it('returns not_found for a closed school on both roles, and for a missing one (AC-21)', async () => {
        const closed = await fx.school('closed')
        const account = await fx.user()
        await fx.member({
          schoolId: closed.id,
          userId: account,
          role: 'faglig_leder',
        })
        const notFound = { ok: false, error: 'not_found' }

        const onApp = await dbs.app.db.transaction(async (tx) => {
          await tx.execute(
            sql`select set_config('app.user_id', ${account}, true), set_config('app.school_id', ${closed.id}, true)`,
          )
          return lockLeaderContext(tx, { schoolId: closed.id, now })
        })
        const onPlatform = await dbs.platform.db.transaction((tx) =>
          lockLeaderContext(tx, { schoolId: closed.id, now }),
        )
        const missing = await dbs.platform.db.transaction((tx) =>
          lockLeaderContext(tx, {
            schoolId: '00000000-0000-7000-8000-000000000000',
            now,
          }),
        )

        expect([onApp, onPlatform, missing]).toEqual([
          notFound,
          notFound,
          notFound,
        ])
      })
    })

    it('keeps school_has_active_faglig_leder away from the app role', async () => {
      expect(
        await sqlState(
          dbs.app.pool.query('select school_has_active_faglig_leder($1)', [
            s.id,
          ]),
        ),
      ).toBe('42501')
    })
  })
})
