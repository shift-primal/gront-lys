import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  type Auth,
  createAuth,
  storedResetIdentifier,
} from '../../../src/features/auth/auth.ts'
import type { BreachAnswer } from '../../../src/features/auth/breach.ts'
import {
  codeThrottleKeys,
  throttleHasher,
} from '../../../src/features/auth/throttle-keys.ts'

const origin = 'http://localhost:3000'
const secret = 'test-secret-that-is-at-least-32-characters'
const chrome =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'

// Spec 0006: sign in, the email throttle, the events, and the body never carrying a token.
describe.skipIf(!testEnv)('Better Auth as configured (spec 0006)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let auth: Auth
  const logLines: Record<string, unknown>[] = []
  const reported: unknown[] = []
  const warnings: string[] = []
  let breach: BreachAnswer = 'clean'
  let ipCounter = 0
  // Event writes and the reset email run off the response path; tests wait for them.
  const pending: Promise<void>[] = []
  async function settle() {
    while (pending.length > 0) await Promise.all(pending.splice(0))
  }

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    const collect = (fields: object) => {
      logLines.push(fields as Record<string, unknown>)
    }
    auth = createAuth({
      db: dbs.app.db,
      secret,
      baseURL: origin,
      secureCookies: false,
      logger: { debug: collect, info: collect, warn: collect, error: collect },
      reportError: (error) => reported.push(error),
      reportWarning: (message) => warnings.push(message),
      checkBreached: async () => breach,
      runInBackground: (work) => {
        pending.push(work)
      },
    })
  })

  beforeEach(() => {
    logLines.length = 0
    reported.length = 0
    warnings.length = 0
    breach = 'clean'
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  // A fresh documentation address per test keeps Better Auth's per IP limit out of the way.
  function freshIp(): string {
    ipCounter += 1
    return `198.51.100.${(ipCounter % 250) + 1}`
  }

  function post(
    path: string,
    body: unknown,
    init: { ip?: string; cookie?: string } = {},
  ) {
    return auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          'user-agent': chrome,
          'x-real-ip': init.ip ?? freshIp(),
          ...(init.cookie ? { cookie: init.cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    )
  }

  async function events(userId: string) {
    await settle()
    const { rows } = await dbs.owner.query<{
      kind: string
      reason: string | null
      session_id: string | null
      ip_address: string | null
      user_agent: string | null
    }>(
      'select kind, reason, session_id, ip_address, user_agent from account_event where user_id = $1 order by at, kind',
      [userId],
    )
    return rows
  }

  function sessionCookie(response: Response): string {
    const cookie = response.headers
      .getSetCookie()
      .find((c) => c.startsWith('better-auth.session_token='))
    if (!cookie) throw new Error('no session cookie')
    return cookie.split(';')[0] ?? ''
  }

  // Better Auth's own per IP rows; our email keys start with signin- or reset-.
  async function forgetIpLimits() {
    await dbs.owner.query(
      "delete from rate_limit where key not like 'signin-%' and key not like 'reset-%'",
    )
  }

  it('signs in with any letter case, sets an httpOnly Lax cookie, keeps the token out of the body and records sign_in (AC-1, AC-11, AC-17)', async () => {
    const account = await fx.account()
    const ip = freshIp()
    const response = await post(
      '/sign-in/email',
      { email: account.email.toUpperCase(), password: account.password },
      { ip },
    )

    expect(response.status).toBe(200)
    const cookie = response.headers
      .getSetCookie()
      .find((c) => c.startsWith('better-auth.session_token='))
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).not.toMatch(/Secure/i)
    expect(await response.json()).toEqual({ ok: true })

    const { rows: sessions } = await dbs.owner.query(
      'select id, ip_address, user_agent from session where user_id = $1',
      [account.id],
    )
    expect(sessions).toHaveLength(1)
    expect(await events(account.id)).toEqual([
      {
        kind: 'sign_in',
        reason: null,
        session_id: sessions[0].id,
        ip_address: ip,
        user_agent: chrome,
      },
    ])
  })

  it('answers a wrong password and an unknown email the same, recording only the account that exists (AC-2, AC-11)', async () => {
    const account = await fx.account()
    const wrong = await post('/sign-in/email', {
      email: account.email,
      password: 'feil-passord-her',
    })
    const unknown = await post('/sign-in/email', {
      email: `ingen-${account.email}`,
      password: 'feil-passord-her',
    })

    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await wrong.json()).toEqual(await unknown.json())
    expect(await events(account.id)).toMatchObject([
      { kind: 'sign_in_failed', reason: 'wrong_password' },
    ])
    expect(logLines).toContainEqual({
      event: 'sign_in_failed_unknown_account',
      reason: 'wrong_password',
    })
    expect(JSON.stringify(logLines)).not.toContain(account.email)
  })

  it('refuses the 11th attempt for an email from one IP, even with the right password, while another IP still signs in (AC-3)', async () => {
    const account = await fx.account()
    const ip = freshIp()
    for (let i = 0; i < 10; i++) {
      await forgetIpLimits()
      const r = await post(
        '/sign-in/email',
        { email: account.email, password: 'feil-passord-her' },
        { ip },
      )
      expect(r.status).toBe(401)
    }
    await forgetIpLimits()
    const refused = await post(
      '/sign-in/email',
      { email: account.email, password: account.password },
      { ip },
    )
    expect(refused.status).toBe(429)
    const body = (await refused.json()) as Record<string, unknown>
    expect(body).toMatchObject({ code: 'EMAIL_THROTTLED' })
    expect(body.retryAfterSeconds).toBeGreaterThan(14 * 60)
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(15 * 60)
    expect(JSON.stringify(body)).not.toContain('token')

    // A second refusal in the same window writes no second throttled event.
    await forgetIpLimits()
    expect(
      (
        await post(
          '/sign-in/email',
          { email: account.email, password: account.password },
          { ip },
        )
      ).status,
    ).toBe(429)

    const otherIp = freshIp()
    const other = await post(
      '/sign-in/email',
      { email: account.email, password: account.password },
      { ip: otherIp },
    )
    expect(other.status).toBe(200)

    const kinds = (await events(account.id)).map((e) => e.reason ?? e.kind)
    expect(kinds.filter((k) => k === 'wrong_password')).toHaveLength(10)
    expect(kinds.filter((k) => k === 'throttled')).toHaveLength(1)
    expect(kinds.at(-1)).toBe('sign_in')

    // The success cleared both of its counts: the email's, and the email with that IP (AC-3).
    const keys = throttleHasher(secret)(account.email, otherIp)
    const { rows } = await dbs.owner.query(
      'select key from rate_limit where key = any ($1)',
      [[keys.email_ip, keys.email]],
    )
    expect(rows).toEqual([])
  })

  it('lets one IP add nothing to the email wide count once that IP is refused, so it never locks out a second IP (AC-3)', async () => {
    const account = await fx.account()
    const ip = freshIp()
    const keys = throttleHasher(secret)(account.email, ip)
    // That IP already used its 10 attempts for this email in the current window.
    await dbs.owner.query(
      'insert into rate_limit (key, count, last_request) values ($1, 10, $2)',
      [keys.email_ip, Date.now() - 60 * 1000],
    )
    for (let i = 0; i < 15; i++) {
      await forgetIpLimits()
      const r = await post(
        '/sign-in/email',
        { email: account.email, password: 'feil-passord-her' },
        { ip },
      )
      expect(r.status).toBe(429)
    }

    // Refused attempts never reach the email wide key.
    const { rows } = await dbs.owner.query(
      'select count from rate_limit where key = $1',
      [keys.email],
    )
    expect(rows).toEqual([])

    await forgetIpLimits()
    const other = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    expect(other.status).toBe(200)
  })

  it('refuses an email from every IP past 50 attempts, an unknown email the same way (AC-3)', async () => {
    const account = await fx.account()
    const unknownEmail = `ingen-${account.email}`
    const keysOf = throttleHasher(secret)
    const windowStart = Date.now() - 5 * 60 * 1000
    // 50 attempts already counted in this window, from many IPs.
    for (const email of [account.email, unknownEmail]) {
      await dbs.owner.query(
        'insert into rate_limit (key, count, last_request) values ($1, 50, $2)',
        [keysOf(email, undefined).email, windowStart],
      )
    }

    for (const email of [account.email, unknownEmail]) {
      const refused = await post('/sign-in/email', {
        email,
        password: account.password,
      })
      expect(refused.status).toBe(429)
      const body = (await refused.json()) as { retryAfterSeconds: number }
      expect(Math.ceil(body.retryAfterSeconds / 60)).toBe(10)
    }
    expect(await events(account.id)).toMatchObject([
      { kind: 'sign_in_failed', reason: 'throttled' },
    ])
  })

  it('signs out: the session row goes and sign_out is recorded with its id (AC-6, AC-11)', async () => {
    const account = await fx.account()
    const signedIn = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    const cookie = sessionCookie(signedIn)
    const { rows: before } = await dbs.owner.query<{ id: string }>(
      'select id from session where user_id = $1',
      [account.id],
    )

    const out = await post('/sign-out', {}, { cookie })
    expect(out.status).toBe(200)

    const { rows: after } = await dbs.owner.query(
      'select id from session where user_id = $1',
      [account.id],
    )
    expect(after).toEqual([])
    expect((await events(account.id)).map((e) => e.kind)).toEqual([
      'sign_in',
      'sign_out',
    ])
    expect((await events(account.id))[1]?.session_id).toBe(before[0]?.id)
  })

  it('refuses a cross origin request that carries the session cookie (CSRF)', async () => {
    const account = await fx.account()
    const cookie = sessionCookie(
      await post('/sign-in/email', {
        email: account.email,
        password: account.password,
      }),
    )
    const forged = await auth.handler(
      new Request(`${origin}/api/auth/sign-out`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example',
          cookie,
          'x-real-ip': freshIp(),
        },
        body: '{}',
      }),
    )
    expect(forged.status).toBe(403)
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).not.toBeNull()
  })

  it('keeps a 15 minute throttle row when Better Auth prunes its own rows on a window rollover', async () => {
    const kept = `signin-email:prune-test-${Date.now()}`
    await dbs.owner.query(
      'insert into rate_limit (key, count, last_request) values ($1, 50, $2)',
      [kept, Date.now() - 14 * 60 * 1000],
    )
    const ip = freshIp()
    const unknown = { email: `ingen-${Date.now()}@example.no`, password: 'x' }
    await post('/sign-in/email', unknown, { ip })
    // Age Better Auth's own row for that IP past its 60 second window, then roll it over.
    await dbs.owner.query(
      "update rate_limit set last_request = last_request - 61000 where key not like 'signin-%' and key not like 'reset-%'",
    )
    await post('/sign-in/email', unknown, { ip })

    const { rows } = await dbs.owner.query(
      'select count from rate_limit where key = $1',
      [kept],
    )
    expect(rows).toEqual([{ count: 50 }])
    await dbs.owner.query('delete from rate_limit where key = $1', [kept])
  })

  it('refuses web sign up and creates no account (AC-2)', async () => {
    const email = `ny-${Date.now()}@example.no`
    const response = await post('/sign-up/email', {
      email,
      password: 'et-langt-nok-passord',
      name: 'Ny',
    })
    expect(response.status).toBeGreaterThanOrEqual(400)
    const { rows } = await dbs.owner.query(
      'select id from "user" where email = $1',
      [email],
    )
    expect(rows).toEqual([])
  })

  it('reads a session from the cookie through auth.api, and refuses an ended one at once (AC-4)', async () => {
    const account = await fx.account()
    const cookie = sessionCookie(
      await post('/sign-in/email', {
        email: account.email,
        password: account.password,
      }),
    )
    const headers = new Headers({ cookie })
    const found = await auth.api.getSession({ headers })
    expect(found?.user.id).toBe(account.id)

    await dbs.owner.query('delete from session where user_id = $1', [
      account.id,
    ])
    expect(await auth.api.getSession({ headers })).toBeNull()
  })

  it('slides the session: a read more than 5 minutes on moves the expiry and re-sets the cookie, a sooner one does not (AC-4)', async () => {
    const account = await fx.account()
    const cookie = sessionCookie(
      await post('/sign-in/email', {
        email: account.email,
        password: account.password,
      }),
    )
    const headers = new Headers({ cookie })

    const soon = await auth.api.getSession({ headers, returnHeaders: true })
    expect(soon.response?.user.id).toBe(account.id)
    expect(soon.headers.get('set-cookie')).toBeNull()

    // As if the last refresh was 6 minutes ago.
    await dbs.owner.query(
      "update session set expires_at = expires_at - interval '6 minutes' where user_id = $1",
      [account.id],
    )
    const { rows: before } = await dbs.owner.query<{ expires_at: Date }>(
      'select expires_at from session where user_id = $1',
      [account.id],
    )
    const later = await auth.api.getSession({ headers, returnHeaders: true })
    expect(later.headers.get('set-cookie')).toMatch(
      /better-auth\.session_token=.*Max-Age=604800/,
    )
    const { rows: after } = await dbs.owner.query<{ expires_at: Date }>(
      'select expires_at from session where user_id = $1',
      [account.id],
    )
    expect(after[0]?.expires_at.getTime()).toBeGreaterThan(
      (before[0]?.expires_at.getTime() ?? 0) + 5 * 60 * 1000,
    )
  })

  describe('password reset (AC-7, AC-8, AC-11, AC-15)', () => {
    async function jobsFor(email: string) {
      await settle()
      const { rows } = await dbs.owner.query<{
        payload: {
          deliveryId: string
          to: string
          template: string
          fields: { link: string }
        }
        max_attempts: number
      }>(
        `select j.payload, j.max_attempts from graphile_worker._private_jobs j
           join graphile_worker._private_tasks t on t.id = j.task_id
           where t.identifier = 'send_email' and j.payload->>'to' = $1 order by j.id`,
        [email],
      )
      return rows
    }

    function tokenOf(link: string): string {
      return new URL(link).searchParams.get('token') ?? ''
    }

    afterAll(async () => {
      await dbs.owner.query(
        "delete from graphile_worker._private_jobs where task_id = (select id from graphile_worker._private_tasks where identifier = 'send_email')",
      )
    })

    it('answers any email the same, and queues one email with only the delivery id, to, template and link for an account', async () => {
      const account = await fx.account()
      const known = await post('/request-password-reset', {
        email: account.email,
      })
      const unknown = await post('/request-password-reset', {
        email: `ingen-${account.email}`,
      })
      expect(known.status).toBe(200)
      expect(await known.json()).toEqual(await unknown.json())

      const jobs = await jobsFor(account.email)
      expect(jobs).toHaveLength(1)
      expect(jobs[0]?.max_attempts).toBe(8)
      expect(Object.keys(jobs[0]?.payload ?? {}).sort()).toEqual([
        'deliveryId',
        'fields',
        'template',
        'to',
      ])
      // Its delivery row, queued for the account, with no school (spec 0009, AC-1).
      const { rows: delivery } = await dbs.owner.query(
        'select status, template, user_id, school_id from email_delivery where id = $1',
        [jobs[0]?.payload.deliveryId],
      )
      expect(delivery).toEqual([
        {
          status: 'queued',
          template: 'password_reset',
          user_id: account.id,
          school_id: null,
        },
      ])
      expect(jobs[0]?.payload.fields.link).toMatch(
        /^http:\/\/localhost:3000\/tilbakestill-passord\?token=[A-Za-z0-9]+$/,
      )
      expect(await jobsFor(`ingen-${account.email}`)).toEqual([])
      expect((await events(account.id)).map((e) => e.kind)).toEqual([
        'reset_requested',
      ])
    })

    it('keeps only the newest token, and sends at most 3 emails an hour per account', async () => {
      const account = await fx.account()
      for (let i = 0; i < 5; i++) {
        const r = await post('/request-password-reset', {
          email: account.email,
        })
        expect(r.status).toBe(200)
      }
      expect(await jobsFor(account.email)).toHaveLength(3)
      const { rows } = await dbs.owner.query(
        "select identifier from verification where value = $1 and identifier like 'reset-password:%'",
        [account.id],
      )
      expect(rows).toHaveLength(1)
      const newest =
        (await jobsFor(account.email)).at(-1)?.payload.fields.link ?? ''
      // Stored only as a hash: the database holds no live link (nit from the review).
      expect(rows[0]?.identifier).toBe(
        storedResetIdentifier(`reset-password:${tokenOf(newest)}`),
      )
      expect(rows[0]?.identifier).not.toContain(tokenOf(newest))
    })

    it('refuses a breached password, then resets with a good one: every session ends, the token works once, reset_done is recorded', async () => {
      const account = await fx.account()
      const cookie = sessionCookie(
        await post('/sign-in/email', {
          email: account.email,
          password: account.password,
        }),
      )
      // An account a leader created by invite has an unproven address (spec 0010, AC-12).
      await dbs.owner.query(
        'update "user" set email_verified = false where id = $1',
        [account.id],
      )
      // A change of email in progress ends with the reset (spec 0014, AC-10).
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
      await post('/request-password-reset', { email: account.email })
      const token = tokenOf(
        (await jobsFor(account.email))[0]?.payload.fields.link ?? '',
      )

      breach = 'breached'
      const refused = await post('/reset-password', {
        token,
        newPassword: 'et-lekket-passord-123',
      })
      expect(refused.status).toBe(400)
      expect(await refused.json()).toMatchObject({ code: 'PASSWORD_BREACHED' })

      breach = 'clean'
      const done = await post('/reset-password', {
        token,
        newPassword: 'et-helt-nytt-passord',
      })
      expect(done.status).toBe(200)
      expect(
        await auth.api.getSession({ headers: new Headers({ cookie }) }),
      ).toBeNull()
      // Completing a reset proves the mailbox.
      await expect
        .poll(async () => {
          const { rows } = await dbs.owner.query<{ email_verified: boolean }>(
            'select email_verified from "user" where id = $1',
            [account.id],
          )
          return rows[0]?.email_verified
        })
        .toBe(true)
      const { rows: pending } = await dbs.owner.query(
        'select 1 from email_change where user_id = $1',
        [account.id],
      )
      expect(pending).toHaveLength(0)
      await expect
        .poll(async () => {
          const { rows } = await dbs.owner.query(
            'select 1 from rate_limit where key = $1',
            [codeKey],
          )
          return rows.length
        })
        .toBe(0)
      const again = await post('/reset-password', {
        token,
        newPassword: 'et-annet-nytt-passord',
      })
      expect(again.status).toBe(400)
      expect(await again.json()).toMatchObject({ code: 'INVALID_TOKEN' })

      expect(
        (
          await post('/sign-in/email', {
            email: account.email,
            password: 'et-helt-nytt-passord',
          })
        ).status,
      ).toBe(200)
      expect((await events(account.id)).map((e) => e.kind)).toEqual([
        'sign_in',
        'reset_requested',
        'reset_done',
        'sign_in',
      ])
    })

    it('accepts the password and warns when the breach check gets no answer, with nothing personal in the warning', async () => {
      const account = await fx.account()
      await post('/request-password-reset', { email: account.email })
      const token = tokenOf(
        (await jobsFor(account.email))[0]?.payload.fields.link ?? '',
      )
      breach = 'unknown'
      const done = await post('/reset-password', {
        token,
        newPassword: 'et-passord-uten-svar',
      })
      expect(done.status).toBe(200)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).not.toMatch(/et-passord-uten-svar|@/)
    })

    it('answers INVALID_TOKEN for an unknown token without calling the breach check', async () => {
      let calls = 0
      const counting = createAuth({
        db: dbs.app.db,
        secret,
        baseURL: origin,
        secureCookies: false,
        logger: {
          debug: () => {},
          info: () => {},
          warn: () => {},
          error: () => {},
        },
        reportError: () => {},
        reportWarning: () => {},
        checkBreached: async () => {
          calls += 1
          return 'clean'
        },
      })
      const response = await counting.handler(
        new Request(`${origin}/api/auth/reset-password`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin,
            'x-real-ip': freshIp(),
          },
          body: JSON.stringify({
            token: 'finnes-ikke',
            newPassword: 'et-langt-nok-passord',
          }),
        }),
      )
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ code: 'INVALID_TOKEN' })
      expect(calls).toBe(0)
    })

    it('refuses a password under 12 characters', async () => {
      const account = await fx.account()
      await post('/request-password-reset', { email: account.email })
      const token = tokenOf(
        (await jobsFor(account.email))[0]?.payload.fields.link ?? '',
      )
      const short = await post('/reset-password', {
        token,
        newPassword: 'for-kort',
      })
      expect(short.status).toBe(400)
      expect(await short.json()).toMatchObject({ code: 'PASSWORD_TOO_SHORT' })
    })
  })
})
