import { EventEmitter } from 'node:events'
import { EnvError } from '@gront-lys/config/env'
import type pg from 'pg'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertRlsBound,
  createDirectPool,
  createPooledDb,
  verifyConnection,
} from '../src/client.ts'

const sleep = vi.hoisted(() => vi.fn(async (_ms: number) => {}))
vi.mock('node:timers/promises', () => ({ setTimeout: sleep }))

const log = vi.hoisted(() => ({ warn: vi.fn() }))
vi.mock('@gront-lys/config/logger', () => ({ createLogger: () => log }))

function fakePool(outcomes: ('ok' | Error)[]) {
  const query = vi.fn(async () => {
    const next = outcomes.shift()
    if (next instanceof Error) throw next
    return { rows: [] }
  })
  return { pool: { query } as unknown as pg.Pool, query }
}

const url = 'postgresql://app:pw@ep-x-pooler.eu-central-1.aws.neon.tech/db'

describe('verifyConnection', () => {
  beforeEach(() => {
    sleep.mockClear()
  })

  it('resolves on the first answer without waiting or reporting a retry', async () => {
    const { pool, query } = fakePool(['ok'])
    const onRetry = vi.fn()

    await verifyConnection(pool, { onRetry })

    expect(query).toHaveBeenCalledWith('select 1')
    expect(onRetry).not.toHaveBeenCalled()
    expect(sleep).not.toHaveBeenCalled()
  })

  it('retries a waking database with doubling waits and reports each retry', async () => {
    const cold = new Error('connection timeout')
    const { pool, query } = fakePool([cold, cold, 'ok'])
    const onRetry = vi.fn()

    await verifyConnection(pool, { onRetry })

    expect(query).toHaveBeenCalledTimes(3)
    expect(onRetry.mock.calls).toEqual([
      [1, cold],
      [2, cold],
    ])
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000])
  })

  it('gives up after three retries and throws the last error', async () => {
    const last = new Error('still down')
    const { pool, query } = fakePool([
      new Error('down'),
      new Error('down'),
      new Error('down'),
      last,
    ])

    await expect(verifyConnection(pool)).rejects.toBe(last)
    expect(query).toHaveBeenCalledTimes(4)
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000])
  })

  it('fails straight away when retries is zero', async () => {
    const down = new Error('down')
    const { pool, query } = fakePool([down])

    await expect(verifyConnection(pool, { retries: 0 })).rejects.toBe(down)
    expect(query).toHaveBeenCalledOnce()
    expect(sleep).not.toHaveBeenCalled()
  })
})

describe('pool factories', () => {
  const pools: pg.Pool[] = []

  afterEach(async () => {
    await Promise.all(pools.splice(0).map((pool) => pool.end()))
  })

  it('caps the pooled client at 10 connections per process', () => {
    const { pool } = createPooledDb(url)
    pools.push(pool)

    expect(pool.options).toMatchObject({ connectionString: url, max: 10 })
  })

  it('sizes the direct pool as asked', () => {
    const pool = createDirectPool(url, { max: 1 })
    pools.push(pool)

    expect(pool.options.max).toBe(1)
  })

  it.each([
    ['pooled', () => createPooledDb(url).pool],
    ['direct', () => createDirectPool(url, { max: 1 })],
  ])(
    'survives an idle %s connection dropping, logging only its code and message',
    (_kind, create) => {
      const pool = create()
      pools.push(pool)
      const dropped = Object.assign(
        new Error('Connection terminated unexpectedly'),
        { code: 'ECONNRESET', connectionString: url },
      )

      expect(() => pool.emit('error', dropped)).not.toThrow()
      expect(log.warn).toHaveBeenLastCalledWith(
        { code: 'ECONNRESET', message: 'Connection terminated unexpectedly' },
        'idle database connection dropped',
      )
    },
  )

  it('gives each connected client its own error handler, so a checked out client survives too', () => {
    const pool = createDirectPool(url, { max: 1 })
    pools.push(pool)
    const client = new EventEmitter()
    pool.emit('connect', client)
    const dropped = Object.assign(new Error('terminated'), { code: '57P01' })

    expect(() => client.emit('error', dropped)).not.toThrow()
    expect(log.warn).toHaveBeenLastCalledWith(
      { code: '57P01', message: 'terminated' },
      'idle database connection dropped',
    )
  })
})

describe('assertRlsBound', () => {
  function rolePool(row: Record<string, unknown> | undefined) {
    const query = vi.fn(async () => ({ rows: row ? [row] : [] }))
    return { query } as unknown as pg.Pool
  }

  const safe = {
    role: 'gront_lys_app',
    bypass: false,
    superuser: false,
    ownsSchool: false,
  }

  it('passes a role that stays under RLS', async () => {
    await expect(assertRlsBound(rolePool(safe), 'app')).resolves.toBeUndefined()
  })

  it.each([
    ['bypass', 'can bypass RLS'],
    ['superuser', 'is a superuser'],
    ['ownsSchool', 'owns the tables'],
  ])('refuses a role where %s is set', async (field, reason) => {
    const pool = rolePool({ ...safe, role: 'gront_lys_owner', [field]: true })

    const error = await assertRlsBound(pool, 'platform').catch((e) => e)

    expect(error).toBeInstanceOf(EnvError)
    expect(error.message).toContain('platform database connection')
    expect(error.message).toContain(reason)
  })

  it('names every problem at once for a role that bypasses RLS and owns the tables', async () => {
    const pool = rolePool({
      ...safe,
      role: 'gront_lys_owner',
      bypass: true,
      ownsSchool: true,
    })

    const error = await assertRlsBound(pool, 'app').catch((e) => e)

    expect(error.message).toContain(
      'uses role gront_lys_owner, which is not gront_lys_app, can bypass RLS and owns the tables',
    )
    expect(error.message).toContain('docs/runbooks/database-roles.md')
  })

  it.each([
    ['app', 'gront_lys_platform'],
    ['platform', 'gront_lys_app'],
  ] as const)('refuses the other role in the %s slot', async (label, role) => {
    const error = await assertRlsBound(
      rolePool({ ...safe, role }),
      label,
    ).catch((e) => e)

    expect(error).toBeInstanceOf(EnvError)
    expect(error.message).toBe(
      `${label} database connection uses role ${role}, which is not gront_lys_${label}. Point it at gront_lys_${label} (docs/runbooks/database-roles.md).`,
    )
  })

  it('refuses when the role cannot be read', async () => {
    await expect(assertRlsBound(rolePool(undefined), 'app')).rejects.toThrow(
      EnvError,
    )
  })
})
