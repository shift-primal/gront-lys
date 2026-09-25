import { existsSync } from 'node:fs'

export const testEnvNames = [
  'TEST_DATABASE_URL',
  'TEST_DATABASE_URL_PLATFORM',
  'TEST_DATABASE_URL_UNPOOLED',
] as const

export function loadTestEnv():
  | Record<(typeof testEnvNames)[number], string>
  | undefined {
  const file = new URL('./.env.test', import.meta.url)
  if (existsSync(file)) process.loadEnvFile(file)
  const entries = testEnvNames.map((name) => [name, process.env[name]] as const)
  if (entries.some(([, value]) => !value)) return undefined
  return Object.fromEntries(entries) as Record<
    (typeof testEnvNames)[number],
    string
  >
}

export default function setup() {
  if (loadTestEnv()) return
  const message = `Integration tests need ${testEnvNames.join(', ')} (see .env.test.example).`
  if (process.env.CI) throw new Error(message)
  console.warn(`\n⚠ Skipping integration tests. ${message}\n`)
}
