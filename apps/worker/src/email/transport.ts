import { existsSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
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
export type SendResult = {
  readonly kind: 'sent'
  readonly providerMessageId?: string
}

// The port `send_email` writes through: the outbox in dev and test, then Mailjet. `disabled`
// (PR previews, and production until the product domain exists) has nothing to send with, so
// the task ends the row without rendering, and without making an invite token (AC-7, AC-13).
export type EmailTransport =
  | { readonly kind: 'disabled' }
  | {
      readonly kind: 'sending'
      readonly send: (message: EmailMessage) => Promise<SendResult>
    }

export const disabledTransport: EmailTransport = { kind: 'disabled' }

// A send that may pass on a later attempt (AC-5): no answer, a 429 or a 5xx. Graphile retries.
// Messages carry codes only, never an address: Graphile keeps the last error in its table.
export class RetryableSendError extends Error {
  override name = 'RetryableSendError'
  constructor(readonly code: string) {
    super(`email send failed, will retry: ${code}`)
  }
}

// The provider refused this message for good (AC-5): the row ends `provider_rejected`.
export class RejectedSendError extends Error {
  override name = 'RejectedSendError'
  constructor(readonly codes: readonly string[]) {
    super(`email refused by the provider: ${codes.join(',')}`)
  }
}

// Dev and test (AC-7): one `.json` file per email under OUTBOX_DIR, which the e2e reads, and a
// `.html` file with the same name stem beside it to open in a browser.
export function outboxTransport(input: {
  readonly dir: string
  readonly now: () => Date
  readonly id: () => string
}): EmailTransport {
  return {
    kind: 'sending',
    async send(message) {
      await mkdir(input.dir, { recursive: true })
      const stamp = input.now().toISOString().replaceAll(':', '-')
      const stem = join(input.dir, `${stamp}-${input.id()}`)
      await writeFile(`${stem}.html`, message.html, { flag: 'wx' })
      // Written under another name, then renamed: a reader polling for `.json` files never
      // sees one half written.
      await writeFile(
        `${stem}.json.part`,
        `${JSON.stringify(message, null, 2)}\n`,
        { flag: 'wx' },
      )
      await rename(`${stem}.json.part`, `${stem}.json`)
      return { kind: 'sent' }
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
