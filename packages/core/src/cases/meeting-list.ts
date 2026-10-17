import { z } from 'zod'
import type { AccessActor } from '../access/actor.ts'
import { type CaseTarget, inAudience } from '../access/case.ts'
import type { ListedCase } from './list.ts'
import {
  type CaseTypeRegistry,
  caseReference,
  caseTypeOf,
  caseTypes,
} from './registry.ts'
import { minutesMissing } from './types/meeting.ts'
import type { CaseStage } from './values.ts'

// "Møter" (spec 0020, AC-14): "Kommende" lists every open meeting, oldest date first, 50 a page,
// with a keyset on the date and the number, so a page never skips or repeats a meeting.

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

// One row of "Kommende" (AC-14): the date and time, "Hva slags", "Tittel", "Deltakere" and
// "Status", plus "Referat mangler" for an open meeting dated before today. A participant with no
// name (anonymised) has none, which reads "Navn fjernet".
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
