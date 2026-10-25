import {
  type AuditCursor,
  type AuditSource,
  type LaterRoleChange,
  printedAuditKinds,
  type ReadAuditKind,
} from '@gront-lys/core/audit'
import type { CaseTypeKey } from '@gront-lys/core/cases'
import type { MemberRole } from '@gront-lys/core/tenancy'
import { and, asc, eq, gt, inArray, isNull, type SQL, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import {
  annualPlan,
  auditEvent,
  caseFile,
  changeNotice,
  member,
  memberEvent,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Records one read for the school log (spec 0016, AC-5, AC-6): at most once per session, kind and
// subject, through `audit_event_read_once`. `on conflict do nothing` with no `returning`, so a
// member who cannot read the table (everyone but the leader) still records.
export async function recordAuditEvent(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly kind: ReadAuditKind
    readonly subjectMemberId?: string
    readonly sessionId: string
  },
): Promise<void> {
  // A subject that is no member of this school (a stale or hand made card link) records nothing,
  // so the read answers its own not found instead of failing on the foreign key.
  const subject = input.subjectMemberId ?? null
  await tx.execute(
    sql`insert into audit_event (school_id, actor_member_id, kind, subject_member_id, session_id)
      select ${input.schoolId}::uuid, ${input.actorMemberId}::uuid, ${input.kind}, ${subject}::uuid, ${input.sessionId}::uuid
      where ${subject}::uuid is null
        or exists (select 1 from member m where m.school_id = ${input.schoolId}::uuid and m.id = ${subject}::uuid)
      on conflict do nothing`,
  )
}

// What a tilsyn printout records (spec 0036, AC-15): the plan or the case it printed, and for a
// case whether the internal notes came along, for a plan whether its executions did (issue 236);
// both go in `with_notes`. The change notice names the sent letter it printed again, or none for
// the pending one (spec 0038, AC-20).
export type PrintedAuditEvent =
  | {
      readonly kind: 'plan_printed'
      readonly planId: string
      readonly withExecutions: boolean
    }
  | {
      readonly kind: 'case_printed'
      readonly caseId: string
      readonly withNotes: boolean
    }
  | { readonly kind: 'approvals_printed' }
  | { readonly kind: 'change_notice_printed'; readonly noticeId?: string }

// One row for every download, never deduplicated: `audit_event_read_once` leaves the print kinds
// out. Runs on the app role inside `withSchool`, after the render.
export async function recordPrintedAuditEvent(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly sessionId: string
    readonly printed: PrintedAuditEvent
  },
): Promise<void> {
  const { printed } = input
  await tx.insert(auditEvent).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    sessionId: input.sessionId,
    kind: printed.kind,
    subjectPlanId: printed.kind === 'plan_printed' ? printed.planId : null,
    subjectCaseId: printed.kind === 'case_printed' ? printed.caseId : null,
    withNotes:
      printed.kind === 'case_printed'
        ? printed.withNotes
        : printed.kind === 'plan_printed'
          ? printed.withExecutions
          : null,
    subjectChangeNoticeId:
      printed.kind === 'change_notice_printed'
        ? (printed.noticeId ?? null)
        : null,
  })
}

// Records a read before its body runs, so the body sees its own entry (opening "Logg" lists its
// own opening), and takes the record back with anything the body wrote when the body refuses
// (spec 0016, AC-5, AC-6). One savepoint on the caller's transaction.
export async function withAuditRead<T>(
  tx: Tx,
  input: Parameters<typeof recordAuditEvent>[1],
  body: () => Promise<T>,
  refused: (result: T) => boolean,
): Promise<T> {
  await tx.execute(sql`savepoint audit_read`)
  await recordAuditEvent(tx, input)
  const result = await body()
  if (refused(result)) await tx.execute(sql`rollback to savepoint audit_read`)
  await tx.execute(sql`release savepoint audit_read`)
  return result
}

