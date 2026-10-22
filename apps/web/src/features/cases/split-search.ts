import {
  type SakerFilters,
  type SakerKind,
  type SakerOwner,
  type SakerStatus,
  sakerFilters,
} from '@gront-lys/core/cases'
import {
  type MeetingListSearch,
  meetingListSearch,
} from '#/features/meetings/list-words'

// The lists a case record opens from (spec 0032, AC-16): Saker by default, or I dag and Møter by
// `fra`. The list drawn beside the record on desktop, and the phone's back link, follow it.
export const recordSources = ['i-dag', 'moter'] as const
export type RecordSource = (typeof recordSources)[number]

// One address for every case (`/saker/$reference`), so its search holds `fra` plus the search
// params of the list it names: Saker's, or Møter's. I dag has none.
export type SplitSearch = {
  readonly fra?: RecordSource
  readonly type?: SakerKind
  readonly status?: SakerStatus | MeetingListSearch['status']
  readonly owner?: SakerOwner
  readonly class?: string
  readonly fane?: MeetingListSearch['fane']
  readonly deltaker?: string
  readonly category?: string
}

// The search params of a Saker filter set, defaults left out so the address stays short.
export function sakerSearch(filters: SakerFilters): SplitSearch {
  return {
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.status === 'open' ? {} : { status: filters.status }),
    ...(filters.owner === 'all' ? {} : { owner: filters.owner }),
    ...(filters.class ? { class: filters.class } : {}),
  }
}

// Unknown values fall back to their defaults, never an error.
export function splitSearch(raw: Record<string, unknown>): SplitSearch {
  const fra = recordSources.find((source) => source === raw.fra)
  if (fra === 'i-dag') return { fra }
  if (fra === 'moter') return { fra, ...dropUndefined(meetingListSearch(raw)) }
  return sakerSearch(sakerFilters.parse(raw))
}

function dropUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T
}

// Where a list's own filter, tab and reset links go (spec 0032, AC-16): its page, or, beside an
// open record, that record's address with the list's search, so the record stays open.
export function sakerTarget(
  schoolSlug: string,
  selected: string | undefined,
  search: SplitSearch,
) {
  return selected === undefined
    ? ({ to: '/s/$schoolSlug/saker', params: { schoolSlug }, search } as const)
    : ({
        to: '/s/$schoolSlug/saker/$reference',
        params: { schoolSlug, reference: selected },
        search,
      } as const)
}

export function moterTarget(
  schoolSlug: string,
  selected: string | undefined,
  search: MeetingListSearch,
) {
  return selected === undefined
    ? ({ to: '/s/$schoolSlug/moter', params: { schoolSlug }, search } as const)
    : ({
        to: '/s/$schoolSlug/saker/$reference',
        params: { schoolSlug, reference: selected },
        search: { fra: 'moter', ...search },
      } as const)
}
