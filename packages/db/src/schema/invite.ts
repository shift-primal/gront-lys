import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  pgPolicy,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { platformRole } from './roles.ts'
import { schoolTable } from './tenant.ts'

// The platform writes a link only for a faglig leder invite, in an open school with no active
// leader: the reach of spec 0002 AC-20 (spec 0008).
const platformMayWrite = sql`exists (select 1 from member m where m.school_id = member_invite.school_id and m.id = member_invite.member_id and m.role = 'faglig_leder' and m.status in ('invited', 'no_login')) and not school_has_active_faglig_leder(school_id) and not exists (select 1 from school s where s.id = member_invite.school_id and s.status = 'closed')`

// One live invite link per member (spec 0008). Only the SHA-256 of the token is stored. Withdraw
// nulls the hash and expiry and keeps the row, so a re invite of the same email finds its old
// member row; accept deletes the row.
export const memberInvite = schoolTable(
  'member_invite',
  {
    memberId: uuid('member_id').notNull(),
    // Lower cased: the address this link was made for.
    email: text('email').notNull(),
    tokenHash: text('token_hash'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    // No foreign key: ids only, so deleting an account (#44) is never blocked.
    createdByUserId: uuid('created_by_user_id').notNull(),
    // The `email_delivery` allowed to replace the live token (spec 0009); null when the link was
    // copied by hand, or after a withdraw. No foreign key: accept deletes this row, and delivery
    // rows go after 90 days, so neither side may block the other.
    deliveryId: uuid('delivery_id'),
  },
  {
    extras: (t) => [
      foreignKey({
        name: 'member_invite_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('member_invite_one_per_member').on(t.memberId),
      uniqueIndex('member_invite_token_hash_unique')
        .on(t.tokenHash)
        .where(sql`token_hash is not null`),
      uniqueIndex('member_invite_delivery_id_unique')
        .on(t.deliveryId)
        .where(sql`delivery_id is not null`),
      check(
        'member_invite_live',
        sql`(token_hash is null) = (expires_at is null)`,
      ),
      check('member_invite_email_lower', sql`email = lower(email)`),
      check(
        'member_invite_token_hash_format',
        sql`token_hash ~ '^[0-9a-f]{64}$'`,
      ),
      pgPolicy('member_invite_platform_select', {
        for: 'select',
        to: platformRole,
        using: sql`true`,
      }),
      pgPolicy('member_invite_platform_insert', {
        for: 'insert',
        to: platformRole,
        withCheck: platformMayWrite,
      }),
      pgPolicy('member_invite_platform_update', {
        for: 'update',
        to: platformRole,
        using: platformMayWrite,
        withCheck: platformMayWrite,
      }),
    ],
  },
)
