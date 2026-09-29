import { deputyAreas } from '@gront-lys/core/tenancy'
import { check, integer, pgTable, text } from 'drizzle-orm/pg-core'
import { oneOf } from './sql.ts'

// The classes of førerkortforskriften, seeded by migration. Read only for app and platform.
export const licenceClass = pgTable(
  'licence_class',
  {
    code: text('code').primaryKey(),
    label: text('label').notNull(),
    sortOrder: integer('sort_order')
      .notNull()
      .unique('licence_class_sort_order_unique'),
    deputyArea: text('deputy_area', { enum: deputyAreas }),
  },
  () => [
    check('licence_class_deputy_area_valid', oneOf('deputy_area', deputyAreas)),
  ],
)
