import { parseReference } from '@gront-lys/core/cases'
import { schoolRoleSchema, slugSchema } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db, Queryable } from './client.ts'
import { emailDelivery } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The `send_email` job (spec 0009, AC-1, AC-3). The payload holds the delivery id, the address,
// the template and that template's own named fields: no free text, nothing from a case.
// Graphile Worker's logger never prints it.
const httpLink = z.url({ protocol: /^https?$/ })

// Strict, so a field a template does not name is refused, never carried along.
// The invite takes no link: the worker makes it right before sending (AC-13).
export const emailFieldSchemas = {
  password_reset: z.strictObject({ link: httpLink }),
  leader_invite: z.strictObject({
    schoolName: z.string().trim().min(1).max(120),
  }),
  // A school's own invite (spec 0010, AC-7): the school and the role, never a person's name.
  member_invite: z.strictObject({
    schoolName: z.string().trim().min(1).max(120),
    role: schoolRoleSchema,
  }),
  // The notice that two factor was turned off (spec 0014, AC-15): no fields, no names. Its
  // button leads to the sign in page, which the worker builds from the app's own URL.
  two_factor_reset: z.strictObject({}),
  // Changing the sign in email (spec 0014, AC-10): the link to /bekreft-epost, nothing else.
  // The approval names no new address.
  email_change_approve: z.strictObject({ link: httpLink }),
  email_change_confirm: z.strictObject({ link: httpLink }),
  // The code step locked (spec 0014, AC-3, AC-15): no fields. Its button leads to
  // /glemt-passord, which the worker builds from the app's own URL.
  code_step_locked: z.strictObject({}),
  // A new case for the faglig leder (spec 0037, AC-5): the kind, its reference and deadline, and
  // the school. Never the title, the text or anyone's name. The worker builds the case link from
  // the slug and the reference.
  new_case: z
    .strictObject({
      schoolName: z.string().trim().min(1).max(120),
      slug: slugSchema,
      caseType: z.enum(['deviation', 'tea_deviation']),
      reference: z.string().max(20),
      dueOn: z.iso.date().optional(),
    })
    .refine((f) => parseReference(f.reference)?.type === f.caseType, {
      path: ['reference'],
    }),
} as const

const payloadBase = { deliveryId: z.uuid(), to: z.email() }

export const sendEmailPayloadSchema = z.discriminatedUnion('template', [
  z.object({
    ...payloadBase,
    template: z.literal('password_reset'),
    fields: emailFieldSchemas.password_reset,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('leader_invite'),
    fields: emailFieldSchemas.leader_invite,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('member_invite'),
    fields: emailFieldSchemas.member_invite,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('two_factor_reset'),
    fields: emailFieldSchemas.two_factor_reset,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('email_change_approve'),
    fields: emailFieldSchemas.email_change_approve,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('email_change_confirm'),
    fields: emailFieldSchemas.email_change_confirm,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('code_step_locked'),
    fields: emailFieldSchemas.code_step_locked,
  }),
  z.object({
    ...payloadBase,
    template: z.literal('new_case'),
    fields: emailFieldSchemas.new_case,
  }),
])

export type SendEmailPayload = z.infer<typeof sendEmailPayloadSchema>

export type QueueEmailInput = SendEmailPayload & {
  // The account the email is for, and the school for a school email; none for the reset.
  readonly userId?: string
  readonly schoolId?: string
}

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

// Queues one email (AC-1): its `email_delivery` row and its `send_email` job commit together or
// not at all, on the caller's role (app or platform). On a transaction already open (the admin
// invite) this is a savepoint, so both follow the whole admin write. The row is inserted with no
// RETURNING (the app role cannot read it), and the job goes through `app_queue_send_email`
// (migration 0017), which the app role may call while it holds no rights on Graphile's tables.
// Throws on a payload that breaks the contract (a bug), a delivery id that exists, or a db error.
export async function queueEmail(
  db: Db | Tx,
  input: QueueEmailInput,
): Promise<void> {
  const payload = sendEmailPayloadSchema.parse(input)
  await db.transaction(async (tx) => {
    await tx.insert(emailDelivery).values({
      id: payload.deliveryId,
      template: payload.template,
      userId: input.userId ?? null,
      schoolId: input.schoolId ?? null,
    })
    await tx.execute(
      sql`select app_queue_send_email(${JSON.stringify(payload)}::json)`,
    )
  })
}
