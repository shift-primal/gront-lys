import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { Logger } from '@gront-lys/config/logger'
import type { EmailTemplate } from '@gront-lys/core/email'

export type EmailMessage = {
  readonly deliveryId: string
  readonly template: EmailTemplate
  readonly to: string
  readonly subject: string
  readonly text: string
  readonly html: string
}

// What a transport did with one message. `send_email` writes the row from it; a transport never
// touches the database (spec 0009).
export type SendResult =
  | { readonly kind: 'sent'; readonly providerMessageId?: string }
  | { readonly kind: 'disabled' }

// The port `send_email` writes through: outbox in dev and test, disabled in production until
// the product domain exists, then Mailjet.
export type EmailTransport = {
  readonly send: (message: EmailMessage) => Promise<SendResult>
}

// Dev and test (AC-7): one `.json` file per email under OUTBOX_DIR, which the e2e reads, and a
// `.html` file with the same name stem beside it to open in a browser.
export function outboxTransport(input: {
  readonly dir: string
  readonly now: () => Date
  readonly id: () => string
}): EmailTransport {
  return {
    async send(message) {
      await mkdir(input.dir, { recursive: true })
      const stamp = input.now().toISOString().replaceAll(':', '-')
      const stem = join(input.dir, `${stamp}-${input.id()}`)
      await writeFile(`${stem}.html`, message.html, { flag: 'wx' })
      await writeFile(`${stem}.json`, `${JSON.stringify(message, null, 2)}\n`, {
        flag: 'wx',
      })
      return { kind: 'sent' }
    },
  }
}

// PR previews, and production until the domain exists (AC-7): nothing is sent, one line says
// so with the delivery id only, and the task ends the row as `transport_disabled`.
export function disabledTransport(log: Pick<Logger, 'info'>): EmailTransport {
  return {
    async send(message) {
      log.info(
        { event: 'email_transport_disabled', deliveryId: message.deliveryId },
        'email transport disabled',
      )
      return { kind: 'disabled' }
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
