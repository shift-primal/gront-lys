import {
  executionMethods,
  planEventKinds,
  planLineKinds,
  planLineSources,
  planPurposes,
  planYearRange,
  reasonPlanEventKinds,
} from '@gront-lys/core/planning'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { caseFile } from './case.ts'
import { member } from './member.ts'
import { licenceClass } from './reference.ts'
import { appRole } from './roles.ts'
import { oneOf } from './sql.ts'
import { schoolTable } from './tenant.ts'

// The annual plan and its record (spec 0025, AC-17). The faglig leder reads and writes every row;
// a teacher or deputy lead reads the plan, their own lines with what was recorded on them, and the
// executions that name them present. The `app_plan_*` functions (SECURITY DEFINER, migration
// 0035) answer those questions past the other tables' policies, so no policy reads a table whose
// policy reads it back. Only the line's teacher updates an execution besides the leader, and the
// guard trigger narrows that to the confirm. No grants to the platform role.

const leader = sql`school_id = app_school_id() and app_actor_is_faglig_leder()`
const leaderOr = (rule: string) =>
  sql.raw(
    `school_id = app_school_id() and (app_actor_is_faglig_leder() or ${rule})`,
  )

const leaderWrites = (table: string) => [
  pgPolicy(`${table}_app_insert`, {
    for: 'insert',
    to: appRole,
    withCheck: leader,
  }),
  pgPolicy(`${table}_app_update`, {
    for: 'update',
    to: appRole,
    using: leader,
    withCheck: leader,
  }),
]

const textLength = (column: string, max: number) =>
  sql.raw(
    `${column} is null or char_length(btrim(${column})) between 1 and ${max}`,
  )

