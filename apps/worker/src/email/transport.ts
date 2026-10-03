import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { Logger } from '@gront-lys/config/logger'

export type EmailMessage = {
  readonly to: string
  readonly subject: string
  readonly text: string
}

// The port `send_email` writes through (spec 0006, AC-15). #9 adds `ses` for production.
export type EmailTransport = {
  readonly send: (message: EmailMessage) => Promise<void>
}

// Dev and test: one JSON file per email under OUTBOX_DIR, which the reset e2e reads.
export function outboxTransport(input: {
  readonly dir: string
  readonly now: () => Date
  readonly id: () => string
}): EmailTransport {
  return {
    async send(message) {
      await mkdir(input.dir, { recursive: true })
      const stamp = input.now().toISOString().replaceAll(':', '-')
      await writeFile(
        join(input.dir, `${stamp}-${input.id()}.json`),
        `${JSON.stringify(message, null, 2)}\n`,
        { flag: 'wx' },
      )
    },
  }
}

// Production until #9: nothing is sent, one line says so (no address), and the job completes.
export function disabledTransport(log: Pick<Logger, 'info'>): EmailTransport {
  return {
    async send() {
      log.info(
        { event: 'email_transport_disabled' },
        'email transport disabled',
      )
    },
  }
}

// A relative OUTBOX_DIR is read from the repo root, so web, worker and the e2e agree on it.
export function resolveOutboxDir(dir: string, from = process.cwd()): string {
  if (isAbsolute(dir)) return dir
  for (let at = resolve(from); ; at = dirname(at)) {
    if (existsSync(join(at, 'pnpm-workspace.yaml'))) return join(at, dir)
    if (dirname(at) === at) return resolve(from, dir)
  }
}
