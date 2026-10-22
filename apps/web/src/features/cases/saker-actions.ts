import {
  type SakerRow,
  sakerRow,
  sakerSectionKeys,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import { listCases } from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// Saker shows its first rows only for now (spec 0032, AC-14); filters and "Vis flere" come in M2.
const sakerPageSize = 50

export type SakerList = {
  readonly rows: readonly SakerRow[]
  // Whether more open cases exist than the page shows ("50+").
  readonly more: boolean
  // When the list was read, so the browser counts days the way the server did.
  readonly now: Date
}

// Saker (spec 0032, AC-14): every open case the member may see, of every kind, most urgent first
// (overdue, then by due date with undated last, then newest). RLS decides every row, as it did for
// the five old lists, so a member sees here exactly what those showed them.
export async function listSakerAction({
  tx,
  actor,
}: SchoolHandlerContext<{ readonly slug: string }>) {
  const now = new Date()
  const page = await listCases(tx, {
    type: undefined,
    filters: { status: 'open', severity: [] },
    after: undefined,
    limit: sakerPageSize,
    sectionKeys: sakerSectionKeys,
    urgency: { today: osloDay(now) },
  })
  const value: SakerList = {
    rows: page.cases.map((listed) => sakerRow(actor, listed)),
    more: page.next !== undefined,
    now,
  }
  return { ok: true as const, value }
}
