import type { HospiteringArena, HospiteringOrigin } from '@gront-lys/core/cases'
import { m } from '@gront-lys/i18n/messages'
import { caseErrorText } from '#/features/cases/case-words'

// A hospitering's own words (spec 0026, AC-2), keyed by core's value lists.

export const arenaLabels: Readonly<Record<HospiteringArena, () => string>> = {
  driving: () => m.hospitering_arena_driving(),
  theory: () => m.hospitering_arena_theory(),
  course: () => m.hospitering_arena_course(),
  other: () => m.hospitering_arena_other(),
}

export const originLabels: Readonly<Record<HospiteringOrigin, () => string>> = {
  planned: () => m.hospitering_origin_planned(),
  spot_check: () => m.hospitering_origin_spot_check(),
  teacher_asked: () => m.hospitering_origin_teacher_asked(),
}

export const audienceLabels: Readonly<
  Record<'standard' | 'restricted', () => string>
> = {
  standard: () => m.hospitering_audience_standard(),
  restricted: () => m.hospitering_audience_restricted(),
}

// What a refused create shows: the words of a rule core checked, else "try again".
const explained: readonly string[] = [
  'observed_required',
  'observer_required',
  'same_person',
  'creator_not_involved',
  'member_not_found',
  'field_required',
  'reason_required',
  'invalid_category',
  'forbidden',
]

export function hospiteringFailure(error: string): string {
  // No active faglig leder for the faglig leder's own (AC-2).
  if (error === 'no_owner') return m.case_error_no_owner_hospitering()
  return explained.includes(error)
    ? caseErrorText(error)
    : m.hospitering_failed()
}
