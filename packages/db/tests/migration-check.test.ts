import { describe, expect, it, vi } from 'vitest'
import journal from '../migrations/meta/_journal.json' with { type: 'json' }
import {
  migrationApplied,
  newestMigration,
  waitForMigration,
} from '../src/migration-check.ts'

// A fake pool: whether the migrations table exists, and which `created_at` values it holds.
function fakePool(state: { table: boolean; applied: number[] }) {
  return {
    query: vi.fn(async (text: string, values?: unknown[]) => {
      if (text.includes('to_regclass'))
        return { rows: [{ found: state.table }] }
      return {
        rows: [{ applied: state.applied.includes(values?.[0] as number) }],
      }
    }),
  } as never
}

describe('the worker’s migration check (spec 0012, AC-11)', () => {
  it('takes the last journal entry as the newest migration', () => {
    const last = journal.entries.at(-1)
    expect(newestMigration).toEqual({ tag: last?.tag, when: last?.when })
  })

  it('answers no on a database with no migrations table, without querying it', async () => {
    const pool = fakePool({ table: false, applied: [] })
    await expect(migrationApplied(pool, 1)).resolves.toBe(false)
    expect(
      (pool as { query: ReturnType<typeof vi.fn> }).query,
    ).toHaveBeenCalledOnce()
  })

  it('answers by the migration’s journal time', async () => {
    const pool = fakePool({ table: true, applied: [1, 2] })
    await expect(migrationApplied(pool, 2)).resolves.toBe(true)
    await expect(migrationApplied(pool, 3)).resolves.toBe(false)
  })

  it('waits until db:setup applies it', async () => {
    const state = { table: true, applied: [1] }
    const onWait = vi.fn(() => state.applied.push(2))
    await waitForMigration(fakePool(state), {
      migration: { tag: '0002_x', when: 2 },
      delayMs: 0,
      onWait,
    })
    expect(onWait).toHaveBeenCalledWith(1, '0002_x')
  })

  it('gives up after its attempts, naming the migration', async () => {
    const onWait = vi.fn()
    await expect(
      waitForMigration(fakePool({ table: true, applied: [] }), {
        migration: { tag: '0002_x', when: 2 },
        attempts: 3,
        delayMs: 0,
        onWait,
      }),
    ).rejects.toThrow('migration 0002_x is not applied')
    expect(onWait).toHaveBeenCalledTimes(2)
  })
})