export type AuditEntryRow = {
  // The database's own UTC text with microseconds, as the cursor carries it.
  readonly at: string
  readonly source: AuditSource
  readonly id: string
  readonly kind: string
  readonly actorKind: 'member' | 'system' | 'support'
  readonly actorMemberId?: string
  // The person an entry concerns: `member_event.member_id`, `platform_event.member_id` or
  // `audit_event.subject_member_id`.
  readonly subjectMemberId?: string
  readonly caseId?: string
  // A printout's plan and notes flag (spec 0036, AC-16); its case is `caseId`.
  readonly planId?: string
  // A reprinted change notice (spec 0038, AC-20).
  readonly noticeId?: string
  readonly withNotes?: boolean
  readonly fromRole?: MemberRole
  readonly toRole?: MemberRole
}

export type AuditListInput = {
  readonly schoolId: string
  readonly sources: readonly AuditSource[]
  // Matches the actor, or the person the entry concerns (AC-4).
  readonly person?: string
  // A half open range, `fromAt` included, `toAt` not.
  readonly fromAt?: Date
  readonly toAt?: Date
  readonly cursor?: AuditCursor
  readonly limit: number
}

type RawRow = {
  at: string
  source: AuditSource
  id: string
  kind: string
  actor_kind: 'member' | 'system' | 'support'
  actor_member_id: string | null
  subject_member_id: string | null
  case_id: string | null
  plan_id: string | null
  notice_id: string | null
  with_notes: boolean | null
  from_role: MemberRole | null
  to_role: MemberRole | null
}

type Branch = {
  readonly table: string
  readonly select: string
  // Columns that match the "Person" filter.
  readonly people: readonly string[]
  // How far back the log shows it, as `prune_audit_log()` keeps it: reads one year, changes and
  // printouts five.
  readonly kept: string
}

const fiveYears = `interval '5 years'`
const noPrint = `null::uuid as plan_id, null::uuid as notice_id, null::boolean as with_notes`
const printKinds = printedAuditKinds.map((k) => `'${k}'`).join(', ')

// One branch per log (spec 0016, Feature design): each projects the same columns, and none
// selects a free text column (`case_event.body`, `reason`) or who in support acted.
const branches: Readonly<Record<AuditSource, Branch>> = {
  m: {
    table: 'member_event',
    select: `kind, 'member'::text as actor_kind, actor_member_id, member_id as subject_member_id, null::uuid as case_id, ${noPrint}, from_role, to_role`,
    people: ['actor_member_id', 'member_id'],
    kept: fiveYears,
  },
  s: {
    table: 'school_event',
    select: `kind, 'member'::text as actor_kind, actor_member_id, null::uuid as subject_member_id, null::uuid as case_id, ${noPrint}, null::text as from_role, null::text as to_role`,
    people: ['actor_member_id'],
    kept: fiveYears,
  },
  c: {
    table: 'case_event',
    select: `kind, actor_kind, actor_member_id, null::uuid as subject_member_id, case_id, ${noPrint}, null::text as from_role, null::text as to_role`,
    people: ['actor_member_id'],
    kept: fiveYears,
  },
  p: {
    table: 'platform_event',
    select: `kind, 'support'::text as actor_kind, null::uuid as actor_member_id, member_id as subject_member_id, null::uuid as case_id, ${noPrint}, null::text as from_role, null::text as to_role`,
    people: ['member_id'],
    kept: fiveYears,
  },
  a: {
    table: 'audit_event',
    select: `kind, 'member'::text as actor_kind, actor_member_id, subject_member_id, subject_case_id as case_id, subject_plan_id as plan_id, subject_change_notice_id as notice_id, with_notes, null::text as from_role, null::text as to_role`,
    people: ['actor_member_id', 'subject_member_id'],
    kept: `case when kind in (${printKinds}) then ${fiveYears} else interval '1 year' end`,
  },
}

