import {
  type ChangeEntryTopic,
  linesKey,
  type NoticeEntry,
  type NoticeFacts,
  type NoticeLast,
  type NoticeLine,
  noticeLines,
  noticeState,
  parseNoticeLines,
  parseNoticeState,
  parseStoredLine,
  pendingLines,
  storedLine,
} from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { err, ok, type Result } from '@gront-lys/core/result'
import type { ChangeNoticeEventKind } from '@gront-lys/core/tenancy'
import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { lockLeaderContext } from './member.ts'
import {
  changeNotice,
  changeNoticeEntry,
  classOffered,
  deputyAreaAssignment,
  member,
  memberEvent,
  school,
  schoolEvent,
  teacherProfile,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The change notice to Statens vegvesen (spec 0038) on the app role, inside `withSchool`: the
// leader policies refuse anyone but the active faglig leder. `readChangeNoticeFacts` is the one
// read the page, the readiness board and the letter share (AC-13); core decides the lines. Every
// write takes the school lock first (AC-10).

export type ChangeNoticeRow = {
  readonly id: string
  readonly kind: 'baseline' | 'sent'
  readonly actorMemberId: string
  readonly createdAt: Date
  readonly lineCount: number
}

export type ChangeNoticeRead =
  | { readonly started: false; readonly facts: NoticeFacts }
  | {
      readonly started: true
      readonly facts: NoticeFacts
      readonly last: NoticeLast
      readonly start: NoticeLast
      readonly entries: readonly NoticeEntry[]
      // Every line, before dismissals.
      readonly lines: readonly NoticeLine[]
      readonly pending: readonly NoticeLine[]
      readonly dismissed: ReturnType<typeof pendingLines>['dismissed']
      readonly linesKey: string
    }

type EntryRow = typeof changeNoticeEntry.$inferSelect

function entryOf(row: EntryRow): NoticeEntry {
  if (row.kind === 'manual') {
    return {
      kind: 'manual',
      id: row.id,
      topic: row.topic as ChangeEntryTopic,
      happenedOn: row.happenedOn as string,
      text: row.text,
    }
  }
  return {
    kind: 'dismissal',
    id: row.id,
    lineKey: row.lineKey as string,
    line: parseStoredLine(row.line),
    reason: row.text,
  }
}

// The newest and the oldest kept row (AC-5), or none before the starting point.
async function readEnds(
  tx: Tx,
): Promise<{ last: NoticeLast; start: NoticeLast } | undefined> {
  const pick = { state: changeNotice.state, at: changeNotice.createdAt }
  const [newest] = await tx
    .select(pick)
    .from(changeNotice)
    .orderBy(desc(changeNotice.createdAt), desc(changeNotice.id))
    .limit(1)
  const [oldest] = await tx
    .select(pick)
    .from(changeNotice)
    .orderBy(asc(changeNotice.createdAt), asc(changeNotice.id))
    .limit(1)
  if (!newest || !oldest) return undefined
  return {
    last: { state: parseNoticeState(newest.state), at: newest.at },
    start: { state: parseNoticeState(oldest.state), at: oldest.at },
  }
}

// The school today, and the logs after `since` (the last row), oldest first. A fixed number of
// reads, none per member (spec 0022, AC-12).
async function readFacts(
  tx: Tx,
  schoolId: string,
  since: Date | undefined,
): Promise<NoticeFacts> {
  const [row] = await tx.select().from(school).where(eq(school.id, schoolId))
  if (!row) throw new Error('change notice: school not in context')
  const classPeriods = await tx
    .select({ code: classOffered.classCode, removedOn: classOffered.removedOn })
    .from(classOffered)
  const areas = await tx
    .select({
      area: deputyAreaAssignment.area,
      memberId: deputyAreaAssignment.memberId,
      assignedOn: deputyAreaAssignment.assignedOn,
      endedOn: deputyAreaAssignment.endedOn,
    })
    .from(deputyAreaAssignment)
  const members = await tx
    .select({
      id: member.id,
      role: member.role,
      status: member.status,
      createdAt: member.createdAt,
      deactivatedAt: member.deactivatedAt,
      employmentStatus: teacherProfile.employmentStatus,
      employedFrom: teacherProfile.employedFrom,
      employedTo: teacherProfile.employedTo,
    })
    .from(member)
    .leftJoin(teacherProfile, eq(teacherProfile.memberId, member.id))
  const memberEvents = since
    ? await tx
        .select({
          memberId: memberEvent.memberId,
          kind: memberEvent.kind,
          toRole: memberEvent.toRole,
          at: memberEvent.createdAt,
        })
        .from(memberEvent)
        .where(gt(memberEvent.createdAt, since))
        .orderBy(asc(memberEvent.createdAt), asc(memberEvent.id))
    : []
  const noticeKinds = [
    'legal_name_changed',
    'org_number_changed',
    'place_of_business_changed',
  ] as const
  type NoticeSchoolKind = (typeof noticeKinds)[number]
  const isNoticeKind = (kind: string): kind is NoticeSchoolKind =>
    (noticeKinds as readonly string[]).includes(kind)
  const schoolEvents = since
    ? await tx
        .select({ kind: schoolEvent.kind, at: schoolEvent.createdAt })
        .from(schoolEvent)
        .where(
          and(
            gt(schoolEvent.createdAt, since),
            inArray(schoolEvent.kind, [...noticeKinds]),
          ),
        )
        .orderBy(asc(schoolEvent.createdAt), asc(schoolEvent.id))
    : []
  const place =
    row.visitStreet && row.visitPostcode && row.visitCity
      ? {
          street: row.visitStreet,
          postcode: row.visitPostcode,
          city: row.visitCity,
        }
      : undefined
  return {
    legalName: row.legalName ?? undefined,
    orgNumber: row.orgNumber,
    placeOfBusiness: place,
    classPeriods: classPeriods.map((p) => ({
      code: p.code,
      removedOn: p.removedOn ?? undefined,
    })),
    areaAssignments: areas.map((a) => ({
      ...a,
      endedOn: a.endedOn ?? undefined,
    })),
    members: members.map((m) => ({
      id: m.id,
      role: m.role,
      status: m.status,
      createdAt: m.createdAt,
      deactivatedAt: m.deactivatedAt ?? undefined,
      employmentStatus: m.employmentStatus ?? undefined,
      employedFrom: m.employedFrom ?? undefined,
      employedTo: m.employedTo ?? undefined,
    })),
    memberEvents: memberEvents.map((e) => ({
      ...e,
      toRole: e.toRole ?? undefined,
    })),
    schoolEvents: schoolEvents.flatMap((e) =>
      isNoticeKind(e.kind) ? [{ kind: e.kind, at: e.at }] : [],
    ),
  }
}

async function readPendingEntries(tx: Tx): Promise<NoticeEntry[]> {
  const rows = await tx
    .select()
    .from(changeNoticeEntry)
    .where(isNull(changeNoticeEntry.noticeId))
    .orderBy(asc(changeNoticeEntry.createdAt), asc(changeNoticeEntry.id))
  return rows.map(entryOf)
}

// AC-2 to AC-13: everything the page, the board and the letter compute from, on `today`.
export async function readChangeNoticeFacts(
  tx: Tx,
  input: { readonly schoolId: string; readonly today: string },
): Promise<ChangeNoticeRead> {
  const ends = await readEnds(tx)
  const facts = await readFacts(tx, input.schoolId, ends?.last.at)
  if (!ends) return { started: false, facts }
  const entries = await readPendingEntries(tx)
  const lines = noticeLines({ ...ends, facts, entries, today: input.today })
  const { pending, dismissed } = pendingLines(lines, entries)
  return {
    started: true,
    facts,
    ...ends,
    entries,
    lines,
    pending,
    dismissed,
    linesKey: linesKey(pending, entries),
  }
}

// AC-11: every row, newest first, with the dismissals attached to each.
export async function readChangeNoticeHistory(tx: Tx): Promise<
  readonly (ChangeNoticeRow & {
    readonly dismissed: readonly Extract<NoticeEntry, { kind: 'dismissal' }>[]
  })[]
> {
  const rows = await tx
    .select({
      id: changeNotice.id,
      kind: changeNotice.kind,
      actorMemberId: changeNotice.actorMemberId,
      createdAt: changeNotice.createdAt,
      lines: changeNotice.lines,
    })
    .from(changeNotice)
    .orderBy(desc(changeNotice.createdAt), desc(changeNotice.id))
  const attached = await tx
    .select()
    .from(changeNoticeEntry)
    .where(eq(changeNoticeEntry.kind, 'dismissal'))
    .orderBy(asc(changeNoticeEntry.createdAt))
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    actorMemberId: r.actorMemberId,
    createdAt: r.createdAt,
    lineCount: r.kind === 'sent' ? parseNoticeLines(r.lines).length : 0,
    dismissed: attached
      .filter((e) => e.noticeId === r.id)
      .map(entryOf) as Extract<NoticeEntry, { kind: 'dismissal' }>[],
  }))
}

