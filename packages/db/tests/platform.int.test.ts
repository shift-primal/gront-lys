import {
  type MemberAction,
  type MemberState,
  memberTransition,
} from '@gront-lys/core/tenancy'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lockLeaderContext, memberColumns } from '../src/member.ts'
import { listSchoolIds } from '../src/platform.ts'
import { member, platformUser, school } from '../src/schema/index.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

describe.skipIf(!testEnv)('platform role (AC-9)', () => {
  let dbs: TestDbs
  let fx: Fixture
  const created: string[] = []
  const createdUsers: string[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    if (created.length > 0) {
      await dbs.owner.query('delete from member where school_id = any ($1)', [
        created,
      ])
      await dbs.owner.query('delete from school where id = any ($1)', [created])
    }
    if (createdUsers.length > 0) {
      await dbs.owner.query('delete from "user" where id = any ($1)', [
        createdUsers,
      ])
    }
    await fx?.cleanup()
    await dbs?.end()
  })

  it('can never read member names', async () => {
    const q = (text: string) => sqlState(dbs.platform.pool.query(text))
    expect(await q('select * from member')).toBe('42501')
    expect(await q('select given_name from member')).toBe('42501')
    expect(await q('select family_name from member')).toBe('42501')

    const { rows } = await dbs.owner.query(
      `select column_name from information_schema.columns where table_name = 'platform_member' order by ordinal_position`,
    )
    expect(rows.map((r) => r.column_name)).toEqual([
      'id',
      'school_id',
      'user_id',
      'role',
      'status',
      'anonymised_at',
      'created_at',
    ])
  })

  it('can never read account names or images, only emails through platform_user', async () => {
    const q = (text: string) => sqlState(dbs.platform.pool.query(text))
    expect(await q('select * from "user"')).toBe('42501')
    expect(await q('select name from "user"')).toBe('42501')
    expect(await q('select image from "user"')).toBe('42501')
    expect(await q('select email from "user"')).toBe('42501')

    const { rows } = await dbs.owner.query(
      `select column_name from information_schema.columns where table_name = 'platform_user' order by ordinal_position`,
    )
    expect(rows.map((r) => r.column_name)).toEqual([
      'id',
      'email',
      'email_verified',
      'created_at',
    ])

    const account = await fx.user()
    const [seen] = await dbs.platform.db
      .select()
      .from(platformUser)
      .where(eq(platformUser.id, account))
    expect(seen).toEqual({
      id: account,
      email: expect.stringMatching(/@example\.no$/),
      emailVerified: false,
      createdAt: expect.any(Date),
    })
    expect(Object.keys(seen ?? {})).not.toContain('name')
  })

  it('creates an account, writing its name without reading it back, and never changes one', async () => {
    const email = `plattform-${Date.now()}@example.no`
    // Only name and email may be inserted, and Drizzle's insert names every column (with
    // `default`), so the platform writes an account with SQL that lists just those two.
    const { rows } = await dbs.platform.pool.query<{ id: string }>(
      `insert into "user" (name, email) values ('Første Leder', $1) returning id`,
      [email],
    )
    const id = rows[0]?.id
    if (!id) throw new Error('no account returned')
    createdUsers.push(id)

    expect(
      await sqlState(
        dbs.platform.pool.query(
          `update "user" set email = 'annen@example.no' where id = $1`,
          [id],
        ),
      ),
    ).toBe('42501')
    expect(
      await sqlState(
        dbs.platform.pool.query('delete from "user" where id = $1', [id]),
      ),
    ).toBe('42501')
    const stored = await dbs.owner.query(
      'select name, email from "user" where id = $1',
      [id],
    )
    expect(stored.rows).toEqual([{ name: 'Første Leder', email }])
  })

  it('creates a school and its first faglig leder, writing names without reading them back', async () => {
    const [created1] = await dbs.platform.db
      .insert(school)
      .values({
        slug: `plattform-${Date.now()}`,
        displayName: 'Plattformskole',
        orgNumber: '910000004',
        dpaSignedOn: '2026-09-01',
        dpaVersion: '2026-09',
        dpaSignedBy: 'Daglig Leder',
      })
      .returning({ id: school.id })
    if (!created1) throw new Error('no school returned')
    created.push(created1.id)

    const [lead] = await dbs.platform.db
      .insert(member)
      .values({
        schoolId: created1.id,
        givenName: 'Første',
        familyName: 'Leder',
        role: 'faglig_leder',
        status: 'no_login',
      })
      .returning({ id: member.id })

    expect(lead?.id).toEqual(expect.any(String))
    const { rows } = await dbs.platform.pool.query(
      'select school_id, role, status from platform_member where id = $1',
      [lead?.id],
    )
    expect(rows).toEqual([
      { school_id: created1.id, role: 'faglig_leder', status: 'no_login' },
    ])
  })

  it('lists school ids by status for cron fan out', async () => {
    const suspended = await fx.school('suspended')
    const active = await fx.school()

    const ids = await listSchoolIds(dbs.platform.db, { status: 'suspended' })

    expect(ids).toContain(suspended.id)
    expect(ids).not.toContain(active.id)
  })

  it('lists only active schools for active, never closed or suspended ones', async () => {
    const active = await fx.school()
    const suspended = await fx.school('suspended')
    const closed = await fx.school('closed')

    const ids = await listSchoolIds(dbs.platform.db, { status: 'active' })

    expect(ids).toContain(active.id)
    expect(ids).not.toContain(suspended.id)
    expect(ids).not.toContain(closed.id)
  })

  it('reaches only school, member, member_invite, user, system_admin, licence_class, account_event, platform_event, email_delivery and the account tables of a two factor reset, with exactly these privileges', async () => {
    const { rows } = await dbs.owner.query<{
      table: string
      privileges: string[]
    }>(
      `select c.relname as "table",
         array(
           select p from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
           where has_table_privilege('gront_lys_platform', c.oid, p)
              or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                  and has_any_column_privilege('gront_lys_platform', c.oid, p))
           order by p
         ) as privileges
       from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
       order by c.relname`,
    )

    const reachable = Object.fromEntries(
      rows
        .filter((r) => r.privileges.length > 0)
        .map((r) => [r.table, r.privileges]),
    )
    expect(reachable).toEqual({
      // auth_cleanup clears IP and browser and deletes old rows (spec 0006, AC-12); support's
      // two factor reset records on the leader's account (spec 0014, AC-12).
      account_event: ['DELETE', 'INSERT', 'SELECT', 'UPDATE'],
      // Support's leader two factor reset (spec 0014, AC-12): removes the password, ends the
      // sessions and remembered browsers, and turns two factor off. Account tables only.
      auth_credential: ['SELECT', 'UPDATE'],
      // Support's leader reset also ends a pending email change (spec 0014, AC-12).
      email_change: ['DELETE', 'SELECT'],
      // Queues invites, moves rows on send and events, deletes after 90 days (spec 0009).
      email_delivery: ['DELETE', 'INSERT', 'SELECT', 'UPDATE'],
      licence_class: ['SELECT'],
      member: ['INSERT', 'SELECT', 'UPDATE'],
      // Leader invite links, never deleted by the platform (spec 0008).
      member_invite: ['INSERT', 'SELECT', 'UPDATE'],
      // Append only: read and insert (spec 0008, AC-15).
      platform_event: ['INSERT', 'SELECT'],
      platform_member: ['SELECT'],
      platform_user: ['SELECT'],
      school: ['INSERT', 'SELECT', 'UPDATE'],
      session: ['DELETE', 'SELECT'],
      system_admin: ['SELECT'],
      two_factor: ['DELETE', 'SELECT'],
      user: ['INSERT', 'SELECT', 'UPDATE'],
      verification: ['DELETE', 'SELECT'],
    })
  })

  it('may only remove a password, never set one (spec 0014, AC-12)', async () => {
    const person = await fx.account()
    expect(
      await sqlState(
        dbs.platform.pool.query(
          `update auth_credential set password = 'hash' where user_id = $1`,
          [person.id],
        ),
      ),
    ).toBe('42501')
    await dbs.platform.pool.query(
      'update auth_credential set password = null where user_id = $1',
      [person.id],
    )
    const { rows } = await dbs.owner.query(
      'select password from auth_credential where user_id = $1',
      [person.id],
    )
    expect(rows).toEqual([{ password: null }])
  })

  it('cannot rename a member, only change its status and login', async () => {
    const s = await fx.school()
    const id = await fx.member({ schoolId: s.id })

    expect(
      await sqlState(
        dbs.platform.pool.query(
          `update member set given_name = 'Nytt' where id = $1`,
          [id],
        ),
      ),
    ).toBe('42501')
    const { rows } = await dbs.owner.query(
      'select given_name from member where id = $1',
      [id],
    )
    expect(rows).toEqual([{ given_name: 'Test' }])
  })

  it('reads system_admin and licence_class but cannot delete members or write admins', async () => {
    const q = (text: string) => dbs.platform.pool.query(text)
    await expect(q('select user_id from system_admin')).resolves.toBeDefined()
    expect(await sqlState(q('delete from member'))).toBe('42501')
    expect(
      await sqlState(
        q(
          `insert into system_admin (user_id) values ('00000000-0000-7000-8000-000000000000')`,
        ),
      ),
    ).toBe('42501')
  })

  describe('member writes: only a first faglig leder invite (AC-17)', () => {
    const insert = (values: {
      schoolId: string
      role?: string
      status?: string
      userId?: string
      invitedByMemberId?: string
    }) =>
      dbs.platform.pool.query<{ id: string }>(
        `insert into member (school_id, user_id, given_name, family_name, role, status, invited_by_member_id)
         values ($1, $2, 'Første', 'Leder', $3, $4, $5) returning id`,
        [
          values.schoolId,
          values.userId ?? null,
          values.role ?? 'faglig_leder',
          values.status ?? 'no_login',
          values.invitedByMemberId ?? null,
        ],
      )
    const setStatus = (id: string, status: string, userId: string | null) =>
      dbs.platform.pool.query(
        'update member set status = $2, user_id = $3 where id = $1',
        [id, status, userId],
      )

    it('invites a first faglig leder into a school with no leader, and withdraws it', async () => {
      const s = await fx.school()
      const account = await fx.user()

      const { rows } = await insert({
        schoolId: s.id,
        status: 'invited',
        userId: account,
      })
      const id = rows[0]?.id
      if (!id) throw new Error('no member returned')
      const back = await setStatus(id, 'no_login', null)
      const resent = await setStatus(id, 'invited', account)

      expect([back.rowCount, resent.rowCount]).toEqual([1, 1])
    })

    it("writes core's invite and revoke changes whole, invited_by_member_id included", async () => {
      const s = await fx.school()
      const account = await fx.user()
      const { rows } = await insert({ schoolId: s.id })
      const id = rows[0]?.id
      if (!id) throw new Error('no member returned')
      const state = {
        id,
        role: 'faglig_leder',
        userId: undefined,
        invitedByMemberId: undefined,
        deactivatedAt: undefined,
        anonymisedAt: undefined,
      } as const
      // Locks the school on the platform connection, then writes core's change for `current`.
      const apply = (current: MemberState, action: MemberAction) =>
        dbs.platform.db.transaction(async (tx) => {
          const ctx = await lockLeaderContext(tx, {
            schoolId: s.id,
            now: new Date(),
          })
          if (!ctx.ok) throw new Error(ctx.error)
          const change = memberTransition(current, action, ctx.value)
          if (!change.ok) throw new Error(change.error)
          return tx
            .update(member)
            .set(memberColumns(change.value))
            .where(eq(member.id, id))
            .returning({ id: member.id })
        })

      expect(
        await apply(
          { ...state, status: 'no_login' },
          { kind: 'invite', userId: account, invitedByMemberId: undefined },
        ),
      ).toEqual([{ id }])
      expect(
        await apply(
          { ...state, status: 'invited', userId: account },
          { kind: 'revoke' },
        ),
      ).toEqual([{ id }])
    })

    it.each([
      ['a teacher', { role: 'teacher' }],
      ['an office member', { role: 'office' }],
      ['an active faglig leder', { status: 'active', withUser: true }],
      ['a deactivated faglig leder', { status: 'deactivated' }],
    ] as const)('refuses to insert %s', async (_, input) => {
      const s = await fx.school()
      const userId = 'withUser' in input ? await fx.user() : undefined

      expect(await sqlState(insert({ schoolId: s.id, ...input, userId }))).toBe(
        '42501',
      )
    })

    it('refuses an insert that names an inviting member', async () => {
      const s = await fx.school()
      const inviter = await fx.member({ schoolId: s.id })

      expect(
        await sqlState(insert({ schoolId: s.id, invitedByMemberId: inviter })),
      ).toBe('42501')
    })

    it('refuses any member for a school that has an active faglig leder', async () => {
      const s = await fx.school()
      await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })

      expect(
        await sqlState(
          insert({
            schoolId: s.id,
            status: 'invited',
            userId: await fx.user(),
          }),
        ),
      ).toBe('42501')
      expect(await sqlState(insert({ schoolId: s.id }))).toBe('42501')
    })

    it('never moves an invited leader to active or deactivated', async () => {
      const s = await fx.school()
      const account = await fx.user()
      const id = await fx.member({
        schoolId: s.id,
        userId: account,
        role: 'faglig_leder',
        status: 'invited',
      })

      expect(await sqlState(setStatus(id, 'active', account))).toBe('42501')
      expect(
        await sqlState(
          dbs.platform.pool.query(
            `update member set status = 'deactivated' where id = $1`,
            [id],
          ),
        ),
      ).toBe('42501')
    })

    it('changes no member of a school that has an active faglig leder', async () => {
      const s = await fx.school()
      const lead = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      const noLogin = await fx.member({ schoolId: s.id, role: 'faglig_leder' })

      const changed = await dbs.platform.pool.query(
        `update member set status = 'no_login', user_id = null where id = any ($1)`,
        [[lead, noLogin]],
      )

      expect(changed.rowCount).toBe(0)
      const { rows } = await dbs.owner.query(
        'select id, status from member where id = any ($1) order by status',
        [[lead, noLogin]],
      )
      expect(rows).toEqual([
        { id: lead, status: 'active' },
        { id: noLogin, status: 'no_login' },
      ])
    })

    describe('a successor invite whose leader has left (AC-20)', () => {
      async function orphanedInvite() {
        const s = await fx.school()
        const left = await fx.member({
          schoolId: s.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'deactivated',
        })
        const successor = await fx.member({
          schoolId: s.id,
          userId: await fx.user(),
          role: 'faglig_leder',
          status: 'invited',
          invitedByMemberId: left,
        })
        return { left, successor }
      }

      it('withdraws it, clearing the login and the inviter', async () => {
        const { successor } = await orphanedInvite()

        const changed = await dbs.platform.pool.query(
          `update member set status = 'no_login', user_id = null, invited_by_member_id = null where id = $1`,
          [successor],
        )

        expect(changed.rowCount).toBe(1)
        const { rows } = await dbs.owner.query(
          'select status, user_id, invited_by_member_id from member where id = $1',
          [successor],
        )
        expect(rows).toEqual([
          { status: 'no_login', user_id: null, invited_by_member_id: null },
        ])
      })

      it('relinks it to another account as a platform invite', async () => {
        const { successor } = await orphanedInvite()
        const other = await fx.user()

        const changed = await dbs.platform.pool.query(
          'update member set user_id = $2, invited_by_member_id = null where id = $1',
          [successor, other],
        )

        expect(changed.rowCount).toBe(1)
      })

      it('refuses to keep or set any inviting member', async () => {
        const { left, successor } = await orphanedInvite()
        const q = (text: string, values: unknown[]) =>
          sqlState(dbs.platform.pool.query(text, values))

        expect(
          await q(`update member set status = 'invited' where id = $1`, [
            successor,
          ]),
        ).toBe('42501')
        expect(
          await q('update member set invited_by_member_id = $2 where id = $1', [
            successor,
            left,
          ]),
        ).toBe('42501')
      })
    })

    it('refuses a new member or an invite change in a closed school with no leader (AC-22)', async () => {
      const s = await fx.school('closed')
      const invite = await fx.member({
        schoolId: s.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'invited',
      })

      expect(
        await sqlState(
          insert({
            schoolId: s.id,
            status: 'invited',
            userId: await fx.user(),
          }),
        ),
      ).toBe('42501')
      expect((await setStatus(invite, 'no_login', null)).rowCount).toBe(0)
    })

    it('changes no teacher, even in a school with no leader', async () => {
      const s = await fx.school()
      const account = await fx.user()
      const teacher = await fx.member({
        schoolId: s.id,
        userId: account,
        status: 'invited',
      })

      const changed = await setStatus(teacher, 'no_login', null)

      expect(changed.rowCount).toBe(0)
    })
  })

  it('keeps the app role away from system_admin', async () => {
    expect(
      await sqlState(dbs.app.pool.query('select * from system_admin')),
    ).toBe('42501')
  })

  it('keeps the app role away from platform_member, which reads past RLS as its owner', async () => {
    expect(
      await sqlState(dbs.app.pool.query('select * from platform_member')),
    ).toBe('42501')
  })
})