// One plan per school and calendar year (AC-1). The method text is part of the plan (AC-4).
export const annualPlan = schoolTable(
  'annual_plan',
  {
    year: smallint('year').notNull(),
    lockOn: date('lock_on').notNull(),
    method: text('method'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedByMemberId: uuid('closed_by_member_id'),
  },
  {
    appPolicies: [
      pgPolicy('annual_plan_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOr(
          `exists (select 1 from member m where m.school_id = annual_plan.school_id and m.user_id = app_user_id() and m.status = 'active' and m.role in ('teacher', 'deputy_lead'))`,
        ),
      }),
      ...leaderWrites('annual_plan'),
    ],
    extras: (t) => [
      uniqueIndex('annual_plan_year_unique').on(t.schoolId, t.year),
      foreignKey({
        name: 'annual_plan_closed_by_fk',
        columns: [t.schoolId, t.closedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      check(
        'annual_plan_year_range',
        sql.raw(`year between ${planYearRange.min} and ${planYearRange.max}`),
      ),
      check('annual_plan_lock_in_year', sql`extract(year from lock_on) = year`),
      check('annual_plan_method_length', textLength('method', 4000)),
      check(
        'annual_plan_closed_complete',
        sql`(closed_at is null) = (closed_by_member_id is null)`,
      ),
    ],
  },
)

// A line per teacher and period (AC-3): what to guide or check, and roughly when.
export const planLine = schoolTable(
  'plan_line',
  {
    planId: uuid('plan_id').notNull(),
    memberId: uuid('member_id').notNull(),
    kind: text('kind', { enum: planLineKinds }).notNull(),
    classCode: text('class_code'),
    topic: text('topic').notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    purpose: text('purpose', { enum: planPurposes }).notNull(),
    source: text('source', { enum: planLineSources }).notNull(),
    comment: text('comment'),
    // The Oslo day the line was added, from the app's `now`; never updated (spec 0033, AC-3).
    addedOn: date('added_on').notNull(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    gapReason: text('gap_reason'),
  },
  {
    appPolicies: [
      pgPolicy('plan_line_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOr(
          'member_id = app_actor_member_id() or app_plan_line_present(id)',
        ),
      }),
      ...leaderWrites('plan_line'),
    ],
    extras: (t) => [
      foreignKey({
        name: 'plan_line_plan_fk',
        columns: [t.schoolId, t.planId],
        foreignColumns: [annualPlan.schoolId, annualPlan.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_line_member_fk',
        columns: [t.schoolId, t.memberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_line_class_fk',
        columns: [t.classCode],
        foreignColumns: [licenceClass.code],
      }).onDelete('restrict'),
      // For plan_event_line_fk: a history line names a line of its own plan.
      unique('plan_line_plan_scope_key').on(t.schoolId, t.planId, t.id),
      index('plan_line_plan_member_idx').on(t.schoolId, t.planId, t.memberId),
      index('plan_line_member_idx').on(t.schoolId, t.memberId),
      check('plan_line_kind_valid', oneOf('kind', planLineKinds)),
      check('plan_line_purpose_valid', oneOf('purpose', planPurposes)),
      check('plan_line_source_valid', oneOf('source', planLineSources)),
      check('plan_line_topic_length', textLength('topic', 200)),
      check('plan_line_comment_length', textLength('comment', 1000)),
      check('plan_line_gap_reason_length', textLength('gap_reason', 1000)),
      // A period is whole months inside one year (AC-3); the plan's year is checked in core.
      check(
        'plan_line_period_months',
        sql`period_start = date_trunc('month', period_start)::date and period_end = (date_trunc('month', period_end) + interval '1 month - 1 day')::date`,
      ),
      check(
        'plan_line_period_order',
        sql`period_start <= period_end and extract(year from period_start) = extract(year from period_end)`,
      ),
    ],
  },
)

// One guidance or control carried out on a line (AC-7), never deleted: a mistake is withdrawn
// with a reason (AC-8).
export const planExecution = schoolTable(
  'plan_execution',
  {
    lineId: uuid('line_id').notNull(),
    doneOn: date('done_on').notNull(),
    method: text('method', { enum: executionMethods }).notNull(),
    hospiteringCaseId: uuid('hospitering_case_id'),
    note: text('note').notNull(),
    performedByMemberId: uuid('performed_by_member_id').notNull(),
    coPresentMemberId: uuid('co_present_member_id'),
    teacherConfirmedAt: timestamp('teacher_confirmed_at', {
      withTimezone: true,
    }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    withdrawnReason: text('withdrawn_reason'),
  },
  {
    appPolicies: [
      pgPolicy('plan_execution_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOr(
          'co_present_member_id = app_actor_member_id() or app_plan_line_owned(line_id)',
        ),
      }),
      pgPolicy('plan_execution_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leader,
      }),
      // The line's teacher confirms; plan_execution_app_guard lets them change nothing else.
      pgPolicy('plan_execution_app_update', {
        for: 'update',
        to: appRole,
        using: leaderOr('app_plan_line_owned(line_id)'),
        withCheck: leaderOr('app_plan_line_owned(line_id)'),
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'plan_execution_line_fk',
        columns: [t.schoolId, t.lineId],
        foreignColumns: [planLine.schoolId, planLine.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_execution_performed_by_fk',
        columns: [t.schoolId, t.performedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_execution_co_present_fk',
        columns: [t.schoolId, t.coPresentMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_execution_hospitering_fk',
        columns: [t.schoolId, t.hospiteringCaseId],
        foreignColumns: [caseFile.schoolId, caseFile.id],
      }).onDelete('restrict'),
      // A hospitering counts on one line at a time (AC-9); a withdrawn record frees it.
      uniqueIndex('plan_execution_hospitering_unique')
        .on(t.schoolId, t.hospiteringCaseId)
        .where(sql`hospitering_case_id is not null and withdrawn_at is null`),
      // For plan_event_execution_fk: a history line names an execution on its own line.
      unique('plan_execution_line_scope_key').on(t.schoolId, t.lineId, t.id),
      index('plan_execution_line_idx').on(t.schoolId, t.lineId),
      index('plan_execution_co_present_idx')
        .on(t.schoolId, t.coPresentMemberId)
        .where(sql`co_present_member_id is not null`),
      check('plan_execution_method_valid', oneOf('method', executionMethods)),
      check('plan_execution_note_length', textLength('note', 4000)),
      check(
        'plan_execution_withdrawn_reason_length',
        textLength('withdrawn_reason', 1000),
      ),
      check(
        'plan_execution_withdrawn_complete',
        sql`(withdrawn_at is null) = (withdrawn_reason is null)`,
      ),
      check(
        'plan_execution_hospitering_method',
        sql`hospitering_case_id is null or method = 'lesson_observation'`,
      ),
    ],
  },
)

// The plan's history (AC-5): one row per write, never changed except by an exact redaction, and
// never deleted except by the closed school purge (plan_event_append_only). `created_at` has no
// default: the app writes `ctx.now`, never the database clock.
export const planEvent = schoolTable(
  'plan_event',
  {
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    planId: uuid('plan_id').notNull(),
    lineId: uuid('line_id'),
    executionId: uuid('execution_id'),
    kind: text('kind', { enum: planEventKinds }).notNull(),
    body: jsonb('body').$type<Record<string, unknown>>(),
    reason: text('reason'),
    actorMemberId: uuid('actor_member_id').notNull(),
    redactedAt: timestamp('redacted_at', { withTimezone: true }),
    redactedByMemberId: uuid('redacted_by_member_id'),
    redactionReason: text('redaction_reason'),
  },
  {
    appPolicies: [
      pgPolicy('plan_event_app_select', {
        for: 'select',
        to: appRole,
        using: leaderOr(
          '(line_id is not null and app_plan_line_owned(line_id)) or (execution_id is not null and app_plan_execution_present(execution_id))',
        ),
      }),
      // The leader writes every kind; the line's teacher only their own confirm (AC-10).
      pgPolicy('plan_event_app_insert', {
        for: 'insert',
        to: appRole,
        withCheck: leaderOr(
          `kind = 'execution_confirmed' and actor_member_id = app_actor_member_id() and execution_id is not null and app_plan_execution_owned(execution_id)`,
        ),
      }),
    ],
    extras: (t) => [
      foreignKey({
        name: 'plan_event_plan_fk',
        columns: [t.schoolId, t.planId],
        foreignColumns: [annualPlan.schoolId, annualPlan.id],
      }).onDelete('restrict'),
      // Through the plan and the line, so an event never names a line of another plan or an
      // execution of another line (issue 167).
      foreignKey({
        name: 'plan_event_line_fk',
        columns: [t.schoolId, t.planId, t.lineId],
        foreignColumns: [planLine.schoolId, planLine.planId, planLine.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_event_execution_fk',
        columns: [t.schoolId, t.lineId, t.executionId],
        foreignColumns: [
          planExecution.schoolId,
          planExecution.lineId,
          planExecution.id,
        ],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_event_actor_fk',
        columns: [t.schoolId, t.actorMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      foreignKey({
        name: 'plan_event_redacted_by_fk',
        columns: [t.schoolId, t.redactedByMemberId],
        foreignColumns: [member.schoolId, member.id],
      }).onDelete('restrict'),
      index('plan_event_line_idx').on(t.schoolId, t.lineId, t.createdAt, t.id),
      index('plan_event_plan_idx').on(t.schoolId, t.planId, t.createdAt, t.id),
      index('plan_event_execution_idx').on(t.schoolId, t.executionId),
      check('plan_event_kind_valid', oneOf('kind', planEventKinds)),
      // An execution's event names its line too, so plan_event_execution_fk checks it.
      check(
        'plan_event_execution_on_line',
        sql`execution_id is null or line_id is not null`,
      ),
      check(
        'plan_event_body_object',
        sql`body is null or (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536)`,
      ),
      check('plan_event_reason_length', textLength('reason', 1000)),
      check(
        'plan_event_redaction_reason_length',
        textLength('redaction_reason', 1000),
      ),
      // A redacted reason leaves the event without one, which is the point of redacting it.
      check(
        'plan_event_reason_required',
        sql`not (${oneOf('kind', reasonPlanEventKinds)}) or reason is not null or redacted_at is not null`,
      ),
      check(
        'plan_event_redaction_complete',
        sql`(redacted_at is null and redacted_by_member_id is null and redaction_reason is null) or (redacted_at is not null and redacted_by_member_id is not null and redaction_reason is not null and reason is null and body is null)`,
      ),
    ],
  },
)
