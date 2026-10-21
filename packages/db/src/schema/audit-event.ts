import { auditEventKinds } from '@gront-lys/core/audit'
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// The reads nothing else records, for the school log (spec 0016, AC-5, AC-6, AC-13): who opened
// the school, the log or another member's teacher card, once per session. Ids, a kind, a session
// id and a time only. The `audit_event_append_only` trigger refuses UPDATE and DELETE on every
// role; only the owner deletes, with `app.purge` on (the closed school purge) or `retention` on a
// row older than one year (`prune_audit_log`, migration 0040).
export const auditEvent = schoolTable(
  'audit_event',
  {
    // The moment of the insert, as on `case_event`.
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    actorMemberId: uuid('actor_member_id').notNull(),
    kind: text('kind', { enum: auditEventKinds }).notNull(),
    subjectMemberId: uuid('subject_member_id'),
    // The Better Auth session. No foreign key: sessions are deleted long before the row.
    sessionId: uuid('session_id').notNull(),
  },
  {
    extras: (t) => [
      foreignKey({
        name: 'audit_event_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'audit_event_subject_fk',
        columns: [t.schoolId, t.subjectMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      // Once per session, kind and subject: an insert `on conflict do nothing` keeps it so even
      // when two tabs race, and needs no SELECT right.
      uniqueIndex('audit_event_read_once').on(
        t.schoolId,
        t.sessionId,
        t.kind,
        sql`coalesce(${t.subjectMemberId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      ),
      index('audit_event_school_idx').on(t.schoolId, t.createdAt),
      check('audit_event_kind_valid', oneOf('kind', auditEventKinds)),
      check(
        'audit_event_subject_by_kind',
        sql`(subject_member_id is not null) = (kind = 'teacher_card_viewed')`,
      ),
      // Only the active faglig leder reads the log (AC-7).
      pgPolicy('audit_event_app_leader_select', {
        as: 'restrictive',
        for: 'select',
        to: appRole,
        using: sql`app_actor_is_faglig_leder()`,
      }),
      // A member records only their own reads.
      pgPolicy('audit_event_app_own_insert', {
        as: 'restrictive',
        for: 'insert',
        to: appRole,
        withCheck: sql`exists (select 1 from member m where m.school_id = audit_event.school_id and m.id = audit_event.actor_member_id and m.user_id = app_user_id())`,
      }),
    ],
  },
)
