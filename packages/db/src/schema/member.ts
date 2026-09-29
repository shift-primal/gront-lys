import { memberRoles, memberStatuses } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  pgView,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account.ts'
import { appRole, platformRole } from './roles.ts'
import { oneOf, schoolIsCurrent } from './sql.ts'
import { schoolTable } from './tenant.ts'

// One row per person per school, owned by the school. Never hard deleted.
export const member = schoolTable(
  'member',
  {
    userId: uuid('user_id'),
    givenName: text('given_name'),
    familyName: text('family_name'),
    role: text('role', { enum: memberRoles }).notNull(),
    status: text('status', { enum: memberStatuses }).notNull(),
    anonymisedAt: timestamp('anonymised_at', { withTimezone: true }),
  },
  {
    // The account read path applies only while no school is set, so inside school A
    // your own member rows in school B stay hidden.
    appPolicies: [
      pgPolicy('member_app_select', {
        for: 'select',
        to: appRole,
        using: sql`school_id = app_school_id() or (app_school_id() is null and user_id = app_user_id())`,
      }),
      pgPolicy('member_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: schoolIsCurrent,
      }),
      pgPolicy('member_app_update', {
        for: 'update',
        to: appRole,
        using: schoolIsCurrent,
        withCheck: schoolIsCurrent,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'member_user_fk',
        columns: [t.userId],
        foreignColumns: [user.id],
      }).onDelete('restrict'),
      uniqueIndex('member_one_per_account')
        .on(t.schoolId, t.userId)
        .where(sql`user_id is not null`),
      // trafikkopplæringsforskriften § 5-3: one faglig leder per school.
      uniqueIndex('member_one_faglig_leder')
        .on(t.schoolId)
        .where(sql`role = 'faglig_leder' and status in ('invited', 'active')`),
      index('member_user_id_idx').on(t.userId),
      check('member_role_valid', oneOf('role', memberRoles)),
      check('member_status_valid', oneOf('status', memberStatuses)),
      check(
        'member_login_matches_status',
        sql`(user_id is null) = (status = 'no_login' or anonymised_at is not null)`,
      ),
      check(
        'member_named_unless_anonymised',
        sql`(anonymised_at is null and given_name is not null and family_name is not null) or (anonymised_at is not null and given_name is null and family_name is null)`,
      ),
      check(
        'member_anonymised_is_deactivated',
        sql`anonymised_at is null or status = 'deactivated'`,
      ),
      pgPolicy('member_platform_all', {
        for: 'all',
        to: platformRole,
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  },
)

// The platform role reads members only through this view, which has no name columns.
export const platformMember = pgView('platform_member').as((qb) =>
  qb
    .select({
      id: member.id,
      schoolId: member.schoolId,
      userId: member.userId,
      role: member.role,
      status: member.status,
      anonymisedAt: member.anonymisedAt,
      createdAt: member.createdAt,
    })
    .from(member),
)
