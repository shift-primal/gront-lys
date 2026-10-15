import { sql } from 'drizzle-orm'
import {
  boolean,
  foreignKey,
  pgTable,
  pgView,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { id } from './columns.ts'
import { school } from './school.ts'

// Better Auth's core user shape (#7 points Better Auth at this table). Login data only:
// personal facts live per school on `member`.
export const user = pgTable(
  'user',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    lastSchoolId: uuid('last_school_id'),
    // Better Auth's two factor flag: on once the first code passed (spec 0014, AC-1).
    twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('user_email_lower_unique').on(sql`lower(${t.email})`),
    foreignKey({
      name: 'user_last_school_fk',
      columns: [t.lastSchoolId],
      foreignColumns: [school.id],
    }).onDelete('restrict'),
  ],
)

// The platform role reads accounts only through this view: emails, never names or images.
export const platformUser = pgView('platform_user').as((qb) =>
  qb
    .select({
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    })
    .from(user),
)

export const systemAdmin = pgTable(
  'system_admin',
  {
    userId: uuid('user_id').primaryKey(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'system_admin_user_fk',
      columns: [t.userId],
      foreignColumns: [user.id],
    }).onDelete('restrict'),
  ],
)