function branchSql(
  source: AuditSource,
  input: AuditListInput,
  newer: boolean,
): SQL {
  const b = branches[source]
  const where: SQL[] = [
    sql`school_id = ${input.schoolId}`,
    // The log's own retention, on the database clock as the prune counts it (AC-2).
    sql`created_at >= now() - ${sql.raw(b.kept)}`,
  ]
  if (input.fromAt) where.push(sql`created_at >= ${input.fromAt}`)
  if (input.toAt) where.push(sql`created_at < ${input.toAt}`)
  if (input.person) {
    const person = input.person
    where.push(
      sql`(${sql.join(
        b.people.map((column) => sql`${sql.raw(column)} = ${person}`),
        sql` or `,
      )})`,
    )
  }
  const { cursor } = input
  if (cursor) {
    const here = sql`(created_at, ${source}::text collate "C", id)`
    const there = sql`(${cursor.at}::timestamptz, ${cursor.source}::text collate "C", ${cursor.id}::uuid)`
    where.push(newer ? sql`${here} > ${there}` : sql`${here} < ${there}`)
  }
  const order = newer
    ? sql`created_at asc, id asc`
    : sql`created_at desc, id desc`
  return sql`(select created_at as at_ts, ${source}::text as source, id, ${sql.raw(b.select)} from ${sql.raw(b.table)} where ${sql.join(where, sql` and `)} order by ${order} limit ${input.limit + 1})`
}

export type AuditPage = {
  readonly entries: readonly AuditEntryRow[]
  // Where the neighbouring pages start, when they exist.
  readonly newer?: AuditCursor
  readonly older?: AuditCursor
}

// The school log, newest first (spec 0016, AC-1, AC-2): one `UNION ALL` of the five logs, each
// branch on its own `(school_id, created_at)` index and cut at `limit + 1`, then merged by
// (`at`, `source`, `id`). Runs on the app role inside `withSchool`, so every table's own policies
// apply: only the active faglig leder reads any of it.
export async function listAuditEntries(
  tx: Tx,
  input: AuditListInput,
): Promise<AuditPage> {
  if (input.sources.length === 0) return { entries: [] }
  const newer = input.cursor?.direction === 'newer'
  const union = sql.join(
    input.sources.map((s) => branchSql(s, input, newer)),
    sql` union all `,
  )
  const order = newer
    ? sql`at_ts asc, source collate "C" asc, id asc`
    : sql`at_ts desc, source collate "C" desc, id desc`
  const result = await tx.execute<RawRow>(
    sql`select to_char(at_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at, source, id, kind, actor_kind, actor_member_id, subject_member_id, case_id, plan_id, notice_id, with_notes, from_role, to_role from (${union}) u order by ${order} limit ${input.limit + 1}`,
  )
  const more = result.rows.length > input.limit
  const page = result.rows.slice(0, input.limit)
  const entries = (newer ? [...page].reverse() : page).map(entryOf)
  const first = entries[0]
  const last = entries.at(-1)
  const at = (e: AuditEntryRow, direction: AuditCursor['direction']) => ({
    direction,
    at: e.at,
    source: e.source,
    id: e.id,
  })
  // Going older, a newer page exists whenever we came from one; going newer, the reverse.
  const hasNewer = newer ? more : input.cursor !== undefined
  const hasOlder = newer ? true : more
  return {
    entries,
    newer: hasNewer && first ? at(first, 'newer') : undefined,
    older: hasOlder && last ? at(last, 'older') : undefined,
  }
}

function entryOf(r: RawRow): AuditEntryRow {
  return {
    at: r.at,
    source: r.source,
    id: r.id,
    kind: r.kind,
    actorKind: r.actor_kind,
    actorMemberId: r.actor_member_id ?? undefined,
    subjectMemberId: r.subject_member_id ?? undefined,
    caseId: r.case_id ?? undefined,
    planId: r.plan_id ?? undefined,
    noticeId: r.notice_id ?? undefined,
    withNotes: r.with_notes ?? undefined,
    fromRole: r.from_role ?? undefined,
    toRole: r.to_role ?? undefined,
  }
}

export type AuditMember = {
  readonly id: string
  readonly givenName?: string
  readonly familyName?: string
  readonly role: MemberRole
  readonly anonymised: boolean
}

export type AuditCase = {
  readonly id: string
  readonly type: CaseTypeKey
  readonly number: number
}

