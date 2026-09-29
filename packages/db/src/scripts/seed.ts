import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { createDirectPool } from '../client.ts'

// Dev data on the owner connection: two active schools and one suspended, one account that is
// teacher in Nord and faglig leder in Sør, a member without login and a deactivated member.
const env = parseEnv(serverEnvSchema)
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

if (env.APP_ENV === 'production') {
  log.error('db:seed refuses to run with APP_ENV=production')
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

const seedSlugs = ['trafikkskole-nord', 'trafikkskole-sor', 'trafikkskole-vest']

try {
  // APP_ENV says nothing about where DATABASE_URL_UNPOOLED points, so only seed an empty branch.
  const { rows } = await client.query<{ seeded: boolean; others: boolean }>(
    `select exists (select 1 from school where slug = any ($1)) as seeded,
       exists (select 1 from school where slug <> all ($1)) as others`,
    [seedSlugs],
  )
  if (rows[0]?.seeded) {
    log.info('already seeded, nothing to do')
  } else if (rows[0]?.others) {
    log.error(
      'db:seed refuses a database that already holds schools it did not create; point DATABASE_URL_UNPOOLED at a fresh dev branch',
    )
    process.exitCode = 1
  } else {
    await client.query('begin')
    const school = (slug: string, name: string, org: string, status: string) =>
      id(
        `insert into school (slug, display_name, org_number, status) values ($1, $2, $3, $4) returning id`,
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

    const account = (name: string, email: string) =>
      id(
        `insert into "user" (name, email, email_verified) values ($1, $2, true) returning id`,
        [name, email],
      )
    const ola = await account('Ola Nordmann', 'ola@example.no')
    const kari = await account('Kari Nordmann', 'kari@example.no')

    const member = (
      schoolId: string,
      userId: string | null,
      given: string,
      family: string,
      role: string,
      status: string,
    ) =>
      client.query(
        `insert into member (school_id, user_id, given_name, family_name, role, status) values ($1, $2, $3, $4, $5, $6)`,
        [schoolId, userId, given, family, role, status],
      )
    await member(nord, ola, 'Ola', 'Nordmann', 'teacher', 'active')
    await member(sor, ola, 'Ola', 'Nordmann', 'faglig_leder', 'active')
    await member(vest, ola, 'Ola', 'Nordmann', 'teacher', 'active')
    await member(nord, null, 'Per', 'Hansen', 'teacher', 'no_login')
    await member(nord, kari, 'Kari', 'Nordmann', 'office', 'deactivated')
    await client.query('commit')
    log.info('seeded 3 schools, 2 accounts, 5 members')
  }
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  client.release()
  await pool.end()
}
