import type { AccountSession, Db, Tx } from '@gront-lys/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  configureAccountFns,
  type SignedIn,
} from '../../../src/features/access/account-fn.ts'

vi.mock('@tanstack/react-start', () => import('../../support/start.ts'))

const request = vi.hoisted(() => ({
  current: new Request('http://localhost/'),
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => request.current,
}))

const fake = vi.hoisted(() => {
  const tx = { name: 'account transaction' }
  return {
    tx,
    withAccount: vi.fn(
      async (_db: unknown, _ctx: unknown, fn: (tx: unknown) => unknown) =>
        fn(tx),
    ),
    listAccountSessions: vi.fn(),
    endAccountSessions: vi.fn(),
  }
})
vi.mock('@gront-lys/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@gront-lys/db')>()),
  withAccount: fake.withAccount,
  listAccountSessions: fake.listAccountSessions,
  endAccountSessions: fake.endAccountSessions,
}))

const { endOtherSessions, endSession, mySessions } = await import(
  '../../../src/features/account/sessions.ts'
)

const userId = '0199a1b2-0000-7000-8000-000000000001'
const current = '0199a1b2-0000-7000-8000-0000000000a1'
const other = '0199a1b2-0000-7000-8000-0000000000a2'
const db = { name: 'pooled db' } as unknown as Db
const tx = fake.tx as unknown as Tx

const safariOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const samsungOnAndroid =
  'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'

let signedIn: SignedIn | undefined
const resolveSession = vi.fn(async () => signedIn)

function requestWith(headers: Record<string, string>) {
  request.current = new Request('http://localhost/_serverFn', { headers })
}

beforeEach(() => {
  signedIn = { userId, sessionId: current }
  resolveSession.mockClear()
  fake.withAccount.mockClear()
  fake.listAccountSessions.mockReset()
  fake.endAccountSessions.mockReset()
  requestWith({})
  configureAccountFns({ db, resolveSession })
})

afterEach(() => {
  configureAccountFns(undefined)
  vi.useRealTimers()
})

describe('mySessions (spec 0006, AC-10)', () => {
  const rows: AccountSession[] = [
    {
      id: other,
      ipAddress: undefined,
      userAgent: samsungOnAndroid,
      createdAt: new Date('2026-10-02T18:00:00.000Z'),
      lastActiveAt: new Date('2026-10-03T07:58:00.000Z'),
    },
    {
      id: current,
      ipAddress: '203.0.113.7',
      userAgent: safariOnMac,
      createdAt: new Date('2026-10-01T08:00:00.000Z'),
      lastActiveAt: new Date('2026-10-03T07:50:00.000Z'),
    },
  ]

  it('lists the account’s live sessions with browser, system, IP and times, marking only the current one', async () => {
    fake.listAccountSessions.mockResolvedValue(rows)

    const answer = await mySessions({ data: {} })

    expect(answer).toEqual({
      ok: true,
      value: [
        {
          id: other,
          current: false,
          browser: 'samsung',
          os: 'android',
          ipAddress: undefined,
          createdAt: '2026-10-02T18:00:00.000Z',
          lastActiveAt: '2026-10-03T07:58:00.000Z',
        },
        {
          id: current,
          current: true,
          browser: 'safari',
          os: 'macos',
          ipAddress: '203.0.113.7',
          createdAt: '2026-10-01T08:00:00.000Z',
          lastActiveAt: '2026-10-03T07:50:00.000Z',
        },
      ],
    })
  })

  it('keeps the database order, last active first, rather than moving the current one up', async () => {
    fake.listAccountSessions.mockResolvedValue(rows)

    const answer = await mySessions({ data: {} })

    expect(answer.ok && answer.value.map((s) => s.id)).toEqual([other, current])
  })

  it('reads only the signed in account’s sessions, under its RLS context, as of now', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-03T08:00:00.000Z'))
    fake.listAccountSessions.mockResolvedValue([])

    await mySessions({ data: {} })

    expect(fake.withAccount).toHaveBeenCalledWith(
      db,
      { userId },
      expect.any(Function),
    )
    expect(fake.listAccountSessions).toHaveBeenCalledWith(tx, {
      userId,
      now: new Date('2026-10-03T08:00:00.000Z'),
    })
  })

  it('never passes a token or the raw user agent to the browser', async () => {
    fake.listAccountSessions.mockResolvedValue([
      { ...rows[1], token: 'secret-session-token', userId },
    ])

    const answer = await mySessions({ data: {} })

    expect(answer.ok).toBe(true)
    const [row] = answer.ok ? answer.value : []
    expect(Object.keys(row ?? {}).sort()).toEqual([
      'browser',
      'createdAt',
      'current',
      'id',
      'ipAddress',
      'lastActiveAt',
      'os',
    ])
    expect(JSON.stringify(answer)).not.toContain('secret-session-token')
  })

  it('answers unauthenticated when signed out, and reads nothing (AC-14)', async () => {
    signedIn = undefined

    await expect(mySessions({ data: {} })).resolves.toEqual({
      ok: false,
      error: 'unauthenticated',
    })
    expect(fake.withAccount).not.toHaveBeenCalled()
    expect(fake.listAccountSessions).not.toHaveBeenCalled()
  })
})

