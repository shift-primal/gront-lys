import {
  competenceKinds,
  continuingEducationParts,
  employmentStatuses,
} from '@gront-lys/core/people'
import { sql } from 'drizzle-orm'
import {
  boolean,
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

// The teacher card (spec 0013): the leader reads and writes every card, the card's own person
// reads it, and writes only their own mobile while the leader allows it (AC-15). The self rule is
// inline, as the `member_invite` policies do. No grants to the platform role. The guard and
// office triggers are SQL in the migration.
const leader = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`
const leaderOrSelf = (table: string) =>
  sql.raw(
    `school_id = app_school_id() and (app_actor_is_faglig_leder() or exists (select 1 from member m where m.school_id = ${table}.school_id and m.id = ${table}.member_id and m.user_id = app_user_id()))`,
  )

const leaderWrites = (table: string) => [
  pgPolicy(`${table}_app_select`, {
    for: 'select',
    to: appRole,
    using: leaderOrSelf(table),
  }),
  pgPolicy(`${table}_app_insert`, {
    for: 'insert',
    to: appRole,
    withCheck: leader,
  }),
  pgPolicy(`${table}_app_delete`, {
    for: 'delete',
    to: appRole,
    using: leader,
  }),
]

const memberFk = (table: string) => `${table}_member_fk` as const

// One row per teacher, created on the first save of "Kontakt", "Ansettelse" or "Undervisning".
// No row reads as active with nothing filled in.
export const teacherProfile = schoolTable(
  'teacher_profile',
  {
    memberId: uuid('member_id').notNull(),
    mobile: text('mobile'),
    employmentStatus: text('employment_status', { enum: employmentStatuses })
      .notNull()
      .default('active'),
    employedFrom: date('employed_from'),
    employedTo: date('employed_to'),
    teacherCanEditContact: boolean('teacher_can_edit_contact')
      .notNull()
      .default(false),
    teachesTgk: boolean('teaches_tgk').notNull().default(false),
    teachesTim: boolean('teaches_tim').notNull().default(false),
    teachesFirstAid: boolean('teaches_first_aid').notNull().default(false),
  },
  {
    appPolicies: [
      ...leaderWrites('teacher_profile'),
      // The guard trigger narrows a self update to the mobile, while the switch is on.
      pgPolicy('teacher_profile_app_update', {
        for: 'update',
        to: appRole,
        using: leaderOrSelf('teacher_profile'),
        withCheck: leaderOrSelf('teacher_profile'),
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: memberFk('teacher_profile'),
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('teacher_profile_school_id_member_id_unique').on(
        t.schoolId,
        t.memberId,
      ),
      check('teacher_profile_mobile_format', sql`mobile ~ '^\\+?[0-9]{8,15}$'`),
      check(
        'teacher_profile_employment_status_valid',
        oneOf('employment_status', employmentStatuses),
      ),
      check(
        'teacher_profile_employed_to_after_from',
        sql`employed_to is null or employed_from is null or employed_to >= employed_from`,
      ),
      check(
        'teacher_profile_left_has_end',
        sql`employment_status <> 'left' or employed_to is not null`,
      ),
    ],
  },
)

// The day the health certificate was delivered to Statens vegvesen (spec 0023, AC-3), apart so
// the policies hide it whole: only the leader and the person read it, only the leader writes it,
// and leaving deletes it (spec 0013, AC-7, AC-9).
export const teacherHealth = schoolTable(
  'teacher_health',
  {
    memberId: uuid('member_id').notNull(),
    deliveredOn: date('delivered_on').notNull(),
  },
  {
    appPolicies: [
      ...leaderWrites('teacher_health'),
      pgPolicy('teacher_health_app_update', {
        for: 'update',
        to: appRole,
        using: leader,
        withCheck: leader,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: memberFk('teacher_health'),
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('teacher_health_school_id_member_id_unique').on(
        t.schoolId,
        t.memberId,
      ),
    ],
  },
)

// A teacher's courses and approvals (AC-11). The leader deletes a row typed by mistake.
export const teacherCompetence = schoolTable(
  'teacher_competence',
  {
    memberId: uuid('member_id').notNull(),
    kind: text('kind', { enum: competenceKinds }).notNull(),
    description: text('description'),
    issuer: text('issuer'),
    validFrom: date('valid_from').notNull(),
    validTo: date('valid_to'),
    note: text('note'),
  },
  {
    appPolicies: [
      ...leaderWrites('teacher_competence'),
      pgPolicy('teacher_competence_app_update', {
        for: 'update',
        to: appRole,
        using: leader,
        withCheck: leader,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: memberFk('teacher_competence'),
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('teacher_competence_member_idx').on(t.schoolId, t.memberId),
      check('teacher_competence_kind_valid', oneOf('kind', competenceKinds)),
      check(
        'teacher_competence_description_length',
        sql`length(description) between 1 and 200`,
      ),
      check(
        'teacher_competence_issuer_length',
        sql`length(issuer) between 1 and 120`,
      ),
      check(
        'teacher_competence_note_length',
        sql`length(note) between 1 and 500`,
      ),
      check(
        'teacher_competence_valid_to_after_from',
        sql`valid_to is null or valid_to >= valid_from`,
      ),
    ],
  },
)

// The end of the person's approval period as SVV set it (spec 0023, AC-1); the start, the health
// window and the etterutdanning warning are worked out from it in core. One row per person.
export const teacherApprovalPeriod = schoolTable(
  'teacher_approval_period',
  {
    memberId: uuid('member_id').notNull(),
    periodEndsOn: date('period_ends_on').notNull(),
  },
  {
    appPolicies: [
      ...leaderWrites('teacher_approval_period'),
      pgPolicy('teacher_approval_period_app_update', {
        for: 'update',
        to: appRole,
        using: leader,
        withCheck: leader,
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: memberFk('teacher_approval_period'),
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('teacher_approval_period_school_id_member_id_unique').on(
        t.schoolId,
        t.memberId,
      ),
      check(
        'teacher_approval_period_ends_on_range',
        sql`period_ends_on between '1950-01-01' and '2100-12-31'`,
      ),
    ],
  },
)

// One completed etterutdanning part (spec 0023, AC-5): only inserted and deleted, never updated.
export const teacherContinuingEducation = schoolTable(
  'teacher_continuing_education',
  {
    memberId: uuid('member_id').notNull(),
    part: text('part', { enum: continuingEducationParts }).notNull(),
    completedOn: date('completed_on').notNull(),
  },
  {
    appPolicies: leaderWrites('teacher_continuing_education'),
    extras: (t) => [
      foreignKey({
        name: memberFk('teacher_continuing_education'),
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      uniqueIndex('teacher_continuing_education_part_day_unique').on(
        t.schoolId,
        t.memberId,
        t.part,
        t.completedOn,
      ),
      index('teacher_continuing_education_member_idx').on(
        t.schoolId,
        t.memberId,
      ),
      check(
        'teacher_continuing_education_part_valid',
        oneOf('part', continuingEducationParts),
      ),
    ],
  },
)