// AC-19: one sent row's stored lines, for a reprint.
export async function readSentChangeNotice(
  tx: Tx,
  id: string,
): Promise<
  | { readonly createdAt: Date; readonly lines: readonly NoticeLine[] }
  | undefined
> {
  const [row] = await tx
    .select({
      createdAt: changeNotice.createdAt,
      lines: changeNotice.lines,
    })
    .from(changeNotice)
    .where(and(eq(changeNotice.id, id), eq(changeNotice.kind, 'sent')))
  return row
    ? { createdAt: row.createdAt, lines: parseNoticeLines(row.lines) }
    : undefined
}

// AC-18: the classes a starter teaches on the letter, by class order: their current
// authorisations whose latest check is valid on `today`, on a member neither deactivated nor
// `left`. The same rule as core's `authorisationState` plus `isActiveAuthorisation` (spec 0015,
// AC-6), as the teacher list's class filter reads it.
export async function activeClassesOf(
  tx: Tx,
  memberIds: readonly string[],
  today: string,
): Promise<Map<string, string[]>> {
  const classes = new Map<string, string[]>()
  if (memberIds.length === 0) return classes
  const { rows } = await tx.execute<{ member_id: string; class_code: string }>(
    sql`select a.member_id, a.class_code
      from class_authorisation a
      join member m on m.school_id = a.school_id and m.id = a.member_id
      left join teacher_profile p on p.school_id = m.school_id and p.member_id = m.id
      join licence_class l on l.code = a.class_code
      where a.member_id in (${sql.join(
        memberIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
        and a.ended_on is null
        and m.status <> 'deactivated'
        and coalesce(p.employment_status, 'active') <> 'left'
        and (select c.valid_until from class_authorisation_check c
             where c.school_id = a.school_id and c.authorisation_id = a.id
             order by c.confirmed_at desc, c.id desc limit 1) >= ${today}::date
      order by l.sort_order`,
  )
  for (const r of rows) {
    classes.set(r.member_id, [
      ...(classes.get(r.member_id) ?? []),
      r.class_code,
    ])
  }
  return classes
}

