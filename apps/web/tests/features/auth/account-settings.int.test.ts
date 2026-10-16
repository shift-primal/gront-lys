import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { type Auth, createAuth } from '../../../src/features/auth/auth.ts'
import {
  codeThrottleKeys,
  throttleHasher,
} from '../../../src/features/auth/throttle-keys.ts'
import { totpFor } from '../../support/totp.ts'

const origin = 'http://localhost:3000'
const secret = 'test-secret-that-is-at-least-32-characters'
const breachedPassword = 'et-passord-som-har-lekket-ut'

// Spec 0014, milestone 3: the password change, turning two factor off, new recovery codes, the
// per account password count, and remembered browsers, through Better Auth as configured.
describe.skipIf(!testEnv)(
  'account settings through Better Auth (spec 0014)',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    let auth: Auth
    let ipCounter = 0
    const pending: Promise<void>[] = []
    const breachChecks: string[] = []
    async function settle() {
      while (pending.length > 0) await Promise.all(pending.splice(0))
    }

    beforeAll(() => {
      dbs = connectTestDbs()
      fx = createFixture(dbs.owner)
      const quiet = () => {}
      auth = createAuth({
        db: dbs.app.db,
        secret,
        baseURL: origin,
        secureCookies: false,
        logger: { debug: quiet, info: quiet, warn: quiet, error: quiet },
        reportError: () => {},
        reportWarning: () => {},
        checkBreached: async (password) => {
          breachChecks.push(password)
          return password === breachedPassword ? 'breached' : 'clean'
        },
        runInBackground: (work) => {
          pending.push(work)
        },
      })
    })

    afterAll(async () => {
      await fx?.cleanup()
      await dbs?.end()
    })

    // A fresh address per request keeps Better Auth's per IP limits out of the way.
    function freshIp(): string {
      ipCounter += 1
      return `198.51.100.${(ipCounter % 250) + 1}`
    }

    function post(
      path: string,
      body: unknown,
      cookie?: string,
      ip = freshIp(),
    ) {
      return auth.handler(
        new Request(`${origin}/api/auth${path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin,
            'user-agent': 'vitest',
            'x-real-ip': ip,
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(body),
        }),
      )
    }

    function cookiesOf(response: Response): string {
      return response.headers
        .getSetCookie()
        .filter((c) => !/Max-Age=0/i.test(c))
        .map((c) => c.split(';')[0] ?? '')
        .join('; ')
    }

    function cookieNamed(response: Response, name: string): string | undefined {
      return response.headers
        .getSetCookie()
        .find((c) => c.startsWith(`${name}=`) && !/Max-Age=0/i.test(c))
        ?.split(';')[0]
    }

    async function kinds(userId: string): Promise<string[]> {
      await settle()
      const { rows } = await dbs.owner.query<{ kind: string }>(
        'select kind from account_event where user_id = $1 order by at, kind',
        [userId],
      )
      return rows.map((r) => r.kind)
    }

    async function sessions(userId: string) {
      const { rows } = await dbs.owner.query<{
        id: string
        confirmed_at: Date | null
      }>(
        'select id, confirmed_at from session where user_id = $1 order by created_at',
        [userId],
      )
      return rows
    }

    async function signIn(account: { email: string; password: string }) {
      const response = await post('/sign-in/email', account)
      expect(response.status).toBe(200)
      return cookiesOf(response)
    }

    // A remembered browser row as the plugin writes it, without its cookie.
    async function rememberRow(userId: string) {
      await dbs.owner.query(
        `insert into verification (identifier, value, expires_at)
         values ($1, $2, now() + interval '30 days')`,
        [`trust-device-${randomUUID()}`, userId],
      )
    }

    async function rememberedCount(userId: string): Promise<number> {
      const { rows } = await dbs.owner.query<{ n: number }>(
        `select count(*)::int as n from verification
         where identifier like 'trust-device-%' and value = $1`,
        [userId],
      )
      return rows[0]?.n ?? 0
    }

    async function staleSessions(userId: string) {
      await dbs.owner.query(
        `update session set confirmed_at = now() - interval '11 minutes' where user_id = $1`,
        [userId],
      )
    }

    // An account with two factor on, through the real setup, and its signed in cookie.
    async function enrolled() {
      const account = await fx.account()
      const cookie = await signIn(account)
      const enabled = await post(
        '/two-factor/enable',
        { password: account.password },
        cookie,
      )
      const setup = (await enabled.json()) as { totpURI: string }
      const verified = await post(
        '/two-factor/verify-totp',
        { code: totpFor(setup.totpURI) },
        cookie,
      )
      expect(verified.status).toBe(200)
      return { account, setup, cookie: cookiesOf(verified) }
    }

    it('changes the password, ends every other session and remembered browser, keeps the confirmation, and sends no token (AC-6, AC-7, AC-9, AC-13)', async () => {
      const account = await fx.account()
      const other = await signIn(account)
      const cookie = await signIn(account)
      await rememberRow(account.id)
      const [, confirmed] = await sessions(account.id)
      await dbs.owner.query(
        `insert into email_change (user_id, new_email, step, token_hash, expires_at)
         values ($1, $2, 'confirm_new', $3, now() + interval '1 hour')`,
        [account.id, `ny-${account.id}@example.no`, `hash-${account.id}`],
      )
      // Wrong codes counted against the account end with the password (spec 0014, AC-3).
      const codeKey = codeThrottleKeys(secret)(account.id, undefined).code
      await dbs.owner.query(
        'insert into rate_limit (key, count, last_request) values ($1, 15, $2)',
        [codeKey, Date.now()],
      )

      const wrong = await post(
        '/change-password',
        {
          currentPassword: 'ikke-passordet-mitt',
          newPassword: 'et-helt-nytt-passord',
        },
        cookie,
      )
      expect(wrong.status).toBe(400)
      expect(await wrong.json()).toMatchObject({ code: 'INVALID_PASSWORD' })

      // Asking to keep the other sessions changes nothing: the server forces it.
      const changed = await post(
        '/change-password',
        {
          currentPassword: account.password,
          newPassword: 'et-helt-nytt-passord',
          revokeOtherSessions: false,
        },
        cookie,
      )
      expect(changed.status).toBe(200)
      expect(await changed.json()).toEqual({ ok: true })
      expect(cookieNamed(changed, 'better-auth.session_token')).toBeDefined()

      const live = await sessions(account.id)
      expect(live).toHaveLength(1)
      expect(live[0]?.confirmed_at?.getTime()).toBe(
        confirmed?.confirmed_at?.getTime(),
      )
      expect(await rememberedCount(account.id)).toBe(0)
      // A change of email in progress ends too (spec 0014, AC-10).
      const { rows: pending } = await dbs.owner.query(
        'select 1 from email_change where user_id = $1',
        [account.id],
      )
      expect(pending).toHaveLength(0)
      expect((await post('/sign-out', {}, other)).status).toBe(200)
      expect(await kinds(account.id)).toContain('password_changed')
      await expect
        .poll(async () => {
          const { rows } = await dbs.owner.query(
            'select 1 from rate_limit where key = $1',
            [codeKey],
          )
          return rows.length
        })
        .toBe(0)

      const again = await post('/sign-in/email', {
        email: account.email,
        password: 'et-helt-nytt-passord',
      })
      expect(again.status).toBe(200)
    })

    it('refuses a password change without a session before any breach check, and a breached new password with one (AC-9)', async () => {
      const before = breachChecks.length
      const anonymous = await post('/change-password', {
        currentPassword: 'hva-som-helst-her',
        newPassword: breachedPassword,
      })
      expect(anonymous.status).toBe(401)
      expect(breachChecks).toHaveLength(before)

      const account = await fx.account()
      const cookie = await signIn(account)
      const breached = await post(
        '/change-password',
        { currentPassword: account.password, newPassword: breachedPassword },
        cookie,
      )
      expect(breached.status).toBe(400)
      expect(await breached.json()).toMatchObject({ code: 'PASSWORD_BREACHED' })
      expect(await sessions(account.id)).toHaveLength(1)
    })

    it('stops a session’s password checks after five wrong passwords in 15 minutes, from any IP, and leaves the owner’s other session alone (review)', async () => {
      const account = await fx.account()
      const owner = await signIn(account)
      const cookie = await signIn(account)
      for (let i = 0; i < 5; i += 1) {
        const wrong = await post(
          '/two-factor/enable',
          { password: `feil-passord-${i}` },
          cookie,
        )
        expect(wrong.status).toBe(400)
      }
      const refused = await post(
        '/two-factor/enable',
        { password: account.password },
        cookie,
      )
      expect(refused.status).toBe(429)
      expect(await refused.json()).toMatchObject({ code: 'PASSWORD_THROTTLED' })

      const own = await post(
        '/two-factor/enable',
        { password: account.password },
        owner,
      )
      expect(own.status).toBe(200)
    })

    it('clears the count once a password passes', async () => {
      const account = await fx.account()
      const cookie = await signIn(account)
      for (let i = 0; i < 4; i += 1) {
        await post('/two-factor/enable', { password: `feil-${i}` }, cookie)
      }
      const right = await post(
        '/two-factor/enable',
        { password: account.password },
        cookie,
      )
      expect(right.status).toBe(200)
      const wrongAgain = await post(
        '/two-factor/enable',
        { password: 'feil-igjen-etterpå' },
        cookie,
      )
      expect(wrongAgain.status).toBe(400)
    })

    it('asks for a code step up before turning two factor off on a stale session, then turns it off and forgets every browser (AC-5, AC-6, AC-13)', async () => {
      const { account, cookie } = await enrolled()
      await rememberRow(account.id)
      await staleSessions(account.id)

      const stale = await post(
        '/two-factor/disable',
        { password: account.password },
        cookie,
      )
      expect(stale.status).toBe(403)
      expect(await stale.json()).toMatchObject({
        code: 'STEP_UP_REQUIRED',
        twoFactor: true,
      })
      const { rows: still } = await dbs.owner.query<{ on: boolean }>(
        'select two_factor_enabled as on from "user" where id = $1',
        [account.id],
      )
      expect(still[0]?.on).toBe(true)

      await dbs.owner.query(
        'update session set confirmed_at = now() where user_id = $1',
        [account.id],
      )
      const off = await post(
        '/two-factor/disable',
        { password: account.password },
        cookie,
      )
      expect(off.status).toBe(200)
      const { rows } = await dbs.owner.query<{ on: boolean; rows: number }>(
        `select u.two_factor_enabled as on,
              (select count(*)::int from two_factor where user_id = u.id) as rows
         from "user" u where u.id = $1`,
        [account.id],
      )
      expect(rows[0]).toEqual({ on: false, rows: 0 })
      expect(await rememberedCount(account.id)).toBe(0)
      expect(await kinds(account.id)).toContain('two_factor_disabled')
    })

    it('makes ten new recovery codes only behind a fresh code step up, and records it (AC-2, AC-5, AC-13)', async () => {
      const { account, cookie } = await enrolled()
      await staleSessions(account.id)
      const stale = await post(
        '/two-factor/generate-backup-codes',
        { password: account.password },
        cookie,
      )
      expect(stale.status).toBe(403)

      await dbs.owner.query(
        'update session set confirmed_at = now() where user_id = $1',
        [account.id],
      )
      const fresh = await post(
        '/two-factor/generate-backup-codes',
        { password: account.password },
        cookie,
      )
      expect(fresh.status).toBe(200)
      const body = (await fresh.json()) as { backupCodes: string[] }
      expect(body.backupCodes).toHaveLength(10)
      expect(await kinds(account.id)).toContain('backup_codes_generated')
    })

    it('needs a code step up for a password change on a two factor account (AC-9)', async () => {
      const { account, cookie } = await enrolled()
      await staleSessions(account.id)
      const stale = await post(
        '/change-password',
        {
          currentPassword: account.password,
          newPassword: 'et-annet-nytt-passord',
        },
        cookie,
      )
      expect(stale.status).toBe(403)
      expect(await stale.json()).toMatchObject({ code: 'STEP_UP_REQUIRED' })
    })

    it('lets a remembered browser skip the code, and its sign in skip the full email wide count (AC-6)', async () => {
      const { account, setup } = await enrolled()
      await dbs.owner.query('delete from session where user_id = $1', [
        account.id,
      ])

      // Sign in with the code and "Husk denne nettleseren".
      const password = await post('/sign-in/email', account)
      const twoFactorCookie = cookieNamed(password, 'better-auth.two_factor')
      const trusted = await post(
        '/two-factor/verify-totp',
        { code: totpFor(setup.totpURI), trustDevice: true },
        twoFactorCookie,
      )
      expect(trusted.status).toBe(200)
      const trustCookie = cookieNamed(trusted, 'better-auth.trust_device')
      expect(trustCookie).toBeDefined()
      expect(await rememberedCount(account.id)).toBe(1)

      // Someone elsewhere fills the email wide count.
      const keys = throttleHasher(secret)(account.email, undefined)
      await dbs.owner.query(
        `insert into rate_limit (id, key, count, last_request)
         values (gen_random_uuid(), $1, 999, $2)
         on conflict (key) do update set count = 999, last_request = $2`,
        [keys.email, Date.now()],
      )

      const elsewhere = await post('/sign-in/email', account)
      expect(elsewhere.status).toBe(429)

      const remembered = await post('/sign-in/email', account, trustCookie)
      expect(remembered.status).toBe(200)
      expect(await remembered.json()).toEqual({ ok: true })
      expect(cookieNamed(remembered, 'better-auth.session_token')).toBeDefined()

      // A remembered browser of another account counts as none.
      const stranger = await fx.account()
      const notTheirs = await post('/sign-in/email', stranger, trustCookie)
      expect(notTheirs.status).toBe(200)
    })
  },
)
