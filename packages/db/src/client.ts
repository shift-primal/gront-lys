import { setTimeout as sleep } from 'node:timers/promises'
import { EnvError } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema/index.ts'

export type Db = ReturnType<typeof createPooledDb>['db']

export type Queryable = Pick<pg.Pool, 'query'>

const log = createLogger({ service: 'db' })

// An idle client losing its socket (Neon scaling to zero, a pooler restart) emits `error`
// on the pool, and an unhandled `error` event kills the process. The pool drops the client itself.
// A checked out client (Graphile Worker's LISTEN connection) emits on itself, so it gets one too.
function survivePoolErrors(pool: pg.Pool): pg.Pool {
  const dropped = (error: Error & { code?: string }) => {
    log.warn(
      { code: error.code, message: error.message },
      'idle database connection dropped',
    )
  }
  pool.on('error', dropped)
  pool.on('connect', (client) => {
    client.on('error', dropped)
  })
  return pool
}

// Each process sizes its own pools (spec 0012, AC-15): web app 5 and platform 2, worker app 3,
// commands 1. Tests keep the default. Never give a query a `name` or call `.prepare('name')`:
// a connection string may still point at a transaction mode pooler.
export function createPooledDb(url: string, options: { max?: number } = {}) {
  const pool = survivePoolErrors(
    new pg.Pool({
      connectionString: url,
      max: options.max ?? 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    }),
  )
  return { db: drizzle({ client: pool, schema }), pool }
}

// Only for Graphile Worker, the single LISTEN connection, migrations and backups.
export function createDirectPool(url: string, options: { max: number }) {
  return survivePoolErrors(
    new pg.Pool({
      connectionString: url,
      max: options.max,
      connectionTimeoutMillis: 10_000,
    }),
  )
}

// Staging's Neon branch scales to zero, so the first connection may need a retry.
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

// The app and platform roles must stay under RLS: refuse to boot on a role that bypasses it,
// owns the tables, or is the other one (the platform role reads every school and member), or that
// is a member of a role that does any of that, since a member can `SET ROLE` to it (issue 164).
export async function assertRlsBound(
  pool: Queryable,
  label: 'app' | 'platform',
): Promise<void> {
  const expected = `gront_lys_${label}`
  const { rows } = await pool.query<{
    role: string
    bypass: boolean
    superuser: boolean
    ownsSchool: boolean
    memberOf: string | null
  }>(
    `select r.rolname as role, r.rolbypassrls as bypass, r.rolsuper as superuser,
       exists (select 1 from pg_tables t where t.schemaname = 'public'
         and t.tablename = 'school' and t.tableowner = current_user) as "ownsSchool",
       (select string_agg(o.rolname, ', ' order by o.rolname) from pg_roles o
         where o.oid <> r.oid and pg_has_role(r.oid, o.oid, 'MEMBER')
           and (o.rolbypassrls or o.rolsuper
             or o.rolname in ('gront_lys_app', 'gront_lys_platform')
             or exists (select 1 from pg_tables t where t.schemaname = 'public'
               and t.tablename = 'school' and t.tableowner = o.rolname))) as "memberOf"
     from pg_roles r where r.rolname = current_user`,
  )
  const role = rows[0]
  if (!role) throw new EnvError(`${label} database role not found`)
  const problems = [
    role.role !== expected && `is not ${expected}`,
    role.bypass && 'can bypass RLS',
    role.superuser && 'is a superuser',
    role.ownsSchool && 'owns the tables',
    role.memberOf && `can become ${role.memberOf}`,
  ].filter((p): p is string => typeof p === 'string')
  if (problems.length > 0) {
    const which =
      problems.length === 1
        ? problems[0]
        : `${problems.slice(0, -1).join(', ')} and ${problems.at(-1)}`
    throw new EnvError(
      `${label} database connection uses role ${role.role}, which ${which}. Point it at ${expected} (docs/runbooks/database-roles.md).`,
    )
  }
}
