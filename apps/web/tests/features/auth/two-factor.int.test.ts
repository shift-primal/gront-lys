import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { type Auth, createAuth } from '../../../src/features/auth/auth.ts'
import { codeThrottleKeys } from '../../../src/features/auth/throttle-keys.ts'
import { totpFor, wrongCode } from '../../support/totp.ts'

const origin = 'http://localhost:3000'
const secret = 'test-secret-that-is-at-least-32-characters'

// Spec 0014, milestone 1: the setup, the sign in code step, recovery codes, the lockout, the
// events, and the secrets at rest, through Better Auth as configured.
describe.skipIf(!testEnv)('two factor through Better Auth (spec 0014)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let auth: Auth
  let ipCounter = 0
  const pending: Promise<void>[] = []
  const logged: string[] = []
  async function settle() {
    while (pending.length > 0) await Promise.all(pending.splice(0))
  }

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    const collect = (fields: object, message: string) => {
      logged.push(JSON.stringify({ fields, message }))
    }
    auth = createAuth({
      db: dbs.app.db,
      secret,
      baseURL: origin,
      secureCookies: false,
      logger: { debug: collect, info: collect, warn: collect, error: collect },
      reportError: (error) => logged.push(String(error)),
      reportWarning: (message) => logged.push(message),
      checkBreached: async () => 'clean',
      runInBackground: (work) => {
        pending.push(work)
      },
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  // A fresh address per request keeps Better Auth's per IP limits (3 per 10 seconds on
  // /two-factor/*) out of the way.
  function freshIp(): string {
    ipCounter += 1
    return `203.0.113.${(ipCounter % 250) + 1}`
  }

  function post(path: string, body: unknown, cookie?: string, ip?: string) {
    return auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          'user-agent': 'vitest',
          'x-real-ip': ip ?? freshIp(),
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    )
  }

  // The cookies a response sets, as one Cookie header; an expired one is left out.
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

  async function events(userId: string) {
    await settle()
    const { rows } = await dbs.owner.query<{
      kind: string
      reason: string | null
      session_id: string | null
    }>(
      'select kind, reason, session_id from account_event where user_id = $1 order by at, kind',
      [userId],
    )
    return rows
  }

  async function sessions(userId: string) {
    const { rows } = await dbs.owner.query<{
      id: string
      confirmed_at: Date | null
    }>('select id, confirmed_at from session where user_id = $1', [userId])
    return rows
  }

  async function twoFactorRow(userId: string) {
    const { rows } = await dbs.owner.query<{
      secret: string
      backup_codes: string
      verified: boolean
      enabled: boolean
    }>(
      `select t.secret, t.backup_codes, t.verified, u.two_factor_enabled as enabled
         from "user" u left join two_factor t on t.user_id = u.id where u.id = $1`,
      [userId],
    )
    return rows[0]
  }

  // An account with two factor on, through the real setup: sign in, enable, first code.
  async function enrolled() {
    const account = await fx.account()
    const signedIn = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    const enabled = await post(
      '/two-factor/enable',
      { password: account.password },
      cookiesOf(signedIn),
    )
    const setup = (await enabled.json()) as {
      totpURI: string
      backupCodes: string[]
    }
    const verified = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      cookiesOf(signedIn),
    )
    expect(verified.status).toBe(200)
    return { account, setup, cookie: cookiesOf(verified) }
  }

  // The password step of a sign in for an account with two factor: the two factor cookie.
  async function passwordStep(account: { email: string; password: string }) {
    const response = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ twoFactorRedirect: true })
    const cookie = cookieNamed(response, 'better-auth.two_factor')
    if (!cookie) throw new Error('no two factor cookie')
    return cookie
  }

  it('turns on only after a correct first code, keeps the secrets encrypted, and records two_factor_enabled (AC-1, AC-2, AC-13, AC-14)', async () => {
    const account = await fx.account()
    const signedIn = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    const cookie = cookiesOf(signedIn)
    const [before] = await sessions(account.id)
    expect(before?.confirmed_at).toBeInstanceOf(Date)

    const wrongPassword = await post(
      '/two-factor/enable',
      { password: 'ikke-passordet-mitt' },
      cookie,
    )
    expect(wrongPassword.status).toBe(400)
    expect(await wrongPassword.json()).toMatchObject({
      code: 'INVALID_PASSWORD',
    })

    const enabled = await post(
      '/two-factor/enable',
      { password: account.password },
      cookie,
    )
    expect(enabled.status).toBe(200)
    const setup = (await enabled.json()) as {
      totpURI: string
      backupCodes: string[]
    }
    const uri = new URL(setup.totpURI)
    expect(uri.protocol).toBe('otpauth:')
    expect(uri.host).toBe('totp')
    expect(decodeURIComponent(uri.pathname)).toBe(`/Grønt Lys:${account.email}`)
    expect(uri.searchParams.get('issuer')).toBe('Grønt Lys')
    expect(uri.searchParams.get('digits')).toBe('6')
    expect(uri.searchParams.get('period')).toBe('30')
    expect(setup.backupCodes).toHaveLength(10)

    // Pending: stored, encrypted, and not on yet.
    const pendingRow = await twoFactorRow(account.id)
    expect(pendingRow).toMatchObject({ verified: false, enabled: false })
    const key = uri.searchParams.get('secret') ?? ''
    expect(pendingRow?.secret).not.toContain(key)
    for (const code of setup.backupCodes) {
      expect(pendingRow?.backup_codes).not.toContain(code)
    }

    const wrong = await post(
      '/two-factor/verify-totp',
      { code: wrongCode(totpFor(setup.totpURI)) },
      cookie,
    )
    expect(wrong.status).toBe(401)
    expect(await wrong.json()).toMatchObject({ code: 'INVALID_CODE' })
    expect(await twoFactorRow(account.id)).toMatchObject({ enabled: false })

    const right = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      cookie,
    )
    expect(right.status).toBe(200)
    expect(await right.json()).toEqual({ ok: true })
    expect(await twoFactorRow(account.id)).toMatchObject({
      verified: true,
      enabled: true,
    })

    // Better Auth swapped the session; the new one keeps the old confirmation (AC-7).
    const after = await sessions(account.id)
    expect(after).toHaveLength(1)
    expect(after[0]?.id).not.toBe(before?.id)
    expect(after[0]?.confirmed_at?.getTime()).toBe(
      before?.confirmed_at?.getTime(),
    )
    expect((await events(account.id)).map((e) => e.kind)).toEqual([
      'sign_in',
      'two_factor_enabled',
    ])

    // Nothing logged carries the key or a recovery code.
    const everything = logged.join('\n')
    expect(everything).not.toContain(key)
    for (const code of setup.backupCodes) expect(everything).not.toContain(code)
  })

  it('refuses the plugin’s disableSession flag on both code paths, spending no recovery code (review)', async () => {
    const { account, setup } = await enrolled()
    const cookie = await passwordStep(account)
    for (const [path, code] of [
      ['/two-factor/verify-totp', totpFor(setup.totpURI)],
      ['/two-factor/verify-backup-code', setup.backupCodes[0]],
    ] as const) {
      const response = await post(path, { code, disableSession: true }, cookie)
      expect(response.status, path).toBe(400)
      expect(await response.json()).toMatchObject({
        code: 'DISABLE_SESSION_NOT_ALLOWED',
      })
    }
    // The recovery code is still unused: it signs in now.
    const used = await post(
      '/two-factor/verify-backup-code',
      { code: setup.backupCodes[0] },
      cookie,
    )
    expect(used.status).toBe(200)
  })

  it('ends every other session when two factor turns on, and keeps the one that set it up (AC-1, review)', async () => {
    const account = await fx.account()
    const signIn = async () =>
      cookiesOf(
        await post('/sign-in/email', {
          email: account.email,
          password: account.password,
        }),
      )
    const other = await signIn()
    const cookie = await signIn()
    const enabled = await post(
      '/two-factor/enable',
      { password: account.password },
      cookie,
    )
    const setup = (await enabled.json()) as { totpURI: string }
    const right = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      cookie,
    )
    expect(right.status).toBe(200)

    const left = await sessions(account.id)
    expect(left).toHaveLength(1)
    const kept = await auth.api.getSession({
      headers: new Headers({ cookie: cookiesOf(right) }),
    })
    expect(kept?.session.id).toBe(left[0]?.id)
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: other }) }),
    ).toBeNull()
    expect((await events(account.id)).map((e) => e.kind)).toContain(
      'session_revoked',
    )
  })

  it('refuses the code paths with a session once two factor is on, so a stolen session cannot guess codes (AC-5, AC-7)', async () => {
    const { setup, cookie } = await enrolled()

    for (const [path, code] of [
      ['/two-factor/verify-totp', totpFor(setup.totpURI)],
      ['/two-factor/verify-backup-code', setup.backupCodes[0]],
    ] as const) {
      const response = await post(path, { code }, cookie)
      expect(response.status, path).toBe(403)
      expect(await response.json()).toMatchObject({
        code: 'TWO_FACTOR_ALREADY_ON',
      })
    }
  })

  it('makes no session at the password, then one sign_in when the code passes (AC-3, AC-13)', async () => {
    const { account, setup } = await enrolled()
    await dbs.owner.query('delete from session where user_id = $1', [
      account.id,
    ])
    const before = (await events(account.id)).length

    const twoFactorCookie = await passwordStep(account)
    expect(await sessions(account.id)).toHaveLength(0)
    expect(await events(account.id)).toHaveLength(before)

    const wrong = await post(
      '/two-factor/verify-totp',
      { code: wrongCode(totpFor(setup.totpURI)) },
      twoFactorCookie,
    )
    expect(wrong.status).toBe(401)
    expect(await wrong.json()).toMatchObject({ code: 'INVALID_CODE' })

    const right = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      twoFactorCookie,
    )
    expect(right.status).toBe(200)
    expect(await right.json()).toEqual({ ok: true })
    expect(cookieNamed(right, 'better-auth.session_token')).toBeDefined()

    const live = await sessions(account.id)
    expect(live).toHaveLength(1)
    expect(live[0]?.confirmed_at).toBeInstanceOf(Date)
    expect((await events(account.id)).slice(before)).toEqual([
      { kind: 'sign_in_failed', reason: 'wrong_code', session_id: null },
      { kind: 'sign_in', reason: null, session_id: live[0]?.id },
    ])
  })

  it('takes each recovery code once in place of the app code, and records backup_code_used (AC-2, AC-3, AC-13)', async () => {
    const { account, setup } = await enrolled()
    const code = setup.backupCodes[0] ?? ''
    const before = (await events(account.id)).length

    const used = await post(
      '/two-factor/verify-backup-code',
      { code },
      await passwordStep(account),
    )
    expect(used.status).toBe(200)
    expect(await used.json()).toEqual({ ok: true })
    expect((await events(account.id)).slice(before).map((e) => e.kind)).toEqual(
      ['backup_code_used', 'sign_in'],
    )

    const again = await post(
      '/two-factor/verify-backup-code',
      { code },
      await passwordStep(account),
    )
    expect(again.status).toBe(401)
    expect(await again.json()).toMatchObject({ code: 'INVALID_BACKUP_CODE' })
  })

  // A code count that already holds `count` attempts, as if they had just been made.
  async function seedCodeCount(key: string, count: number) {
    await dbs.owner.query(
      `insert into rate_limit (key, count, last_request) values ($1, $2, $3)
         on conflict (key) do update set count = $2, last_request = $3`,
      [key, count, Date.now()],
    )
  }

  async function codeCount(key: string) {
    const { rows } = await dbs.owner.query<{ count: number }>(
      'select count from rate_limit where key = $1',
      [key],
    )
    return rows[0]?.count
  }

  async function lockEmails(userId: string) {
    await settle()
    const { rows } = await dbs.owner.query(
      `select 1 from email_delivery where user_id = $1 and template = 'code_step_locked'`,
      [userId],
    )
    return rows.length
  }

  it('ends a code step after five wrong codes, and ten wrong codes from many IPs never lock the owner out (AC-3, AC-13)', async () => {
    const { account, setup } = await enrolled()
    const before = (await events(account.id)).length
    const wrong = () => wrongCode(totpFor(setup.totpURI))

    for (let step = 0; step < 2; step++) {
      const cookie = await passwordStep(account)
      for (let i = 0; i < 5; i++) {
        const response = await post(
          '/two-factor/verify-totp',
          { code: wrong() },
          cookie,
        )
        expect(response.status).toBe(401)
      }
      if (step === 0) {
        const sixth = await post(
          '/two-factor/verify-totp',
          { code: wrong() },
          cookie,
        )
        expect(await sixth.json()).toMatchObject({
          code: 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE',
        })
      }
    }

    // Better Auth's own per account lock is off: the right code still works, and clears the count.
    const keys = codeThrottleKeys(secret)(account.id, undefined)
    expect(await codeCount(keys.code)).toBe(11)
    const right = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      await passwordStep(account),
    )
    expect(right.status).toBe(200)
    expect(await codeCount(keys.code)).toBeUndefined()

    const reasons = (await events(account.id))
      .slice(before)
      .map((e) => e.reason)
    expect(reasons.filter((r) => r === 'wrong_code')).toHaveLength(10)
    expect(reasons).not.toContain('code_locked')
  })

  it('locks the code step for one IP after ten wrong codes, while the owner’s IP still signs in (AC-3)', async () => {
    const { account, setup } = await enrolled()
    const keysFor = codeThrottleKeys(secret)
    await seedCodeCount(keysFor(account.id, '198.51.100.7').code_ip, 10)

    const locked = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      await passwordStep(account),
      '198.51.100.7',
    )
    expect(locked.status).toBe(429)
    const body = (await locked.json()) as {
      code: string
      retryAfterSeconds: number
    }
    expect(body.code).toBe('CODE_LOCKED')
    expect(body.retryAfterSeconds).toBeGreaterThan(14 * 60)
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(15 * 60)
    // The refused attempt did not reach the account wide count.
    expect(await codeCount(keysFor(account.id, undefined).code)).toBeUndefined()
    expect(await lockEmails(account.id)).toBe(1)

    const owner = await post(
      '/two-factor/verify-totp',
      { code: totpFor(setup.totpURI) },
      await passwordStep(account),
      '198.51.100.8',
    )
    expect(owner.status).toBe(200)
  })

  it('locks the code step everywhere after twenty, records code_locked and emails the owner once (AC-3, AC-13, AC-15)', async () => {
    const { account, setup } = await enrolled()
    const before = (await events(account.id)).length
    await seedCodeCount(
      codeThrottleKeys(secret)(account.id, undefined).code,
      20,
    )

    for (let i = 0; i < 2; i++) {
      const locked = await post(
        '/two-factor/verify-totp',
        { code: totpFor(setup.totpURI) },
        await passwordStep(account),
      )
      expect(locked.status).toBe(429)
      expect(await locked.json()).toMatchObject({ code: 'CODE_LOCKED' })
    }
    const reasons = (await events(account.id))
      .slice(before)
      .map((e) => e.reason)
    expect(reasons.filter((r) => r === 'code_locked')).toHaveLength(1)
    expect(await lockEmails(account.id)).toBe(1)
    // Only the setup's own session; the locked code steps made none.
    expect(await sessions(account.id)).toHaveLength(1)
  })

  it('records sign_in once for an account without two factor, as before (spec 0006, AC-11)', async () => {
    const account = await fx.account()
    const response = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    expect(await response.json()).toEqual({ ok: true })
    const live = await sessions(account.id)
    expect(await events(account.id)).toEqual([
      { kind: 'sign_in', reason: null, session_id: live[0]?.id },
    ])
  })

  it('runs our sign in plugin after Better Auth’s two factor plugin, whose answer it reads', () => {
    const ids = (auth.options.plugins ?? []).map((p) => p.id)
    expect(ids.indexOf('gront-lys-sign-in')).toBeGreaterThan(
      ids.indexOf('two-factor'),
    )
    expect(ids.indexOf('two-factor')).toBeGreaterThanOrEqual(0)
  })
})
