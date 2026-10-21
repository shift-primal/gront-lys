import { authorisationShown } from '@gront-lys/core/people'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  pgPolicy,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { licenceClass } from './reference.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// Class authorisations (spec 0015, AC-15): only the school's active faglig leder writes them, and
// the leader and the person themself read them. No grants to the platform role. The append only
// trigger, the office check and the grants are SQL in the migration.
const leader = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`

// One row per teacher and licence class, current while `ended_on` is null. The state (waiting,
// valid, expiring, expired, ended) is worked out in core from this row and its checks, never
// stored. A waiting row with no check may be deleted (typed by mistake); a checked one never is.
export const classAuthorisation = schoolTable(
  'class_authorisation',
  {
    memberId: uuid('member_id').notNull(),
    classCode: text('class_code').notNull(),
    // "Not before the created day" (AC-5) is checked in core, since that day is Europe/Oslo's.
    endedOn: date('ended_on', { mode: 'string' }),
    // Spec 0023, AC-19: the day the class's special education was completed, if from 2025.
    specialEducationOn: date('special_education_on', { mode: 'string' }),
  },
  {
    appPolicies: [
      pgPolicy('class_authorisation_app_select', {
        for: 'select',
        to: appRole,
        using: sql`school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = class_authorisation.school_id and m.id = class_authorisation.member_id and m.user_id = app_user_id()))`,
      }),
      pgPolicy('class_authorisation_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leader,
      }),
      pgPolicy('class_authorisation_app_update', {
        for: 'update',
        to: appRole,
        using: leader,
        withCheck: leader,
      }),
      pgPolicy('class_authorisation_app_delete', {
        for: 'delete',
        to: appRole,
        using: leader,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'class_authorisation_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'class_authorisation_class_fk',
        columns: [t.classCode],
        foreignColumns: [licenceClass.code],
      }).onDelete('restrict'),
      uniqueIndex('class_authorisation_one_current')
        .on(t.schoolId, t.memberId, t.classCode)
        .where(sql`ended_on is null`),
      index('class_authorisation_member_idx').on(t.schoolId, t.memberId),
      index('class_authorisation_current_class_idx')
        .on(t.schoolId, t.classCode)
        .where(sql`ended_on is null`),
      // An automatic only B is covered by the B approval (AC-3).
      check('class_authorisation_not_b78', sql`class_code <> 'B78'`),
      check(
        'class_authorisation_special_education_range',
        sql`special_education_on between '1950-01-01' and '2100-12-31'`,
      ),
    ],
  },
)

// Every confirmation of an authorisation, never changed or deleted by the app (AC-7): the
// `class_authorisation_check_append_only` trigger refuses UPDATE and DELETE on every role unless
// `app.purge` is on. The latest check (by `confirmed_at`, then `id`) decides the state.
export const classAuthorisationCheck = schoolTable(
  'class_authorisation_check',
  {
    authorisationId: uuid('authorisation_id').notNull(),
    shown: text('shown', { enum: authorisationShown }).notNull(),
    shownNote: text('shown_note'),
    checkedOn: date('checked_on', { mode: 'string' }).notNull(),
    validUntil: date('valid_until', { mode: 'string' }).notNull(),
    confirmedByMemberId: uuid('confirmed_by_member_id').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull(),
  },
  {
    appPolicies: [
      pgPolicy('class_authorisation_check_app_select', {
        for: 'select',
        to: appRole,
        using: sql`school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from class_authorisation a join member m on m.school_id = a.school_id and m.id = a.member_id where a.school_id = class_authorisation_check.school_id and a.id = class_authorisation_check.authorisation_id and m.user_id = app_user_id()))`,
      }),
      pgPolicy('class_authorisation_check_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leader,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'class_authorisation_check_authorisation_fk',
        columns: [t.schoolId, t.authorisationId],
        foreignColumns: [classAuthorisation.schoolId, classAuthorisation.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'class_authorisation_check_confirmed_by_fk',
        columns: [t.schoolId, t.confirmedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('class_authorisation_check_latest_idx').on(
        t.schoolId,
        t.authorisationId,
        t.confirmedAt.desc(),
        t.id.desc(),
      ),
      check(
        'class_authorisation_check_shown_valid',
        oneOf('shown', authorisationShown),
      ),
      check(
        'class_authorisation_check_shown_note_length',
        sql`length(shown_note) between 1 and 200`,
      ),
      // Core and Zod require a note for `other`; null stays allowed so anonymising can clear it.
      check(
        'class_authorisation_check_shown_note_other',
        sql`shown_note is null or shown = 'other'`,
      ),
      check(
        'class_authorisation_check_valid_until_after_checked',
        sql`valid_until >= checked_on`,
      ),
    ],
  },
)
