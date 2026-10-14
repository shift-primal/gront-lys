import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Logger, runMigrations } from 'graphile-worker'
import { createDirectPool } from './client.ts'

// The one way any database gets ready (spec 0012, AC-11a): `pnpm dev`, the integration tests,
// CI and every deploy's pre deploy step all run this. It applies the Drizzle migrations and
// Graphile Worker's schema on the owner connection, then gives the app and platform roles the
// passwords inside their own connection strings, so a password changes in one place (the env
// file or Bitwarden) and the next run applies it. Running it again changes nothing.

export type SetupUrls = {
  readonly owner: string
  readonly app: string
  readonly platform: string
}

export type SetupLog = {
  readonly info: (fields: object, message: string) => void
  readonly warn: (fields: object, message: string) => void
}

const roles = [
  ['app', 'gront_lys_app'],
  ['platform', 'gront_lys_platform'],
] as const

export const defaultMigrationsFolder = fileURLToPath(
  new URL('../migrations', import.meta.url),
)

// The user and password a connection string logs in with. Refuses a string for another role, so
// a mixed up variable never resets the wrong role's password.
export function roleLogin(
  url: string,
  role: string,
): { readonly user: string; readonly password: string } {
  const parsed = new URL(url)
  const user = decodeURIComponent(parsed.username)
  const password = decodeURIComponent(parsed.password)
  if (user !== role) {
    throw new Error(`expected a connection string for ${role}, got ${user}`)
  }
  if (!password)
    throw new Error(`the ${role} connection string has no password`)
  return { user, password }
}

export async function setupDatabase(
  urls: SetupUrls,
  log: SetupLog,
  migrationsFolder: string = defaultMigrationsFolder,
): Promise<void> {
  const logins = roles.map(([key, role]) => roleLogin(urls[key], role))
  const pool = createDirectPool(urls.owner, { max: 1 })
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder })
    log.info({}, 'migrations applied')

    await runMigrations({
      pgPool: pool,
      // Graphile's own messages only, never its metadata, which can hold job payloads.
      logger: new Logger(() => (level, message) => {
        if (level === 'error' || level === 'warning')
          log.warn({ level }, message)
      }),
    })
    log.info({}, 'graphile worker schema ready')

    // The owner created these roles (migration 0001), so it may set their passwords. DDL takes
    // no parameters, so the name and password go in escaped.
    const client = await pool.connect()
    try {
      for (const { user, password } of logins) {
        await client.query(
          `alter role ${client.escapeIdentifier(user)} with login password ${client.escapeLiteral(password)}`,
        )
      }
    } finally {
      client.release()
    }
    log.info({ roles: logins.map(({ user }) => user) }, 'role passwords set')
  } finally {
    await pool.end()
  }
}
