import { sendEmailPayloadSchema } from '@gront-lys/db'
import type { Task } from 'graphile-worker'
import { renderEmail } from '../email/render.ts'
import type { EmailTransport } from '../email/transport.ts'

// `send_email` (spec 0006, AC-15). A malformed payload or a failed send throws, and Graphile
// tries again, 3 attempts in all (`app_queue_send_email` sets the cap). A link that does not
// point at the app's own origin is refused, so a job queued by anyone else can never send
// phishing mail from the app's domain.
export function sendEmailTask(transport: EmailTransport, appUrl: string): Task {
  const origin = new URL(appUrl).origin
  return async (payload) => {
    const parsed = sendEmailPayloadSchema.safeParse(payload)
    if (!parsed.success) throw new Error('send_email: payload is not valid')
    if (new URL(parsed.data.link).origin !== origin) {
      throw new Error('send_email: link is not on the app origin')
    }
    await transport.send(renderEmail(parsed.data))
  }
}
