import {
  defaultMeetingListTab,
  type MeetingListFilters,
  type MeetingListStep,
  type MeetingListTab,
  meetingListFilters,
  meetingListStatus,
} from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'

// The words and the URL of "Møter" (spec 0020, AC-14). Every default is left out of the URL, so
// the plain list ("Kommende", every kind, every participant, every step) is a plain /moter.

export const meetingTabWords: Readonly<Record<MeetingListTab, () => string>> = {
  kommende: () => m.meetings_upcoming(),
  tidligere: () => m.meetings_past(),
}

// The URL's names: `fane` and `deltaker` as Norwegian words, `status` and `category` as on the
// other lists.
export type MeetingListSearch = {
  readonly fane?: MeetingListTab
  readonly status?: MeetingListStep
  // `meg` or a member id.
  readonly deltaker?: string
  readonly category?: string
}

// Unknown values fall back to their default, never an error (AC-14).
export function meetingFiltersOf(
  raw: Record<string, unknown>,
): MeetingListFilters {
  return meetingListFilters.parse({
    tab: raw.fane,
    status: raw.status,
    participant: raw.deltaker,
    category: raw.category,
  })
}

// The URL of a set of filters. A status outside its tab is left out, since it would hide every row.
export function meetingSearchOf(
  filters: MeetingListFilters,
): MeetingListSearch {
  return {
    fane: filters.tab === defaultMeetingListTab ? undefined : filters.tab,
    status: meetingListStatus(filters),
    deltaker: filters.participant,
    category: filters.category,
  }
}

export function meetingListSearch(
  raw: Record<string, unknown>,
): MeetingListSearch {
  return meetingSearchOf(meetingFiltersOf(raw))
}

// Whether "Hva slags", "Deltaker" and "Status" are all at their default, so an empty tab says so
// rather than offering to reset the filters.
export function meetingFiltersPlain(filters: MeetingListFilters): boolean {
  return (
    meetingListStatus(filters) === undefined &&
    filters.participant === undefined &&
    filters.category === undefined
  )
}
