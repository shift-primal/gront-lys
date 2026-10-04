import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const outbox = join(import.meta.dirname, '..', '..', '..', '..', '.outbox')

export type OutboxEmail = {
  readonly deliveryId: string
  readonly template: string
  readonly to: string
  readonly subject: string
  readonly text: string
  readonly html: string
}

// The newest email to `to` that the worker wrote to the outbox (spec 0006, AC-15; spec 0009,
// AC-7). Each email is a `.json` file with a `.html` file of the same stem beside it.
export async function emailTo(to: string): Promise<OutboxEmail | undefined> {
  const files = await readdir(outbox).catch(() => [] as string[])
  const mails = files.filter((file) => file.endsWith('.json'))
  for (const file of mails.sort().reverse()) {
    const mail = JSON.parse(await readFile(join(outbox, file), 'utf8'))
    if (mail.to === to) return mail
  }
  return undefined
}
