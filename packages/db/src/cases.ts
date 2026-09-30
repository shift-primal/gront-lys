import {
  type CaseChange,
  type CaseEvent,
  type CasePatch,
  type CaseRow,
  type CaseSection,
  type CaseState,
  caseEventBodySchema,
  isEmptyChange,
  type Redaction,
} from '@gront-lys/core/cases'
import { err, ok, type Result } from '@gront-lys/core/result'
import { and, eq, sql } from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import {
  caseCounter,
  caseEvent,
  caseFile,
  casePerson,
  caseSection,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Every case row is written into the school the transaction is scoped to.
const currentSchool = sql<string>`app_school_id()`

const maxEvents = 200

type CaseFileRow = typeof caseFile.$inferSelect

export type StaleAnswer = {
  readonly stale: {
    readonly current: CaseState
    // What happened after the newest event the form had seen.
    readonly events: readonly CaseEvent[]
  }
}

function toCaseRow(row: CaseFileRow): CaseRow {
  return {
    id: row.id,
    type: row.type,
    number: row.number,
    title: row.title,
    stage: row.stage,
    step: row.step,
    severity: row.severity ?? undefined,
    ownerMemberId: row.ownerMemberId,
    classCode: row.classCode ?? undefined,
    dueOn: row.dueOn ?? undefined,
    closedAt: row.closedAt ?? undefined,
    version: row.version,
  }
}

function toSection(row: typeof caseSection.$inferSelect): CaseSection {
  return { key: row.sectionKey, content: row.content, version: row.version }
}

function toCaseEvent(row: typeof caseEvent.$inferSelect): CaseEvent {
  return {
    id: row.id,
    caseId: row.caseId,
    createdAt: row.createdAt,
    kind: row.kind,
    actor: row.actorMemberId
      ? { kind: 'member', memberId: row.actorMemberId }
      : { kind: 'system' },
    sectionKey: row.sectionKey ?? undefined,
    reason: row.reason ?? undefined,
    body: row.body ?? undefined,
    correctsEventId: row.correctsEventId ?? undefined,
    redaction:
      row.redactedAt && row.redactedByMemberId && row.redactionReason
        ? {
            at: row.redactedAt,
            byMemberId: row.redactedByMemberId,
            reason: row.redactionReason,
          }
        : undefined,
  }
}

// CasePatch uses `undefined` for "set to null"; Drizzle's `.set()` would skip it instead.
function caseColumns(patch: CasePatch): Partial<typeof caseFile.$inferInsert> {
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => [key, value ?? null]),
  )
}

// Inside the create transaction. The counter row lock serialises creates of one type in one
// school, and a rollback undoes the increment, so numbers have no gaps.
export async function nextCaseNumber(
  tx: Tx,
  input: { type: CaseFileRow['type'] },
): Promise<number> {
  const [row] = await tx
    .insert(caseCounter)
    .values({ schoolId: currentSchool, type: input.type, lastNumber: 1 })
    .onConflictDoUpdate({
      target: [caseCounter.schoolId, caseCounter.type],
      set: { lastNumber: sql`${caseCounter.lastNumber} + 1` },
    })
    .returning({ lastNumber: caseCounter.lastNumber })
  if (!row) throw new Error('case_counter returned no row')
  return row.lastNumber
}

export async function loadCase(
  tx: Tx,
  input: { caseId: string; lock?: boolean },
): Promise<Result<CaseState, 'not_found'>> {
  const query = tx.select().from(caseFile).where(eq(caseFile.id, input.caseId))
  const [row] = await (input.lock ? query.for('update') : query)
  if (!row) return err('not_found')
  const sections = await tx
    .select()
    .from(caseSection)
    .where(eq(caseSection.caseId, input.caseId))
    .orderBy(caseSection.sectionKey)
  const people = await tx
    .select({ memberId: casePerson.memberId, role: casePerson.role })
    .from(casePerson)
    .where(eq(casePerson.caseId, input.caseId))
    .orderBy(casePerson.createdAt, casePerson.id)
  return ok({
    case: toCaseRow(row),
    sections: sections.map(toSection),
    people,
  })
}

// The timeline in (created_at, id) order, after an event id when paging.
export async function listCaseEvents(
  tx: Tx,
  input: { caseId: string; afterEventId?: string; limit?: number },
): Promise<CaseEvent[]> {
  const limit = Math.min(Math.max(input.limit ?? maxEvents, 1), maxEvents)
  const after = input.afterEventId
    ? sql`(${caseEvent.createdAt}, ${caseEvent.id}) > (select e.created_at, e.id from case_event e where e.id = ${input.afterEventId})`
    : undefined
  const rows = await tx
    .select()
    .from(caseEvent)
    .where(and(eq(caseEvent.caseId, input.caseId), after))
    .orderBy(caseEvent.createdAt, caseEvent.id)
    .limit(limit)
  return rows.map(toCaseEvent)
}

