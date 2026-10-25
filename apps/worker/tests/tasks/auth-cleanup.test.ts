import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  cleanupAuth,
  deleteFailedEmailJobs,
  deleteOldDeliveries,
  pruneAuditLog,
} = vi.hoisted(() => ({
  cleanupAuth: vi.fn(),
  deleteFailedEmailJobs: vi.fn(),
  deleteOldDeliveries: vi.fn(),
  pruneAuditLog: vi.fn(),
}))
vi.mock('@gront-lys/db', () => ({
  cleanupAuth,
  deleteFailedEmailJobs,
  deleteOldDeliveries,
  pruneAuditLog,
}))

const pruned = {
  memberEventsDeleted: 1,
  schoolEventsDeleted: 0,
  auditEventsDeleted: 6,
  platformEventsDeleted: 2,
  changeNoticesDeleted: 0,
  changeNoticeEntriesDeleted: 0,
}

const { authCleanupTask } = await import('../../src/tasks/auth-cleanup.ts')

const counts = {
  sessions: 2,
  verifications: 1,
  rateLimits: 4,
  eventsCleared: 3,
  eventsDeleted: 0,
  invitesCleared: 2,
  emailChanges: 1,
}

describe('auth_cleanup (spec 0006, AC-12)', () => {
  beforeEach(() => {
    cleanupAuth.mockReset()
    deleteFailedEmailJobs.mockReset()
    deleteFailedEmailJobs.mockResolvedValue(1)
    deleteOldDeliveries.mockReset()
    deleteOldDeliveries.mockResolvedValue(5)
    pruneAuditLog.mockReset()
    pruneAuditLog.mockResolvedValue(pruned)
  })

  it('runs with now taken at job start, logs the counts once, and checks in with Sentry', async () => {
    cleanupAuth.mockResolvedValue(counts)
    const info = vi.fn()
    const checkIn = vi.fn()
    const now = new Date('2026-10-03T01:17:00Z')
    await authCleanupTask({
      app: 'app' as never,
      platform: 'platform' as never,
      jobs: 'jobs' as never,
      log: { info } as never,
      checkIn,
      now: () => now,
    })({}, {} as never)

    expect(cleanupAuth).toHaveBeenCalledWith({
      app: 'app',
      platform: 'platform',
      now,
    })
    expect(deleteFailedEmailJobs).toHaveBeenCalledWith('jobs', {
      now,
      keepDays: 7,
    })
    // The 90 day delivery log goes on the platform role (spec 0009, AC-8).
    expect(deleteOldDeliveries).toHaveBeenCalledWith('platform', {
      now,
      keepDays: 90,
    })
    expect(info).toHaveBeenCalledWith(
      {
        event: 'auth_cleanup',
        ...counts,
        failedEmailsDeleted: 1,
        deliveriesDeleted: 5,
        ...pruned,
      },
      'auth_cleanup done',
    )
    // The school logs' retention runs on the platform role (spec 0016, AC-9).
    expect(pruneAuditLog).toHaveBeenCalledWith('platform')
    expect(checkIn.mock.calls.map(([s]) => s)).toEqual(['in_progress', 'ok'])
  })

  it('checks in an error and throws when the school log prune fails', async () => {
    cleanupAuth.mockResolvedValue(counts)
    pruneAuditLog.mockRejectedValue(new Error('prune failed'))
    const info = vi.fn()
    const checkIn = vi.fn()
    await expect(
      authCleanupTask({
        app: 'app' as never,
        platform: 'platform' as never,
        jobs: 'jobs' as never,
        log: { info } as never,
        checkIn,
      })({}, {} as never),
    ).rejects.toThrow('prune failed')
    expect(info).not.toHaveBeenCalled()
    expect(checkIn.mock.calls.map(([s]) => s)).toEqual(['in_progress', 'error'])
  })

  it('checks in an error and throws when cleanup fails', async () => {
    cleanupAuth.mockRejectedValue(new Error('db down'))
    const checkIn = vi.fn()
    await expect(
      authCleanupTask({
        app: 'app' as never,
        platform: 'platform' as never,
        jobs: 'jobs' as never,
        log: { info: vi.fn() } as never,
        checkIn,
      })({}, {} as never),
    ).rejects.toThrow('db down')
    expect(checkIn.mock.calls.map(([s]) => s)).toEqual(['in_progress', 'error'])
  })
})
