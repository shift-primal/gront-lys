import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import { type CaseListFilters, caseListMe, type ListedCase } from './list.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
  caseTypes,
} from './registry.ts'
import { meetingCategories, minutesMissing } from './types/meeting.ts'
import type { CaseStage } from './values.ts'

// "Møter" (spec 0020, AC-14): "Kommende" lists every open meeting, oldest date first, and
// "Tidligere" every closed or cancelled one, newest date first, 50 a page, with a keyset on the
// date and the number, so a page never skips or repeats a meeting.

// The two tabs. `kommende` is the default, left out of the URL.
export const meetingListTabs = ['kommende', 'tidligere'] as const
export type MeetingListTab = (typeof meetingListTabs)[number]
export const defaultMeetingListTab: MeetingListTab = 'kommende'

// "Status" offers the steps of the tab's stages: planned and held under "Kommende", closed and
// cancelled under "Tidligere". None is every step of the tab.
export const meetingListSteps = [
  'planned',
  'held',
  'closed',
  'cancelled',
] as const
export type MeetingListStep = (typeof meetingListSteps)[number]

const tabSteps: Readonly<Record<MeetingListTab, readonly MeetingListStep[]>> = {
  kommende: ['planned', 'held'],
  tidligere: ['closed', 'cancelled'],
}

const tabStages: Readonly<Record<MeetingListTab, readonly CaseStage[]>> = {
  kommende: ['new', 'in_progress'],
  tidligere: ['closed', 'cancelled'],
}

export function meetingListStepsOf(
  tab: MeetingListTab,
): readonly MeetingListStep[] {
  return tabSteps[tab]
}

// The filters as the URL and the server function take them. Every field falls back to its
// default on a value it does not know: the tab to "Kommende", the rest to none. "Deltaker" is
// `meg` or a member id; whether the id is an active member the viewer may filter by is checked at
// the edge.
export const meetingListFilters = z.object({
  tab: z.enum(meetingListTabs).catch(defaultMeetingListTab),
  status: z.enum(meetingListSteps).optional().catch(undefined),
  participant: z
    .union([z.literal(caseListMe), z.uuid()])
    .optional()
    .catch(undefined),
  category: z.enum(meetingCategories).optional().catch(undefined),
})

export type MeetingListFilters = z.output<typeof meetingListFilters>

// A status holds only within its own tab: once the tab changes it would hide every row unseen,
// so it reads as every step of the tab instead.
export function meetingListStatus(
  filters: Pick<MeetingListFilters, 'tab' | 'status'>,
): MeetingListStep | undefined {
  return filters.status !== undefined &&
    tabSteps[filters.tab].includes(filters.status)
    ? filters.status
    : undefined
}

// The filters as `listCases` runs them for one viewer: the tab's stages, the status as the step,
// "Hva slags", and "Deltaker" (`meg` as the viewer), with the tab's date order: "Kommende" the
// earliest first, "Tidligere" the latest first.
export function meetingCaseListFilters(
  filters: MeetingListFilters,
  viewer: { readonly memberId: string },
): {
  readonly filters: CaseListFilters
  readonly direction: 'asc' | 'desc'
} {
  const participant =
    filters.participant === caseListMe ? viewer.memberId : filters.participant
  return {
    filters: {
      status: 'all',
      stages: tabStages[filters.tab],
      step: meetingListStatus(filters),
      severity: [],
      category: filters.category,
      attendingMemberId: participant,
    },
    direction: filters.tab === 'kommende' ? 'asc' : 'desc',
  }
}

// The page boundary: the last row's date and number. A malformed one is page one.
export const meetingListCursor = z
  .object({
    dueOn: z.iso.date(),
    number: z.number().int().min(1).max(2_147_483_647),
  })
  .optional()
  .catch(undefined)

export type MeetingListCursor = NonNullable<z.output<typeof meetingListCursor>>

// "Deltakere" shows this many names, then "+n" for the rest.
export const meetingParticipantsShown = 2

// One row of "Møter" (AC-14): the date and time, "Hva slags", "Tittel", "Deltakere" and
// "Status", plus "Referat mangler" for an open meeting dated before today, and "Lest av" on a
// closed one. A participant with no name (anonymised) has none, which reads "Navn fjernet".
export type MeetingListRow = {
  readonly reference: string
  readonly dueOn: string | undefined
  // `plan.startsAt` (HH:MM), the one section value the list reads; none when it is not saved.
  readonly startsAt: string | undefined
  readonly category: string | undefined
  readonly title: string
  readonly stage: CaseStage
  readonly step: string
  // Only for a viewer who reads the meeting's people (`peopleReaders`).
  readonly participants:
    | {
        readonly names: readonly (string | undefined)[]
        readonly more: number
      }
    | undefined
  readonly minutesMissing: boolean
  // "Lest av" on a closed meeting (`x av y`): the current participants who confirmed the current
  // minutes, of all current participants. Only for a viewer who reads the people.
  readonly readBy:
    | { readonly read: number; readonly participants: number }
    | undefined
}

// One meeting's receipt count, as the edge read it for a page in one query.
export type MeetingReadCount = {
  readonly read: number
  readonly participants: number
}

function targetOf(listed: ListedCase): CaseTarget {
  return {
    type: listed.type,
    step: listed.step,
    ownerMemberId: listed.ownerMemberId,
    audience: listed.audience,
    area: listed.area,
    people: listed.people,
  }
}

// `names` holds the names the edge read for the page's participants; `today` is the Oslo date of
// the edge's `now`.
export function meetingListRow(
  actor: AccessActor,
  input: {
    readonly listed: ListedCase
    readonly startsAt: string | undefined
    readonly names: ReadonlyMap<string, string | undefined>
    // The receipt count, for a closed meeting; none for any other.
    readonly reads?: MeetingReadCount | undefined
  },
  today: string,
  types: CaseTypeRegistry = caseTypes,
): MeetingListRow {
  const { listed } = input
  const def = caseTypeOf(listed.type, types)
  const participantIds = [
    ...new Set(
      listed.people
        .filter((p) => p.role === 'participant')
        .map((p) => p.memberId),
    ),
  ]
  const readsPeople = inAudience(actor, targetOf(listed), def.peopleReaders)
  return {
    reference: caseReference(listed.type, listed.number, types),
    dueOn: listed.dueOn,
    startsAt: input.startsAt,
    category: listed.category,
    title: listed.title,
    stage: listed.stage,
    step: listed.step,
    participants: readsPeople
      ? {
          names: participantIds
            .slice(0, meetingParticipantsShown)
            .map((id) => input.names.get(id)),
          more: Math.max(0, participantIds.length - meetingParticipantsShown),
        }
      : undefined,
    minutesMissing: minutesMissing(listed, today),
    readBy:
      readsPeople && listed.stage === 'closed'
        ? (input.reads ?? { read: 0, participants: participantIds.length })
        : undefined,
  }
}

// The participant ids of a page, so the edge reads their names in one query.
export function meetingParticipantIds(
  listed: readonly ListedCase[],
): readonly string[] {
  return [
    ...new Set(
      listed.flatMap((l) =>
        l.people.filter((p) => p.role === 'participant').map((p) => p.memberId),
      ),
    ),
  ]
}

// The closed meetings of a page, whose receipts the edge counts in one query.
export function meetingReadCountNumbers(
  listed: readonly ListedCase[],
): readonly number[] {
  return listed.filter((l) => l.stage === 'closed').map((l) => l.number)
}
