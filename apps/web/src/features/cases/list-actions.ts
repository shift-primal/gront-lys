import {
  type CaseListFilters,
  type CaseListRow,
  caseListNone,
  caseListPageSize,
  caseListRow,
  deviation,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  anyCases,
  type ClassOption,
  licenceClasses,
  listCases,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

export type DeviationListData = Pick<CaseListFilters, 'status' | 'severity'> & {
  readonly slug: string
  readonly classCode?: string | undefined
  readonly category?: string | undefined
  readonly after?: number | undefined
}

export type DeviationList = {
  readonly rows: readonly CaseListRow[]
  // The last row's number, to send back as `after` for "Vis flere"; none on the last page.
  readonly next: number | undefined
  // The filters as applied: a class code that is no licence class reads as every class.
  readonly filters: CaseListFilters
  readonly classes: readonly ClassOption[]
  readonly categories: readonly string[]
  // Only on an empty first page: whether the viewer sees any deviation at all, so the page
  // can tell "none reported yet" from "none match the filter" (AC-14).
  readonly anyVisible: boolean | undefined
  // Today in Europe/Oslo, so the browser writes dates the way the server did.
  readonly today: string
}

// The deviation list (spec 0018, AC-13 to AC-16). RLS decides every row; core decides each
// row's columns, "Meldt av" included. Nothing here counts a case the viewer cannot see.
export async function listDeviationsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<DeviationListData>) {
  const now = new Date()
  const classes = await licenceClasses(tx)
  const known =
    data.classCode === undefined ||
    data.classCode === caseListNone ||
    classes.some((c) => c.code === data.classCode)
  const filters: CaseListFilters = {
    status: data.status,
    severity: data.severity,
    classCode: known ? data.classCode : undefined,
    category: data.category,
  }
  const page = await listCases(tx, {
    type: 'deviation',
    filters,
    after: data.after,
    limit: caseListPageSize,
  })
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'deviation' })
      : undefined
  const value: DeviationList = {
    rows: page.cases.map((c) => caseListRow(actor, c, now)),
    next: page.next,
    filters,
    classes,
    categories: deviation.categories,
    anyVisible,
    today: osloDay(now),
  }
  return { ok: true as const, value }
}
