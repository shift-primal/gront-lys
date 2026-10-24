import { describe, expect, it } from 'vitest'
import type { PlanEventKind } from '../../src/planning/values.ts'
import { changesAfterLock } from '../../src/print/plan.ts'

// Spec 0036, AC-7: the changes after the lock date, by the same Oslo day test as spec 0025 AC-4.
describe('changesAfterLock', () => {
  const event = (id: string, kind: PlanEventKind, at: string) => ({
    id,
    kind,
    createdAt: new Date(at),
  })

  it('keeps the changes made on an Oslo day after the lock date, oldest first by id', () => {
    const events = [
      event('03', 'line_changed', '2026-02-02T09:00:00Z'),
      // 23.30 UTC on 1 February is already 2 February in Oslo.
      event('02', 'line_added', '2026-02-01T23:30:00Z'),
      // The lock date itself is not after it.
      event('01', 'line_removed', '2026-02-01T10:00:00Z'),
      event('04', 'method_saved', '2026-03-01T09:00:00Z'),
      event('05', 'gap_reason_set', '2026-12-02T09:00:00Z'),
      event('06', 'plan_closed', '2026-12-02T09:00:00Z'),
      event('07', 'plan_reopened', '2026-12-03T09:00:00Z'),
    ]
    expect(changesAfterLock('2026-02-01', events).map((e) => e.id)).toEqual([
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
    ])
  })

  it('leaves the record out: executions, confirmations, withdrawals, the plan made and the lock moved', () => {
    const events = [
      event('01', 'execution_added', '2026-03-01T09:00:00Z'),
      event('02', 'execution_confirmed', '2026-03-01T09:00:00Z'),
      event('03', 'execution_withdrawn', '2026-03-01T09:00:00Z'),
      event('04', 'plan_created', '2026-03-01T09:00:00Z'),
      event('05', 'lock_moved', '2026-03-01T09:00:00Z'),
    ]
    expect(changesAfterLock('2026-02-01', events)).toEqual([])
  })
})
