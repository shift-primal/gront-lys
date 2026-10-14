import { createLogger } from './packages/config/src/logger.ts'
import { setupDatabase } from './packages/db/src/setup.ts'

export const testEnvNames = [
  'TEST_DATABASE_URL',
  'TEST_DATABASE_URL_PLATFORM',
  'TEST_DATABASE_URL_UNPOOLED',
] as const

export function loadTestEnv():
  | Record<(typeof testEnvNames)[number], string>
  | undefined {
  const entries = testEnvNames.map((name) => [name, process.env[name]] as const)
  if (entries.some(([, value]) => !value)) return undefined
  return Object.fromEntries(entries) as Record<
    (typeof testEnvNames)[number],
    string
  >
}

// Gets the test database ready the same way every environment does (spec 0012, AC-4, AC-11a),
// so `pnpm test` needs nothing but the compose Postgres.
export default async function setup() {
  const env = loadTestEnv()
  if (env) {
    await setupDatabase(
      {
        owner: env.TEST_DATABASE_URL_UNPOOLED,
        app: env.TEST_DATABASE_URL,
        platform: env.TEST_DATABASE_URL_PLATFORM,
      },
      createLogger({ service: 'db', level: 'warn' }),
    )
    return
  }
  const message = `Integration tests need ${testEnvNames.join(', ')} (run \`pnpm test\`, which loads them from .env.development, with \`docker compose up -d\` running).`
  if (process.env.CI) throw new Error(message)
  console.warn(`\n⚠ Skipping integration tests. ${message}\n`)
}