export type ChangeNoticeError =
  | 'not_found'
  | 'stale'
  | 'not_started'
  | 'nothing_to_send'

type Actor = {
  readonly schoolId: string
  readonly actorMemberId: string
  readonly now: Date
}

async function recordEvent(tx: Tx, input: Actor, kind: ChangeNoticeEventKind) {
  await tx.insert(schoolEvent).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    kind,
    createdAt: input.now,
  })
}

// Locks the school, then reads the lines on the Oslo day of `now`.
async function locked(
  tx: Tx,
  input: Actor,
): Promise<Result<ChangeNoticeRead, 'not_found'>> {
  const lock = await lockLeaderContext(tx, input)
  if (!lock.ok) return err('not_found')
  return ok(
    await readChangeNoticeFacts(tx, {
      schoolId: input.schoolId,
      today: osloDay(input.now),
    }),
  )
}

// AC-2: the starting point, once.
export async function startChangeNotice(
  tx: Tx,
  input: Actor,
): Promise<Result<void, ChangeNoticeError>> {
  const read = await locked(tx, input)
  if (!read.ok) return read
  if (read.value.started) return err('stale')
  await tx.insert(changeNotice).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    kind: 'baseline',
    state: noticeState(read.value.facts),
    lines: { v: 1, lines: [] },
    createdAt: input.now,
  })
  await recordEvent(tx, input, 'change_notice_started')
  return ok()
}

