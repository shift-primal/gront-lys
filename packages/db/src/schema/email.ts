import {
  deliveryFailReasons,
  deliveryStatuses,
  emailTemplates,
} from '@gront-lys/core/email'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account.ts'
import { appRole, platformRole } from './roles.ts'
import { school } from './school.ts'
import { oneOf } from './sql.ts'

// A new row may only be in its first state, whoever inserts it (AC-9).
const firstState = sql`status = 'queued' and sent_at is null and delivered_at is null and provider_message_id is null and bounce_hard is null and problem is null and fail_reason is null`

// One row per email (spec 0009), from queued to delivered, bounced, complained or failed. No
// address, no subject, no body: those live only in the job payload and at Mailjet (AC-8).
// The app role only inserts a first state row; the worker and the events route move it on the
// platform role, which also deletes rows after 90 days.
export const emailDelivery = pgTable(
  'email_delivery',
  {
    // Made by the caller at the edge, carried in the job and sent as Mailjet's `CustomID`.
    id: uuid('id').primaryKey(),
    template: text('template', { enum: emailTemplates }).notNull(),
    // Null for an account email (the reset).
    schoolId: uuid('school_id').references(() => school.id, {
      onDelete: 'cascade',
    }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
    status: text('status', { enum: deliveryStatuses })
      .notNull()
      .default('queued'),
    queuedAt: timestamp('queued_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Mailjet's `MessageID`, as text.
    providerMessageId: text('provider_message_id'),
    bounceHard: boolean('bounce_hard'),
    // `<error_related_to>:<error>` codes only, never diagnostic text.
    problem: text('problem'),
    failReason: text('fail_reason', { enum: deliveryFailReasons }),
  },
  (t) => [
    uniqueIndex('email_delivery_provider_message_id_unique').on(
      t.providerMessageId,
    ),
    index('email_delivery_queued_at_idx').on(t.queuedAt),
    index('email_delivery_user_id_idx').on(t.userId),
    index('email_delivery_school_id_idx').on(t.schoolId),
    check('email_delivery_template_valid', oneOf('template', emailTemplates)),
    check('email_delivery_status_valid', oneOf('status', deliveryStatuses)),
    check(
      'email_delivery_fail_reason_valid',
      sql`fail_reason is null or ${oneOf('fail_reason', deliveryFailReasons)}`,
    ),
    check(
      'email_delivery_failed_has_reason',
      sql`(status = 'failed') = (fail_reason is not null)`,
    ),
    check(
      'email_delivery_bounce_hard_on_bounce',
      sql`bounce_hard is null or status = 'bounced'`,
    ),
    check(
      'email_delivery_sent_at_after_queue',
      sql`status = 'queued' or sent_at is not null or status = 'failed'`,
    ),
    pgPolicy('email_delivery_app_insert', {
      for: 'insert',
      to: appRole,
      withCheck: firstState,
    }),
    // The people page reads its school's invite emails, for the active faglig leder only (spec
    // 0010, AC-6). Reset rows carry no school and stay hidden.
    pgPolicy('email_delivery_app_select', {
      for: 'select',
      to: appRole,
      using: sql`school_id = app_school_id() and app_actor_is_faglig_leder()`,
    }),
    pgPolicy('email_delivery_platform_insert', {
      for: 'insert',
      to: platformRole,
      withCheck: firstState,
    }),
    pgPolicy('email_delivery_platform_select', {
      for: 'select',
      to: platformRole,
      using: sql`true`,
    }),
    pgPolicy('email_delivery_platform_update', {
      for: 'update',
      to: platformRole,
      using: sql`true`,
      withCheck: sql`true`,
    }),
    pgPolicy('email_delivery_platform_delete', {
      for: 'delete',
      to: platformRole,
      using: sql`true`,
    }),
  ],
)
