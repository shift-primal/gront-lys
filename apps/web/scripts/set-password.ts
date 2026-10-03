// `pnpm auth:set-password <email> [--env dev|test|prod]` (spec 0006, AC-9). Asks for the new
// password without echoing it, applies the reset rules, ends every session and records
// `password_set`. Runs on the app role connection (DATABASE_URL) the root script picks.
import { parseEnv } from '@gront-lys/config/env'
import { createLogger } from '@gront-lys/config/logger'
import { createPooledDb } from '@gront-lys/db'
import { z } from 'zod'
import { checkBreached } from '../src/features/auth/breach.ts'
import { setPassword } from '../src/features/auth/set-password.ts'

const log = createLogger({ service: 'web' })
const env = parseEnv(z.object({ DATABASE_URL: z.url() }))

const email = process.argv[2]
if (!email || email.startsWith('-')) {
  console.error('Usage: pnpm auth:set-password <email> [--env dev|test|prod]')
  process.exit(2)
}

// Raw mode, so no character is echoed. Without a terminal, the first line of stdin.
function askHidden(question: string): Promise<string> {
  const stdin = process.stdin
  if (!stdin.isTTY) {
    return new Promise((resolve) => {
      let text = ''
      stdin.setEncoding('utf8')
      stdin.on('data', (chunk) => {
        text += chunk
      })
      stdin.on('end', () => resolve(text.split(/\r?\n/)[0] ?? ''))
    })
  }
  process.stdout.write(question)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve) => {
    let text = ''
    const onData = (key: string) => {
      for (const char of key) {
        if (char === '\u0003') process.exit(130)
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stdout.write('\n')
          resolve(text)
          return
        }
        if (char === '\u007f' || char === '\b') text = text.slice(0, -1)
        else text += char
      }
    }
    stdin.on('data', onData)
  })
}

const password = await askHidden('Nytt passord: ')
const { db, pool } = createPooledDb(env.DATABASE_URL)
try {
  const result = await setPassword(
    {
      db,
      checkBreached,
      warn: (message) => log.warn({ event: 'breach_check_unknown' }, message),
    },
    { email, password },
  )
  if (!result.ok) {
    const reasons = {
      unknown_account: 'No account has that email. Nothing changed.',
      too_short: 'The password needs at least 12 characters. Nothing changed.',
      too_long:
        'The password can have at most 128 characters. Nothing changed.',
      breached:
        'That password is in the Have I Been Pwned breach list. Nothing changed.',
    } as const
    console.error(reasons[result.error])
    process.exitCode = 1
  } else {
    console.log(`Password set. ${result.value.endedSessions} session(s) ended.`)
  }
} finally {
  await pool.end()
}
