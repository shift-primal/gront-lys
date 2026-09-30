import { deputyAreas } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// Who holds each deputy area (MC, AM146, Traktor), with history: an ended assignment stays as
// a row, and a new holder is a new row (spec 0004). #17 builds the dialog that writes it.
export const deputyAreaAssignment = schoolTable(
  'deputy_area_assignment',
  {
    area: text('area', { enum: deputyAreas }).notNull(),
    memberId: uuid('member_id').notNull(),
    assignedOn: date('assigned_on', { mode: 'string' }).notNull(),
    endedOn: date('ended_on', { mode: 'string' }),
  },
  {
    extras: (t) => [
      foreignKey({
        name: 'deputy_area_member_fk',
        columns: [t.schoolId, t.memberId],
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
