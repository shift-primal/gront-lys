import {
  type AuthorisableClassCode,
  authorisableClassSchema,
  type TeacherListSort,
  type TeacherListStatus,
  teacherListStatusSchema,
} from '@gront-lys/core/people'
import { z } from 'zod'

// The teacher list's search, filters, order and page in the URL, so a reload or the back button
// keeps them (spec 0013, AC-3; the class filter spec 0015, AC-12; the order spec 0030, AC-10). A
// card opened beside the list keeps them too (spec 0032, AC-16).
export const teacherListSearch = z.object({
  sok: z.string().trim().max(100).optional().catch(undefined),
  status: teacherListStatusSchema.optional().catch(undefined),
  side: z.coerce.number().int().min(1).optional().catch(undefined),
  klasse: authorisableClassSchema.optional().catch(undefined),
  sorter: z.literal('regodkjenning').optional().catch(undefined),
})

export type TeacherListSearch = z.infer<typeof teacherListSearch>

export type TeacherListFilters = {
  readonly q: string | undefined
  readonly status: TeacherListStatus
  readonly page: number
  readonly classCode: AuthorisableClassCode | undefined
  readonly sort: TeacherListSort
}

export function teacherFiltersOf(
  search: TeacherListSearch,
): TeacherListFilters {
  return {
    q: search.sok || undefined,
    status: search.status ?? 'current',
    page: search.side ?? 1,
    classCode: search.klasse,
    sort: search.sorter === 'regodkjenning' ? 'period' : 'name',
  }
}

// The search params of a filter set, defaults left out so the address stays short. A new filter
// starts on page one.
export function teacherSearchOf(
  filters: Omit<TeacherListFilters, 'page'> & { readonly page?: number },
): TeacherListSearch {
  return {
    ...(filters.q ? { sok: filters.q } : {}),
    ...(filters.status === 'current' ? {} : { status: filters.status }),
    ...(filters.page && filters.page > 1 ? { side: filters.page } : {}),
    ...(filters.classCode ? { klasse: filters.classCode } : {}),
    ...(filters.sort === 'period' ? { sorter: 'regodkjenning' as const } : {}),
  }
}

// How many filters in the sheet are away from their defaults ("Filtrer (n)").
export function teacherFilterCount(filters: TeacherListFilters): number {
  return (
    (filters.status === 'current' ? 0 : 1) +
    (filters.classCode ? 1 : 0) +
    (filters.sort === 'period' ? 1 : 0)
  )
}

// Where the list's own search, filter, page and reset links go: its page, or, beside an open card,
// that card's address with the list's search, so the card stays open (spec 0032, AC-16).
export function laerereTarget(
  schoolSlug: string,
  selected: string | undefined,
  search: TeacherListSearch,
) {
  return selected === undefined
    ? ({
        to: '/s/$schoolSlug/laerere',
        params: { schoolSlug },
        search,
      } as const)
    : ({
        to: '/s/$schoolSlug/laerere/$memberId',
        params: { schoolSlug, memberId: selected },
        search,
      } as const)
}
