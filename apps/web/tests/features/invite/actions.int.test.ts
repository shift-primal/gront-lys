import {
  inviteLeader,
  inviteMember,
  inviteTokenHash,
  newInviteToken,
  withSchool,
} from '@gront-lys/db'
import { verifyPassword } from 'better-auth/crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import type { SignedIn } from '../../../src/features/access/account-fn.ts'
import {
  type InviteDeps,
  type InviteHandlerContext,
  runInviteAction,
} from '../../../src/features/access/invite-fn.ts'
import type { BreachAnswer } from '../../../src/features/auth/breach.ts'
import { inviteThrottleKey } from '../../../src/features/auth/throttle-keys.ts'
import {
  acceptSignedInAction,
  acceptWithPasswordAction,
  readInviteAction,
} from '../../../src/features/invite/actions.ts'

// Spec 0008, AC-10 to AC-13: the invite pair (throttle, lookup, invalid and expired), the accept
// of a new account, and the signed in accept of an existing one, against the real database.
describe.skipIf(!testEnv)('the invite page actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  const throttleKey = inviteThrottleKey('a-test-secret-for-the-invite-throttle')
  const keys: string[] = []
  const now = new Date('2026-10-04T10:00:00Z')

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    if (keys.length > 0) {
      await dbs?.owner.query('delete from rate_limit where key = any ($1)', [
        keys,
      ])
    }
    await fx?.cleanup()
    await dbs?.end()
  })

  // Every test calls from its own IP, so the shared per IP count starts at zero.
  function deps(
    session: SignedIn | undefined = undefined,
    at: Date = now,
  ): InviteDeps {
    const ip = `192.0.2.${Math.floor(Math.random() * 250) + 1}-${crypto.randomUUID()}`
    keys.push(throttleKey(ip))
    return {
      db: dbs.app.db,
      resolveSession: async () => session,
      requestFacts: () => ({ ipAddress: ip, userAgent: 'vitest' }),
      throttleKey,
      now: () => at,
    }
  }

  // A school with its agreement and a waiting invite for a new account, made the way the admin
  // area makes it.
  async function invited(options: { expiresAt?: Date; email?: string } = {}) {
    const school = await fx.school()
    const token = newInviteToken()
    const email =
      options.email ?? `ny-${crypto.randomUUID().slice(0, 8)}@example.no`
    const result = await dbs.platform.db.transaction((tx) =>
      inviteLeader(tx, {
        actorUserId: crypto.randomUUID(),
        schoolId: school.id,
        givenName: 'Kari',
        familyName: 'Nordmann',
        email,
        delivery: { kind: 'link', tokenHash: inviteTokenHash(token) },
        expiresAt: options.expiresAt ?? new Date('2026-10-11T10:00:00Z'),
        now,
      }),
    )
    if (!result.ok) throw new Error(result.error)
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    const userId = rows[0]?.id ?? ''
    fx.adopt(userId)
    return { school, token, email, userId }
  }

  function read(token: string, d: InviteDeps = deps()) {
    return runInviteAction(d, { data: { token }, handler: readInviteAction })
  }

  const signIns: { email: string; password: string }[] = []
  function acceptDeps(
    answer: BreachAnswer = 'clean',
    signedIn = true,
    warnings: string[] = [],
  ) {
    return {
      checkBreached: async () => answer,
      reportWarning: (message: string) => warnings.push(message),
      signIn: async (email: string, password: string) => {
        signIns.push({ email, password })
        return signedIn
      },
    }
  }

  function accept(
    token: string,
    password: string,
    extra = acceptDeps(),
    d: InviteDeps = deps(),
  ) {
    return runInviteAction(d, {
      data: { token, password },
      handler: (
        ctx: InviteHandlerContext<{ token: string; password: string }>,
      ) => acceptWithPasswordAction(ctx, extra),
    })
  }

  it('answers invalid for an unknown token and expired for an old one, before the body runs', async () => {
    expect(await read(newInviteToken())).toEqual({
      ok: false,
      error: 'invalid',
    })
    const old = await invited({ expiresAt: new Date('2026-10-04T09:00:00Z') })
    expect(await read(old.token)).toEqual({ ok: false, error: 'expired' })
  })

  it('refuses the eleventh call in a minute from one IP', async () => {
    const d = deps()
    for (let i = 0; i < 10; i++) {
      expect(await read(newInviteToken(), d)).toEqual({
        ok: false,
        error: 'invalid',
      })
    }
    expect(await read(newInviteToken(), d)).toMatchObject({
      ok: false,
      error: 'throttled',
    })
  })

  it('shows the school, the email, the password need and who is signed in', async () => {
    const link = await invited()
    const { rows } = await dbs.owner.query<{ display_name: string }>(
      'select display_name from school where id = $1',
      [link.school.id],
    )
    expect(await read(link.token)).toEqual({
      ok: true,
      value: {
        schoolName: rows[0]?.display_name,
        email: link.email,
        role: 'faglig_leder',
        needsPassword: true,
        signedInAs: 'none',
      },
    })
    const mine = await read(
      link.token,
      deps({ userId: link.userId, sessionId: crypto.randomUUID() }),
    )
    expect(mine.ok && mine.value.signedInAs).toBe('invitee')
    const other = await read(
      link.token,
      deps({ userId: crypto.randomUUID(), sessionId: crypto.randomUUID() }),
    )
    expect(other.ok && other.value.signedInAs).toBe('other')
  })

  it('checks the password before any write, and a breached one changes nothing', async () => {
    const link = await invited()
    expect(await accept(link.token, 'kort')).toEqual({
      ok: false,
      error: 'too_short',
    })
    expect(await accept(link.token, 'x'.repeat(129))).toEqual({
      ok: false,
      error: 'too_long',
    })
    expect(
      await accept(
        link.token,
        'et-passord-fra-en-lekkasje',
        acceptDeps('breached'),
      ),
    ).toEqual({ ok: false, error: 'breached' })
    const read1 = await read(link.token)
    expect(read1.ok && read1.value.needsPassword).toBe(true)
  })

  it('accepts once: the password stored, the member active, the link gone, the events recorded, then signed in', async () => {
    const link = await invited()
    const warnings: string[] = []
    const password = 'et-langt-og-godt-passord'
    const result = await accept(
      link.token,
      password,
      acceptDeps('unknown', true, warnings),
    )
    expect(result).toEqual({
      ok: true,
      value: { slug: link.school.slug, signedIn: true },
    })
    expect(warnings).toEqual(['breach check gave no answer; password accepted'])
    expect(signIns.at(-1)).toEqual({ email: link.email, password })

    const credential = await dbs.owner.query<{ password: string }>(
      "select password from auth_credential where user_id = $1 and provider_id = 'credential'",
      [link.userId],
    )
    expect(
      await verifyPassword({
        hash: credential.rows[0]?.password ?? '',
        password,
      }),
    ).toBe(true)
    const member = await dbs.owner.query<{ status: string }>(
      'select status from member where user_id = $1 and school_id = $2',
      [link.userId, link.school.id],
    )
    expect(member.rows[0]?.status).toBe('active')
    const events = await dbs.owner.query<{ kind: string }>(
      'select kind from account_event where user_id = $1 order by kind',
      [link.userId],
    )
    expect(events.rows.map((r) => r.kind)).toEqual([
      'invite_accepted',
      'password_set',
    ])
    const verified = await dbs.owner.query<{ email_verified: boolean }>(
      'select email_verified from "user" where id = $1',
      [link.userId],
    )
    expect(verified.rows[0]?.email_verified).toBe(false)

    // The link worked once (AC-13).
    expect(await accept(link.token, password)).toEqual({
      ok: false,
      error: 'invalid',
    })
  })

  // The accept locks the school row (lockLeaderContext) while the invitee is no leader. The guard
  // on school updates is a trigger, not an UPDATE policy, so the lock still sees the row (spec
  // 0011, AC-15).
  it('accepts a teacher invite in a school that has an active faglig leder', async () => {
    const school = await fx.school()
    const leaderAccount = await fx.user()
    const leader = await fx.member({
      schoolId: school.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    const token = newInviteToken()
    const email = `laerer-${crypto.randomUUID().slice(0, 8)}@example.no`
    const invite = await withSchool(
      dbs.app.db,
      { userId: leaderAccount, slug: school.slug },
      (tx) =>
        inviteMember(tx, {
          schoolId: school.id,
          actorUserId: leaderAccount,
          actorMemberId: leader,
          givenName: 'Ola',
          familyName: 'Nordmann',
          email,
          role: 'teacher',
          delivery: { kind: 'link', tokenHash: inviteTokenHash(token) },
          expiresAt: new Date('2026-10-11T10:00:00Z'),
          now,
        }),
    )
    expect(invite.ok && invite.value.ok).toBe(true)
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    const userId = rows[0]?.id ?? ''
    fx.adopt(userId)

    const result = await accept(token, 'et-langt-laererpassord')
    expect(result).toEqual({
      ok: true,
      value: { slug: school.slug, signedIn: true },
    })
    const member = await dbs.owner.query<{ status: string; role: string }>(
      'select status, role from member where user_id = $1 and school_id = $2',
      [userId, school.id],
    )
    expect(member.rows[0]).toEqual({ status: 'active', role: 'teacher' })
  })

  it('keeps the accept when the sign in after it fails', async () => {
    const link = await invited()
    const result = await accept(
      link.token,
      'et-annet-langt-passord',
      acceptDeps('clean', false),
    )
    expect(result).toEqual({
      ok: true,
      value: { slug: link.school.slug, signedIn: false },
    })
  })

  describe('an account that already has a password (AC-12)', () => {
    const session = (userId: string): SignedIn => ({
      userId,
      sessionId: crypto.randomUUID(),
    })
    const acceptSignedIn = (token: string, d: InviteDeps) =>
      runInviteAction(d, { data: { token }, handler: acceptSignedInAction })

    it('asks to sign in, then accepts as that account without touching the password', async () => {
      const account = await fx.account()
      const link = await invited({ email: account.email })
      const before = await dbs.owner.query<{ password: string }>(
        'select password from auth_credential where user_id = $1',
        [account.id],
      )
      const view = await read(link.token)
      expect(view.ok && view.value.needsPassword).toBe(false)

      expect(await acceptSignedIn(link.token, deps())).toEqual({
        ok: false,
        error: 'other_account',
      })
      expect(
        await acceptSignedIn(link.token, deps(session(crypto.randomUUID()))),
      ).toEqual({ ok: false, error: 'other_account' })
      // A refused accept left the link working.
      expect(
        await acceptSignedIn(link.token, deps(session(account.id))),
      ).toEqual({ ok: true, value: { slug: link.school.slug } })

      const after = await dbs.owner.query<{ password: string }>(
        'select password from auth_credential where user_id = $1',
        [account.id],
      )
      expect(after.rows).toEqual(before.rows)
      const member = await dbs.owner.query<{ status: string }>(
        'select status from member where user_id = $1 and school_id = $2',
        [account.id, link.school.id],
      )
      expect(member.rows[0]?.status).toBe('active')
      expect(
        await acceptSignedIn(link.token, deps(session(account.id))),
      ).toEqual({ ok: false, error: 'invalid' })
    })

    it('never accepts a link meant for a new account this way', async () => {
      const link = await invited()
      expect(
        await acceptSignedIn(link.token, deps(session(link.userId))),
      ).toEqual({ ok: false, error: 'invalid' })
      const view = await read(link.token)
      expect(view.ok && view.value.needsPassword).toBe(true)
    })
  })
})
