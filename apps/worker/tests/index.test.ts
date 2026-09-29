import { EnvError } from '@gront-lys/config/env'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const pools: { url: string; end: ReturnType<typeof vi.fn> }[] = []
  const pool = (url: string) => {
    const created = { url, end: vi.fn(async () => {}) }
    pools.push(created)
    return created
  }
  return {
    pools,
    pool,
    env: {
      APP_ENV: 'local',
      LOG_LEVEL: 'info',
      DATABASE_URL: 'app-url',
      DATABASE_URL_PLATFORM: 'platform-url',
      DATABASE_URL_UNPOOLED: 'direct-url',
    },
    assertRlsBound: vi.fn(),
    verifyConnection: vi.fn(),
    log: { info: vi.fn(), warn: vi.fn() },
    sentryClose: vi.fn(),
  }
})

vi.mock('../src/instrument.ts', () => ({ env: mocks.env }))
vi.mock('@sentry/node', () => ({ close: mocks.sentryClose }))
vi.mock('@gront-lys/config/logger', () => ({ createLogger: () => mocks.log }))
vi.mock('@gront-lys/db', () => ({
  assertRlsBound: mocks.assertRlsBound,
  verifyConnection: mocks.verifyConnection,
  createDirectPool: (url: string) => mocks.pool(url),
  createPooledDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
  createPlatformDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
}))

describe('worker boot (AC-9)', () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.pools.length = 0
    vi.clearAllMocks()
    mocks.verifyConnection.mockResolvedValue(undefined)
    mocks.assertRlsBound.mockResolvedValue(undefined)
    mocks.sentryClose.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each(['app', 'platform'])(
    'refuses to boot when the %s role can bypass RLS',
    async (role) => {
      mocks.assertRlsBound.mockImplementation(async (_pool, label) => {
        if (label === role) throw new EnvError(`${role} role owns the tables`)
      })

      await expect(import('../src/index.ts')).rejects.toThrow(EnvError)
      expect(mocks.log.info).not.toHaveBeenCalled()
    },
  )

  it('checks the direct, app and platform connections, then both roles, before it is ready', async () => {
    vi.useFakeTimers()
    vi.spyOn(process, 'on').mockImplementation((() => process) as never)

    await import('../src/index.ts')

    expect(mocks.verifyConnection.mock.calls.map(([pool]) => pool.url)).toEqual(
      ['direct-url', 'app-url', 'platform-url'],
    )
    expect(
      mocks.assertRlsBound.mock.calls.map(([pool, label]) => [pool.url, label]),
    ).toEqual([
      ['app-url', 'app'],
      ['platform-url', 'platform'],
    ])
    expect(mocks.log.info).toHaveBeenCalledWith(
      { env: 'local' },
      'worker ready',
    )
  })

  it('ends every pool and exits 0 on SIGTERM, only once when signals repeat', async () => {
    vi.useFakeTimers()
    const handlers = new Map<string, (signal: string) => Promise<void>>()
    vi.spyOn(process, 'on').mockImplementation(((
      event: string,
      handler: (signal: string) => Promise<void>,
    ) => {
      handlers.set(event, handler)
      return process
    }) as never)
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => {}) as never)
    await import('../src/index.ts')

    await handlers.get('SIGTERM')?.('SIGTERM')
    await handlers.get('SIGINT')?.('SIGINT')

    expect(mocks.pools.map((p) => p.url)).toEqual([
      'direct-url',
      'app-url',
      'platform-url',
    ])
    for (const pool of mocks.pools) expect(pool.end).toHaveBeenCalledOnce()
    expect(mocks.sentryClose).toHaveBeenCalledOnce()
    expect(exit).toHaveBeenCalledOnce()
    expect(exit).toHaveBeenCalledWith(0)
  })
})