describe('endSession (AC-10, AC-11)', () => {
  it('ends one other session, recording the IP and browser that ended it', async () => {
    requestWith({
      'x-real-ip': ' 203.0.113.7 ',
      'user-agent': safariOnMac,
    })
    fake.endAccountSessions.mockResolvedValue([other])

    const answer = await endSession({ data: { sessionId: other } })

    expect(answer).toEqual({ ok: true })
    expect(fake.endAccountSessions).toHaveBeenCalledWith(tx, {
      userId,
      currentSessionId: current,
      only: other,
      ipAddress: '203.0.113.7',
      userAgent: safariOnMac,
    })
  })

  it('refuses the current session, which ends through "Logg ut" instead (AC-6)', async () => {
    const answer = await endSession({ data: { sessionId: current } })

    expect(answer).toEqual({ ok: false, error: 'is_current' })
    expect(fake.endAccountSessions).not.toHaveBeenCalled()
  })

  it('answers not_found when nothing ended, such as another account’s session', async () => {
    fake.endAccountSessions.mockResolvedValue([])

    await expect(endSession({ data: { sessionId: other } })).resolves.toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  // Better Auth's own rule, so the event and the session row always agree: one valid address in
  // the header, else none (in dev and test Better Auth falls back to 127.0.0.1, as here).
  it('records no browser, and only the local fallback IP, when the request carries none', async () => {
    fake.endAccountSessions.mockResolvedValue([other])

    await endSession({ data: { sessionId: other } })

    expect(fake.endAccountSessions).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ ipAddress: '127.0.0.1', userAgent: undefined }),
    )
  })

  it('ignores x-forwarded-for, which the client controls (spec 0012, AC-25)', async () => {
    requestWith({ 'x-forwarded-for': '203.0.113.7' })
    fake.endAccountSessions.mockResolvedValue([other])

    await endSession({ data: { sessionId: other } })

    const [, recorded] = fake.endAccountSessions.mock.calls.at(-1) ?? []
    expect(recorded.ipAddress).not.toBe('203.0.113.7')
  })

  it.each([
    ['a list of addresses', '203.0.113.7, 10.0.0.1'],
    ['something that is not an address', 'not-an-ip'],
  ])('trusts no forwarded IP for %s', async (_case, header) => {
    requestWith({ 'x-real-ip': header })
    fake.endAccountSessions.mockResolvedValue([other])

    await endSession({ data: { sessionId: other } })

    const [, recorded] = fake.endAccountSessions.mock.calls.at(-1) ?? []
    expect(recorded.ipAddress).not.toBe('203.0.113.7')
    expect(recorded.ipAddress).not.toBe('not-an-ip')
  })

  it('refuses a session id that is not a uuid before it looks up the session', async () => {
    await expect(
      endSession({ data: { sessionId: 'not-a-uuid' } }),
    ).rejects.toThrow()
    expect(resolveSession).not.toHaveBeenCalled()
    expect(fake.endAccountSessions).not.toHaveBeenCalled()
  })

  it('answers unauthenticated when signed out, and ends nothing (AC-14)', async () => {
    signedIn = undefined

    await expect(endSession({ data: { sessionId: other } })).resolves.toEqual({
      ok: false,
      error: 'unauthenticated',
    })
    expect(fake.endAccountSessions).not.toHaveBeenCalled()
  })
})

describe('endOtherSessions (AC-10)', () => {
  it('ends every session but the current one and says how many', async () => {
    requestWith({ 'x-real-ip': '203.0.113.7', 'user-agent': safariOnMac })
    fake.endAccountSessions.mockResolvedValue([
      other,
      '0199a1b2-0000-7000-8000-0000000000a3',
    ])

    const answer = await endOtherSessions({ data: {} })

    expect(answer).toEqual({ ok: true, value: { ended: 2 } })
    const [, input] = fake.endAccountSessions.mock.calls[0] ?? []
    expect(input).toEqual({
      userId,
      currentSessionId: current,
      ipAddress: '203.0.113.7',
      userAgent: safariOnMac,
    })
    expect(input).not.toHaveProperty('only')
  })

  it('answers zero when there was no other session', async () => {
    fake.endAccountSessions.mockResolvedValue([])

    await expect(endOtherSessions({ data: {} })).resolves.toEqual({
      ok: true,
      value: { ended: 0 },
    })
  })

  it('answers unauthenticated when signed out, and ends nothing (AC-14)', async () => {
    signedIn = undefined

    await expect(endOtherSessions({ data: {} })).resolves.toEqual({
      ok: false,
      error: 'unauthenticated',
    })
    expect(fake.endAccountSessions).not.toHaveBeenCalled()
  })
})
