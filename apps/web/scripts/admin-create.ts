// `pnpm admin:create <email>` locally, or `varlock run -- node bin/admin-create.mjs <email>` inside
// the web container on staging and production (spec 0008, AC-1; spec 0012, AC-18). Makes the
// account a system admin, creating it first when no account has that email. Asks for the name (new
// accounts only) and a password without echoing it. Runs on the owner connection
// (DATABASE_URL_UNPOOLED), the only role that writes `system_admin`, of the environment it runs in.
import { parseEnv } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { createPooledDb } from '@gront-lys/db'
import { z } from 'zod'
import { createAdmin } from '../src/features/admin/create-admin.ts'
import { checkBreached } from '../src/features/auth/breach.ts'
import { askHidden, askLine, closePrompts } from './prompt.ts'

const log = createLogger({ service: 'web' })
const env = parseEnv(z.object({ DATABASE_URL_UNPOOLED: z.url() }))

const email = process.argv[2]
if (!email || email.startsWith('-')) {
  console.error(
    'Usage: pnpm admin:create <email> (in the container: node bin/admin-create.mjs <email>)',
  )
  process.exit(2)
}

const { db, pool } = createPooledDb(env.DATABASE_URL_UNPOOLED, { max: 1 })
try {
  const result = await createAdmin(
    {
      owner: db,
      checkBreached,
      warn: (message) => log.warn({ event: 'breach_check_unknown' }, message),
      ask: {
        name: () => askLine('Navn: '),
        confirmReplace: async () => {
          console.log('Passordet til denne kontoen blir erstattet')
          return (await askLine('Skriv y for å fortsette: ')) === 'y'
        },
        password: () => askHidden('Passord: '),
      },
    },
    { email },
  )
  if (!result.ok) {
    const reasons = {
      invalid_email: 'That is not a valid email. Nothing changed.',
      already_admin: 'That account is already a system admin. Nothing changed.',
      invalid_name: 'The name needs 1 to 120 characters. Nothing changed.',
      not_confirmed: 'Not confirmed. Nothing changed.',
      too_short: 'The password needs at least 12 characters. Nothing changed.',
      too_long:
        'The password can have at most 128 characters. Nothing changed.',
      breached:
        'That password is in the Have I Been Pwned breach list. Nothing changed.',
    } as const
    console.error(reasons[result.error])
    process.exitCode = 1
  } else {
    console.log(
      result.value.created
        ? 'Account created and made a system admin.'
        : `Made a system admin. ${result.value.endedSessions} session(s) ended.`,
    )
  }
} finally {
  closePrompts()
  await pool.end()
}
