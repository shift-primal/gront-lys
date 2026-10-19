import { memberEventKinds, memberRoles } from '@gront-lys/core/tenancy'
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

const roleCheck = (column: string) =>
  sql`${sql.raw(column)} is null or ${oneOf(column, memberRoles)}`

// Every change the faglig leder makes to a person, and the invitee's own accept, one row each in
// the same transaction (spec 0010, AC-15). Ids and roles only: no names, emails or free text. The
// `member_event_append_only` trigger refuses UPDATE and DELETE on every role; only the owner may
// delete, with `app.purge` on, when a closed school is purged, or `retention` on a row older than five
// years (spec 0016). The school log shows it.
export const memberEvent = schoolTable(
  'member_event',
  {
    // The leader, or the invitee for `invite_accepted`.
    actorMemberId: uuid('actor_member_id').notNull(),
    memberId: uuid('member_id').notNull(),
    kind: text('kind', { enum: memberEventKinds }).notNull(),
    fromRole: text('from_role', { enum: memberRoles }),
    toRole: text('to_role', { enum: memberRoles }),
  },
  {
    extras: (t) => [
      foreignKey({
        name: 'member_event_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'member_event_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('member_event_member_idx').on(t.schoolId, t.memberId, t.createdAt),
      // The school log's newest first scan (spec 0016).
      index('member_event_school_idx').on(t.schoolId, t.createdAt),
      check('member_event_kind_valid', oneOf('kind', memberEventKinds)),
      check('member_event_from_role_valid', roleCheck('from_role')),
      check('member_event_to_role_valid', roleCheck('to_role')),
      check(
        'member_event_roles_by_kind',
        sql`(from_role is not null) = (kind = 'role_changed') and (to_role is not null) = (kind in ('role_changed', 'member_invited'))`,
      ),
      // Only the active faglig leder reads the log.
      pgPolicy('member_event_app_leader_select', {
        as: 'restrictive',
        for: 'select',
        to: appRole,
        using: sql`app_actor_is_faglig_leder()`,
      }),
      // The leader records their changes; the invitee records only their own accept, and a
      // teacher only their own mobile change (spec 0013, AC-15).
      pgPolicy('member_event_app_leader_insert', {
        as: 'restrictive',
        for: 'insert',
        to: appRole,
        withCheck: sql`app_actor_is_faglig_leder() or (kind in ('invite_accepted', 'contact_changed') and actor_member_id = member_id and exists (select 1 from member m where m.school_id = member_event.school_id and m.id = member_event.member_id and m.user_id = app_user_id()))`,
      }),
    ],
  },
)
