import { schoolLogKinds } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  text,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

const leaderOfSchool = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`

// The changes Statens vegvesen must hear about at once (spec 0011, AC-8), and the change
// notice's own steps (spec 0038, AC-16): who, what kind and when, never an old or new value. #38 reads it for the change notice. The
// `school_event_append_only` trigger refuses UPDATE and DELETE on every role; only the owner may
// delete, with `app.purge` on, when a closed school is purged.
export const schoolEvent = schoolTable(
  'school_event',
  {
    actorMemberId: uuid('actor_member_id').notNull(),
    kind: text('kind', { enum: schoolLogKinds }).notNull(),
  },
  {
    appPolicies: [
      pgPolicy('school_event_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOfSchool,
      }),
      pgPolicy('school_event_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leaderOfSchool,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'school_event_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('school_event_school_idx').on(t.schoolId, t.createdAt),
      check('school_event_kind_valid', oneOf('kind', schoolLogKinds)),
    ],
  },
)
