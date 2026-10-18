import {
  actorKinds,
  caseAudiences,
  caseEventKinds,
  caseLinkKinds,
  casePersonRoles,
  caseStages,
  caseTypeCategories,
  caseTypeKeys,
  caseTypeSteps,
  reasonKinds,
  redactableKinds,
  severities,
} from '@gront-lys/core/cases'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { member } from './member.ts'
import { licenceClass } from './reference.ts'
import { appRole } from './roles.ts'
import { nullOrTupleIn, oneOf, tupleIn } from './sql.ts'
import { schoolTable } from './tenant.ts'

// Spec 0004: a case row is visible only when app_case_visible says so (a SECURITY DEFINER
// function in migration 0013), and every child row only when its case is.
const caseIsVisible = sql`app_case_visible(id, owner_member_id, audience, class_code)`

const caseVisibilityPolicies = [
  pgPolicy('case_file_app_visible_select', {
    as: 'restrictive',
    for: 'select',
    to: appRole,
    using: caseIsVisible,
  }),
  pgPolicy('case_file_app_visible_update', {
    as: 'restrictive',
    for: 'update',
    to: appRole,
    using: caseIsVisible,
    withCheck: caseIsVisible,
  }),
]

// The subquery runs under case_file's own policies, so a child is exactly as visible as its
// case. No INSERT policy on case_person: a restricted case is invisible until its reporter
// row exists, and `can` approved the create.
function childVisibilityPolicies(
  table: string,
  commands: readonly ('select' | 'update' | 'delete' | 'insert')[],
) {
  const visible = sql.raw(
    `exists (select 1 from case_file c where c.school_id = ${table}.school_id and c.id = ${table}.case_id)`,
  )
  return commands.map((command) =>
    pgPolicy(`${table}_app_visible_${command}`, {
      as: 'restrictive',
      for: command,
      to: appRole,
      ...(command === 'insert'
        ? { withCheck: visible }
        : command === 'update'
          ? { using: visible, withCheck: visible }
          : { using: visible }),
    }),
  )
}

const jsonObject = (column: string) =>
  sql.raw(
    `jsonb_typeof(${column}) = 'object' and octet_length(${column}::text) <= 65536`,
  )

