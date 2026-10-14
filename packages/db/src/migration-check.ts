import { setTimeout as sleep } from 'node:timers/promises'
import journal from '../migrations/meta/_journal.json' with { type: 'json' }
import type { Queryable } from './client.ts'

// The newest migration this build was made with. Bundled into the worker, so a worker from a
// newer commit can tell whether `db:setup` has run yet (spec 0012, AC-11).
export const newestMigration: { readonly tag: string; readonly when: number } =
  (() => {
    const last = journal.entries.at(-1)
    if (!last) throw new Error('the migration journal is empty')
    return { tag: last.tag, when: last.when }
  })()

// Drizzle's migrator records each migration's journal `when` as `created_at`. A database with
// no migrations table has none applied.
export async function migrationApplied(
  pool: Queryable,
  when: number,
): Promise<boolean> {
  // Postgres resolves table names before it runs a query, so check the table exists first.
  const table = await pool.query<{ found: boolean }>(
    `select to_regclass('drizzle.__drizzle_migrations') is not null as found`,
  )
  if (table.rows[0]?.found !== true) return false
  const { rows } = await pool.query<{ applied: boolean }>(
    'select exists (select 1 from drizzle.__drizzle_migrations where created_at = $1) as applied',
    [when],
  )
  return rows[0]?.applied === true
}

// A worker deploys next to web, whose pre deploy runs `db:setup`, so it waits a little for the
// migration before giving up; Railway then restarts it (AC-6's policy).
export async function waitForMigration(
  pool: Queryable,
  options: {
    readonly migration?: { readonly tag: string; readonly when: number }
    readonly attempts?: number
    readonly delayMs?: number
    readonly onWait?: (attempt: number, tag: string) => void
  } = {},
): Promise<void> {
  const migration = options.migration ?? newestMigration
  const attempts = options.attempts ?? 12
  for (let attempt = 1; ; attempt++) {
    if (await migrationApplied(pool, migration.when)) return
    if (attempt >= attempts) {
      throw new Error(
        `migration ${migration.tag} is not applied; run db:setup (web's pre deploy) first`,
      )
    }
    options.onWait?.(attempt, migration.tag)
    await sleep(options.delayMs ?? 10_000)
  }
}
