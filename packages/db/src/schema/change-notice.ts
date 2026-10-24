import {
  changeEntryKinds,
  changeEntryTopics,
  changeNoticeKinds,
} from '@gront-lys/core/notice'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

const leaderOfSchool = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`

// The change notice to Statens vegvesen (spec 0038): one row per starting point (`baseline`,
// once) and per letter marked sent, each holding the reportable state as it was then (`state`,
// core's `NoticeState`) and the lines the letter held (`lines`). The newest row is what the next
// letter compares with. Ids, codes, dates and the school's own values only, never a name. The
// `change_notice_append_only` trigger refuses UPDATE and DELETE on every role; only the owner
// deletes, with `app.purge` on (the closed school purge) or `retention` (`prune_audit_log`, which
// always keeps the newest row).
export const changeNotice = schoolTable(
  'change_notice',
  {
    kind: text('kind', { enum: changeNoticeKinds }).notNull(),
    actorMemberId: uuid('actor_member_id').notNull(),
    state: jsonb('state').notNull(),
    lines: jsonb('lines').notNull(),
  },
  {
    appPolicies: [
      pgPolicy('change_notice_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOfSchool,
      }),
      pgPolicy('change_notice_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leaderOfSchool,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'change_notice_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('change_notice_school_idx').on(t.schoolId, t.createdAt),
      // AC-2: one starting point per school.
      uniqueIndex('change_notice_one_baseline')
        .on(t.schoolId)
        .where(sql`kind = 'baseline'`),
      check('change_notice_kind_valid', oneOf('kind', changeNoticeKinds)),
    ],
  },
)

// What the leader added by hand (`manual`, AC-9) or said is not to be reported (`dismissal`,
// AC-8). Pending while `notice_id` is null, when the leader may delete it; marking a letter sent
// attaches it (an UPDATE of `notice_id` only, from null), and then it never changes again. The
// `change_notice_entry_guard` trigger holds that for every role.
export const changeNoticeEntry = schoolTable(
  'change_notice_entry',
  {
    kind: text('kind', { enum: changeEntryKinds }).notNull(),
    actorMemberId: uuid('actor_member_id').notNull(),
    noticeId: uuid('notice_id'),
    topic: text('topic', { enum: changeEntryTopics }),
    happenedOn: date('happened_on', { mode: 'string' }),
    lineKey: text('line_key'),
    // The dismissed line itself as `{ v: 1, line }` (core's `storedLine`), so the history can show it.
    line: jsonb('line'),
    // The manual entry's description, or the dismissal's reason.
    text: text('text').notNull(),
  },
  {
    appPolicies: [
      pgPolicy('change_notice_entry_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOfSchool,
      }),
      pgPolicy('change_notice_entry_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: sql`${leaderOfSchool} and notice_id is null`,
      }),
      pgPolicy('change_notice_entry_app_update', {
        for: 'update',
        to: appRole,
        using: sql`${leaderOfSchool} and notice_id is null`,
        withCheck: leaderOfSchool,
      }),
      pgPolicy('change_notice_entry_app_delete', {
        for: 'delete',
        to: appRole,
        using: sql`${leaderOfSchool} and notice_id is null`,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'change_notice_entry_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'change_notice_entry_notice_fk',
        columns: [t.schoolId, t.noticeId],
        foreignColumns: [changeNotice.schoolId, changeNotice.id],
      }).onDelete('restrict'),
      index('change_notice_entry_notice_idx').on(t.schoolId, t.noticeId),
      // One pending dismissal per line.
      uniqueIndex('change_notice_entry_pending_line')
        .on(t.schoolId, t.lineKey)
        .where(sql`notice_id is null and kind = 'dismissal'`),
      check('change_notice_entry_kind_valid', oneOf('kind', changeEntryKinds)),
      check(
        'change_notice_entry_topic_valid',
        sql`topic is null or ${oneOf('topic', changeEntryTopics)}`,
      ),
      check(
        'change_notice_entry_fields_by_kind',
        sql`(kind = 'manual') = (topic is not null and happened_on is not null)
          and (kind = 'dismissal') = (line_key is not null and line is not null)`,
      ),
      check(
        'change_notice_entry_line_key_length',
        sql`length(line_key) between 1 and 120`,
      ),
      check(
        'change_notice_entry_text_length',
        sql`length(text) between 1 and 500`,
      ),
    ],
  },
)
