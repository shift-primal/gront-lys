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
      APP_ENV: 'development',
      APP_URL: 'http://localhost:3000',
      LOG_LEVEL: 'info',
      DATABASE_URL: 'app-url',
      DATABASE_URL_PLATFORM: 'platform-url',
      DATABASE_URL_UNPOOLED: 'direct-url',
    },
    assertRlsBound: vi.fn(),
    verifyConnection: vi.fn(),
    waitForMigration: vi.fn(),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
    sentryClose: vi.fn(),
    runnerStop: vi.fn(async () => {}),
    run: vi.fn(),
  }
})

vi.mock('../src/instrument.ts', () => ({
  env: mocks.env,
  emailEnv: { EMAIL_TRANSPORT: 'disabled', OUTBOX_DIR: '.outbox' },
  retentionEnv: { RETENTION_MODE: 'report' },
}))
vi.mock('@sentry/node', () => ({
  close: mocks.sentryClose,
  captureCheckIn: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))
vi.mock('graphile-worker', () => ({
  run: mocks.run,
  Logger: class {},
}))
vi.mock('@gront-lys/config/logger', () => ({ createLogger: () => mocks.log }))
vi.mock('@gront-lys/db', () => ({
  assertRlsBound: mocks.assertRlsBound,
  verifyConnection: mocks.verifyConnection,
  waitForMigration: mocks.waitForMigration,
  createDirectPool: (url: string) => mocks.pool(url),
  createPooledDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
  createPlatformDb: (url: string) => ({ db: {}, pool: mocks.pool(url) }),
}))

// The first test imports the worker cold (Sentry, Graphile, Mailjet), which can pass 5 seconds on a busy machine.
describe('worker boot (AC-9)', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.pools.length = 0
    vi.clearAllMocks()
    mocks.verifyConnection.mockResolvedValue(undefined)
    mocks.assertRlsBound.mockResolvedValue(undefined)
    mocks.waitForMigration.mockResolvedValue(undefined)
    mocks.sentryClose.mockResolvedValue(true)
    mocks.run.mockResolvedValue({
      stop: mocks.runnerStop,
      promise: new Promise(() => {}),
      events: { on: vi.fn() },
    })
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

  it('refuses to boot before its newest migration is applied (spec 0012, AC-11)', async () => {
    mocks.waitForMigration.mockRejectedValue(new Error('not applied'))

    await expect(import('../src/index.ts')).rejects.toThrow('not applied')
    expect(mocks.waitForMigration.mock.calls[0]?.[0].url).toBe('direct-url')
    expect(mocks.run).not.toHaveBeenCalled()
  })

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
      { env: 'development', email: 'disabled', retention: 'report' },
      'worker ready',
    )
  })

  it('runs Graphile Worker on the direct pool with send_email and the daily auth_cleanup and retention crons (spec 0006, spec 0024)', async () => {
    vi.spyOn(process, 'on').mockImplementation((() => process) as never)

    await import('../src/index.ts')

    expect(mocks.run).toHaveBeenCalledOnce()
    const options = mocks.run.mock.calls[0]?.[0]
    expect(options.pgPool.url).toBe('direct-url')
    expect(Object.keys(options.taskList).sort()).toEqual([
      'auth_cleanup',
      'retention',
      'send_email',
    ])
    expect(options.crontab).toBe(
      '17 1 * * * auth_cleanup\n47 1 * * * retention',
    )
    expect(options.noHandleSignals).toBe(true)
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
    expect(mocks.runnerStop).toHaveBeenCalledOnce()
    for (const pool of mocks.pools) expect(pool.end).toHaveBeenCalledOnce()
    expect(mocks.sentryClose).toHaveBeenCalledOnce()
    expect(exit).toHaveBeenCalledOnce()
    expect(exit).toHaveBeenCalledWith(0)
  })

  it('exits 1 when the runner crashes on its own, so Railway restarts it', async () => {
    let crash: (error: Error) => void = () => {}
    mocks.run.mockResolvedValue({
      stop: mocks.runnerStop,
      promise: new Promise((_, reject) => {
        crash = reject
      }),
      events: { on: vi.fn() },
    })
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => {}) as never)
    await import('../src/index.ts')

    crash(new Error('lost the database'))
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1))
    expect(mocks.log.fatal).toHaveBeenCalled()
  })

  it('still exits, with 1, when stopping fails', async () => {
    mocks.runnerStop.mockRejectedValueOnce(new Error('stuck'))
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
    expect(mocks.sentryClose).toHaveBeenCalledOnce()
    expect(exit).toHaveBeenCalledWith(1)
  })
})
