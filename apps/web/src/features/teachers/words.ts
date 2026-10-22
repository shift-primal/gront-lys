import type {
  AuthorisationShown,
  AuthorisationState,
  CompetenceKind,
  ContinuingEducationPart,
  EmploymentStatus,
} from '@gront-lys/core/people'
import type { DeputyArea } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { BadgeTone } from '@gront-lys/ui/badge'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import {
  type RefusalOf,
  type RefusalWords,
  refusalWords,
  type SchoolWideRefusal,
} from '#/features/access/refusal-words'
import { fieldMessage } from '#/features/cases/form-errors'
import { dayText } from '#/features/cases/labels'
import type * as authorisationFns from './authorisations'
import type * as deputyAreaFns from './deputy-areas'
import type * as cardFns from './server'

// The teacher list and card's words (spec 0013): statuses, warnings, kinds, dates and refusals in
// bokmål, never a code. Dates are YYYY-MM-DD days and show as nb-NO with the year.

export function day(value: string): string {
  return dayText(value, true)
}

// "nov. 2029": when an approval period ends, short enough for a row's right side.
const monthYearFormat = new Intl.DateTimeFormat('nb-NO', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

export function monthYear(value: string): string {
  return monthYearFormat.format(new Date(`${value}T00:00:00Z`))
}

const statusWords: Readonly<Record<EmploymentStatus, () => string>> = {
  active: m.teachers_status_active,
  substitute: m.teachers_status_substitute,
  left: m.teachers_status_left,
}

const statusTones: Readonly<Record<EmploymentStatus, BadgeTone>> = {
  active: 'ok',
  substitute: 'info',
  left: 'neutral',
}

export function statusWord(status: EmploymentStatus): {
  readonly text: string
  readonly tone: BadgeTone
} {
  return { text: statusWords[status](), tone: statusTones[status] }
}

// An etterutdanning part's name with its days (spec 0023, AC-4).
const partWords: Readonly<Record<ContinuingEducationPart, () => string>> = {
  general: m.teachers_part_general,
  mc: m.teachers_part_mc,
  am146: m.teachers_part_am146,
  be: m.teachers_part_be,
  heavy: m.teachers_part_heavy,
  s: m.teachers_part_s,
  t: m.teachers_part_t,
  leader: m.teachers_part_leader,
}

export function partWord(part: ContinuingEducationPart): string {
  return partWords[part]()
}

// "Fra …", "Fra … til …", or "Ikke registrert" (AC-4).
export function periodText(
  from: string | undefined,
  to: string | undefined,
): string {
  if (from && to)
    return m.teachers_period_both({ from: day(from), to: day(to) })
  if (from) return m.teachers_period_from({ from: day(from) })
  if (to) return m.teachers_period_to({ to: day(to) })
  return m.teachers_period_none()
}

const kindWords: Readonly<Record<CompetenceKind, () => string>> = {
  teacher_training: m.teachers_kind_teacher_training,
  class_extension: m.teachers_kind_class_extension,
  faglig_leder_training: m.teachers_kind_faglig_leder_training,
  safety_course_instructor: m.teachers_kind_safety_course_instructor,
  first_aid_instructor: m.teachers_kind_first_aid_instructor,
  be_b96: m.teachers_kind_be_b96,
  load_securing: m.teachers_kind_load_securing,
  other: m.teachers_kind_other,
}

export function kindWord(kind: CompetenceKind): string {
  return kindWords[kind]()
}

// Every refusal of the card's and the deputy areas' server functions (issue 164): a new code
// without words fails to compile.
type CardRefusal = RefusalOf<typeof cardFns> | RefusalOf<typeof deputyAreaFns>

const refusals: RefusalWords<CardRefusal> = {
  stale: m.teachers_error_stale,
  read_only: m.teachers_error_read_only,
  not_allowed: m.teachers_error_not_allowed,
  deputy_areas_open: m.teachers_error_deputy_areas_open,
  member_deactivated: m.teachers_error_member_deactivated,
  end_required: m.teachers_error_end_required,
  end_before_start: m.teachers_error_end_before_start,
  invalid_date: m.teachers_error_invalid_date,
  in_future: m.teachers_error_in_future,
  duplicate: m.teachers_error_duplicate,
  start_not_before_end: m.teachers_error_start_not_before_end,
  not_eligible: m.teachers_deputy_error_not_eligible,
}

// The custom issues of core's form refinements that no server function answers.
const fieldRefusals: Readonly<Record<string, () => string>> = {
  period_incomplete: m.teachers_error_period_incomplete,
}

// A refusal the server answered, as words; anything unknown gets the plain retry line.
export function refusalText(error: string): string {
  return (refusalWords<() => string>(refusals, error) ?? m.admin_failed)()
}

// A field's first issue: the custom codes from core's refinements, then the shared words.
export function teacherFieldError(
  name: string,
  errors: readonly unknown[],
): string | undefined {
  const issue = errors.find(
    (e): e is { code?: unknown; message?: unknown } =>
      typeof e === 'object' && e !== null,
  )
  if (!issue) return undefined
  if (issue.code === 'custom' && typeof issue.message === 'string') {
    const words =
      refusalWords<() => string>(fieldRefusals, issue.message) ??
      refusalWords<() => string>(refusals, issue.message)
    if (words) return words()
  }
  if (name === 'mobile') return m.teachers_error_mobile()
  if (
    issue.code !== 'too_big' &&
    issue.code !== 'too_small' &&
    /^(employed|valid|delivered|periodEnds|completed)/.test(name)
  ) {
    return m.teachers_error_invalid_date()
  }
  return fieldMessage(errors)
}

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

// A save's answer as the `Section` wants it: done, or the words of the refusal.
export function sectionResult(answer: Answer | undefined): SectionSaveResult {
  if (!answer) return { ok: false, kind: 'error', message: m.admin_failed() }
  return answer.ok
    ? { ok: true }
    : { ok: false, kind: 'error', message: refusalText(answer.error) }
}

// Class authorisations (spec 0015, AC-2, AC-6): the state as a badge.
const authorisationTones: Readonly<Record<AuthorisationState, BadgeTone>> = {
  waiting: 'info',
  expired: 'danger',
  expiring: 'warning',
  valid: 'ok',
  ended: 'neutral',
}

export function authorisationStateWord(
  state: AuthorisationState,
  endedOn: string | undefined,
): { readonly text: string; readonly tone: BadgeTone } {
  const text = {
    waiting: m.teachers_auth_state_waiting,
    expired: m.teachers_auth_state_expired,
    expiring: m.teachers_auth_state_expiring,
    valid: m.teachers_auth_state_valid,
    ended: () =>
      m.teachers_auth_state_ended({ date: endedOn ? day(endedOn) : '' }),
  }[state]()
  return { text, tone: authorisationTones[state] }
}

// "Hva ble vist" as a choice in the dialog (AC-4).
export const shownChoices: Readonly<Record<AuthorisationShown, () => string>> =
  {
    svv: m.teachers_auth_shown_svv,
    teacher_document: m.teachers_auth_shown_teacher_document,
    other: m.teachers_auth_shown_other,
  }

// "Hva ble vist" inside the line "Kontrollert … av …, …" (AC-2).
export function shownText(
  shown: AuthorisationShown,
  note: string | undefined,
): string {
  if (shown === 'svv') return m.teachers_auth_shown_svv_text()
  if (shown === 'teacher_document') {
    return m.teachers_auth_shown_teacher_document_text()
  }
  return m.teachers_auth_shown_other_text({ note: note ?? '' })
}

// The authorisation writes' own refusals, beside the card's (issue 164), and the custom issues of
// their forms. A new code without words anywhere fails to compile.
type AuthorisationRefusal = Exclude<
  RefusalOf<typeof authorisationFns>,
  SchoolWideRefusal | CardRefusal
>

const authorisationRefusals: Readonly<
  Record<AuthorisationRefusal, () => string> & Record<string, () => string>
> = {
  ended: m.teachers_auth_error_ended,
  before_check: m.teachers_auth_error_before_check,
  has_checks: m.teachers_auth_error_has_checks,
  in_future: m.teachers_auth_error_in_future,
  before_check_date: m.teachers_auth_error_before_check_date,
  invalid_date: m.teachers_error_invalid_date,
  classes_required: m.teachers_auth_error_classes_required,
  attest_required: m.teachers_auth_error_attest_required,
  note_required: m.form_error_required,
  required: m.form_error_required,
  too_long: () => m.form_error_too_long({ max: 200 }),
}

// A deputy area's name (spec 0015, AC-8).
const areaWords: Readonly<Record<DeputyArea, () => string>> = {
  mc: m.teachers_area_mc,
  am146: m.teachers_area_am146,
  tractor: m.teachers_area_tractor,
}

export function areaWord(area: DeputyArea): string {
  return areaWords[area]()
}

// A refusal the authorisation writes answered, as words.
export function authorisationRefusalText(error: string): string {
  return (
    refusalWords<() => string>(authorisationRefusals, error) ??
    (() => refusalText(error))
  )()
}

// The approvals matrix (spec 0030, AC-5): the state and its date as one badge.
export function matrixCellWord(cell: {
  readonly state: 'waiting' | 'valid' | 'expiring' | 'expired'
  readonly validUntil: string | undefined
}): { readonly text: string; readonly tone: BadgeTone } {
  const date = cell.validUntil ? day(cell.validUntil) : ''
  const text = {
    waiting: () => m.matrix_cell_waiting(),
    valid: () => m.matrix_cell_valid({ date }),
    expiring: () => m.matrix_cell_expiring({ date }),
    expired: () => m.matrix_cell_expired({ date }),
  }[cell.state]()
  return { text, tone: authorisationTones[cell.state] }
}
