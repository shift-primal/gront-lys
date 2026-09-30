import {
  type CaseChange,
  type CasePatch,
  type CaseRow,
  type CaseState,
  caseEventBodySchema,
  isEmptyChange,
} from '@gront-lys/core/cases'
import { err, ok, type Result } from '@gront-lys/core/result'
import { eq, sql } from 'drizzle-orm'
import { caseCounter, caseEvent, caseFile, casePerson } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// Every case row is written into the school the transaction is scoped to.
const currentSchool = sql<string>`app_school_id()`

type CaseFileRow = typeof caseFile.$inferSelect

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
  const people = await tx
    .select({ memberId: casePerson.memberId, role: casePerson.role })
    .from(casePerson)
    .where(eq(casePerson.caseId, input.caseId))
    .orderBy(casePerson.createdAt, casePerson.id)
  return ok({ case: toCaseRow(row), sections: [], people })
}

// Only for changes that passed every check. A constraint error here is a bug, so it throws.
async function applyCaseChange(
  tx: Tx,
  caseId: string,
  change: CaseChange,
  number?: number,
): Promise<void> {
  if (isEmptyChange(change)) return
  if (change.insert) {
    if (number === undefined) throw new Error('a new case needs its number')
    await tx
      .insert(caseFile)
      .values({ ...change.insert, number, schoolId: currentSchool })
  }
  if (change.patch) {
    const updated = await tx
      .update(caseFile)
      .set(caseColumns(change.patch.values))
      .where(eq(caseFile.id, caseId))
      .returning({ id: caseFile.id })
    if (updated.length !== 1) throw new Error('case patch missed its row')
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
  if (change.events.length > 0) {
    await tx.insert(caseEvent).values(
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
  }
  // Ids and a kind only, never a title, text or name.
  await tx.execute(
    sql`select pg_notify('school_events', json_build_object('schoolId', app_school_id(), 'kind', 'case', 'id', ${caseId}::uuid)::text)`,
  )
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
): Promise<Result<{ caseId: string; number: number; replayed: boolean }, E>> {
  const change = input.build()
  if (!change.ok) return change
  const number = await nextCaseNumber(tx, { type: input.type })
  await applyCaseChange(tx, input.id, change.value, number)
  return ok({ caseId: input.id, number, replayed: false })
}

export async function updateCase<E>(
  tx: Tx,
  input: {
    caseId: string
    act: (state: CaseState) => Result<CaseChange, E>
  },
): Promise<Result<{ case: CaseRow; replayed: boolean }, E | 'not_found'>> {
  // The row lock makes writes to one case run one at a time.
  const state = await loadCase(tx, { caseId: input.caseId, lock: true })
  if (!state.ok) return state
  const change = input.act(state.value)
  if (!change.ok) return change
  await applyCaseChange(tx, input.caseId, change.value)
  const after = await loadCase(tx, { caseId: input.caseId })
  if (!after.ok) throw new Error('case vanished inside its own transaction')
  return ok({ case: after.value.case, replayed: false })
}
