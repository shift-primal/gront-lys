import { platformEventKinds } from '@gront-lys/core/platform'
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { id } from './columns.ts'
import { appRole, platformRole } from './roles.ts'
import { oneOf } from './sql.ts'

// Every admin write, one row each, in the same transaction (spec 0008, AC-15). Ids and a kind
// only: no names, emails, old values or free text. No foreign keys, so the rows outlive the purge
// of a closed school and the deletion of an account. The `platform_event_append_only` trigger
// refuses UPDATE and DELETE on every role, the owner included, except an owner DELETE of a row
// older than five years with `app.purge` set to `retention` (`prune_audit_log`, spec 0016).
export const platformEvent = pgTable(
  'platform_event',
  {
    id: id(),
    actorUserId: uuid('actor_user_id').notNull(),
    kind: text('kind', { enum: platformEventKinds }).notNull(),
    schoolId: uuid('school_id'),
    memberId: uuid('member_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('platform_event_created_at_idx').on(t.createdAt),
    // The school log's newest first scan (spec 0016).
    index('platform_event_school_idx').on(t.schoolId, t.createdAt),
    check('platform_event_kind_valid', oneOf('kind', platformEventKinds)),
    pgPolicy('platform_event_platform_select', {
      for: 'select',
      to: platformRole,
      using: sql`true`,
    }),
    pgPolicy('platform_event_platform_insert', {
      for: 'insert',
      to: platformRole,
      withCheck: sql`true`,
    }),
    // The school log (spec 0016, AC-7): the open school's active faglig leder reads its rows,
    // through a column grant that never includes `actor_user_id`.
    pgPolicy('platform_event_app_leader_select', {
      for: 'select',
      to: appRole,
      using: sql`school_id = app_school_id() and app_actor_is_faglig_leder()`,
    }),
  ],
)