// AC-8: "Skal ikke meldes", for a line on the list today.
export async function dismissChangeLine(
  tx: Tx,
  input: Actor & { readonly lineKey: string; readonly reason: string },
): Promise<Result<void, ChangeNoticeError>> {
  const read = await locked(tx, input)
  if (!read.ok) return read
  if (!read.value.started) return err('not_started')
  const line = read.value.pending.find(
    (l) => l.key === input.lineKey && l.kind !== 'manual',
  )
  if (!line) return err('stale')
  await tx.insert(changeNoticeEntry).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    kind: 'dismissal',
    lineKey: line.key,
    line: storedLine(line),
    text: input.reason,
    createdAt: input.now,
  })
  await recordEvent(tx, input, 'change_line_dismissed')
  return ok()
}

// AC-8 and AC-9: "Angre" on a dismissal, "Fjern" on a manual entry; only a pending one.
export async function removeChangeEntry(
  tx: Tx,
  input: Actor & { readonly entryId: string },
): Promise<Result<void, ChangeNoticeError>> {
  // Only the lock: a pending entry is deleted whatever the lines are now.
  const lock = await lockLeaderContext(tx, input)
  if (!lock.ok) return err('not_found')
  const deleted = await tx
    .delete(changeNoticeEntry)
    .where(
      and(
        eq(changeNoticeEntry.id, input.entryId),
        isNull(changeNoticeEntry.noticeId),
      ),
    )
    .returning({ kind: changeNoticeEntry.kind })
  const [row] = deleted
  if (!row) return err('stale')
  await recordEvent(
    tx,
    input,
    row.kind === 'dismissal' ? 'change_line_restored' : 'change_entry_removed',
  )
  return ok()
}

// AC-9: a change added by hand.
export async function addChangeEntry(
  tx: Tx,
  input: Actor & {
    readonly topic: ChangeEntryTopic
    readonly happenedOn: string
    readonly text: string
  },
): Promise<Result<void, ChangeNoticeError>> {
  const read = await locked(tx, input)
  if (!read.ok) return read
  if (!read.value.started) return err('not_started')
  await tx.insert(changeNoticeEntry).values({
    schoolId: input.schoolId,
    actorMemberId: input.actorMemberId,
    kind: 'manual',
    topic: input.topic,
    happenedOn: input.happenedOn,
    text: input.text,
    createdAt: input.now,
  })
  await recordEvent(tx, input, 'change_entry_added')
  return ok()
}

// AC-10: the letter is sent. The lines must be the ones the page showed (`linesKey`); the new row
// holds today's state, and exactly the entries counted in that key are attached.
export async function markChangeNoticeSent(
  tx: Tx,
  input: Actor & { readonly linesKey: string },
): Promise<Result<void, ChangeNoticeError>> {
  const read = await locked(tx, input)
  if (!read.ok) return read
  const notice = read.value
  if (!notice.started) return err('not_started')
  if (notice.linesKey !== input.linesKey) return err('stale')
  if (notice.pending.length === 0) return err('nothing_to_send')
  const [row] = await tx
    .insert(changeNotice)
    .values({
      schoolId: input.schoolId,
      actorMemberId: input.actorMemberId,
      kind: 'sent',
      state: noticeState(notice.facts),
      lines: { v: 1, lines: notice.pending },
      createdAt: input.now,
    })
    .returning({ id: changeNotice.id })
  if (!row) throw new Error('change notice: insert returned no row')
  const ids = notice.entries.map((e) => e.id)
  if (ids.length > 0) {
    await tx
      .update(changeNoticeEntry)
      .set({ noticeId: row.id })
      .where(
        and(
          inArray(changeNoticeEntry.id, ids),
          isNull(changeNoticeEntry.noticeId),
        ),
      )
  }
  await recordEvent(tx, input, 'change_notice_sent')
  return ok()
}
