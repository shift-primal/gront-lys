import { sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Queryable } from './client.ts'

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

// A `send_email` job that used up its attempts stays in Graphile Worker's table with the address
// and a live link in its payload. `auth_cleanup` deletes it once it is `keepDays` old (GDPR
// retention), on the worker's own connection, which owns those tables. Returns how many went.
export async function deleteFailedEmailJobs(
  pool: Queryable,
  input: { readonly now: Date; readonly keepDays: number },
): Promise<number> {
  const { rowCount } = await pool.query(
    `delete from graphile_worker._private_jobs j
       using graphile_worker._private_tasks t
       where t.id = j.task_id
         and t.identifier = 'send_email'
         and j.attempts >= j.max_attempts
         and j.locked_at is null
         and j.created_at < $1::timestamptz - make_interval(days => $2)`,
    [input.now, input.keepDays],
  )
  return rowCount ?? 0
}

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
