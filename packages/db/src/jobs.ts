import { sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from './client.ts'

// The `send_email` job (spec 0006, AC-7, AC-15). The payload holds only the address, the
// template and the link: no name, no school, nothing else personal. Graphile Worker's logger
// never prints it.
export const emailTemplates = ['password_reset'] as const

export const sendEmailPayloadSchema = z.object({
  to: z.email(),
  template: z.enum(emailTemplates),
  link: z.url({ protocol: /^https?$/ }),
})

export type SendEmailPayload = z.infer<typeof sendEmailPayloadSchema>

// Through `app_queue_send_email` (migration 0015): the app role may queue this one job and
// nothing else, with at most 3 attempts.
export async function queueSendEmail(
  db: Db,
  payload: SendEmailPayload,
): Promise<void> {
  const checked = sendEmailPayloadSchema.parse(payload)
  await db.execute(
    sql`select app_queue_send_email(${JSON.stringify(checked)}::json)`,
  )
}
