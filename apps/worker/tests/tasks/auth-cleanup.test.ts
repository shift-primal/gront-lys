import { beforeEach, describe, expect, it, vi } from 'vitest'

const cleanupAuth = vi.hoisted(() => vi.fn())
vi.mock('@gront-lys/db', () => ({ cleanupAuth }))

const { authCleanupTask } = await import('../../src/tasks/auth-cleanup.ts')

const counts = {
  sessions: 2,
  verifications: 1,
  rateLimits: 4,
  eventsCleared: 3,
  eventsDeleted: 0,
}

describe('auth_cleanup (spec 0006, AC-12)', () => {
  beforeEach(() => {
    cleanupAuth.mockReset()
  })

  it('runs with now taken at job start, logs the counts once, and checks in with Sentry', async () => {
    cleanupAuth.mockResolvedValue(counts)
    const info = vi.fn()
    const checkIn = vi.fn()
    const now = new Date('2026-10-03T01:17:00Z')
    await authCleanupTask({
      app: 'app' as never,
      platform: 'platform' as never,
      log: { info } as never,
      checkIn,
      now: () => now,
    })({}, {} as never)

    expect(cleanupAuth).toHaveBeenCalledWith({
      app: 'app',
      platform: 'platform',
      now,
    })
    expect(info).toHaveBeenCalledWith(
      { event: 'auth_cleanup', ...counts },
      'auth_cleanup done',
    )
    expect(checkIn.mock.calls.map(([s]) => s)).toEqual(['in_progress', 'ok'])
  })

  it('checks in an error and throws when cleanup fails', async () => {
    cleanupAuth.mockRejectedValue(new Error('db down'))
    const checkIn = vi.fn()
    await expect(
      authCleanupTask({
        app: 'app' as never,
        platform: 'platform' as never,
        log: { info: vi.fn() } as never,
        checkIn,
      })({}, {} as never),
    ).rejects.toThrow('db down')
    expect(checkIn.mock.calls.map(([s]) => s)).toEqual(['in_progress', 'error'])
  })
})
