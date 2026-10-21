import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  cleanupAuth,
  countThrottle,
  countTrustedBrowsers,
  endAccountSessions,
  forgetTrustedBrowsers,
  listAccountEvents,
  listAccountSessions,
  recordAccountEvents,
} from '../src/auth.ts'
import { deleteFailedEmailJobs } from '../src/jobs.ts'
import { withAccount } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

const minute = 60_000

describe.skipIf(!testEnv)('auth persistence (spec 0006)', () => {
  let dbs: TestDbs
  let fx: Fixture

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await dbs?.owner.query("delete from rate_limit where key like 'test-%'")
    await fx?.cleanup()
    await dbs?.end()
  })

  async function addSession(userId: string, at: Date, expiresAt?: Date) {
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into session (user_id, token, expires_at, ip_address, user_agent, created_at, updated_at)
       values ($1, $2, $3, '203.0.113.9', 'Firefox/143.0', $4, $4) returning id`,
      [
        userId,
        randomUUID(),
        expiresAt ?? new Date(at.getTime() + 7 * 24 * 60 * minute),
        at,
      ],
    )
    return rows[0]?.id ?? ''
  }

  describe('countThrottle (AC-3)', () => {
    it('counts 20 parallel attempts as 1 to 20, so none slips past the limit', async () => {
      const key = `test-${randomUUID()}`
      const now = Date.now()
      const counts = await Promise.all(
        Array.from({ length: 20 }, () =>
          countThrottle(dbs.app.db, { key, windowMs: 15 * minute, now }),
        ),
      )
      expect(counts.map((c) => c.count).sort((a, b) => a - b)).toEqual(
        Array.from({ length: 20 }, (_, i) => i + 1),
      )
      expect(new Set(counts.map((c) => c.windowStart))).toEqual(new Set([now]))
    })

    it('keeps the window start on later attempts, and starts over once the window is past', async () => {
      const key = `test-${randomUUID()}`
      const start = Date.now()
      const opts = { key, windowMs: 15 * minute }
      await countThrottle(dbs.app.db, { ...opts, now: start })
      expect(
        await countThrottle(dbs.app.db, { ...opts, now: start + 14 * minute }),
      ).toEqual({ count: 2, windowStart: start })
      expect(
        await countThrottle(dbs.app.db, { ...opts, now: start + 15 * minute }),
      ).toEqual({ count: 1, windowStart: start + 15 * minute })
    })
  })

  describe('sessions (AC-10)', () => {
    it('lists live sessions last active first, and ends only the account own other sessions with one session_revoked each', async () => {
      const userId = await fx.user()
      const strangerId = await fx.user()
      const now = new Date()
      const current = await addSession(userId, new Date(now.getTime() - minute))
      const older = await addSession(
        userId,
        new Date(now.getTime() - 60 * minute),
      )
      await addSession(
        userId,
        new Date(now.getTime() - 9 * 24 * 60 * minute),
        new Date(now.getTime() - minute),
      )
      const strangers = await addSession(strangerId, now)

      const listed = await withAccount(dbs.app.db, { userId }, (tx) =>
        listAccountSessions(tx, { userId, now }),
      )
      expect(listed.map((s) => s.id)).toEqual([current, older])
      expect(listed[0]).toMatchObject({
        ipAddress: '203.0.113.9',
        userAgent: 'Firefox/143.0',
      })
      expect(Object.keys(listed[0] ?? {})).not.toContain('token')

      expect(
        await withAccount(dbs.app.db, { userId }, (tx) =>
          endAccountSessions(tx, {
            userId,
            currentSessionId: current,
            only: strangers,
          }),
        ),
      ).toEqual([])
      expect(
        await withAccount(dbs.app.db, { userId }, (tx) =>
          endAccountSessions(tx, {
            userId,
            currentSessionId: current,
            only: current,
          }),
        ),
      ).toEqual([])

      const ended = await withAccount(dbs.app.db, { userId }, (tx) =>
        endAccountSessions(tx, {
          userId,
          currentSessionId: current,
        }),
      )
      expect(ended).toHaveLength(2)
      expect(ended).toContain(older)

      const { rows: left } = await dbs.owner.query<{ id: string }>(
        'select id from session where user_id = any ($1) order by id',
        [[userId, strangerId]],
      )
      expect(left.map((r) => r.id).sort()).toEqual([current, strangers].sort())
      const { rows: events } = await dbs.owner.query<{ session_id: string }>(
        "select session_id from account_event where user_id = $1 and kind = 'session_revoked'",
        [userId],
      )
      expect(events.map((e) => e.session_id).sort()).toEqual([...ended].sort())
    })
  })

  describe('account_event (AC-11)', () => {
    it('lets the app insert and read only its own rows, never update or delete them', async () => {
      const mine = await fx.user()
      const theirs = await fx.user()
      await recordAccountEvents(dbs.app.db, [
        { userId: mine, kind: 'sign_in', ipAddress: '203.0.113.1' },
        { userId: theirs, kind: 'sign_in_failed', reason: 'wrong_password' },
      ])

      const seen = await withAccount(dbs.app.db, { userId: mine }, (tx) =>
        tx.execute<{ user_id: string }>(
          sql`select user_id from account_event where user_id in (${mine}, ${theirs})`,
        ),
      )
      expect(seen.rows.map((r) => r.user_id)).toEqual([mine])

      const client = await dbs.app.pool.connect()
      try {
        expect(
          await sqlState(
            client.query(
              'update account_event set ip_address = null where user_id = $1',
              [mine],
            ),
          ),
        ).toBe('42501')
        expect(
          await sqlState(
            client.query('delete from account_event where user_id = $1', [
              mine,
            ]),
          ),
        ).toBe('42501')
      } finally {
        client.release()
      }
    })

    it('refuses a reason on any kind but sign_in_failed, and sign_in_failed without one', async () => {
      const userId = await fx.user()
      expect(
        await sqlState(
          dbs.owner.query(
            "insert into account_event (user_id, kind, reason) values ($1, 'sign_in', 'throttled')",
            [userId],
          ),
        ),
      ).toBe('23514')
      expect(
        await sqlState(
          dbs.owner.query(
            "insert into account_event (user_id, kind) values ($1, 'sign_in_failed')",
            [userId],
          ),
        ),
      ).toBe('23514')
    })

    it('lets the platform role read, clear IP and browser, and delete', async () => {
      const userId = await fx.user()
      await recordAccountEvents(dbs.app.db, [
        { userId, kind: 'sign_out', ipAddress: '203.0.113.2', userAgent: 'x' },
      ])
      const platform = dbs.platform.pool
      const cleared = await platform.query(
        'update account_event set ip_address = null, user_agent = null where user_id = $1',
        [userId],
      )
      expect(cleared.rowCount).toBe(1)
      expect(
        await sqlState(
          platform.query(
            "update account_event set kind = 'sign_in' where user_id = $1",
            [userId],
          ),
        ),
      ).toBe('42501')
      const deleted = await platform.query(
        'delete from account_event where user_id = $1',
        [userId],
      )
      expect(deleted.rowCount).toBe(1)
    })
  })

  // Spec 0016, AC-11: "Hendelser på kontoen".
  describe('listAccountEvents', () => {
    it('pages the account own events newest first, never another account', async () => {
      const mine = await fx.user()
      const theirs = await fx.user()
      const at = (n: number) => new Date(Date.UTC(2026, 9, 1, 8, n))
      for (let n = 0; n < 5; n++) {
        await dbs.owner.query(
          `insert into account_event (user_id, kind, reason, ip_address, user_agent, at)
           values ($1, $2, $3, $4, $5, $6)`,
          n === 1
            ? [mine, 'sign_in_failed', 'wrong_password', null, null, at(n)]
            : [mine, 'sign_in', null, '203.0.113.7', 'Firefox/143.0', at(n)],
        )
      }
      await dbs.owner.query(
        `insert into account_event (user_id, kind, at) values ($1, 'sign_in', $2)`,
        [theirs, at(9)],
      )
      const read = (cursor?: { at: string; id: string }) =>
        withAccount(dbs.app.db, { userId: mine }, (tx) =>
          listAccountEvents(tx, { userId: mine, cursor, limit: 2 }),
        )
      const first = await read()
      expect(first.events.map((e) => e.at)).toEqual([
        '2026-10-01T08:04:00.000000Z',
        '2026-10-01T08:03:00.000000Z',
      ])
      expect(first.events[0]).toMatchObject({
        kind: 'sign_in',
        ipAddress: '203.0.113.7',
        userAgent: 'Firefox/143.0',
      })
      const second = await read(first.older)
      const third = await read(second.older)
      expect(third.events).toHaveLength(1)
      expect(third.older).toBeUndefined()
      expect(second.events[1]).toEqual({
        at: '2026-10-01T08:01:00.000000Z',
        id: second.events[1]?.id,
        kind: 'sign_in_failed',
        reason: 'wrong_password',
        ipAddress: undefined,
        userAgent: undefined,
      })
      // Asked for another account, the app role's policy still shows nothing.
      const other = await withAccount(dbs.app.db, { userId: mine }, (tx) =>
        listAccountEvents(tx, { userId: theirs, limit: 2 }),
      )
      expect(other.events).toEqual([])
    })
  })

  describe('cleanupAuth (AC-12)', () => {
    it('deletes what expired, clears IP and browser after 90 days, deletes events after a year, and a second run changes nothing', async () => {
      const userId = await fx.user()
      const now = new Date()
      const ago = (days: number) =>
        new Date(now.getTime() - days * 24 * 60 * minute)
      const expired = await addSession(userId, ago(10), ago(3))
      const live = await addSession(userId, ago(1))
      await dbs.owner.query(
        `insert into verification (identifier, value, expires_at) values
           ('reset-password:test-old', $1, $2), ('reset-password:test-new', $1, $3)`,
        [userId, ago(1), new Date(now.getTime() + 60 * minute)],
      )
      await dbs.owner.query(
        `insert into rate_limit (key, count, last_request) values
           ('test-stale-' || gen_random_uuid(), 1, $1), ('test-fresh-' || gen_random_uuid(), 1, $2)`,
        [ago(2).getTime(), now.getTime()],
      )
      const { rows: events } = await dbs.owner.query<{ id: string }>(
        `insert into account_event (user_id, kind, ip_address, user_agent, at) values
           ($1, 'sign_in', '203.0.113.5', 'Firefox', $2),
           ($1, 'sign_in', '203.0.113.6', 'Firefox', $3),
           ($1, 'sign_in', '203.0.113.7', 'Firefox', $4),
           ($1, 'sign_out', '203.0.113.8', 'Firefox', $5)
         returning id`,
        [userId, ago(10), ago(100), ago(360), ago(367)],
      )

      const first = await cleanupAuth({
        app: dbs.app.db,
        platform: dbs.platform.db,
        now,
      })
      expect(first.sessions).toBeGreaterThanOrEqual(1)
      expect(first.verifications).toBeGreaterThanOrEqual(1)
      expect(first.rateLimits).toBeGreaterThanOrEqual(1)
      expect(first.eventsCleared).toBeGreaterThanOrEqual(1)
      expect(first.eventsDeleted).toBeGreaterThanOrEqual(1)

      const { rows: sessions } = await dbs.owner.query<{ id: string }>(
        'select id from session where user_id = $1',
        [userId],
      )
      expect(sessions.map((r) => r.id)).toEqual([live])
      expect(sessions.map((r) => r.id)).not.toContain(expired)
      const { rows: tokens } = await dbs.owner.query(
        'select identifier from verification where value = $1',
        [userId],
      )
      expect(tokens).toEqual([{ identifier: 'reset-password:test-new' }])
      const { rows: left } = await dbs.owner.query(
        'select id, ip_address, user_agent from account_event where user_id = $1 order by at desc',
        [userId],
      )
      expect(left).toEqual([
        { id: events[0]?.id, ip_address: '203.0.113.5', user_agent: 'Firefox' },
        { id: events[1]?.id, ip_address: null, user_agent: null },
        { id: events[2]?.id, ip_address: null, user_agent: null },
      ])
      await dbs.owner.query(
        "delete from verification where identifier like 'reset-password:test-%'",
      )

      expect(
        await cleanupAuth({ app: dbs.app.db, platform: dbs.platform.db, now }),
      ).toEqual({
        sessions: 0,
        verifications: 0,
        rateLimits: 0,
        eventsCleared: 0,
        eventsDeleted: 0,
        invitesCleared: 0,
        emailChanges: 0,
      })
    })

    it('deletes a send_email job that used up its attempts once it is a week old, and nothing else', async () => {
      const tag = `test-${randomUUID()}@example.no`
      const queue = async (createdDaysAgo: number, failed: boolean) => {
        const { rows } = await dbs.owner.query<{ id: string }>(
          `select id from graphile_worker.add_job('send_email', json_build_object('to', $1::text), max_attempts => 3)`,
          [tag],
        )
        await dbs.owner.query(
          `update graphile_worker._private_jobs
             set attempts = $2, created_at = now() - make_interval(days => $3)
             where id = $1`,
          [rows[0]?.id, failed ? 3 : 1, createdDaysAgo],
        )
        return rows[0]?.id
      }
      const oldFailed = await queue(8, true)
      const newFailed = await queue(2, true)
      const oldRetrying = await queue(8, false)

      const now = new Date()
      expect(
        await deleteFailedEmailJobs(dbs.owner, { now, keepDays: 7 }),
      ).toBeGreaterThanOrEqual(1)
      const { rows } = await dbs.owner.query<{ id: string }>(
        "select id::text from graphile_worker._private_jobs where payload->>'to' = $1 order by id",
        [tag],
      )
      expect(rows.map((r) => r.id).sort()).toEqual(
        [String(newFailed), String(oldRetrying)].sort(),
      )
      expect(rows.map((r) => r.id)).not.toContain(String(oldFailed))
      expect(await deleteFailedEmailJobs(dbs.owner, { now, keepDays: 7 })).toBe(
        0,
      )
      await dbs.owner.query(
        "delete from graphile_worker._private_jobs where payload->>'to' = $1",
        [tag],
      )
    })
  })
})

// Spec 0014, AC-6: remembered browsers are Better Auth's `trust-device-` verification rows.
describe.skipIf(!testEnv)('remembered browsers (spec 0014, AC-6)', () => {
  let dbs: TestDbs
  let fx: Fixture
  const now = new Date('2026-10-16T12:00:00Z')

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function row(identifier: string, userId: string, expiresAt: Date) {
    await dbs.owner.query(
      'insert into verification (identifier, value, expires_at) values ($1, $2, $3)',
      [identifier, userId, expiresAt],
    )
  }

  it('counts only the live remembered browsers of the account, and forgets them all at once', async () => {
    const userId = await fx.user()
    const other = await fx.user()
    const later = new Date(now.getTime() + 30 * 24 * 60 * minute)
    await row(`trust-device-${randomUUID()}`, userId, later)
    await row(`trust-device-${randomUUID()}`, userId, later)
    // Expired, a code step in progress, and another account's browser.
    await row(
      `trust-device-${randomUUID()}`,
      userId,
      new Date(now.getTime() - minute),
    )
    await row(`2fa-${randomUUID()}`, userId, later)
    await row(`trust-device-${randomUUID()}`, other, later)

    expect(await countTrustedBrowsers(dbs.app.db, { userId, now })).toBe(2)
    // The expired row goes too: nothing of the browser is left to come back.
    expect(await forgetTrustedBrowsers(dbs.app.db, { userId })).toBe(3)
    expect(await countTrustedBrowsers(dbs.app.db, { userId, now })).toBe(0)
    expect(await countTrustedBrowsers(dbs.app.db, { userId: other, now })).toBe(
      1,
    )
    const { rows } = await dbs.owner.query(
      "select 1 from verification where value = $1 and identifier like '2fa-%'",
      [userId],
    )
    expect(rows).toHaveLength(1)
    await dbs.owner.query('delete from verification where value = any($1)', [
      [userId, other],
    ])
  })
})
