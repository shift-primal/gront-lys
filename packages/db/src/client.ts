import { setTimeout as sleep } from 'node:timers/promises'
import { EnvError } from '@gront-lys/config/env'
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

// The app and platform roles must stay under RLS: refuse to boot on a role that bypasses it or owns the tables.
export async function assertRlsBound(
  pool: pg.Pool,
  label: string,
): Promise<void> {
  const { rows } = await pool.query<{
    role: string
    bypass: boolean
    superuser: boolean
    ownsSchool: boolean
  }>(
    `select r.rolname as role, r.rolbypassrls as bypass, r.rolsuper as superuser,
       exists (select 1 from pg_tables t where t.schemaname = 'public'
         and t.tablename = 'school' and t.tableowner = current_user) as "ownsSchool"
     from pg_roles r where r.rolname = current_user`,
  )
  const role = rows[0]
  if (!role) throw new EnvError(`${label} database role not found`)
  const problems = [
    role.bypass && 'can bypass RLS',
    role.superuser && 'is a superuser',
    role.ownsSchool && 'owns the tables',
  ].filter(Boolean)
  if (problems.length > 0) {
    throw new EnvError(
      `${label} database connection uses role ${role.role}, which ${problems.join(' and ')}. Point it at the ${label} role (docs/runbooks/database-roles.md).`,
    )
  }
}
