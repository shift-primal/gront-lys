import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  pgPolicy,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { licenceClass } from './reference.ts'
import { appRole } from './roles.ts'
import { schoolIsCurrent } from './sql.ts'
import { schoolTable } from './tenant.ts'

const leaderOfSchool = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`

// The classes a school offers, one row per period (spec 0011, designed in spec 0002). A class
// offered again is a new row. Every member reads; only the active faglig leder writes (AC-15).
// A removed row never changes again: the restrictive UPDATE policy and the column grants.
export const classOffered = schoolTable(
  'class_offered',
  {
    classCode: text('class_code').notNull(),
    offeredFrom: date('offered_from').notNull(),
    // The day the leader saw the class on the approved offer in TEA.
    teaConfirmedOn: date('tea_confirmed_on'),
    removedOn: date('removed_on'),
    removalReason: text('removal_reason'),
  },
  {
    appPolicies: [
      pgPolicy('class_offered_app_select', {
        for: 'select',
        to: appRole,
        using: schoolIsCurrent,
      }),
      pgPolicy('class_offered_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leaderOfSchool,
      }),
      pgPolicy('class_offered_app_update', {
        for: 'update',
        to: appRole,
        using: leaderOfSchool,
        withCheck: leaderOfSchool,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'class_offered_class_fk',
        columns: [t.classCode],
        foreignColumns: [licenceClass.code],
      }),
      uniqueIndex('class_offered_current_unique')
        .on(t.schoolId, t.classCode)
        .where(sql`removed_on is null`),
      index('class_offered_period_idx').on(
        t.schoolId,
        t.classCode,
        t.offeredFrom,
      ),
      check(
        'class_offered_removal_matches',
        sql`(removed_on is null) = (removal_reason is null)`,
      ),
      check(
        'class_offered_removal_reason_length',
        sql`length(removal_reason) between 1 and 500`,
      ),
      check(
        'class_offered_removed_after_start',
        sql`removed_on is null or removed_on >= offered_from`,
      ),
      // Restrictive, and WITH CHECK true: the new row of a removal has `removed_on` set.
      pgPolicy('class_offered_app_current_update', {
        as: 'restrictive',
        for: 'update',
        to: appRole,
        using: sql`removed_on is null`,
        withCheck: sql`true`,
      }),
    ],
  },
)
