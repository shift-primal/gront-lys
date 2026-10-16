import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { runEmailLinkAction } from '../../../src/features/access/email-link-fn.ts'

// Spec 0014, AC-10: the email link pair counts each call against the invite page's per IP
// limit (10 a minute) before its body runs, and hands the body the browser's session, if any.
describe.skipIf(!testEnv)('runEmailLinkAction on the app role', () => {
  let dbs: TestDbs
  const keys: string[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
  })

  afterAll(async () => {
    await dbs?.owner.query('delete from rate_limit where key = any($1)', [keys])
    await dbs?.end()
  })

  function deps(session?: { userId: string; sessionId: string }) {
    const key = `invite:test-${randomUUID()}`
    keys.push(key)
    return {
      db: dbs.app.db,
      resolveSession: async () => session,
      requestFacts: () => ({ ipAddress: '192.0.2.44', userAgent: 'vitest' }),
      throttleKey: () => key,
      now: () => new Date('2026-10-16T12:00:00Z'),
    }
  }

  it('runs the body with the data, the session, the request facts and now', async () => {
    const session = { userId: randomUUID(), sessionId: randomUUID() }
    const result = await runEmailLinkAction(deps(session), {
      data: { token: 'x' },
      handler: async ({ data, session, facts, now }) => ({
        ok: true as const,
        value: { data, session, facts, now: now.toISOString() },
      }),
    })
    expect(result).toEqual({
      ok: true,
      value: {
        data: { token: 'x' },
        session,
        facts: { ipAddress: '192.0.2.44', userAgent: 'vitest' },
        now: '2026-10-16T12:00:00.000Z',
      },
    })
  })

  it('passes no session when the browser has none', async () => {
    const result = await runEmailLinkAction(deps(), {
      data: {},
      handler: async ({ session }) => ({ ok: true as const, session }),
    })
    expect(result).toEqual({ ok: true, session: undefined })
  })

  it('lets 10 calls a minute through, then refuses with the wait and never runs the body', async () => {
    const shared = deps()
    let runs = 0
    const call = () =>
      runEmailLinkAction(shared, {
        data: {},
        handler: async () => {
          runs += 1
          return { ok: true as const }
        },
      })
    for (let i = 0; i < 10; i++) expect(await call()).toEqual({ ok: true })
    expect(await call()).toEqual({
      ok: false,
      error: 'throttled',
      retryAfterSeconds: 60,
    })
    expect(runs).toBe(10)
  })
})
