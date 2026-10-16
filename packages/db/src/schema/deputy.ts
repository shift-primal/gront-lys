import { deputyAreas } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  pgPolicy,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// Who holds each deputy area (MC, AM146, Traktor), with history: an ended assignment stays as
// a row, and a new holder is a new row (spec 0004). Every member of the school reads it (case
// visibility needs it); only the school's active faglig leder writes it (spec 0015, AC-15), and
// each new row names the leader who confirmed the three years of practice.
export const deputyAreaAssignment = schoolTable(
  'deputy_area_assignment',
  {
    area: text('area', { enum: deputyAreas }).notNull(),
    memberId: uuid('member_id').notNull(),
    assignedOn: date('assigned_on', { mode: 'string' }).notNull(),
    endedOn: date('ended_on', { mode: 'string' }),
    // Null only on rows made before spec 0015.
    practiceConfirmedByMemberId: uuid('practice_confirmed_by_member_id'),
  },
  {
    appPolicies: [
      pgPolicy('deputy_area_assignment_app_select', {
        for: 'select',
        to: appRole,
        using: sql`school_id = app_school_id()`,
      }),
      pgPolicy('deputy_area_assignment_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: sql`school_id = app_school_id() and app_actor_is_faglig_leder() and practice_confirmed_by_member_id is not null`,
      }),
      pgPolicy('deputy_area_assignment_app_update', {
        for: 'update',
        to: appRole,
        using: sql`school_id = app_school_id() and app_actor_is_faglig_leder()`,
        withCheck: sql`school_id = app_school_id() and app_actor_is_faglig_leder()`,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'deputy_area_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'deputy_area_practice_confirmed_by_fk',
        columns: [t.schoolId, t.practiceConfirmedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('deputy_area_one_current')
        .on(t.schoolId, t.area)
        .where(sql`ended_on is null`),
      index('deputy_area_current_member_idx')
        .on(t.schoolId, t.memberId)
        .where(sql`ended_on is null`),
      check('deputy_area_area_valid', oneOf('area', deputyAreas)),
      check(
        'deputy_area_dates',
        sql`ended_on is null or ended_on >= assigned_on`,
      ),
    ],
  },
)
