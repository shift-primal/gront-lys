import { ok } from '@gront-lys/core/result'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withInvite } from '../src/invite.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// The database backstop of spec 0010 (AC-14, AC-15, AC-6): member_app_guard, the member_invite
// policies, member_event and the leader's read of email_delivery, on the app role.
describe.skipIf(!testEnv)('member writes on the app role (spec 0010)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  let teacher: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    leaderAccount = await fx.user()
    leader = await fx.member({
      schoolId: s.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    teacherAccount = await fx.user()
    teacher = await fx.member({ schoolId: s.id, userId: teacherAccount })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    return withSchool(dbs.app.db, { userId: account, slug: s.slug }, fn)
  }

  // The SQLSTATE of one statement run inside `account`'s school context, or 'ok'.
  async function stateAs(account: string, statement: ReturnType<typeof sql>) {
    try {
      await as(account, (tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  async function rowsAs(account: string, statement: ReturnType<typeof sql>) {
    const result = await as(account, (tx) => tx.execute(statement))
    if (!result.ok) throw new Error(result.error)
    return result.value.rows
  }

  async function invite(memberId: string, email = 'x@example.no') {
    await dbs.owner.query(
      `insert into member_invite (school_id, member_id, email, created_by_user_id)
       values ($1, $2, $3, $4)`,
      [s.id, memberId, email, leaderAccount],
    )
  }

  describe('member_app_guard (AC-14)', () => {
    it('refuses a teacher changing their own role or status, or anyone else', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`update member set role = 'faglig_leder' where id = ${teacher}`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`update member set status = 'deactivated', deactivated_at = now() where id = ${leader}`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`update member set given_name = 'Ny' where id = ${leader}`,
        ),
      ).toBe('42501')
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into member (school_id, given_name, family_name, role, status)
              values (${s.id}, 'A', 'B', 'teacher', 'no_login')`,
        ),
      ).toBe('42501')
    })

    it('lets the active faglig leder insert and change members', async () => {
      const other = await fx.member({ schoolId: s.id })
      expect(
        await stateAs(
          leaderAccount,
          sql`update member set role = 'office', given_name = 'Kari' where id = ${other}`,
        ),
      ).toBe('ok')
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into member (school_id, given_name, family_name, role, status)
              values (${s.id}, 'A', 'B', 'teacher', 'no_login')`,
        ),
      ).toBe('ok')
    })

    it('lets an update that touches no guarded column through', async () => {
      expect(
        await stateAs(
          teacherAccount,
          sql`update member set version = version where id = ${teacher}`,
        ),
      ).toBe('ok')
    })

    it('lets the invitee accept their own invite, and nothing more', async () => {
      const account = await fx.user()
      const invited = await fx.member({
        schoolId: s.id,
        userId: account,
        status: 'invited',
        invitedByMemberId: leader,
      })
      const accept = (set: ReturnType<typeof sql>) =>
        withInvite(
          dbs.app.db,
          { schoolId: s.id, userId: account },
          async (tx) =>
            ok(
              await tx.execute(
                sql`update member set ${set} where id = ${invited}`,
              ),
            ),
        )

      expect(
        await sqlState(
          accept(
            sql`status = 'active', invited_by_member_id = null, role = 'office'`,
          ),
        ),
      ).toBe('42501')
      expect(await sqlState(accept(sql`status = 'active'`))).toBe('42501')
      await accept(sql`status = 'active', invited_by_member_id = null`)
      const { rows } = await dbs.owner.query(
        'select status, invited_by_member_id from member where id = $1',
        [invited],
      )
      expect(rows).toEqual([{ status: 'active', invited_by_member_id: null }])
    })

    it('leaves the platform and owner roles alone', async () => {
      const other = await fx.member({ schoolId: s.id })
      await dbs.owner.query(
        `update member set given_name = 'Eier' where id = $1`,
        [other],
      )
      const { rows } = await dbs.owner.query(
        'select given_name from member where id = $1',
        [other],
      )
      expect(rows).toEqual([{ given_name: 'Eier' }])
    })
  })

  describe('member_invite (AC-14)', () => {
    it("hides another person's invite from a teacher and refuses every write", async () => {
      const waiting = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        status: 'invited',
      })
      await invite(waiting)

      expect(
        await rowsAs(
          teacherAccount,
          sql`select id from member_invite where member_id = ${waiting}`,
        ),
      ).toEqual([])
      expect(
        await rowsAs(
          teacherAccount,
          sql`update member_invite set email = 'y@example.no' where member_id = ${waiting} returning id`,
        ),
      ).toEqual([])
      expect(
        await rowsAs(
          teacherAccount,
          sql`delete from member_invite where member_id = ${waiting} returning id`,
        ),
      ).toEqual([])
      const fresh = await fx.member({ schoolId: s.id })
      expect(
        await stateAs(
          teacherAccount,
          sql`insert into member_invite (school_id, member_id, email, created_by_user_id)
              values (${s.id}, ${fresh}, 'z@example.no', ${teacherAccount})`,
        ),
      ).toBe('42501')
    })

    it('lets the faglig leder write invites for anyone but a faglig leder', async () => {
      const fresh = await fx.member({ schoolId: s.id })
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into member_invite (school_id, member_id, email, created_by_user_id)
              values (${s.id}, ${fresh}, 'z@example.no', ${leaderAccount})`,
        ),
      ).toBe('ok')
      expect(
        await rowsAs(
          leaderAccount,
          sql`update member_invite set email = 'w@example.no' where member_id = ${fresh} returning id`,
        ),
      ).toHaveLength(1)
      const leaderRow = await fx.member({
        schoolId: s.id,
        role: 'faglig_leder',
      })
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into member_invite (school_id, member_id, email, created_by_user_id)
              values (${s.id}, ${leaderRow}, 'q@example.no', ${leaderAccount})`,
        ),
      ).toBe('42501')
      expect(
        await rowsAs(
          leaderAccount,
          sql`delete from member_invite where member_id = ${fresh} returning id`,
        ),
      ).toHaveLength(1)
    })

    it('lets the invitee read and delete only their own invite', async () => {
      const account = await fx.user()
      const own = await fx.member({
        schoolId: s.id,
        userId: account,
        status: 'invited',
      })
      const other = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        status: 'invited',
      })
      await invite(own)
      await invite(other)

      const seen = await withInvite(
        dbs.app.db,
        { schoolId: s.id, userId: account },
        async (tx) => {
          const rows = await tx.execute<{ member_id: string }>(
            sql`select member_id from member_invite`,
          )
          const gone = await tx.execute(
            sql`delete from member_invite returning member_id`,
          )
          return ok({ read: rows.rows, deleted: gone.rows })
        },
      )
      expect(seen).toEqual({
        ok: true,
        value: { read: [{ member_id: own }], deleted: [{ member_id: own }] },
      })
    })
  })

  describe('member_event (AC-15)', () => {
    const record = (actor: string, target: string, kind = 'invite_resent') =>
      sql`insert into member_event (school_id, actor_member_id, member_id, kind)
          values (${s.id}, ${actor}, ${target}, ${kind})`

    it('lets the leader record and read, and nobody else', async () => {
      expect(await stateAs(leaderAccount, record(leader, teacher))).toBe('ok')
      expect(await stateAs(teacherAccount, record(teacher, teacher))).toBe(
        '42501',
      )
      expect(
        await rowsAs(teacherAccount, sql`select id from member_event`),
      ).toEqual([])
      expect(
        (await rowsAs(leaderAccount, sql`select id from member_event`)).length,
      ).toBeGreaterThan(0)
    })

    it('lets the invitee record only their own accept', async () => {
      expect(
        await stateAs(
          teacherAccount,
          record(teacher, teacher, 'invite_accepted'),
        ),
      ).toBe('ok')
      expect(
        await stateAs(
          teacherAccount,
          record(teacher, leader, 'invite_accepted'),
        ),
      ).toBe('42501')
    })

    it('keeps the roles to the kinds that carry them', async () => {
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into member_event (school_id, actor_member_id, member_id, kind, to_role)
              values (${s.id}, ${leader}, ${teacher}, 'invite_resent', 'teacher')`,
        ),
      ).toBe('23514')
      expect(
        await stateAs(
          leaderAccount,
          sql`insert into member_event (school_id, actor_member_id, member_id, kind, from_role, to_role)
              values (${s.id}, ${leader}, ${teacher}, 'role_changed', 'teacher', 'office')`,
        ),
      ).toBe('ok')
    })

    it('refuses UPDATE and DELETE on every role, but the owner purging with app.purge on', async () => {
      await as(leaderAccount, (tx) => tx.execute(record(leader, teacher)))
      expect(
        await stateAs(leaderAccount, sql`update member_event set kind = kind`),
      ).toBe('42501')
      expect(await stateAs(leaderAccount, sql`delete from member_event`)).toBe(
        '42501',
      )
      expect(
        await sqlState(
          dbs.platform.pool.query(
            'delete from member_event where school_id = $1',
            [s.id],
          ),
        ),
      ).toBe('42501')
      expect(
        await sqlState(
          dbs.owner.query(
            'update member_event set kind = kind where school_id = $1',
            [s.id],
          ),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query('delete from member_event where school_id = $1', [
            s.id,
          ]),
        ),
      ).toBe('23514')

      const client = await dbs.owner.connect()
      try {
        await client.query('begin')
        await client.query("select set_config('app.purge', 'on', true)")
        const { rowCount } = await client.query(
          'delete from member_event where school_id = $1',
          [s.id],
        )
        expect(rowCount).toBeGreaterThan(0)
      } finally {
        await client.query('rollback')
        client.release()
      }
    })
  })

  describe('email_delivery (AC-6)', () => {
    it("shows the school's invite emails to its faglig leder only", async () => {
      const id = crypto.randomUUID()
      await dbs.owner.query(
        `insert into email_delivery (id, template, school_id) values ($1, 'leader_invite', $2)`,
        [id, s.id],
      )
      try {
        const read = sql`select id from email_delivery where id = ${id}`
        expect(await rowsAs(leaderAccount, read)).toEqual([{ id }])
        expect(await rowsAs(teacherAccount, read)).toEqual([])
      } finally {
        await dbs.owner.query('delete from email_delivery where id = $1', [id])
      }
    })
  })
})
