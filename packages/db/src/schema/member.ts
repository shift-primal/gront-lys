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

// The platform may only hold a faglig leder invite, in an open school with no active leader
// and a recorded data processing agreement (spec 0008, AC-7). `using` leaves out
// invited_by_member_id, so it can withdraw or relink an invite a leader made before leaving;
// `with check` makes every row it writes a platform invite (spec 0002, AC-20).
const platformMayTouch = sql`role = 'faglig_leder' and status in ('no_login', 'invited') and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member.school_id and s.status = 'closed') and exists (select 1 from school s where s.id = member.school_id and s.dpa_signed_on is not null)`
const platformMayWrite = sql`${platformMayTouch} and invited_by_member_id is null`

// One row per person per school, owned by the school. Never hard deleted.
export const member = schoolTable(
  'member',
  {
    userId: uuid('user_id'),
    givenName: text('given_name'),
    familyName: text('family_name'),
    role: text('role', { enum: memberRoles }).notNull(),
    status: text('status', { enum: memberStatuses }).notNull(),
    invitedByMemberId: uuid('invited_by_member_id'),
    // When the person left; starts the retention clock for their names (retainedUntil).
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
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
      foreignKey({
        name: 'member_invited_by_fk',
        columns: [t.schoolId, t.invitedByMemberId],
        foreignColumns: [t.schoolId, t.id],
      }).onDelete('restrict'),
      uniqueIndex('member_one_per_account')
        .on(t.schoolId, t.userId)
        .where(sql`user_id is not null`),
      // trafikkopplæringsforskriften § 5-3 (1): one faglig leder per school, and at most one
      // successor waiting.
      uniqueIndex('member_one_faglig_leder')
        .on(t.schoolId)
        .where(sql`role = 'faglig_leder' and status = 'active'`),
      uniqueIndex('member_one_faglig_leder_invite')
        .on(t.schoolId)
        .where(sql`role = 'faglig_leder' and status = 'invited'`),
      index('member_user_id_idx').on(t.userId),
      check('member_role_valid', oneOf('role', memberRoles)),
      check('member_status_valid', oneOf('status', memberStatuses)),
      // A leaver who never signed in is deactivated without a login, not no_login.
      check(
        'member_login_matches_status',
        sql`(status in ('invited', 'active') and user_id is not null) or (status = 'no_login' and user_id is null) or (status = 'deactivated' and (anonymised_at is null or user_id is null))`,
      ),
      check(
        'member_deactivated_at_matches_status',
        sql`(status = 'deactivated') = (deactivated_at is not null)`,
      ),
      check(
        'member_named_unless_anonymised',
        sql`(anonymised_at is null and given_name is not null and family_name is not null) or (anonymised_at is not null and given_name is null and family_name is null)`,
      ),
      check(
        'member_anonymised_is_deactivated',
        sql`anonymised_at is null or status = 'deactivated'`,
      ),
      pgPolicy('member_platform_select', {
        for: 'select',
        to: platformRole,
        using: sql`true`,
      }),
      pgPolicy('member_platform_insert', {
        for: 'insert',
        to: platformRole,
        withCheck: platformMayWrite,
      }),
      pgPolicy('member_platform_update', {
        for: 'update',
        to: platformRole,
        using: platformMayTouch,
        withCheck: platformMayWrite,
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
