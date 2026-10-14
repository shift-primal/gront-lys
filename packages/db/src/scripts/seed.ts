import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { hashPassword } from 'better-auth/crypto'
import { z } from 'zod'
import { createDirectPool } from '../client.ts'

// Demo data on the owner connection, for development and staging (spec 0012, AC-17): two active
// schools, one suspended and one closed. Ola is teacher in Nord and faglig leder in Sør, where
// Nils is invited as his successor. Kari left Nord and is still the faglig leder of the closed
// Øst, which she can read. Per has no login. Every account signs in with DEMO_PASSWORD, set again
// on every run.
const env = parseEnv(serverEnvSchema)
const { DEMO_PASSWORD: demoPassword } = parseEnv(
  z.object({ DEMO_PASSWORD: z.string().min(12) }),
)
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

if (env.APP_ENV === 'production') {
  log.error(
    'the demo seed refuses to run with APP_ENV=production; production gets its first admin from admin-create',
  )
  process.exit(1)
}

const pool = createDirectPool(env.DATABASE_URL_UNPOOLED, { max: 1 })
const client = await pool.connect()

async function id(text: string, values: unknown[]): Promise<string> {
  const { rows } = await client.query<{ id: string }>(text, values)
  const row = rows[0]
  if (!row) throw new Error('seed insert returned no id')
  return row.id
}

const seedEmails = ['ola@example.no', 'kari@example.no', 'nils@example.no']
// Better Auth's scrypt hash, the same as sign in checks. Creates or replaces the credential row.
async function setDemoPasswords(): Promise<void> {
  const hash = await hashPassword(demoPassword)
  await client.query(
    `insert into auth_credential (user_id, account_id, provider_id, password)
     select id, id::text, 'credential', $2 from "user" where email = any ($1)
     on conflict (provider_id, account_id) do update set password = excluded.password, updated_at = now()`,
    [seedEmails, hash],
  )
}

const seedSlugs = [
  'trafikkskole-nord',
  'trafikkskole-sor',
  'trafikkskole-vest',
  'trafikkskole-ost',
]

try {
  // APP_ENV says nothing about where DATABASE_URL_UNPOOLED points, so only seed an empty branch.
  const { rows } = await client.query<{ seeded: boolean; others: boolean }>(
    `select exists (select 1 from school where slug = any ($1)) as seeded,
       exists (select 1 from school where slug <> all ($1)) as others`,
    [seedSlugs],
  )
  // Other schools first: the demo password never lands on a database that holds real ones.
  if (rows[0]?.others) {
    log.error(
      'the demo seed refuses a database that already holds schools it did not create',
    )
    process.exitCode = 1
  } else if (rows[0]?.seeded) {
    await setDemoPasswords()
    log.info('already seeded; demo passwords set')
  } else {
    await client.query('begin')
    const school = (slug: string, name: string, org: string, status: string) =>
      id(
        `insert into school (slug, display_name, org_number, status, closed_at,
           dpa_signed_on, dpa_version, dpa_signed_by)
         values ($1, $2, $3, $4, case when $4 = 'closed' then now() end,
           date '2026-09-01', 'demo', 'Demo Bruker') returning id`,
        [slug, name, org, status],
      )
    const nord = await school(
      'trafikkskole-nord',
      'Trafikkskole Nord',
      '910000004',
      'active',
    )
    const sor = await school(
      'trafikkskole-sor',
      'Trafikkskole Sør',
      '910000020',
      'active',
    )
    const vest = await school(
      'trafikkskole-vest',
      'Trafikkskole Vest',
      '910000012',
      'suspended',
    )
    const ost = await school(
      'trafikkskole-ost',
      'Trafikkskole Øst',
      '910000039',
      'closed',
    )

    const account = (name: string, email: string) =>
      id(
        `insert into "user" (name, email, email_verified) values ($1, $2, true) returning id`,
        [name, email],
      )
    const ola = await account('Ola Nordmann', 'ola@example.no')
    const kari = await account('Kari Nordmann', 'kari@example.no')
    const nils = await account('Nils Berg', 'nils@example.no')

    const member = (
      schoolId: string,
      userId: string | null,
      given: string,
      family: string,
      role: string,
      status: string,
      invitedBy: string | null = null,
    ) =>
      id(
        `insert into member (school_id, user_id, given_name, family_name, role, status,
           invited_by_member_id, deactivated_at)
         values ($1, $2, $3, $4, $5, $6, $7, case when $6 = 'deactivated' then now() end)
         returning id`,
        [schoolId, userId, given, family, role, status, invitedBy],
      )
    await member(nord, ola, 'Ola', 'Nordmann', 'teacher', 'active')
    const olaLeads = await member(
      sor,
      ola,
      'Ola',
      'Nordmann',
      'faglig_leder',
      'active',
    )
    await member(sor, nils, 'Nils', 'Berg', 'faglig_leder', 'invited', olaLeads)
    await member(vest, ola, 'Ola', 'Nordmann', 'teacher', 'active')
    await member(nord, null, 'Per', 'Hansen', 'teacher', 'no_login')
    await member(nord, kari, 'Kari', 'Nordmann', 'office', 'deactivated')
    await member(ost, kari, 'Kari', 'Nordmann', 'faglig_leder', 'active')
    await setDemoPasswords()
    await client.query('commit')
    log.info('seeded 4 demo schools, 3 accounts, 7 members')
  }
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  client.release()
  await pool.end()
}
