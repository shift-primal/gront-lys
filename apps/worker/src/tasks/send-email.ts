import { sendEmailPayloadSchema } from '@gront-lys/db'
import type { Task } from 'graphile-worker'
import { renderEmail } from '../email/render.ts'
import type { EmailTransport } from '../email/transport.ts'

// `send_email` (spec 0006, AC-15). A malformed payload or a failed send throws, and Graphile
// tries again, 3 attempts in all (`app_queue_send_email` sets the cap).
export function sendEmailTask(transport: EmailTransport): Task {
  return async (payload) => {
    const parsed = sendEmailPayloadSchema.safeParse(payload)
    if (!parsed.success) throw new Error('send_email: payload is not valid')
    await transport.send(renderEmail(parsed.data))
  }
}
