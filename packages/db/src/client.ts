import { setTimeout as sleep } from 'node:timers/promises'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema/index.ts'

export type Db = ReturnType<typeof createPooledDb>['db']

// Neon's PgBouncer runs in transaction mode: never give a query a `name` or
// call `.prepare('name')` on this client, named statements break across connections.
export function createPooledDb(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })
  return { db: drizzle({ client: pool, schema }), pool }
}

// Only for Graphile Worker, the single LISTEN connection, migrations and backups.
export function createDirectPool(url: string, options: { max: number }) {
  return new pg.Pool({
    connectionString: url,
    max: options.max,
    connectionTimeoutMillis: 10_000,
  })
}

// Dev and preview branches scale to zero, so the first connection may need a retry.
export async function verifyConnection(
  pool: pg.Pool,
  options: {
    retries?: number
    onRetry?: (attempt: number, error: unknown) => void
  } = {},
): Promise<void> {
  const retries = options.retries ?? 3
  for (let attempt = 0; ; attempt++) {
    try {
      await pool.query('select 1')
      return
    } catch (error) {
      if (attempt >= retries) throw error
      options.onRetry?.(attempt + 1, error)
      await sleep(500 * 2 ** attempt)
    }
  }
}
