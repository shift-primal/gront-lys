import { auditEventKinds, printedAuditKinds } from '@gront-lys/core/audit'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  pgPolicy,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { caseFile } from './case.ts'
import { changeNotice } from './change-notice.ts'
import { member } from './member.ts'
import { annualPlan } from './plan.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// The reads nothing else records, for the school log (spec 0016, AC-5, AC-6, AC-13): who opened
// the school, the log or another member's teacher card, once per session; and every tilsyn
// printout (spec 0036, AC-15), with the plan or case it printed. Ids, a kind, a session id, a
// notes flag and a time only. The `audit_event_append_only` trigger refuses UPDATE and DELETE on
// every role; only the owner deletes, with `app.purge` on (the closed school purge) or `retention`
// on a read older than one year or a printout older than five (`prune_audit_log`, migrations 0040
// and 0043).
const quoted = (values: readonly string[]) =>
  values.map((v) => `'${v}'`).join(', ')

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
    subjectPlanId: uuid('subject_plan_id'),
    subjectCaseId: uuid('subject_case_id'),
    // The sent letter a reprint printed (spec 0038, AC-20); null for the pending letter.
    subjectChangeNoticeId: uuid('subject_change_notice_id'),
    // Whether a case printout included the internal notes, set for every `case_printed`; whether a
    // plan printout included the executions (issue 236), set for `plan_printed` since migration
    // 0046 (null on older rows, which all had them).
    withNotes: boolean('with_notes'),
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
      foreignKey({
        name: 'audit_event_plan_fk',
        columns: [t.schoolId, t.subjectPlanId],
        foreignColumns: [annualPlan.schoolId, annualPlan.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'audit_event_case_fk',
        columns: [t.schoolId, t.subjectCaseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'audit_event_change_notice_fk',
        columns: [t.schoolId, t.subjectChangeNoticeId],
        foreignColumns: [changeNotice.schoolId, changeNotice.id],
      }).onDelete('restrict'),
      // Once per session, kind and subject: an insert `on conflict do nothing` keeps it so even
      // when two tabs race, and needs no SELECT right. A printout is a row every time.
      uniqueIndex('audit_event_read_once')
        .on(
          t.schoolId,
          t.sessionId,
          t.kind,
          sql`coalesce(${t.subjectMemberId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        )
        .where(sql.raw(`kind not in (${quoted(printedAuditKinds)})`)),
      index('audit_event_school_idx').on(t.schoolId, t.createdAt),
      check('audit_event_kind_valid', oneOf('kind', auditEventKinds)),
      check(
        'audit_event_subject_by_kind',
        sql`(subject_member_id is not null) = (kind = 'teacher_card_viewed')
          and (subject_plan_id is not null) = (kind = 'plan_printed')
          and (subject_case_id is not null) = (kind = 'case_printed')
          and (kind <> 'case_printed' or with_notes is not null)
          and (with_notes is null or kind in ('case_printed', 'plan_printed'))
          and (subject_change_notice_id is null or kind = 'change_notice_printed')`,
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
