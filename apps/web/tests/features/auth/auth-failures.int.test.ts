import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { type Auth, createAuth } from '../../../src/features/auth/auth.ts'

const failing = vi.hoisted(() => ({
  clearThrottle: vi.fn(async () => {
    throw new Error('clear failed')
  }),
  queueSendEmail: vi.fn(async () => {
    throw new Error('queue failed')
  }),
}))

vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  ...failing,
}))

const origin = 'http://localhost:3000'

// Spec 0006, tradeoffs: a failing write after the fact goes to Sentry and never changes the answer.
describe.skipIf(!testEnv)('Better Auth when a side write fails', () => {
  let dbs: TestDbs
  let fx: Fixture
  let auth: Auth
  const reported: unknown[] = []
  const logLines: Record<string, unknown>[] = []
  const pending: Promise<void>[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    const collect = (fields: object) => {
      logLines.push(fields as Record<string, unknown>)
    }
    auth = createAuth({
      db: dbs.app.db,
      secret: 'test-secret-that-is-at-least-32-characters',
      baseURL: origin,
      secureCookies: false,
      logger: { debug: collect, info: collect, warn: collect, error: collect },
      reportError: (error) => reported.push(error),
      reportWarning: () => {},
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

  function post(path: string, body: unknown) {
    return auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 250) + 1}`,
        },
        body: JSON.stringify(body),
      }),
    )
  }

  it('signs in when clearing the throttle fails, and reports the error', async () => {
    const account = await fx.account()
    const response = await post('/sign-in/email', {
      email: account.email,
      password: account.password,
    })
    expect(response.status).toBe(200)
    expect(failing.clearThrottle).toHaveBeenCalled()
    expect(reported.map((e) => (e as Error).message)).toContain('clear failed')
  })

  it('answers a reset request as usual when queueing the email fails, and reports it with no address in the log', async () => {
    const account = await fx.account()
    const response = await post('/request-password-reset', {
      email: account.email,
    })
    expect(response.status).toBe(200)
    await Promise.all(pending.splice(0))
    expect(reported.map((e) => (e as Error).message)).toContain('queue failed')
    expect(logLines).toContainEqual({ event: 'reset_email_queue_failed' })
    expect(JSON.stringify(logLines)).not.toContain(account.email)
  })
})