// One row per case of any type. Named case_file because `case` is reserved in SQL.
export const caseFile = schoolTable(
  'case_file',
  {
    type: text('type', { enum: caseTypeKeys }).notNull(),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    stage: text('stage', { enum: caseStages }).notNull(),
    step: text('step').notNull(),
    severity: text('severity', { enum: severities }),
    ownerMemberId: uuid('owner_member_id').notNull(),
    classCode: text('class_code'),
    dueOn: date('due_on', { mode: 'string' }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    audience: text('audience', { enum: caseAudiences }).notNull(),
    // One of the type's categories (spec 0018), or none. Rows from before it stay null.
    category: text('category'),
  },
  {
    extras: (t) => [
      ...caseVisibilityPolicies,
      unique('case_file_number_unique').on(t.schoolId, t.type, t.number),
      foreignKey({
        name: 'case_file_owner_fk',
        columns: [t.schoolId, t.ownerMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_file_class_fk',
        columns: [t.classCode],
        foreignColumns: [licenceClass.code],
      }).onDelete('restrict'),
      index('case_file_stage_due_idx').on(t.schoolId, t.stage, t.dueOn),
      // The meeting list (spec 0020, AC-14): one type by date, then number, as its keyset.
      index('case_file_type_due_idx').on(t.schoolId, t.type, t.dueOn, t.number),
      index('case_file_open_owner_idx')
        .on(t.schoolId, t.ownerMemberId)
        .where(sql`stage in ('new', 'in_progress')`),
      check('case_file_type_valid', oneOf('type', caseTypeKeys)),
      check('case_file_stage_valid', oneOf('stage', caseStages)),
      check('case_file_severity_valid', oneOf('severity', severities)),
      check('case_file_audience_valid', oneOf('audience', caseAudiences)),
      check(
        'case_file_type_step',
        tupleIn(['type', 'step', 'stage'], caseTypeSteps),
      ),
      check(
        'case_file_type_category',
        nullOrTupleIn('category', ['type', 'category'], caseTypeCategories),
      ),
      check(
        'case_file_title_length',
        sql`char_length(btrim(title)) between 1 and 200`,
      ),
      check(
        'case_file_closed_at_matches_stage',
        sql`(stage in ('closed', 'cancelled')) = (closed_at is not null)`,
      ),
    ],
  },
)

// Hands out case numbers per school and type. The row lock serialises creates of one type.
export const caseCounter = schoolTable(
  'case_counter',
  {
    type: text('type', { enum: caseTypeKeys }).notNull(),
    lastNumber: integer('last_number').notNull(),
  },
  {
    extras: (t) => [
      unique('case_counter_type_unique').on(t.schoolId, t.type),
      check('case_counter_type_valid', oneOf('type', caseTypeKeys)),
    ],
  },
)

// The timeline, and the only history a case has. Append only: the case_event_append_only
// trigger refuses every UPDATE on every role, and only the owner may DELETE (the school purge).
export const caseEvent = schoolTable(
  'case_event',
  {
    caseId: uuid('case_id').notNull(),
    // The moment of the insert, not the transaction's start: with the case row lock, per case
    // the insert order, the commit order and (created_at, id) agree.
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    kind: text('kind', { enum: caseEventKinds }).notNull(),
    actorKind: text('actor_kind', { enum: actorKinds }).notNull(),
    actorMemberId: uuid('actor_member_id'),
    sectionKey: text('section_key'),
    reason: text('reason'),
    body: jsonb('body').$type<Record<string, unknown>>(),
    correctsEventId: uuid('corrects_event_id'),
    redactedAt: timestamp('redacted_at', { withTimezone: true }),
    redactedByMemberId: uuid('redacted_by_member_id'),
    redactionReason: text('redaction_reason'),
  },
  {
    extras: (t) => [
      ...childVisibilityPolicies('case_event', [
        'select',
        'insert',
        'update',
        'delete',
      ]),
      // The target of `case_link_source_event_fk` (spec 0020, AC-9): an event of one case.
      unique('case_event_case_id_unique').on(t.schoolId, t.caseId, t.id),
      foreignKey({
        name: 'case_event_case_fk',
        columns: [t.schoolId, t.caseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_event_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_event_redacted_by_fk',
        columns: [t.schoolId, t.redactedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_event_corrects_fk',
        columns: [t.schoolId, t.correctsEventId],
        foreignColumns: [t.schoolId, t.id],
      }).onDelete('restrict'),
      index('case_event_timeline_idx').on(
        t.schoolId,
        t.caseId,
        t.createdAt,
        t.id,
      ),
      // The school log's newest first scan (spec 0016).
      index('case_event_school_idx').on(t.schoolId, t.createdAt),
      check('case_event_kind_valid', oneOf('kind', caseEventKinds)),
      check('case_event_actor_kind_valid', oneOf('actor_kind', actorKinds)),
      check(
        'case_event_actor_matches_kind',
        sql`(actor_kind = 'member') = (actor_member_id is not null)`,
      ),
      check(
        'case_event_reason_length',
        sql`reason is null or char_length(btrim(reason)) between 1 and 1000`,
      ),
      check(
        'case_event_redaction_reason_length',
        sql`redaction_reason is null or char_length(btrim(redaction_reason)) between 1 and 1000`,
      ),
      // A redacted reason leaves the event without one, which is the point of redacting it. A
      // derived due change (spec 0021, AC-5) is computed by core, so it carries no reason.
      check(
        'case_event_reason_required',
        sql`not (${oneOf('kind', reasonKinds)}) or reason is not null or redacted_at is not null or (kind = 'due_changed' and coalesce(body ->> 'derived' = 'true', false))`,
      ),
      // A redaction sets all three columns and clears the text: the reason always, the body
      // for a kind whose body is free text.
      check(
        'case_event_redaction_complete',
        sql`(redacted_at is null and redacted_by_member_id is null and redaction_reason is null) or (redacted_at is not null and redacted_by_member_id is not null and redaction_reason is not null and reason is null and (not (${oneOf('kind', redactableKinds)}) or body is null))`,
      ),
      check(
        'case_event_body_object',
        sql`body is null or (${jsonObject('body')})`,
      ),
    ],
  },
)

// Members involved in a case. Students and outside parties never get a row; they appear
// as a pseudonymous reference or plain text inside a section.
export const casePerson = schoolTable(
  'case_person',
  {
    caseId: uuid('case_id').notNull(),
    memberId: uuid('member_id').notNull(),
    role: text('role', { enum: casePersonRoles }).notNull(),
  },
  {
    extras: (t) => [
      ...childVisibilityPolicies('case_person', ['select', 'update', 'delete']),
      unique('case_person_unique').on(t.schoolId, t.caseId, t.memberId, t.role),
      foreignKey({
        name: 'case_person_case_fk',
        columns: [t.schoolId, t.caseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_person_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('case_person_member_idx').on(t.schoolId, t.memberId),
      // The inbox's controller rows (spec 0019, AC-8): the viewer's roles on a case.
      index('case_person_member_role_idx').on(t.schoolId, t.memberId, t.role),
      check('case_person_role_valid', oneOf('role', casePersonRoles)),
    ],
  },
)

// One row per document section that has been saved at least once. Its own `version` is the
// conflict check for that section, so saving one section never makes another stale.
export const caseSection = schoolTable(
  'case_section',
  {
    caseId: uuid('case_id').notNull(),
    sectionKey: text('section_key').notNull(),
    content: jsonb('content').$type<Record<string, unknown>>().notNull(),
  },
  {
    extras: (t) => [
      ...childVisibilityPolicies('case_section', [
        'select',
        'insert',
        'update',
        'delete',
      ]),
      unique('case_section_key_unique').on(t.schoolId, t.caseId, t.sectionKey),
      foreignKey({
        name: 'case_section_case_fk',
        columns: [t.schoolId, t.caseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      check('case_section_content_object', jsonObject('content')),
    ],
  },
)

// Both ends of a link must be visible (spec 0019, AC-9): each subquery runs under case_file's own
// policies, so a link to a hidden case is no row, and a guessed id fails as no row, never as a
// foreign key error.
const linkIsVisible = sql.raw(
  'exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.from_case_id) and exists (select 1 from case_file c where c.school_id = case_link.school_id and c.id = case_link.to_case_id)',
)

// A link between two cases of one school (spec 0003, spec 0019, AC-9): a follow up made from a
// deviation (`created_from`, from the follow up to its source), or two related cases (`related`,
// stored once and read both ways, #27). Never updated; only a `related` link is ever removed.
// A follow up made from a meeting decision also names that decision (`source_event_id`, spec
// 0020); `app_decision_linked` (migration 0030) reads those ids for one case past RLS.
export const caseLink = schoolTable(
  'case_link',
  {
    fromCaseId: uuid('from_case_id').notNull(),
    toCaseId: uuid('to_case_id').notNull(),
    kind: text('kind', { enum: caseLinkKinds }).notNull(),
    // The root of the meeting decision a follow up was made from (spec 0020, AC-9): an event of
    // the case the link points to, and at most one follow up per decision.
    sourceEventId: uuid('source_event_id'),
  },
  {
    extras: (t) => [
      pgPolicy('case_link_app_visible_select', {
        as: 'restrictive',
        for: 'select',
        to: appRole,
        using: linkIsVisible,
      }),
      pgPolicy('case_link_app_visible_insert', {
        as: 'restrictive',
        for: 'insert',
        to: appRole,
        withCheck: linkIsVisible,
      }),
      pgPolicy('case_link_app_visible_delete', {
        as: 'restrictive',
        for: 'delete',
        to: appRole,
        using: sql`${linkIsVisible} and kind = 'related'`,
      }),
      unique('case_link_unique').on(t.schoolId, t.fromCaseId, t.toCaseId),
      foreignKey({
        name: 'case_link_from_fk',
        columns: [t.schoolId, t.fromCaseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_link_to_fk',
        columns: [t.schoolId, t.toCaseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'case_link_source_event_fk',
        columns: [t.schoolId, t.toCaseId, t.sourceEventId],
        foreignColumns: [caseEvent.schoolId, caseEvent.caseId, caseEvent.id],
      }).onDelete('restrict'),
      index('case_link_to_idx').on(t.schoolId, t.toCaseId),
      uniqueIndex('case_link_source_event_unique')
        .on(t.schoolId, t.toCaseId, t.sourceEventId)
        .where(sql`source_event_id is not null`),
      check('case_link_kind_valid', oneOf('kind', caseLinkKinds)),
      check('case_link_not_self', sql`from_case_id <> to_case_id`),
      check(
        'case_link_source_kind',
        sql`source_event_id is null or kind = 'created_from'`,
      ),
    ],
  },
)
