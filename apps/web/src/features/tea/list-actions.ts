import {
  caseListPageSize,
  leadsTeaList,
  type TeaListFilters,
  type TeaListRow,
  teaCaseListFilters,
  teaDeviation,
  teaListApplied,
  teaListRow,
  teaListSectionKeys,
  teaListTeacherIds,
} from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  activeTeachingMembers,
  anyCases,
  listCases,
  type MemberOption,
  memberNames,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

export type TeaListData = TeaListFilters & {
  readonly slug: string
  readonly after?: number | undefined
}

export type TeaList = {
  readonly rows: readonly TeaListRow[]
  // The last row's number, to send back as `after` for "Vis flere"; none on the last page.
  readonly next: number | undefined
  // The filters as applied: for anyone but a leader the leader filters are dropped, and a "Lærer"
  // the list does not offer reads as every teacher.
  readonly filters: TeaListFilters
  // Whether the viewer gets "Lærer", "Oppdaget fra" and "til" (AC-10).
  readonly leads: boolean
  // "Lærer": the active teaching members, only for a leader; none for everyone else.
  readonly teachers: readonly MemberOption[] | undefined
  readonly categories: readonly string[]
  // Only on an empty first page: whether the viewer sees any TEA deviation at all, so the page
  // tells "none reported yet" from "none match the filter".
  readonly anyVisible: boolean | undefined
  // Today in Europe/Oslo, so the browser writes dates the way the server did.
  readonly today: string
}

// "TEA-avvik" (spec 0021, AC-10): every TEA deviation the viewer may see, newest first, 50 a page.
// RLS decides every row (a teacher sees the ones they reported or are on); the list query reads
// only the report keys of `teaListSectionKeys`, and core masks them per row by the section's
// readers, so the elevnummer reaches only a reader of the report. The leader filters run in SQL
// for a leader only, and only on rows where they read the report; for anyone else the server
// drops them. Names are read only for the teachers core lets the viewer see.
export async function listTeaDeviationsAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<TeaListData>) {
  const now = new Date()
  const leads = leadsTeaList(actor.role)
  const teachers = leads ? await activeTeachingMembers(tx) : undefined
  const filters = teaListApplied(
    data,
    actor,
    (memberId) => teachers?.some((t) => t.id === memberId) ?? false,
  )
  const page = await listCases(tx, {
    type: 'tea_deviation',
    filters: teaCaseListFilters(filters, actor),
    after: data.after,
    limit: caseListPageSize,
    sectionKeys: teaListSectionKeys,
  })
  const names = await memberNames(tx, teaListTeacherIds(actor, page.cases))
  const anyVisible =
    page.cases.length === 0 && data.after === undefined
      ? await anyCases(tx, { type: 'tea_deviation' })
      : undefined
  const value: TeaList = {
    rows: page.cases.map((listed) => teaListRow(actor, listed, names, now)),
    next: page.next,
    filters,
    leads,
    teachers,
    categories: teaDeviation.categories,
    anyVisible,
    today: osloDay(now),
  }
  return { ok: true as const, value }
}