export function eventsSince(
  tx: Tx,
  input: { caseId: string; seenEventId: string },
): Promise<CaseEvent[]> {
  return listCaseEvents(tx, {
    caseId: input.caseId,
    afterEventId: input.seenEventId,
  })
}

type Applied = { case?: CaseRow; section?: CaseSection }

// Only for changes that passed every check. The section write comes first, so a lost race
// for a first save writes nothing. A constraint error here is a bug, so it throws.
async function applyCaseChange(
  tx: Tx,
  caseId: string,
  change: CaseChange,
  number?: number,
): Promise<Result<Applied, 'stale' | 'id_taken'>> {
  if (isEmptyChange(change)) return ok({})
  let section: CaseSection | undefined
  let patched: CaseRow | undefined
  if (change.insert) {
    if (number === undefined) throw new Error('a new case needs its number')
    await tx
      .insert(caseFile)
      .values({ ...change.insert, number, schoolId: currentSchool })
  }
  if (change.section) {
    const { key, content, expectedVersion } = change.section
    const [row] =
      expectedVersion === undefined
        ? await tx
            .insert(caseSection)
            .values({
              schoolId: currentSchool,
              caseId,
              sectionKey: key,
              content,
            })
            .onConflictDoNothing({
              target: [
                caseSection.schoolId,
                caseSection.caseId,
                caseSection.sectionKey,
              ],
            })
            .returning()
        : await tx
            .update(caseSection)
            .set({ content })
            .where(
              and(
                eq(caseSection.caseId, caseId),
                eq(caseSection.sectionKey, key),
                eq(caseSection.version, expectedVersion),
              ),
            )
            .returning()
    if (!row) return err('stale')
    section = toSection(row)
  }
  if (change.patch) {
    const [row] = await tx
      .update(caseFile)
      .set(caseColumns(change.patch.values))
      .where(
        and(
          eq(caseFile.id, caseId),
          eq(caseFile.version, change.patch.expectedVersion),
        ),
      )
      .returning()
    // updateCase compared the version under the row lock, so this cannot miss.
    if (!row) throw new Error('case patch missed its row')
    patched = toCaseRow(row)
  }
  if (change.addPeople?.length) {
    await tx.insert(casePerson).values(
      change.addPeople.map((p) => ({
        ...p,
        caseId,
        schoolId: currentSchool,
      })),
    )
  }
  for (const person of change.removePeople ?? []) {
    await tx
      .delete(casePerson)
      .where(
        and(
          eq(casePerson.caseId, caseId),
          eq(casePerson.memberId, person.memberId),
          eq(casePerson.role, person.role),
        ),
      )
  }
  if (change.events.length > 0) {
    const inserted = await tx
      .insert(caseEvent)
      .values(
        change.events.map(({ actor, kind, body, ...event }) => {
          caseEventBodySchema.parse({ kind, body })
          return {
            ...event,
            kind,
            body,
            caseId,
            schoolId: currentSchool,
            actorKind: actor.kind,
            actorMemberId: actor.kind === 'member' ? actor.memberId : undefined,
          }
        }),
      )
      // A note or entry carries the form's id; a repeat hits it here.
      .onConflictDoNothing({ target: caseEvent.id })
      .returning({ id: caseEvent.id })
    if (inserted.length < change.events.length) return err('id_taken')
  }
  await notifyCase(tx, caseId)
  return ok({ case: patched, section })
}

type Created = { caseId: string; number: number; replayed: boolean }

async function replayedCreate(
  tx: Tx,
  input: { id: string; type: CaseFileRow['type'] },
): Promise<Result<Created, 'id_conflict'> | undefined> {
  const [found] = await tx
    .select({ type: caseFile.type, number: caseFile.number })
    .from(caseFile)
    .where(eq(caseFile.id, input.id))
  if (!found) return undefined
  return found.type === input.type
    ? ok({ caseId: input.id, number: found.number, replayed: true })
    : err('id_conflict')
}

// Inside withSchool or withSchoolJob. Every check runs before the first write, since
// withSchool commits whatever its callback returns, errors included.
export async function createCaseRecord<E>(
  tx: Tx,
  input: {
    id: string
    type: CaseFileRow['type']
    build: () => Result<CaseChange, E>
  },
): Promise<Result<Created, E | 'id_conflict'>> {
  const earlier = await replayedCreate(tx, input)
  if (earlier) return earlier
  const change = input.build()
  if (!change.ok) return change
  try {
    // A savepoint, so a lost race undoes the number too and the transaction carries on.
    const number = await tx.transaction(async (sp) => {
      const next = await nextCaseNumber(sp, { type: input.type })
      await applyCaseChange(sp, input.id, change.value, next)
      return next
    })
    return ok({ caseId: input.id, number, replayed: false })
  } catch (error) {
    const constraint = mapConstraintError(error)
    if (constraint.constraint !== 'case_file_pkey') throw error
    // The same create committed first, or the id is taken in a school we cannot see.
    return (await replayedCreate(tx, input)) ?? err('id_conflict')
  }
}

