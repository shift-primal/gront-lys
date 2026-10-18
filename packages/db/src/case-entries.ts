import {
  type CaseEvent,
  type CaseState,
  caseTypeOf,
  type SectionEntries,
  type StepFacts,
} from '@gront-lys/core/cases'
import { and, eq, or, sql } from 'drizzle-orm'
import { toCaseEvent } from './cases.ts'
import { caseEvent } from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// One section's entry events of a case (spec 0020, AC-8): every `entry_added` of the section,
// corrections and redactions included, oldest first, under RLS; for `minutes` also the
// `minutes_read` receipts (AC-11). Call it under the case's row lock when a write depends on it.
// Core reads the result (`openDecisions`, `stepCheck`), and a viewer only ever through `caseView`.
export async function loadSectionEntries(
  tx: Tx,
  caseId: string,
  section: string,
): Promise<SectionEntries> {
  const entries = and(
    eq(caseEvent.kind, 'entry_added'),
    eq(caseEvent.sectionKey, section),
  )
  const rows = await tx
    .select()
    .from(caseEvent)
    .where(
      and(
        eq(caseEvent.caseId, caseId),
        section === 'minutes'
          ? or(entries, eq(caseEvent.kind, 'minutes_read'))
          : entries,
      ),
    )
    .orderBy(caseEvent.createdAt, caseEvent.id)
  return rows.map(toCaseEvent)
}

// The `source_event_id`s of the follow ups made from one case's decisions (AC-8, AC-9), through
// `app_decision_linked`, which reads past RLS so a viewer who cannot see a follow up still gets
// the right answer; it returns ids only, and nothing for a case the caller cannot see.
export async function linkedDecisionIds(
  tx: Tx,
  caseId: string,
): Promise<readonly string[]> {
  const result = await tx.execute<{ id: string }>(
    sql`select app_decision_linked(${caseId}::uuid) as id`,
  )
  return result.rows.map((row) => row.id)
}

// What a type's `stepCheck` reads (AC-10): the entries of each of its entries sections and the
// linked decision ids, or none for a type that declares no check. Under the row lock.
export async function loadStepFacts(
  tx: Tx,
  state: Pick<CaseState, 'case'>,
): Promise<StepFacts | undefined> {
  const def = caseTypeOf(state.case.type)
  if (!def.stepCheck) return undefined
  const entries: CaseEvent[] = []
  for (const [key, section] of Object.entries(def.sections)) {
    if (section.kind !== 'entries') continue
    entries.push(...(await loadSectionEntries(tx, state.case.id, key)))
  }
  return { entries, links: await linkedDecisionIds(tx, state.case.id) }
}
