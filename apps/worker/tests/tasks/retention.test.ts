import { beforeEach, describe, expect, it, vi } from 'vitest'

const { anonymiseLeavers, purgeClosedSchools } = vi.hoisted(() => ({
  anonymiseLeavers: vi.fn(),
  purgeClosedSchools: vi.fn(),
}))
vi.mock('@gront-lys/db', () => ({ anonymiseLeavers, purgeClosedSchools }))

const { retentionTask } = await import('../../src/tasks/retention.ts')

const now = new Date('2032-01-02T01:47:00Z')

function run(mode: 'off' | 'report' | 'apply') {
  const info = vi.fn()
  const checkIn = vi.fn()
  const task = retentionTask({
    owner: 'owner' as never,
    mode,
    log: { info } as never,
    checkIn,
    now: () => now,
  })
  return { info, checkIn, done: task({}, {} as never) }
}

describe('retention (spec 0024, AC-5 to AC-8)', () => {
  beforeEach(() => {
    anonymiseLeavers.mockReset()
    anonymiseLeavers.mockResolvedValue(2)
    purgeClosedSchools.mockReset()
    purgeClosedSchools.mockResolvedValue({ purged: ['school-1'], failed: [] })
  })

  it('applies both steps with now taken once, logs ids and counts only, and checks in', async () => {
    const { info, checkIn, done } = run('apply')
    await done
    expect(anonymiseLeavers).toHaveBeenCalledWith('owner', { now, apply: true })
    expect(purgeClosedSchools).toHaveBeenCalledWith('owner', {
      now,
      apply: true,
    })
    expect(info).toHaveBeenCalledOnce()
    expect(info).toHaveBeenCalledWith(
      {
        event: 'retention',
        mode: 'apply',
        membersAnonymised: 2,
        schoolsPurged: ['school-1'],
        schoolsFailed: [],
      },
      'retention done',
    )
    expect(checkIn.mock.calls).toEqual([['in_progress'], ['ok']])
  })

  it('only counts in report mode', async () => {
    const { info, done } = run('report')
    await done
    expect(anonymiseLeavers).toHaveBeenCalledWith('owner', {
      now,
      apply: false,
    })
    expect(purgeClosedSchools).toHaveBeenCalledWith('owner', {
      now,
      apply: false,
    })
    expect(info.mock.calls[0]?.[1]).toBe('retention report, nothing written')
  })

  it('touches nothing when off, and still checks in', async () => {
    const { checkIn, done } = run('off')
    await done
    expect(anonymiseLeavers).not.toHaveBeenCalled()
    expect(purgeClosedSchools).not.toHaveBeenCalled()
    expect(checkIn.mock.calls).toEqual([['in_progress'], ['ok']])
  })

  it('logs a school that would not purge by id and code, and checks in an error', async () => {
    purgeClosedSchools.mockResolvedValue({
      purged: [],
      failed: [{ id: 'school-2', code: '23503' }],
    })
    const { info, checkIn, done } = run('apply')
    await done
    expect(info.mock.calls[0]?.[0]).toMatchObject({
      membersAnonymised: 2,
      schoolsFailed: [{ id: 'school-2', code: '23503' }],
    })
    expect(checkIn.mock.calls).toEqual([['in_progress'], ['error']])
  })

  it('checks in an error and throws, so Graphile retries', async () => {
    purgeClosedSchools.mockRejectedValue(new Error('boom'))
    const { info, checkIn, done } = run('apply')
    await expect(done).rejects.toThrow('boom')
    expect(checkIn.mock.calls).toEqual([['in_progress'], ['error']])
    expect(info).not.toHaveBeenCalled()
  })
})
