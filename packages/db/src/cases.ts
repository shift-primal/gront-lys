import {
  type AccessActor,
  type AccessError,
  type CaseAction,
  type CaseTarget,
  type CaseView,
  type ChangeableField,
  can,
  canChange,
  canSpawn,
  caseTarget,
  caseView,
  type ShareEvent,
  type SpawnError,
  sharedEntryIds,
  timelineActor,
  type ViewEvent,
} from '@gront-lys/core/access'
import {
  type CaseChange,
  type CaseEvent,
  type CasePatch,
  type CaseRow,
  type CaseSection,
  type CaseState,
  type CaseTrail,
  caseEventBodySchema,
  caseTrail,
  caseTypeOf,
  defaultOwnerOf,
  isEmptyChange,
  type Redaction,
  readsTrail,
  trailEventKinds,
} from '@gront-lys/core/cases'
import { err, ok, type Result } from '@gront-lys/core/result'
import type { DeputyArea } from '@gront-lys/core/tenancy'
import { and, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm'
import { listCaseLinks, writeCaseLink } from './case-links.ts'
import { mapConstraintError } from './errors.ts'
import { activeLeaderId } from './people.ts'
import {
  caseCounter,
  caseEvent,
  caseFile,
  casePerson,
  caseSection,
  licenceClass,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Every case row is written into the school the transaction is scoped to.
const currentSchool = sql<string>`app_school_id()`

const maxEvents = 200

type CaseFileRow = typeof caseFile.$inferSelect

// Only ever through caseView, so a stale form never learns what its reader may not (AC-14).
export type StaleAnswer = {
  readonly stale: {
    readonly current: CaseView
    // What happened after the newest event the form had seen.
    readonly events: readonly ViewEvent[]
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
    category: row.category ?? undefined,
    closedAt: row.closedAt ?? undefined,
    audience: row.audience,
    version: row.version,
  }
}

function toSection(row: typeof caseSection.$inferSelect): CaseSection {
  return { key: row.sectionKey, content: row.content, version: row.version }
}

// One `case_event` row as core reads it; `case-entries.ts` reads them too.
export function toCaseEvent(row: typeof caseEvent.$inferSelect): CaseEvent {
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

const caseFileColumns = getTableColumns(caseFile)

// CasePatch uses `undefined` for "set to null"; Drizzle's `.set()` would skip it instead. A not
// null column (title, stage, step, owner, audience) set to `undefined` is left out, never a null
// the database refuses (issue 161).
export function caseColumns(
  patch: CasePatch,
): Partial<typeof caseFile.$inferInsert> {
  return Object.fromEntries(
    Object.entries(patch).flatMap(([key, value]): [string, unknown][] =>
      value !== undefined
        ? [[key, value]]
        : caseFileColumns[key as keyof typeof caseFileColumns].notNull
          ? []
          : [[key, null]],
    ),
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

// The deputy area of a class, if it has one. A code that is no class is `invalid_class`, an
// expected mistake, rather than the foreign key error the write would throw.
export async function areaOf(
  tx: Tx,
  classCode: string | undefined,
): Promise<Result<DeputyArea | undefined, 'invalid_class'>> {
  if (classCode === undefined) return ok(undefined)
  const [row] = await tx
    .select({ area: licenceClass.deputyArea })
    .from(licenceClass)
    .where(eq(licenceClass.code, classCode))
  return row ? ok(row.area ?? undefined) : err('invalid_class')
}

// A case by its type and number, on `case_file_number_unique`. A case the member cannot see
// is none, through RLS, the same as one that does not exist (spec 0007, AC-9).
export async function findCaseByReference(
  tx: Tx,
  input: { type: CaseFileRow['type']; number: number },
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: caseFile.id })
    .from(caseFile)
    .where(
      and(eq(caseFile.type, input.type), eq(caseFile.number, input.number)),
    )
  return row?.id
}

// A case the member cannot see is `not_found` here, through RLS (spec 0004).
export async function loadCase(
  tx: Tx,
  input: { caseId: string; lock?: boolean },
): Promise<Result<CaseState, 'not_found'>> {
  const query = tx
    .select({ row: caseFile, area: licenceClass.deputyArea })
    .from(caseFile)
    .leftJoin(licenceClass, eq(licenceClass.code, caseFile.classCode))
    .where(eq(caseFile.id, input.caseId))
  const [found] = await (input.lock
    ? query.for('update', { of: caseFile })
    : query)
  if (!found) return err('not_found')
  const { row } = found
  const area = found.area ?? undefined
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
  const current = toCaseRow(row)
  const trail = readsTrail(caseTypeOf(current.type))
    ? await loadTrail(tx, current)
    : undefined
  return ok({
    case: current,
    area,
    sections: sections.map(toSection),
    people,
    ...(trail ? { trail } : {}),
  })
}

// Where a case has been (spec 0021, AC-7), for a type whose rules read it: its section saves and
// moves in timeline order, reading only each event's kind, section and steps (never a section's
// content), folded by core's `caseTrail`. The order is the timeline's own `(created_at, id)`, which
// the case row lock keeps in insert order; no clock value is compared.
async function loadTrail(
  tx: Tx,
  current: Pick<CaseRow, 'id' | 'step'>,
): Promise<CaseTrail> {
  const rows = await tx
    .select({
      kind: caseEvent.kind,
      sectionKey: caseEvent.sectionKey,
      from: sql<string | null>`${caseEvent.body} ->> 'from'`,
      to: sql<string | null>`${caseEvent.body} ->> 'to'`,
    })
    .from(caseEvent)
    .where(
      and(
        eq(caseEvent.caseId, current.id),
        inArray(caseEvent.kind, [...trailEventKinds]),
      ),
    )
    .orderBy(caseEvent.createdAt, caseEvent.id)
  return caseTrail(
    rows.map((r) => ({
      kind: r.kind,
      sectionKey: r.sectionKey ?? undefined,
      from: r.from ?? undefined,
      to: r.to ?? undefined,
    })),
    current.step,
  )
}

export type AccessFacts = {
  readonly shareEvents: readonly ShareEvent[]
  readonly everPersonIds: readonly string[]
  // The other end of each link the member sees, so a link event to a hidden case is dropped.
  readonly linkedCaseIds: readonly string[]
}

// What caseView needs beyond a page of events: every share in timeline order, and everyone
// who has ever been on the case (so removing a reporter never unmasks them), and the cases this
// one links to that the member can see (spec 0019, AC-9).
export async function loadAccessFacts(
  tx: Tx,
  input: { caseId: string },
): Promise<AccessFacts> {
  const shares = await tx
    .select({ kind: caseEvent.kind, body: caseEvent.body })
    .from(caseEvent)
    .where(
      and(
        eq(caseEvent.caseId, input.caseId),
        inArray(caseEvent.kind, ['entry_shared', 'entry_unshared']),
      ),
    )
    .orderBy(caseEvent.createdAt, caseEvent.id)
  const people = await tx.execute<{ member_id: string }>(
    sql`select member_id from case_person where case_id = ${input.caseId}
        union
        select (body ->> 'memberId')::uuid from case_event
        where case_id = ${input.caseId} and kind = 'person_added'`,
  )
  return {
    shareEvents: shares.flatMap(({ kind, body }): ShareEvent[] =>
      (kind === 'entry_shared' || kind === 'entry_unshared') &&
      typeof body?.entryEventId === 'string'
        ? [{ kind, entryEventId: body.entryEventId }]
        : [],
    ),
    everPersonIds: people.rows.map((r) => r.member_id),
    linkedCaseIds: (await listCaseLinks(tx, { caseId: input.caseId })).map(
      (link) => link.caseId,
    ),
  }
}

async function viewOf(
  tx: Tx,
  actor: AccessActor,
  state: CaseState,
  events: readonly CaseEvent[],
): Promise<CaseView> {
  const facts = await loadAccessFacts(tx, { caseId: state.case.id })
  return caseView(actor, { state, events, ...facts })
}

// The only way a server function reads a case: the spine, and only the sections, people and
// events the actor may read (spec 0004, AC-14).
export type CaseReading = CaseView & {
  // The case's full target, every person included, for checks a page runs before it offers an
  // action (`canSpawn`, spec 0019 AC-10). Never sent to the browser.
  readonly target: CaseTarget
  // Pass as `afterEventId` for the next page; none when the timeline is done.
  readonly nextAfterEventId: string | undefined
  // Newest first only: pass as `beforeEventId` for the older lines ("Vis eldre", spec 0007).
  readonly nextBeforeEventId: string | undefined
  // The case's first event, through the same view, for "reported by and when" (spec 0007).
  // First page only: none when paging on from an event.
  readonly created: ViewEvent | undefined
  // With `withEntries`: every entry of every entries section the actor may read, oldest first,
  // through the same view (spec 0018, AC-7, AC-15), whatever page of the timeline this is.
  readonly entries: readonly ViewEvent[]
  // The entries shared now (latest share event wins).
  readonly sharedEntryIds: ReadonlySet<string>
}

// Every entry of a case, oldest first (spec 0003: entries are events, never rows).
async function listEntryEvents(tx: Tx, caseId: string): Promise<CaseEvent[]> {
  const rows = await tx
    .select()
    .from(caseEvent)
    .where(and(eq(caseEvent.caseId, caseId), eq(caseEvent.kind, 'entry_added')))
    .orderBy(caseEvent.createdAt, caseEvent.id)
  return rows.map(toCaseEvent)
}

// One event of a case by its id, for a correction or a share; none when it is not this case's.
export async function findCaseEvent(
  tx: Tx,
  input: { caseId: string; eventId: string },
): Promise<CaseEvent | undefined> {
  const [row] = await tx
    .select()
    .from(caseEvent)
    .where(
      and(eq(caseEvent.id, input.eventId), eq(caseEvent.caseId, input.caseId)),
    )
  return row ? toCaseEvent(row) : undefined
}

export async function readCase(
  tx: Tx,
  input: {
    caseId: string
    actor: AccessActor
    afterEventId?: string
    // With `newestFirst`: the page of events older than this one.
    beforeEventId?: string
    newestFirst?: boolean
    limit?: number
    withEntries?: boolean
  },
): Promise<Result<CaseReading, 'not_found'>> {
  const state = await loadCase(tx, { caseId: input.caseId })
  if (!state.ok) return state
  const limit = Math.min(Math.max(input.limit ?? maxEvents, 1), maxEvents)
  const facts = await loadAccessFacts(tx, { caseId: input.caseId })
  const view = (events: readonly CaseEvent[]) =>
    caseView(input.actor, { state: state.value, events, ...facts })
  const entries = input.withEntries
    ? view(await listEntryEvents(tx, input.caseId)).events
    : []
  const shared = sharedEntryIds(facts.shareEvents)
  const newestFirst = input.newestFirst ?? false
  let cursor = newestFirst ? input.beforeEventId : input.afterEventId
  const [first] = cursor
    ? []
    : await listCaseEvents(tx, { caseId: input.caseId, limit: 1 })
  // The page limit counts events the actor may read, so hidden ones never cut a page short.
  let shown: readonly ViewEvent[] = []
  for (;;) {
    const page = await listCaseEvents(tx, {
      caseId: input.caseId,
      ...(newestFirst
        ? { beforeEventId: cursor, newestFirst }
        : { afterEventId: cursor }),
      limit: maxEvents,
    })
    shown = [...shown, ...view(page).events]
    const last = page.at(-1)
    if (shown.length >= limit || !last || page.length < maxEvents) {
      const events = shown.slice(0, limit)
      const more = shown.length > limit || page.length === maxEvents
      const next = more ? events.at(-1)?.id : undefined
      return ok({
        ...view([]),
        target: caseTarget(state.value),
        events,
        nextAfterEventId: newestFirst ? undefined : next,
        nextBeforeEventId: newestFirst ? next : undefined,
        created: first ? view([first]).events[0] : undefined,
        entries,
        sharedEntryIds: shared,
      })
    }
    cursor = last.id
  }
}

// The timeline in (created_at, id) order, after an event id when paging; or newest first,
// before an event id.
export async function listCaseEvents(
  tx: Tx,
  input: {
    caseId: string
    afterEventId?: string
    beforeEventId?: string
    newestFirst?: boolean
    limit?: number
  },
): Promise<CaseEvent[]> {
  const limit = Math.min(Math.max(input.limit ?? maxEvents, 1), maxEvents)
  const position = sql`(${caseEvent.createdAt}, ${caseEvent.id})`
  const at = (id: string) =>
    sql`(select e.created_at, e.id from case_event e where e.id = ${id})`
  const after = input.afterEventId
    ? sql`${position} > ${at(input.afterEventId)}`
    : undefined
  const before = input.beforeEventId
    ? sql`${position} < ${at(input.beforeEventId)}`
    : undefined
  const rows = await tx
    .select()
    .from(caseEvent)
    .where(and(eq(caseEvent.caseId, input.caseId), after, before))
    .orderBy(
      ...(input.newestFirst
        ? [desc(caseEvent.createdAt), desc(caseEvent.id)]
        : [caseEvent.createdAt, caseEvent.id]),
    )
    .limit(limit)
  return rows.map(toCaseEvent)
}

// What happened after the newest event a form had seen, oldest first. A seen id that is no
// event of this case counts as none, so every event is new rather than none. Past the cap it
// keeps the newest: the page reloads the full timeline, and the next form must see the latest.
export async function eventsSince(
  tx: Tx,
  input: { caseId: string; seenEventId?: string },
): Promise<CaseEvent[]> {
  const seen = input.seenEventId
  const known = seen
    ? (
        await tx
          .select({ id: caseEvent.id })
          .from(caseEvent)
          .where(
            and(eq(caseEvent.id, seen), eq(caseEvent.caseId, input.caseId)),
          )
      ).length > 0
    : false
  const newest = await listCaseEvents(tx, {
    caseId: input.caseId,
    afterEventId: known ? seen : undefined,
    newestFirst: true,
  })
  return newest.reverse()
}

type Applied = { case?: CaseRow; sections?: readonly CaseSection[] }

// Only for changes that passed every check. New people come before the sections: a section's RLS
// policy needs its case visible, and for a teacher who reports, the reporter row is what makes
// it visible (spec 0007). No change adds people to an existing case together with a section, so
// a lost race for a first save still writes nothing. A constraint error here is a bug, so it throws.
async function applyCaseChange(
  tx: Tx,
  caseId: string,
  change: CaseChange,
  number?: number,
): Promise<Result<Applied, 'stale' | 'id_taken'>> {
  if (isEmptyChange(change)) return ok({})
  // One key at most once (CaseChange): a second write of a key would read as stale.
  const keys = new Set((change.sections ?? []).map((s) => s.key))
  if (keys.size !== (change.sections ?? []).length) {
    throw new Error('a case change saves one section twice')
  }
  const sections: CaseSection[] = []
  let patched: CaseRow | undefined
  if (change.insert) {
    if (number === undefined) throw new Error('a new case needs its number')
    await tx
      .insert(caseFile)
      .values({ ...change.insert, number, schoolId: currentSchool })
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
  for (const { key, content, expectedVersion } of change.sections ?? []) {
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
    sections.push(toSection(row))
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
  let idTaken = false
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
    idTaken = inserted.length < change.events.length
  }
  // Links after the case row and its people (spec 0019, AC-9), since the link's policy needs
  // both ends visible. A hidden end here is a bug: the caller loaded it under RLS first.
  for (const link of change.links ?? []) {
    const linked = await writeCaseLink(tx, link)
    if (!linked.ok) throw new Error('a checked link found a hidden end')
  }
  // People leave last: a member who removes their own place (the controller closing a follow up,
  // spec 0019 AC-6) may no longer see the case, and its events' RLS needs it visible.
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
  if (idTaken) return err('id_taken')
  await notifyCase(tx, caseId)
  for (const link of change.links ?? []) {
    const other = link.fromCaseId === caseId ? link.toCaseId : link.fromCaseId
    await notifyCase(tx, other)
  }
  return ok({ case: patched, sections })
}

// `applyCaseChange` in a savepoint, so a refused change (a taken event id, a lost first save)
// undoes what it wrote before the refusal: the caller answers with the refusal, and
// `withSchool` would commit the rest (issue 164).
async function applyWhole(
  tx: Tx,
  caseId: string,
  change: CaseChange,
): Promise<Result<Applied, 'stale' | 'id_taken'>> {
  let refused: Result<Applied, 'stale' | 'id_taken'> | undefined
  try {
    return await tx.transaction(async (sp) => {
      const applied = await applyCaseChange(sp, caseId, change)
      if (applied.ok) return applied
      refused = applied
      throw new Error(`case change came back ${applied.error}`)
    })
  } catch (error) {
    if (refused) return refused
    throw error
  }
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
// With a `source` ("Opprett tiltak", spec 0019 AC-10): the source is locked and loaded first (a
// hidden one is `not_found`), then `canSpawn` runs on its full target (`forbidden`, then
// `cannot_spawn`), all before the number, so a refusal takes none. The change's `links` may only
// join the new case to that source; a replay answers before any of it and writes no second link.
export async function createCaseRecord<E>(
  tx: Tx,
  input: {
    id: string
    type: CaseFileRow['type']
    actor: AccessActor
    source?: { readonly caseId: string }
    // Gets the locked source, so it may read what the create depends on under that lock (a
    // meeting's decisions, spec 0020 AC-9); may be async for that read.
    build: (
      source: CaseState | undefined,
    ) => Result<CaseChange, E> | Promise<Result<CaseChange, E>>
  },
): Promise<
  Result<
    Created,
    E | 'id_conflict' | 'invalid_class' | 'not_found' | AccessError | SpawnError
  >
> {
  const earlier = await replayedCreate(tx, input)
  if (earlier) return earlier
  const actor = input.actor
  let locked: CaseState | undefined
  if (input.source) {
    // A closed school's transaction is read only, where even the row lock fails (25006).
    if (isReadOnly(actor)) return err('read_only')
    const source = await loadCase(tx, {
      caseId: input.source.caseId,
      lock: true,
    })
    if (!source.ok) return source
    const spawn = canSpawn(actor, caseTarget(source.value), input.type)
    if (!spawn.ok) return spawn
    locked = source.value
  }
  const change = await input.build(locked)
  if (!change.ok) return change
  const insert = change.value.insert
  if (!insert) throw new Error('a create without its case')
  for (const link of change.value.links ?? []) {
    if (
      link.fromCaseId !== input.id ||
      link.toCaseId !== input.source?.caseId
    ) {
      throw new Error('a create links a case it did not check')
    }
    assertActor(actor, link.events)
  }
  // A member creates as its reporter, which is also what lets them see the case they made.
  if (
    actor.kind === 'member' &&
    !change.value.addPeople?.some(
      (p) => p.memberId === actor.memberId && p.role === 'reporter',
    )
  ) {
    throw new Error('a member creates a case as its reporter')
  }
  // The type's default owner (spec 0003, AC-3; spec 0019, AC-2): the creator for a type that
  // says so, else the active faglig leder, else the creator.
  const def = caseTypeOf(input.type)
  const defaultOwner = defaultOwnerOf(def, {
    activeLeaderId:
      def.defaultOwner === 'creator' ? undefined : await activeLeaderId(tx),
    reporterMemberId: actor.kind === 'member' ? actor.memberId : undefined,
  })
  const area = await areaOf(tx, insert.classCode)
  if (!area.ok) return area
  // Before the number, so a refused create takes none.
  const allowed = can(actor, {
    kind: 'create',
    type: input.type,
    audience: insert.audience,
    area: area.value,
    ownerIsDefault: insert.ownerMemberId === defaultOwner,
    category: insert.category,
  })
  if (!allowed.ok) return allowed
  try {
    // A savepoint, so a lost race undoes the number too and the transaction carries on.
    const number = await tx.transaction(async (sp) => {
      const next = await nextCaseNumber(sp, { type: input.type })
      // A new case has no row to be stale against and no event with its own id, so either
      // error here is a bug.
      const applied = await applyCaseChange(sp, input.id, change.value, next)
      if (!applied.ok) throw new Error(`a create came back ${applied.error}`)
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
  // The id the form made for a note, an entry or a read receipt (spec 0020, AC-11).
  readonly id: string
  readonly kind: 'note_added' | 'entry_added' | 'minutes_read'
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
  return (change.sections ?? []).some(
    (section) =>
      state.sections.find((s) => s.key === section.key)?.version !==
      section.expectedVersion,
  )
}

function isReadOnly(actor: AccessActor): boolean {
  return actor.kind === 'member' && actor.access === 'read_only'
}

// The timeline records the actor the check ran for, never another (a bug, so it throws).
function assertActor(actor: AccessActor, events: CaseChange['events']): void {
  const expected = timelineActor(actor)
  const other = events.some((e) =>
    e.actor.kind === 'member'
      ? expected.kind !== 'member' || e.actor.memberId !== expected.memberId
      : expected.kind !== 'system',
  )
  if (other) throw new Error('the change was built for another actor')
}

// The action a server function declares for `updateCase`. A class move names the new class;
// `updateCase` reads its area.
export type CaseActionInput =
  | Exclude<CaseAction, { key: 'changeClass' | 'changeFields' }>
  | { readonly key: 'changeClass'; readonly toClassCode?: string }
  | {
      readonly key: 'changeFields'
      readonly fields: readonly ChangeableField[]
      readonly toClassCode?: string
    }

function withArea(
  action: CaseActionInput,
  toArea: DeputyArea | undefined,
): CaseAction {
  if (action.key === 'changeClass') return { key: action.key, toArea }
  if (action.key === 'changeFields') {
    return { key: action.key, fields: action.fields, toArea }
  }
  return action
}

export async function updateCase<E>(
  tx: Tx,
  input: {
    caseId: string
    // The newest event the form loaded, for the "what changed" answer; none when the viewer
    // could read no event, and then every event counts as new.
    seenEventId?: string
    replay?: Replay
    actor: AccessActor
    action: CaseActionInput
    // Runs after `can`, so facts it reads (a member's status) stay hidden from who may not act.
    act: (
      state: CaseState,
    ) => Result<CaseChange, E> | Promise<Result<CaseChange, E>>
  },
): Promise<
  Result<
    { case: CaseRow; sections?: readonly CaseSection[]; replayed: boolean },
    | E
    | 'not_found'
    | 'id_conflict'
    | 'invalid_class'
    | AccessError
    | StaleAnswer
  >
> {
  // A repeat answers with the first result before any other check, even on a closed case.
  if (input.replay) {
    const earlier = await replayedWrite(tx, input.caseId, input.replay)
    if (earlier) return earlier
  }
  // A closed school's transaction is read only, where even the row lock fails (25006).
  if (isReadOnly(input.actor)) return err('read_only')
  // The row lock makes writes to one case run one at a time. A hidden case is not_found here.
  const state = await loadCase(tx, { caseId: input.caseId, lock: true })
  if (!state.ok) return state
  const target = caseTarget(state.value)
  const toClassCode =
    'toClassCode' in input.action ? input.action.toClassCode : undefined
  const toArea = await areaOf(tx, toClassCode)
  if (!toArea.ok) return toArea
  const allowed = can(input.actor, {
    kind: 'case',
    target,
    ...withArea(input.action, toArea.value),
  })
  if (!allowed.ok) return allowed
  const change = await input.act(state.value)
  if (!change.ok) return change
  assertActor(input.actor, change.value.events)
  // A link on an existing case needs both ends locked and checked (#27); only a create links now.
  if (change.value.links?.length) throw new Error('updateCase writes no links')
  // What the change really does must pass too, event by event, with the class it really
  // moves to rather than the one declared.
  const patch = change.value.patch?.values
  const movedArea =
    patch && 'classCode' in patch ? await areaOf(tx, patch.classCode) : toArea
  if (!movedArea.ok) return movedArea
  const really = canChange(input.actor, target, change.value, movedArea.value)
  if (!really.ok) return really

  const stale = async (): Promise<{ ok: false; error: StaleAnswer }> => {
    const current = await loadCase(tx, { caseId: input.caseId })
    if (!current.ok) throw new Error('case vanished under its own lock')
    const events = await eventsSince(tx, input)
    const view = await viewOf(tx, input.actor, current.value, events)
    return {
      ok: false,
      error: { stale: { current: view, events: view.events } },
    }
  }
  if (isStale(state.value, change.value)) return stale()

  const applied = await applyWhole(tx, input.caseId, change.value)
  if (!applied.ok) {
    if (applied.error === 'stale') return stale()
    // `id_taken`: only a note, entry or receipt has its own id. Whatever came with it (a move's
    // patch, say) rolled back with the savepoint, so a replay answers from what is stored.
    const earlier = input.replay
      ? await replayedWrite(tx, input.caseId, input.replay)
      : undefined
    return earlier ?? err('id_conflict')
  }
  return ok({
    case: applied.value.case ?? state.value.case,
    sections: applied.value.sections,
    replayed: false,
  })
}

// Ids and a kind only, never a title, text or name.
function notifyCase(tx: Tx, caseId: string): Promise<unknown> {
  return tx.execute(
    sql`select pg_notify('school_events', json_build_object('schoolId', app_school_id(), 'kind', 'case', 'id', ${caseId}::uuid)::text)`,
  )
}

// Removes an event's text and leaves a marker; also on a closed or cancelled case. It locks the
// event row only, not the case: a redaction writes nothing on the case and turns on the role
// alone (the faglig leder), so a case change meanwhile cannot make it wrong, and the event lock
// runs two redactions of one event one after the other.
export async function redactEvent<E>(
  tx: Tx,
  input: {
    caseId: string
    eventId: string
    actor: AccessActor
    act: (event: CaseEvent) => Result<Redaction, E>
  },
): Promise<Result<CaseEvent, E | 'not_found' | AccessError>> {
  if (isReadOnly(input.actor)) return err('read_only')
  const state = await loadCase(tx, { caseId: input.caseId })
  if (!state.ok) return state
  const [row] = await tx
    .select()
    .from(caseEvent)
    .where(eq(caseEvent.id, input.eventId))
    .for('update')
  if (!row || row.caseId !== input.caseId) return err('not_found')
  const allowed = can(input.actor, {
    kind: 'case',
    target: caseTarget(state.value),
    key: 'redact',
  })
  if (!allowed.ok) return allowed
  const redaction = input.act(toCaseEvent(row))
  if (!redaction.ok) return redaction
  const { at, byMemberId, reason, clearsBody } = redaction.value
  if (input.actor.kind !== 'member' || byMemberId !== input.actor.memberId) {
    throw new Error('the redaction was built for another actor')
  }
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