export type AuditPageFacts = {
  readonly members: ReadonlyMap<string, AuditMember>
  readonly cases: ReadonlyMap<string, AuditCase>
  // A printed plan's year, for its link (spec 0036, AC-16).
  readonly planYears: ReadonlyMap<string, number>
  // A reprinted change notice's send time (spec 0038, AC-20).
  readonly noticesSentAt: ReadonlyMap<string, Date>
  // Each actor's role changes after the page's oldest entry, for their role at the time (AC-3).
  readonly roleChanges: ReadonlyMap<string, readonly LaterRoleChange[]>
}

// The members' role changes after `after` (an `at` text in roleAt's fixed UTC format), for
// core's `roleAt`: the Logg's actors (spec 0016, AC-3) and the plan printout's changes (spec 0036,
// AC-7).
export async function roleChangesAfter(
  tx: Tx,
  memberIds: readonly string[],
  after: string,
): Promise<Map<string, LaterRoleChange[]>> {
  const changes =
    memberIds.length === 0
      ? []
      : await tx
          .select({
            memberId: memberEvent.memberId,
            at: sql<string>`to_char(${memberEvent.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
            fromRole: memberEvent.fromRole,
          })
          .from(memberEvent)
          .where(
            and(
              eq(memberEvent.kind, 'role_changed'),
              inArray(memberEvent.memberId, [...memberIds]),
              gt(memberEvent.createdAt, sql`${after}::timestamptz`),
            ),
          )
  const roleChanges = new Map<string, LaterRoleChange[]>()
  for (const c of changes) {
    if (!c.fromRole) continue
    const list = roleChanges.get(c.memberId) ?? []
    list.push({ at: c.at, fromRole: c.fromRole })
    roleChanges.set(c.memberId, list)
  }
  return roleChanges
}

// What a page of entries needs beside the ids: names, current roles, case references, printed
// plans' years, reprinted change notices' send times, and the actors' later role changes, in five
// queries, one after another, on the same transaction.
export async function auditPageFacts(
  tx: Tx,
  entries: readonly AuditEntryRow[],
): Promise<AuditPageFacts> {
  const actorIds = [
    ...new Set(
      entries.flatMap((e) => (e.actorMemberId ? [e.actorMemberId] : [])),
    ),
  ]
  const memberIds = [
    ...new Set([
      ...actorIds,
      ...entries.flatMap((e) => (e.subjectMemberId ? [e.subjectMemberId] : [])),
    ]),
  ]
  const caseIds = [
    ...new Set(entries.flatMap((e) => (e.caseId ? [e.caseId] : []))),
  ]
  const planIds = [
    ...new Set(entries.flatMap((e) => (e.planId ? [e.planId] : []))),
  ]
  const noticeIds = [
    ...new Set(entries.flatMap((e) => (e.noticeId ? [e.noticeId] : []))),
  ]
  const oldest = entries.reduce<string | undefined>(
    (min, e) => (min === undefined || e.at < min ? e.at : min),
    undefined,
  )
  // One after another: a transaction is one connection, which runs one query at a time.
  const members =
    memberIds.length === 0
      ? []
      : await tx
          .select({
            id: member.id,
            givenName: member.givenName,
            familyName: member.familyName,
            role: member.role,
            anonymisedAt: member.anonymisedAt,
          })
          .from(member)
          .where(inArray(member.id, memberIds))
  const cases =
    caseIds.length === 0
      ? []
      : await tx
          .select({
            id: caseFile.id,
            type: caseFile.type,
            number: caseFile.number,
          })
          .from(caseFile)
          .where(inArray(caseFile.id, caseIds))
  const plans =
    planIds.length === 0
      ? []
      : await tx
          .select({ id: annualPlan.id, year: annualPlan.year })
          .from(annualPlan)
          .where(inArray(annualPlan.id, planIds))
  const notices =
    noticeIds.length === 0
      ? []
      : await tx
          .select({ id: changeNotice.id, createdAt: changeNotice.createdAt })
          .from(changeNotice)
          .where(inArray(changeNotice.id, noticeIds))
  const roleChanges =
    oldest === undefined
      ? new Map<string, LaterRoleChange[]>()
      : await roleChangesAfter(tx, actorIds, oldest)
  return {
    members: new Map(
      members.map((m) => [
        m.id,
        {
          id: m.id,
          givenName: m.givenName ?? undefined,
          familyName: m.familyName ?? undefined,
          role: m.role,
          anonymised: m.anonymisedAt !== null,
        },
      ]),
    ),
    cases: new Map(cases.map((c) => [c.id, c])),
    planYears: new Map(plans.map((p) => [p.id, p.year])),
    noticesSentAt: new Map(notices.map((n) => [n.id, n.createdAt])),
    roleChanges,
  }
}

// The "Person" filter's choices (spec 0016, AC-4): the school's members with a name, anonymised
// members left out, in the people page's order (family name, then given name, bokmål collation).
export async function auditPeople(
  tx: Tx,
): Promise<{ readonly id: string; readonly name: string }[]> {
  const rows = await tx
    .select({
      id: member.id,
      givenName: member.givenName,
      familyName: member.familyName,
    })
    .from(member)
    .where(isNull(member.anonymisedAt))
    .orderBy(
      asc(sql`${member.familyName} collate "nb-NO-x-icu"`),
      asc(sql`${member.givenName} collate "nb-NO-x-icu"`),
      asc(member.id),
    )
  return rows.flatMap((r) => {
    const name = [r.givenName, r.familyName].filter(Boolean).join(' ')
    return name ? [{ id: r.id, name }] : []
  })
}

export type OldestAuditEntries = {
  // The oldest change (`member_event`, `school_event`, this school's `platform_event`) or printout
  // (spec 0036), kept five years.
  readonly changes?: Date
  // The oldest read (the other `audit_event` kinds), kept one year.
  readonly reads?: Date
}

// When the school's oldest change and oldest read were written (spec 0016, AC-10), filters
// ignored; each absent when there is none. `case_event` follows its case, so it is left out.
export async function oldestAuditAt(
  tx: Tx,
  schoolId: string,
): Promise<OldestAuditEntries> {
  const result = await tx.execute<{
    changes: Date | string | null
    reads: Date | string | null
  }>(
    sql`select least(
        (select min(created_at) from member_event where school_id = ${schoolId}),
        (select min(created_at) from school_event where school_id = ${schoolId}),
        (select min(created_at) from platform_event where school_id = ${schoolId}),
        (select min(created_at) from audit_event where school_id = ${schoolId} and kind in (${sql.raw(printKinds)}))
      ) as changes,
      (select min(created_at) from audit_event where school_id = ${schoolId} and kind not in (${sql.raw(printKinds)})) as reads`,
  )
  const row = result.rows[0]
  return {
    ...(row?.changes ? { changes: new Date(row.changes) } : {}),
    ...(row?.reads ? { reads: new Date(row.reads) } : {}),
  }
}

export type AuditPruneCounts = {
  readonly memberEventsDeleted: number
  readonly schoolEventsDeleted: number
  readonly auditEventsDeleted: number
  readonly platformEventsDeleted: number
  // Letters older than five years, never a school's newest (spec 0038, AC-17).
  readonly changeNoticesDeleted: number
  readonly changeNoticeEntriesDeleted: number
}

// Retention (spec 0016, AC-9): `prune_audit_log()` deletes changes and printouts older than five
// years and the other reads (`audit_event`) older than one year, its cutoffs from the database's own clock. Only the
// platform role may run it.
export async function pruneAuditLog(platform: Db): Promise<AuditPruneCounts> {
  const result = await platform.execute<{
    table_name: string
    deleted: string | number
  }>(sql`select table_name, deleted from prune_audit_log()`)
  const count = (table: string) =>
    Number(result.rows.find((r) => r.table_name === table)?.deleted ?? 0)
  return {
    memberEventsDeleted: count('member_event'),
    schoolEventsDeleted: count('school_event'),
    auditEventsDeleted: count('audit_event'),
    platformEventsDeleted: count('platform_event'),
    changeNoticesDeleted: count('change_notice'),
    changeNoticeEntriesDeleted: count('change_notice_entry'),
  }
}
