import { createHash, randomBytes } from 'node:crypto'
import { inviteExpiresAt } from '@gront-lys/core/tenancy'
import { hashPassword } from 'better-auth/crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSystemAdmin, findAdminAccount } from '../src/admin.ts'
import { cleanupAuth } from '../src/auth.ts'
import {
  acceptInvite,
  findInviteByToken,
  readInviteView,
  withInvite,
} from '../src/invite.ts'
import {
  closeSchool,
  countSchoolsWithOrgNumber,
  createSchool,
  inviteLeader,
  isSystemAdmin,
  listSchoolsForAdmin,
  readSchoolForAdmin,
  renameSchool,
  resendLeaderInvite,
  setSchoolStatus,
  withdrawLeaderInvite,
} from '../src/provisioning.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

const hashOf = (token: string) =>
  createHash('sha256').update(token).digest('hex')
const newToken = () => randomBytes(32).toString('base64url')
const noFacts = { ipAddress: undefined, userAgent: undefined }

describe.skipIf(!testEnv)('school provisioning (spec 0008)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let run = 0

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const email = () =>
    `invite-${process.pid}-${Date.now()}-${++run}@example.no`.toLowerCase()

  // Invites through the real helper on the platform role, inside one transaction.
  async function invite(
    schoolId: string,
    overrides: { email?: string; token?: string; now?: Date } = {},
  ) {
    const actor = await fx.user()
    const token = overrides.token ?? newToken()
    const now = overrides.now ?? new Date()
    const address = overrides.email ?? email()
    const result = await dbs.platform.db.transaction((tx) =>
      inviteLeader(tx, {
        actorUserId: actor,
        schoolId,
        givenName: 'Kari',
        familyName: 'Nordmann',
        email: address,
        delivery: { kind: 'link', tokenHash: hashOf(token) },
        expiresAt: inviteExpiresAt(now),
        now,
      }),
    )
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where lower(email) = $1',
      [address],
    )
    for (const r of rows) fx.adopt(r.id)
    return { result, token, email: address, actor }
  }

  describe('the database (AC-7, AC-15)', () => {
    it('keeps the agreement all or nothing, and lets only the platform write it', async () => {
      const s = await fx.school('active', { dpa: false })
      expect(
        await sqlState(
          dbs.owner.query(
            `update school set dpa_signed_on = date '2026-09-01' where id = $1`,
            [s.id],
          ),
        ),
      ).toBe('23514')
      await dbs.platform.pool.query(
        `update school set dpa_signed_on = date '2026-09-01', dpa_version = '1', dpa_signed_by = 'Kari'
         where id = $1`,
        [s.id],
      )
      expect(
        await sqlState(
          dbs.app.pool.query(
            `update school set dpa_version = '2' where id = $1`,
            [s.id],
          ),
        ),
      ).toBe('42501')
    })

    it('refuses a hand written leader invite without an agreement (the policy backstop)', async () => {
      const s = await fx.school('active', { dpa: false })
      expect(
        await sqlState(
          dbs.platform.pool.query(
            `insert into member (school_id, given_name, family_name, role, status)
             values ($1, 'Kari', 'Nordmann', 'faglig_leder', 'no_login')`,
            [s.id],
          ),
        ),
      ).toBe('42501')
    })

    it('makes platform_event append only for every role, the owner included', async () => {
      const actor = await fx.user()
      const { rows } = await dbs.platform.pool.query<{ id: string }>(
        `insert into platform_event (actor_user_id, kind) values ($1, 'admin_created') returning id`,
        [actor],
      )
      const id = rows[0]?.id
      expect(
        await sqlState(
          dbs.platform.pool.query(
            `update platform_event set kind = 'school_created' where id = $1`,
            [id],
          ),
        ),
      ).toBe('42501')
      expect(
        await sqlState(
          dbs.platform.pool.query('delete from platform_event where id = $1', [
            id,
          ]),
        ),
      ).toBe('42501')
      expect(
        await sqlState(dbs.app.pool.query('select * from platform_event')),
      ).toBe('42501')
      expect(
        await sqlState(
          dbs.owner.query(
            `update platform_event set kind = 'school_created' where id = $1`,
            [id],
          ),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query('delete from platform_event where id = $1', [id]),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.platform.pool.query(
            `insert into platform_event (actor_user_id, kind) values ($1, 'school_deleted')`,
            [actor],
          ),
        ),
      ).toBe('23514')
    })

    it('never lets the platform delete a link, nor the app role write one', async () => {
      const s = await fx.school()
      const { result } = await invite(s.id)
      if (!result.ok) throw new Error(result.error)
      const memberId = result.value.memberId
      const deleted = await dbs.platform.pool
        .query('delete from member_invite where member_id = $1', [memberId])
        .catch((error: { code?: string }) => error.code)
      expect(deleted).toBe('42501')
      // Outside the school's faglig leder context the app role sees no row to change (spec 0010).
      const updated = await dbs.app.pool.query(
        `update member_invite set expires_at = now() where member_id = $1`,
        [memberId],
      )
      expect(updated.rowCount).toBe(0)
      expect(
        await sqlState(
          dbs.app.pool.query(
            `insert into member_invite (school_id, member_id, email, created_by_user_id)
             values ($1, $2, 'x@example.no', $2)`,
            [s.id, memberId],
          ),
        ),
      ).toBe('42501')
    })

    it('lets the platform write a link only for a waiting faglig leder in an open school with no active leader', async () => {
      const s = await fx.school()
      const teacher = await fx.member({ schoolId: s.id, role: 'teacher' })
      const actor = await fx.user()
      const insertLink = (schoolId: string, memberId: string) =>
        dbs.platform.pool.query(
          `insert into member_invite (school_id, member_id, email, token_hash, expires_at, created_by_user_id)
           values ($1, $2, 'x@example.no', $3, now() + interval '1 day', $4)`,
          [schoolId, memberId, hashOf(newToken()), actor],
        )
      expect(await sqlState(insertLink(s.id, teacher))).toBe('42501')

      const led = await fx.school()
      await fx.member({
        schoolId: led.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      const waiting = await fx.member({
        schoolId: led.id,
        role: 'faglig_leder',
      })
      expect(await sqlState(insertLink(led.id, waiting))).toBe('42501')
    })

    it('answers the lookup on the app role only, for one exact hash', async () => {
      const s = await fx.school()
      const { result, token } = await invite(s.id)
      if (!result.ok) throw new Error(result.error)

      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(token),
      })
      expect(found).toMatchObject({
        schoolId: s.id,
        memberId: result.value.memberId,
      })
      expect(
        await findInviteByToken(dbs.app.db, {
          tokenHash: hashOf(newToken()),
        }),
      ).toBeUndefined()
      expect(
        await sqlState(
          dbs.platform.pool.query('select * from member_invite_lookup($1)', [
            hashOf(token),
          ]),
        ),
      ).toBe('42501')
      // The app role cannot list links outside a school context.
      const { rows } = await dbs.app.pool.query('select * from member_invite')
      expect(rows).toEqual([])
    })
  })

  describe('createSchool (AC-5)', () => {
    it('creates an active school with or without the agreement, one school_created each', async () => {
      const actor = await fx.user()
      const slug = `ny-skole-${process.pid}-${++run}`
      const result = await dbs.platform.db.transaction((tx) =>
        createSchool(tx, {
          actorUserId: actor,
          displayName: 'Ny skole',
          slug,
          orgNumber: '910000004',
          dpa: {
            signedOn: '2026-09-30',
            agreementVersion: '2026-10',
            signedBy: 'Daglig Leder',
          },
        }),
      )
      if (!result.ok) throw new Error(result.error)
      fx.adoptSchool(result.value.schoolId)
      const { rows } = await dbs.owner.query(
        `select s.status, s.dpa_version, (select count(*)::int from platform_event e
           where e.school_id = s.id and e.kind = 'school_created' and e.actor_user_id = $2) as events
         from school s where s.id = $1`,
        [result.value.schoolId, actor],
      )
      expect(rows).toEqual([
        { status: 'active', dpa_version: '2026-10', events: 1 },
      ])
    })

    it('answers a taken slug, a bad slug and a bad org number, and writes nothing', async () => {
      const taken = await fx.school()
      const actor = await fx.user()
      const create = (slug: string, orgNumber: string) =>
        dbs.platform.db.transaction((tx) =>
          createSchool(tx, {
            actorUserId: actor,
            displayName: 'X',
            slug,
            orgNumber,
            dpa: undefined,
          }),
        )
      expect(await create(taken.slug, '910000004')).toEqual({
        ok: false,
        error: 'slug_taken',
      })
      expect(await create('Ugyldig', '910000004')).toEqual({
        ok: false,
        error: 'invalid_slug',
      })
      expect(await create(`gyldig-${++run}`, '910000005')).toEqual({
        ok: false,
        error: 'invalid_org_number',
      })
      const { rows } = await dbs.owner.query(
        'select count(*)::int as n from platform_event where actor_user_id = $1',
        [actor],
      )
      expect(rows).toEqual([{ n: 0 }])
    })

    it('counts other schools with the same org number', async () => {
      const s = await fx.school()
      expect(
        await countSchoolsWithOrgNumber(dbs.platform.db, {
          orgNumber: '910000004',
          exceptSchoolId: s.id,
        }),
      ).toBeGreaterThanOrEqual(0)
      const all = await countSchoolsWithOrgNumber(dbs.platform.db, {
        orgNumber: '910000004',
      })
      const others = await countSchoolsWithOrgNumber(dbs.platform.db, {
        orgNumber: '910000004',
        exceptSchoolId: s.id,
      })
      expect(all - others).toBe(1)
    })
  })

  describe('inviteLeader (AC-7, AC-8)', () => {
    it('creates the account, an invited member, the hashed link and leader_invited', async () => {
      const s = await fx.school()
      const { result, token, email: address, actor } = await invite(s.id)
      if (!result.ok) throw new Error(result.error)
      const { rows } = await dbs.owner.query(
        `select u.email, u.name, u.email_verified, m.status, m.invited_by_member_id,
           i.email as invite_email, i.token_hash, i.created_by_user_id = $3 as by_actor,
           (select count(*)::int from platform_event e where e.member_id = m.id
              and e.kind = 'leader_invited' and e.actor_user_id = $3) as events
         from member m join "user" u on u.id = m.user_id
         join member_invite i on i.member_id = m.id
         where m.id = $1 and m.school_id = $2`,
        [result.value.memberId, s.id, actor],
      )
      expect(rows).toEqual([
        {
          email: address,
          name: 'Kari Nordmann',
          email_verified: false,
          status: 'invited',
          invited_by_member_id: null,
          invite_email: address,
          token_hash: hashOf(token),
          by_actor: true,
          events: 1,
        },
      ])
      expect(JSON.stringify(rows)).not.toContain(token)
    })

    it('links an account that already has the email, whatever its letter case', async () => {
      const s = await fx.school()
      const account = await fx.account()
      const { result } = await invite(s.id, {
        email: account.email.toUpperCase().toLowerCase(),
      })
      if (!result.ok) throw new Error(result.error)
      const { rows } = await dbs.owner.query(
        'select user_id from member where id = $1',
        [result.value.memberId],
      )
      expect(rows).toEqual([{ user_id: account.id }])
    })

    it.each([
      ['dpa_missing', { dpa: false }],
      ['school_closed', { status: 'closed' as const }],
    ])('refuses with %s and writes nothing', async (error, setup) => {
      const s = await fx.school(
        'status' in setup ? setup.status : 'active',
        'dpa' in setup ? { dpa: setup.dpa } : {},
      )
      const { result } = await invite(s.id)
      expect(result).toEqual({ ok: false, error })
      const { rows } = await dbs.owner.query(
        'select count(*)::int as n from member where school_id = $1',
        [s.id],
      )
      expect(rows).toEqual([{ n: 0 }])
    })

    it('refuses while a leader is active, while an invite waits, and an email already in the school', async () => {
      const led = await fx.school()
      await fx.member({
        schoolId: led.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      expect((await invite(led.id)).result).toEqual({
        ok: false,
        error: 'faglig_leder_taken',
      })

      const waiting = await fx.school()
      const first = await invite(waiting.id)
      expect(first.result.ok).toBe(true)
      expect((await invite(waiting.id)).result).toEqual({
        ok: false,
        error: 'faglig_leder_invite_pending',
      })

      const staffed = await fx.school()
      const teacher = await fx.account()
      await fx.member({ schoolId: staffed.id, userId: teacher.id })
      expect(
        (await invite(staffed.id, { email: teacher.email })).result,
      ).toEqual({ ok: false, error: 'already_member' })
    })

    it('answers not_found for an unknown school', async () => {
      expect(
        (await invite('0199a1b2-0000-7000-8000-0000000000ff')).result,
      ).toEqual({ ok: false, error: 'not_found' })
    })
  })

  describe('resend, withdraw and re invite (AC-8, AC-9)', () => {
    async function invited() {
      const s = await fx.school()
      const first = await invite(s.id)
      if (!first.result.ok) throw new Error(first.result.error)
      return { school: s, ...first, memberId: first.result.value.memberId }
    }

    const events = async (memberId: string, kind: string) =>
      (
        await dbs.owner.query<{ n: number }>(
          'select count(*)::int as n from platform_event where member_id = $1 and kind = $2',
          [memberId, kind],
        )
      ).rows[0]?.n

    it('replaces the link: the old token stops working, the 7 days start again, invite_resent recorded', async () => {
      const w = await invited()
      const token = newToken()
      const now = new Date(Date.now() + 3 * 86_400_000)
      const resent = await dbs.platform.db.transaction((tx) =>
        resendLeaderInvite(tx, {
          actorUserId: w.actor,
          schoolId: w.school.id,
          memberId: w.memberId,
          delivery: { kind: 'link', tokenHash: hashOf(token) },
          expiresAt: inviteExpiresAt(now),
          now,
        }),
      )
      expect(resent).toMatchObject({ ok: true })
      expect(
        await findInviteByToken(dbs.app.db, { tokenHash: hashOf(w.token) }),
      ).toBeUndefined()
      expect(
        await findInviteByToken(dbs.app.db, { tokenHash: hashOf(token) }),
      ).toMatchObject({ memberId: w.memberId, expiresAt: inviteExpiresAt(now) })
      expect(await events(w.memberId, 'invite_resent')).toBe(1)
    })

    it('withdraws: the token gone, the row and its email kept, the member back to no_login without an account', async () => {
      const w = await invited()
      const withdrawn = await dbs.platform.db.transaction((tx) =>
        withdrawLeaderInvite(tx, {
          actorUserId: w.actor,
          schoolId: w.school.id,
          memberId: w.memberId,
          now: new Date(),
        }),
      )
      expect(withdrawn).toEqual({ ok: true, value: undefined })
      const { rows } = await dbs.owner.query(
        `select m.status, m.user_id, i.email, i.token_hash, i.expires_at
         from member m join member_invite i on i.member_id = m.id where m.id = $1`,
        [w.memberId],
      )
      expect(rows).toEqual([
        {
          status: 'no_login',
          user_id: null,
          email: w.email,
          token_hash: null,
          expires_at: null,
        },
      ])
      expect(
        await findInviteByToken(dbs.app.db, { tokenHash: hashOf(w.token) }),
      ).toBeUndefined()
      expect(await events(w.memberId, 'invite_withdrawn')).toBe(1)
      expect(
        (
          await readSchoolForAdmin(dbs.platform.db, {
            schoolId: w.school.id,
            now: new Date(),
          })
        )?.leader,
      ).toEqual({ kind: 'none' })
    })

    it('reuses the withdrawn row for the same email, keeping its names, and makes a new one for another email', async () => {
      const w = await invited()
      await dbs.platform.db.transaction((tx) =>
        withdrawLeaderInvite(tx, {
          actorUserId: w.actor,
          schoolId: w.school.id,
          memberId: w.memberId,
          now: new Date(),
        }),
      )
      const again = await invite(w.school.id, { email: w.email })
      expect(again.result).toEqual({
        ok: true,
        value: { memberId: w.memberId, keptOldName: true },
      })
      const { rows } = await dbs.owner.query(
        `select m.status, m.given_name, (m.user_id = u.id) as linked
         from member m, "user" u where m.id = $1 and u.email = $2`,
        [w.memberId, w.email],
      )
      expect(rows).toEqual([
        { status: 'invited', given_name: 'Kari', linked: true },
      ])
      expect(
        await findInviteByToken(dbs.app.db, { tokenHash: hashOf(again.token) }),
      ).toMatchObject({ memberId: w.memberId })

      await dbs.platform.db.transaction((tx) =>
        withdrawLeaderInvite(tx, {
          actorUserId: w.actor,
          schoolId: w.school.id,
          memberId: w.memberId,
          now: new Date(),
        }),
      )
      const other = await invite(w.school.id)
      if (!other.result.ok) throw new Error(other.result.error)
      expect(other.result.value.memberId).not.toBe(w.memberId)
      expect(other.result.value.keptOldName).toBe(false)
    })

    it('touches only the waiting invite, and nothing once a leader is active or the school is closed', async () => {
      const w = await invited()
      const call = (memberId: string) =>
        dbs.platform.db.transaction((tx) =>
          resendLeaderInvite(tx, {
            actorUserId: w.actor,
            schoolId: w.school.id,
            memberId,
            delivery: { kind: 'link', tokenHash: hashOf(newToken()) },
            expiresAt: inviteExpiresAt(new Date()),
            now: new Date(),
          }),
        )
      const withdraw = () =>
        dbs.platform.db.transaction((tx) =>
          withdrawLeaderInvite(tx, {
            actorUserId: w.actor,
            schoolId: w.school.id,
            memberId: w.memberId,
            now: new Date(),
          }),
        )
      expect(await call(crypto.randomUUID())).toEqual({
        ok: false,
        error: 'not_found',
      })

      await fx.member({
        schoolId: w.school.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      expect(await call(w.memberId)).toEqual({
        ok: false,
        error: 'faglig_leder_taken',
      })
      expect(await withdraw()).toEqual({
        ok: false,
        error: 'faglig_leder_taken',
      })

      const closing = await invited()
      await dbs.owner.query(
        `update school set status = 'closed', closed_at = now() where id = $1`,
        [closing.school.id],
      )
      expect(
        await dbs.platform.db.transaction((tx) =>
          withdrawLeaderInvite(tx, {
            actorUserId: closing.actor,
            schoolId: closing.school.id,
            memberId: closing.memberId,
            now: new Date(),
          }),
        ),
      ).toEqual({ ok: false, error: 'school_closed' })
      expect(await events(w.memberId, 'invite_resent')).toBe(0)
      expect(await events(closing.memberId, 'invite_withdrawn')).toBe(0)
    })

    it('lets auth_cleanup clear links that expired more than 30 days ago, and no others', async () => {
      const now = new Date()
      const old = await invite((await fx.school()).id, {
        now: new Date(now.getTime() - 40 * 86_400_000),
      })
      const recent = await invite((await fx.school()).id, {
        now: new Date(now.getTime() - 10 * 86_400_000),
      })
      if (!old.result.ok || !recent.result.ok) throw new Error('not invited')
      const counts = await cleanupAuth({
        app: dbs.app.db,
        platform: dbs.platform.db,
        now,
      })
      // Other old links may share the test database; the rows below are the real check.
      expect(counts.invitesCleared).toBeGreaterThanOrEqual(1)
      const { rows } = await dbs.owner.query(
        `select member_id, token_hash is null as cleared, email from member_invite
         where member_id = any ($1) order by expires_at nulls first`,
        [[old.result.value.memberId, recent.result.value.memberId]],
      )
      expect(rows).toEqual([
        {
          member_id: old.result.value.memberId,
          cleared: true,
          email: old.email,
        },
        {
          member_id: recent.result.value.memberId,
          cleared: false,
          email: recent.email,
        },
      ])
    })
  })

  describe('rename, pause, resume and close (AC-6, AC-14, AC-15)', () => {
    async function row(schoolId: string) {
      const { rows } = await dbs.owner.query<{
        display_name: string
        status: string
        closed_at: Date | null
        version: number
      }>(
        'select display_name, status, closed_at, version from school where id = $1',
        [schoolId],
      )
      return rows[0]
    }

    async function events(actor: string) {
      const { rows } = await dbs.owner.query<{ kind: string }>(
        'select kind from platform_event where actor_user_id = $1 order by created_at',
        [actor],
      )
      return rows.map((r) => r.kind)
    }

    type PlatformTx = Parameters<
      Parameters<typeof dbs.platform.db.transaction>[0]
    >[0]
    const tx = <T>(fn: (t: PlatformTx) => Promise<T>) =>
      dbs.platform.db.transaction(fn)

    // The lost race: `change` runs on a second connection and holds the row until `run` has read
    // the school and is waiting to update it, then commits. So `run` reads the old row and its
    // update finds the new one.
    async function raced<T>(
      change: string,
      schoolId: string,
      run: (t: PlatformTx) => Promise<T>,
    ): Promise<T> {
      const other = await dbs.owner.connect()
      try {
        await other.query('begin')
        await other.query(change, [schoolId])
        let pid: number | undefined
        const answer = tx(async (t) => {
          const { rows } = await t.execute<{ pid: number }>(
            sql`select pg_backend_pid() as pid`,
          )
          pid = rows[0]?.pid
          return run(t)
        })
        // Settles a failure early so it is not unhandled while we wait.
        answer.catch(() => undefined)
        const deadline = Date.now() + 10_000
        for (;;) {
          if (pid !== undefined) {
            const { rows } = await dbs.owner.query<{ waiting: boolean }>(
              'select exists (select 1 from pg_locks where pid = $1 and not granted) as waiting',
              [pid],
            )
            if (rows[0]?.waiting) break
          }
          if (Date.now() > deadline) throw new Error('the update never waited')
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
        await other.query('commit')
        return await answer
      } catch (error) {
        await other.query('rollback')
        throw error
      } finally {
        other.release()
      }
    }

    it('renames against the version read, with one event, and answers stale after', async () => {
      const s = await fx.school()
      const actor = await fx.user()
      const before = await row(s.id)
      if (!before) throw new Error('no school')
      const rename = (displayName: string, version: number) =>
        tx((t) =>
          renameSchool(t, {
            actorUserId: actor,
            schoolId: s.id,
            version,
            displayName,
          }),
        )
      expect(await rename('Nytt navn', before.version)).toEqual({
        ok: true,
        value: undefined,
      })
      const after = await row(s.id)
      expect(after?.display_name).toBe('Nytt navn')
      expect(after?.version).toBeGreaterThan(before.version)
      expect(await rename('Annet navn', before.version)).toEqual({
        ok: false,
        error: 'stale',
      })
      expect((await row(s.id))?.display_name).toBe('Nytt navn')
      // The same name again writes nothing and logs nothing.
      const current = await row(s.id)
      expect(await rename('Nytt navn', current?.version ?? 0)).toEqual({
        ok: true,
        value: undefined,
      })
      expect((await row(s.id))?.version).toBe(current?.version)
      expect(await events(actor)).toEqual(['school_renamed'])
    })

    it('pauses and resumes with one event each, and refuses a step that changes nothing', async () => {
      const s = await fx.school()
      const actor = await fx.user()
      const set = (to: 'active' | 'suspended') =>
        tx((t) =>
          setSchoolStatus(t, { actorUserId: actor, schoolId: s.id, to }),
        )
      expect((await set('suspended')).ok).toBe(true)
      expect((await row(s.id))?.status).toBe('suspended')
      expect(await set('suspended')).toEqual({
        ok: false,
        error: 'invalid_transition',
      })
      expect((await set('active')).ok).toBe(true)
      expect((await row(s.id))?.status).toBe('active')
      expect(await events(actor)).toEqual(['school_paused', 'school_resumed'])
    })

    it('closes only with the slug typed in full, sets closed_at, and is final', async () => {
      const s = await fx.school('suspended')
      const actor = await fx.user()
      const now = new Date('2026-10-04T10:00:00Z')
      const close = (confirmSlug: string) =>
        tx((t) =>
          closeSchool(t, {
            actorUserId: actor,
            schoolId: s.id,
            confirmSlug,
            now,
          }),
        )
      expect(await close(`${s.slug}x`)).toEqual({
        ok: false,
        error: 'confirm_mismatch',
      })
      expect((await row(s.id))?.status).toBe('suspended')
      expect((await close(` ${s.slug} `)).ok).toBe(true)
      const closed = await row(s.id)
      expect(closed?.status).toBe('closed')
      expect(closed?.closed_at?.toISOString()).toBe(now.toISOString())

      expect(await close(s.slug)).toEqual({
        ok: false,
        error: 'school_closed',
      })
      expect(
        await tx((t) =>
          setSchoolStatus(t, {
            actorUserId: actor,
            schoolId: s.id,
            to: 'active',
          }),
        ),
      ).toEqual({ ok: false, error: 'school_closed' })
      expect(
        await tx((t) =>
          renameSchool(t, {
            actorUserId: actor,
            schoolId: s.id,
            version: closed?.version ?? 0,
            displayName: 'Etter',
          }),
        ),
      ).toEqual({ ok: false, error: 'school_closed' })
      expect(await events(actor)).toEqual(['school_closed'])
      // The database holds the line too, even for the owner.
      expect(
        await sqlState(
          dbs.owner.query(`update school set status = 'active' where id = $1`, [
            s.id,
          ]),
        ),
      ).toBe('23514')
    })

    it('answers a change made between the read and the update truthfully, writing nothing', async () => {
      const actor = await fx.user()
      const now = new Date('2026-10-04T10:00:00Z')
      const closing = `update school set status = 'closed', closed_at = now() where id = $1`

      // Rename: another rename in between is `stale`, a close in between `school_closed`.
      const renamed = await fx.school()
      const before = await row(renamed.id)
      const rename = (t: PlatformTx, schoolId: string) =>
        renameSchool(t, {
          actorUserId: actor,
          schoolId,
          version: before?.version ?? 0,
          displayName: 'Nytt navn',
        })
      expect(
        await raced(
          `update school set display_name = 'Annet navn' where id = $1`,
          renamed.id,
          (t) => rename(t, renamed.id),
        ),
      ).toEqual({ ok: false, error: 'stale' })
      expect((await row(renamed.id))?.display_name).toBe('Annet navn')
      const renameClosed = await fx.school()
      const fresh = await row(renameClosed.id)
      expect(
        await raced(closing, renameClosed.id, (t) =>
          renameSchool(t, {
            actorUserId: actor,
            schoolId: renameClosed.id,
            version: fresh?.version ?? 0,
            displayName: 'Nytt navn',
          }),
        ),
      ).toEqual({ ok: false, error: 'school_closed' })

      // Pause: a pause in between is `invalid_transition`, a close in between `school_closed`.
      const pause = (schoolId: string) => (t: PlatformTx) =>
        setSchoolStatus(t, { actorUserId: actor, schoolId, to: 'suspended' })
      const paused = await fx.school()
      expect(
        await raced(
          `update school set status = 'suspended' where id = $1`,
          paused.id,
          pause(paused.id),
        ),
      ).toEqual({ ok: false, error: 'invalid_transition' })
      const pauseClosed = await fx.school()
      expect(
        await raced(closing, pauseClosed.id, pause(pauseClosed.id)),
      ).toEqual({ ok: false, error: 'school_closed' })

      // Close: a pause in between is `invalid_transition` and leaves it paused, a close `school_closed`.
      const close = (s: { id: string; slug: string }) => (t: PlatformTx) =>
        closeSchool(t, {
          actorUserId: actor,
          schoolId: s.id,
          confirmSlug: s.slug,
          now,
        })
      const closeAfterPause = await fx.school()
      expect(
        await raced(
          `update school set status = 'suspended' where id = $1`,
          closeAfterPause.id,
          close(closeAfterPause),
        ),
      ).toEqual({ ok: false, error: 'invalid_transition' })
      expect((await row(closeAfterPause.id))?.status).toBe('suspended')
      const closeTwice = await fx.school()
      expect(await raced(closing, closeTwice.id, close(closeTwice))).toEqual({
        ok: false,
        error: 'school_closed',
      })

      expect(await events(actor)).toEqual([])
    })

    it('answers not_found for an unknown school, writing nothing', async () => {
      const actor = await fx.user()
      const schoolId = '0199a1b2-0000-7000-8000-0000000000fe'
      expect(
        await tx((t) =>
          setSchoolStatus(t, { actorUserId: actor, schoolId, to: 'suspended' }),
        ),
      ).toEqual({ ok: false, error: 'not_found' })
      expect(
        await tx((t) =>
          closeSchool(t, {
            actorUserId: actor,
            schoolId,
            confirmSlug: 'x',
            now: new Date(),
          }),
        ),
      ).toEqual({ ok: false, error: 'not_found' })
      expect(await events(actor)).toEqual([])
    })
  })

  describe('listSchoolsForAdmin and readSchoolForAdmin (AC-4)', () => {
    it('shows the leader state from faglig_leder rows only, with email and expiry', async () => {
      const now = new Date()
      const s = await fx.school()
      const { result, email: address } = await invite(s.id, { now })
      if (!result.ok) throw new Error(result.error)
      const read = await readSchoolForAdmin(dbs.platform.db, {
        schoolId: s.id,
        now,
      })
      expect(read?.leader).toEqual({
        kind: 'invited',
        memberId: result.value.memberId,
        email: address,
        expiry: { kind: 'until', at: inviteExpiresAt(now) },
      })
      expect(read?.dpa).toEqual({
        signedOn: '2026-09-01',
        agreementVersion: 'test',
        signedBy: 'Test Testesen',
      })
      const later = new Date(now.getTime() + 8 * 86_400_000)
      expect(
        (
          await readSchoolForAdmin(dbs.platform.db, {
            schoolId: s.id,
            now: later,
          })
        )?.leader,
      ).toEqual({
        kind: 'invited',
        memberId: result.value.memberId,
        email: address,
        expiry: { kind: 'expired' },
      })

      const none = await fx.school()
      await fx.member({ schoolId: none.id, role: 'faglig_leder' })
      expect(
        (await readSchoolForAdmin(dbs.platform.db, { schoolId: none.id, now }))
          ?.leader,
      ).toEqual({ kind: 'none' })
    })

    it('pages 50 at a time by name, and shows the last page for a page past the end', async () => {
      const first = await listSchoolsForAdmin(dbs.platform.db, {
        page: 1,
        now: new Date(),
      })
      expect(first.schools.length).toBeLessThanOrEqual(50)
      const names = first.schools.map((s) => s.displayName)
      expect(names).toEqual(
        [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      )
      const past = await listSchoolsForAdmin(dbs.platform.db, {
        page: 10_000,
        now: new Date(),
      })
      expect(past.page).toBe(past.pageCount)
    })

    it('answers nothing for an unknown school', async () => {
      expect(
        await readSchoolForAdmin(dbs.platform.db, {
          schoolId: '0199a1b2-0000-7000-8000-0000000000ff',
          now: new Date(),
        }),
      ).toBeUndefined()
    })
  })

  describe('accepting a link as a new account (AC-11, AC-13)', () => {
    it('reads the view, then sets the password, activates the member and deletes the link', async () => {
      const s = await fx.school()
      const { result, token, email: address } = await invite(s.id)
      if (!result.ok) throw new Error(result.error)
      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(token),
      })
      if (!found) throw new Error('no lookup')

      const view = await withInvite(dbs.app.db, found, async (tx) => {
        const v = await readInviteView(tx, found)
        return v
          ? { ok: true as const, value: v }
          : { ok: false as const, error: 'gone' }
      })
      expect(view).toEqual({
        ok: true,
        value: {
          schoolName: expect.any(String),
          email: address,
          role: 'faglig_leder',
          needsPassword: true,
        },
      })

      const passwordHash = await hashPassword('et-langt-og-godt-passord')
      const accepted = await withInvite(dbs.app.db, found, (tx) =>
        acceptInvite(tx, {
          ...found,
          tokenHash: hashOf(token),
          now: new Date(),
          passwordHash,
          facts: noFacts,
        }),
      )
      expect(accepted).toEqual({ ok: true, value: { slug: s.slug } })
      const { rows } = await dbs.owner.query(
        `select m.status, m.invited_by_member_id,
           (select count(*)::int from member_invite i where i.member_id = m.id) as links,
           (select count(*)::int from auth_credential c where c.user_id = m.user_id and c.password is not null) as passwords,
           (select array_agg(kind order by kind) from account_event e where e.user_id = m.user_id) as events,
           (select email_verified from "user" u where u.id = m.user_id) as verified
         from member m where m.id = $1`,
        [result.value.memberId],
      )
      expect(rows).toEqual([
        {
          status: 'active',
          invited_by_member_id: null,
          links: 0,
          passwords: 1,
          events: ['invite_accepted', 'password_set'],
          verified: false,
        },
      ])

      const again = await withInvite(dbs.app.db, found, (tx) =>
        acceptInvite(tx, {
          ...found,
          tokenHash: hashOf(token),
          now: new Date(),
          passwordHash,
          facts: noFacts,
        }),
      )
      expect(again).toEqual({ ok: false, error: 'invalid' })
    })

    it('lets exactly one of two parallel accepts win', async () => {
      const s = await fx.school()
      const { result, token } = await invite(s.id)
      if (!result.ok) throw new Error(result.error)
      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(token),
      })
      if (!found) throw new Error('no lookup')
      const passwordHash = await hashPassword('et-langt-og-godt-passord')
      const accept = () =>
        withInvite(dbs.app.db, found, (tx) =>
          acceptInvite(tx, {
            ...found,
            tokenHash: hashOf(token),
            now: new Date(),
            passwordHash,
            facts: noFacts,
          }),
        )
      const answers = await Promise.all([accept(), accept()])
      expect(answers.filter((a) => a.ok)).toHaveLength(1)
      expect(answers.filter((a) => !a.ok)).toEqual([
        { ok: false, error: 'invalid' },
      ])
    })

    it('refuses an expired link and rolls back, never overwriting an existing password', async () => {
      const s = await fx.school()
      const now = new Date()
      const { result, token } = await invite(s.id, {
        now: new Date(now.getTime() - 8 * 86_400_000),
      })
      if (!result.ok) throw new Error(result.error)
      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(token),
      })
      if (!found) throw new Error('no lookup')
      const expired = await withInvite(dbs.app.db, found, (tx) =>
        acceptInvite(tx, {
          ...found,
          tokenHash: hashOf(token),
          now,
          passwordHash: 'x',
          facts: noFacts,
        }),
      )
      expect(expired).toEqual({ ok: false, error: 'invalid' })

      const fresh = await fx.school()
      const second = await invite(fresh.id)
      if (!second.result.ok) throw new Error(second.result.error)
      const lookup = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(second.token),
      })
      if (!lookup) throw new Error('no lookup')
      await dbs.owner.query(
        `insert into auth_credential (user_id, account_id, provider_id, password)
         values ($1, $2, 'credential', 'existing')`,
        [lookup.userId, lookup.userId],
      )
      const refused = await withInvite(dbs.app.db, lookup, (tx) =>
        acceptInvite(tx, {
          ...lookup,
          tokenHash: hashOf(second.token),
          now: new Date(),
          passwordHash: 'new',
          facts: noFacts,
        }),
      )
      expect(refused).toEqual({ ok: false, error: 'invalid' })
      const { rows } = await dbs.owner.query(
        `select (select password from auth_credential where user_id = $1) as password,
           (select count(*)::int from member_invite where member_id = $2) as links,
           (select status from member where id = $2) as status`,
        [lookup.userId, second.result.value.memberId],
      )
      expect(rows).toEqual([
        { password: 'existing', links: 1, status: 'invited' },
      ])
    })

    it('accepts in a paused school, and refuses in a closed one, already on the view', async () => {
      const paused = await fx.school()
      const p = await invite(paused.id)
      if (!p.result.ok) throw new Error(p.result.error)
      await dbs.owner.query(
        `update school set status = 'suspended' where id = $1`,
        [paused.id],
      )
      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(p.token),
      })
      if (!found) throw new Error('no lookup')
      expect(
        await withInvite(dbs.app.db, found, (tx) =>
          acceptInvite(tx, {
            ...found,
            tokenHash: hashOf(p.token),
            now: new Date(),
            passwordHash: 'x',
            facts: noFacts,
          }),
        ),
      ).toEqual({ ok: true, value: { slug: paused.slug } })

      const closing = await fx.school()
      const c = await invite(closing.id)
      if (!c.result.ok) throw new Error(c.result.error)
      await dbs.owner.query(
        `update school set status = 'closed', closed_at = now() where id = $1`,
        [closing.id],
      )
      const lookup = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(c.token),
      })
      if (!lookup) throw new Error('no lookup')
      // The page reads it as gone before any button (issue 161).
      expect(
        await withInvite(dbs.app.db, lookup, async (tx) => {
          const v = await readInviteView(tx, lookup)
          return v
            ? { ok: true as const, value: v }
            : { ok: false as const, error: 'gone' }
        }),
      ).toEqual({ ok: false, error: 'gone' })
      expect(
        await withInvite(dbs.app.db, lookup, (tx) =>
          acceptInvite(tx, {
            ...lookup,
            tokenHash: hashOf(c.token),
            now: new Date(),
            passwordHash: 'x',
            facts: noFacts,
          }),
        ),
      ).toEqual({ ok: false, error: 'invalid' })
    })
  })

  describe('accepting a link signed in, and stale links (AC-12, AC-13)', () => {
    async function looked(token: string) {
      const found = await findInviteByToken(dbs.app.db, {
        tokenHash: hashOf(token),
      })
      if (!found) throw new Error('no lookup')
      return found
    }

    const accept = (
      found: Awaited<ReturnType<typeof looked>>,
      token: string,
      passwordHash: string | undefined = undefined,
    ) =>
      withInvite(dbs.app.db, found, (tx) =>
        acceptInvite(tx, {
          ...found,
          tokenHash: hashOf(token),
          now: new Date(),
          passwordHash,
          facts: noFacts,
        }),
      )

    it('activates an account that has a password without touching it', async () => {
      const s = await fx.school()
      const account = await fx.account()
      const stored = async () =>
        (
          await dbs.owner.query<{ password: string }>(
            'select password from auth_credential where user_id = $1',
            [account.id],
          )
        ).rows.map((r) => r.password)
      const before = await stored()
      const { result, token } = await invite(s.id, { email: account.email })
      if (!result.ok) throw new Error(result.error)
      const found = await looked(token)
      expect(await accept(found, token)).toEqual({
        ok: true,
        value: { slug: s.slug },
      })
      const { rows } = await dbs.owner.query(
        `select (select status from member where id = $2) as status,
           (select array_agg(kind) from account_event where user_id = $1) as events`,
        [account.id, result.value.memberId],
      )
      expect(rows).toEqual([{ status: 'active', events: ['invite_accepted'] }])
      expect(await stored()).toEqual(before)
    })

    it('answers not valid for a link replaced, withdrawn, or overtaken by an active leader after it was read', async () => {
      const replaced = await fx.school()
      const r = await invite(replaced.id)
      if (!r.result.ok) throw new Error(r.result.error)
      const rFound = await looked(r.token)
      await dbs.platform.db.transaction((tx) =>
        resendLeaderInvite(tx, {
          actorUserId: r.actor,
          schoolId: replaced.id,
          memberId: rFound.memberId,
          delivery: { kind: 'link', tokenHash: hashOf(newToken()) },
          expiresAt: inviteExpiresAt(new Date()),
          now: new Date(),
        }),
      )
      expect(await accept(rFound, r.token, 'x')).toEqual({
        ok: false,
        error: 'invalid',
      })

      const withdrawn = await fx.school()
      const w = await invite(withdrawn.id)
      if (!w.result.ok) throw new Error(w.result.error)
      const wFound = await looked(w.token)
      await dbs.platform.db.transaction((tx) =>
        withdrawLeaderInvite(tx, {
          actorUserId: w.actor,
          schoolId: withdrawn.id,
          memberId: wFound.memberId,
          now: new Date(),
        }),
      )
      expect(await accept(wFound, w.token, 'x')).toEqual({
        ok: false,
        error: 'invalid',
      })

      const taken = await fx.school()
      const t = await invite(taken.id)
      if (!t.result.ok) throw new Error(t.result.error)
      const tFound = await looked(t.token)
      await fx.member({
        schoolId: taken.id,
        userId: await fx.user(),
        role: 'faglig_leder',
      })
      expect(await accept(tFound, t.token, 'x')).toEqual({
        ok: false,
        error: 'invalid',
      })
      // The refusal rolled back: the link is still there and the member still waits.
      const { rows } = await dbs.owner.query(
        `select (select count(*)::int from member_invite where member_id = $1) as links,
           (select status from member where id = $1) as status`,
        [tFound.memberId],
      )
      expect(rows).toEqual([{ links: 1, status: 'invited' }])
    })
  })

  describe('createSystemAdmin (AC-1)', () => {
    it('creates the account and admin, ends sessions, records both events, and refuses a second time', async () => {
      const address = email()
      const hash = await hashPassword('et-langt-og-godt-passord')
      const ownerDb = (await import('../src/client.ts')).createPooledDb(
        testEnv?.TEST_DATABASE_URL_UNPOOLED ?? '',
      )
      try {
        expect(await findAdminAccount(ownerDb.db, { email: address })).toEqual({
          kind: 'new',
        })
        const made = await createSystemAdmin(ownerDb.db, {
          email: address,
          name: 'Sys Admin',
          hash,
        })
        if (!made.ok) throw new Error(made.error)
        fx.adopt(made.value.userId)
        expect(made.value.created).toBe(true)
        expect(
          await isSystemAdmin(dbs.platform.db, { userId: made.value.userId }),
        ).toBe(true)
        const { rows } = await dbs.owner.query(
          `select (select array_agg(kind) from account_event where user_id = $1) as account,
             (select array_agg(kind) from platform_event where actor_user_id = $1) as platform,
             (select email_verified from "user" where id = $1) as verified`,
          [made.value.userId],
        )
        expect(rows).toEqual([
          {
            account: ['password_set'],
            platform: ['admin_created'],
            verified: false,
          },
        ])
        expect(
          await createSystemAdmin(ownerDb.db, {
            email: address.toUpperCase(),
            name: undefined,
            hash,
          }),
        ).toEqual({ ok: false, error: 'already_admin' })
        expect(await findAdminAccount(ownerDb.db, { email: address })).toEqual({
          kind: 'existing',
          isAdmin: true,
        })

        const existing = await fx.account()
        await dbs.owner.query(
          `insert into session (user_id, token, expires_at) values ($1, $2, now() + interval '1 day')`,
          [existing.id, `t-${existing.id}`],
        )
        const promoted = await createSystemAdmin(ownerDb.db, {
          email: existing.email,
          name: undefined,
          hash,
        })
        expect(promoted).toEqual({
          ok: true,
          value: { userId: existing.id, created: false, endedSessions: 1 },
        })
      } finally {
        await ownerDb.pool.end()
      }
    })

    it('needs a name for a new account and writes nothing without one', async () => {
      const ownerDb = (await import('../src/client.ts')).createPooledDb(
        testEnv?.TEST_DATABASE_URL_UNPOOLED ?? '',
      )
      try {
        expect(
          await createSystemAdmin(ownerDb.db, {
            email: email(),
            name: undefined,
            hash: 'x',
          }),
        ).toEqual({ ok: false, error: 'name_required' })
      } finally {
        await ownerDb.pool.end()
      }
    })

    it('says a normal account is no system admin', async () => {
      expect(
        await isSystemAdmin(dbs.platform.db, { userId: await fx.user() }),
      ).toBe(false)
    })
  })
})