export type Replay = {
  // The id the form made for a note or entry.
  readonly id: string
  readonly kind: 'note_added' | 'entry_added'
}

async function replayedWrite(
  tx: Tx,
  caseId: string,
  replay: Replay,
): Promise<
  Result<{ case: CaseRow; replayed: true }, 'id_conflict'> | undefined
> {
  const [found] = await tx
    .select({ caseId: caseEvent.caseId, kind: caseEvent.kind })
    .from(caseEvent)
    .where(eq(caseEvent.id, replay.id))
  if (!found) return undefined
  if (found.caseId !== caseId || found.kind !== replay.kind) {
    return err('id_conflict')
  }
  const state = await loadCase(tx, { caseId })
  if (!state.ok) throw new Error('an event without its case')
  return ok({ case: state.value.case, replayed: true })
}

function isStale(state: CaseState, change: CaseChange): boolean {
  if (change.patch && change.patch.expectedVersion !== state.case.version) {
    return true
  }
  const section = change.section
  if (!section) return false
  const current = state.sections.find((s) => s.key === section.key)
  return current?.version !== section.expectedVersion
}

export async function updateCase<E>(
  tx: Tx,
  input: {
    caseId: string
    // The newest event the form loaded, for the "what changed" answer.
    seenEventId: string
    replay?: Replay
    act: (state: CaseState) => Result<CaseChange, E>
  },
): Promise<
  Result<
    { case: CaseRow; section?: CaseSection; replayed: boolean },
    E | 'not_found' | 'id_conflict' | StaleAnswer
  >
> {
  // A repeat answers with the first result before any other check, even on a closed case.
  if (input.replay) {
    const earlier = await replayedWrite(tx, input.caseId, input.replay)
    if (earlier) return earlier
  }
  // The row lock makes writes to one case run one at a time.
  const state = await loadCase(tx, { caseId: input.caseId, lock: true })
  if (!state.ok) return state
  const change = input.act(state.value)
  if (!change.ok) return change

  const stale = async (): Promise<{ ok: false; error: StaleAnswer }> => {
    const current = await loadCase(tx, { caseId: input.caseId })
    if (!current.ok) throw new Error('case vanished under its own lock')
    const events = await eventsSince(tx, input)
    return { ok: false, error: { stale: { current: current.value, events } } }
  }
  if (isStale(state.value, change.value)) return stale()

  const applied = await applyCaseChange(tx, input.caseId, change.value)
  if (!applied.ok) {
    if (applied.error === 'stale') return stale()
    // Only a note or entry has its own id, and nothing else was written with it.
    const earlier = input.replay
      ? await replayedWrite(tx, input.caseId, input.replay)
      : undefined
    return earlier ?? err('id_conflict')
  }
  return ok({
    case: applied.value.case ?? state.value.case,
    section: applied.value.section,
    replayed: false,
  })
}

// Ids and a kind only, never a title, text or name.
function notifyCase(tx: Tx, caseId: string): Promise<unknown> {
  return tx.execute(
    sql`select pg_notify('school_events', json_build_object('schoolId', app_school_id(), 'kind', 'case', 'id', ${caseId}::uuid)::text)`,
  )
}

// Removes an event's text and leaves a marker; also on a closed or cancelled case.
export async function redactEvent<E>(
  tx: Tx,
  input: {
    eventId: string
    act: (event: CaseEvent) => Result<Redaction, E>
  },
): Promise<Result<CaseEvent, E | 'not_found'>> {
  const [row] = await tx
    .select()
    .from(caseEvent)
    .where(eq(caseEvent.id, input.eventId))
    .for('update')
  if (!row) return err('not_found')
  const redaction = input.act(toCaseEvent(row))
  if (!redaction.ok) return redaction
  const { at, byMemberId, reason, clearsBody } = redaction.value
  const [updated] = await tx
    .update(caseEvent)
    .set({
      redactedAt: at,
      redactedByMemberId: byMemberId,
      redactionReason: reason,
      reason: null,
      ...(clearsBody ? { body: null } : {}),
    })
    .where(eq(caseEvent.id, input.eventId))
    .returning()
  if (!updated) throw new Error('redaction missed its locked event')
  await notifyCase(tx, updated.caseId)
  return ok(toCaseEvent(updated))
}
