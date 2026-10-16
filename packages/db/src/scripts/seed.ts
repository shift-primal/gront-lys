import { parseEnv, serverEnvSchema } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { z } from 'zod'
import { demoTotpLink } from '../seed/demo-key.ts'
import { seedDemo } from '../seed/seed-demo.ts'

// The demo (spec 0017, growing spec 0012's AC-17 seed) on development and staging: fills in
// what is missing on every run and sets every demo account's password to DEMO_PASSWORD again.
// Admins: admin@example.no and drift@example.no. Leaders: silje (Nord), ola (Sør), erik (Midt)
// and kari (the closed Øst). Teachers: anders, maria, emma, ida. Office: line. All @example.no.
const env = parseEnv(serverEnvSchema)
const { DEMO_PASSWORD: demoPassword, BETTER_AUTH_SECRET: authSecret } =
  parseEnv(
    z.object({
      DEMO_PASSWORD: z.string().min(12),
      BETTER_AUTH_SECRET: z.string().min(32),
    }),
  )
const log = createLogger({ service: 'db', level: env.LOG_LEVEL })

if (env.APP_ENV === 'production') {
  log.error(
    'the demo seed refuses to run with APP_ENV=production; production gets its first admin from admin-create',
  )
  process.exit(1)
}

const seeded = await seedDemo({
  ownerUrl: env.DATABASE_URL_UNPOOLED,
  appUrl: env.DATABASE_URL,
  demoPassword,
  authSecret,
  now: new Date(),
})

if (!seeded.ok) {
  log.error(
    'the demo seed refuses a database that already holds schools it did not create',
  )
  process.exitCode = 1
} else {
  const added = Object.entries(seeded.value.added).filter(([, n]) => n > 0)
  if (added.length > 0) {
    log.info(
      { added: Object.fromEntries(added) },
      'demo seeded; demo passwords set',
    )
  } else {
    log.info('demo already complete; demo passwords set')
  }
  // The authenticator key is a credential: only to a person's terminal, never a deploy log.
  if (env.APP_ENV === 'development' || process.stdout.isTTY) {
    process.stdout.write(
      `\nAdmins and faglige ledere sign in with two factor. Add this to your authenticator app once:\n  ${demoTotpLink(seeded.value.totpKey)}\n\n`,
    )
  }
}
