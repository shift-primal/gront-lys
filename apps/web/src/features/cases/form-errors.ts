import { m } from '@gront-lys/i18n/messages'

// The words for a field's first Zod issue. The schemas live in core (`cases/forms.ts`) and carry
// no words, so the message comes from the issue's code here (spec 0007, AC-2). `control` words an
// empty required field for what it is: a choice to make or a date to give, not text to fill in.
export function fieldMessage(
  errors: readonly unknown[],
  control: 'text' | 'choice' | 'date' = 'text',
): string | undefined {
  const required =
    control === 'choice'
      ? m.form_error_choose()
      : control === 'date'
        ? m.form_error_date()
        : m.form_error_required()
  for (const error of errors) {
    if (typeof error !== 'object' || error === null) continue
    const issue = error as {
      code?: unknown
      maximum?: unknown
      message?: unknown
      origin?: unknown
    }
    // "Deltakere" left empty on a new meeting (spec 0020, AC-3).
    if (issue.message === 'participant_required') {
      return m.case_error_participant_required()
    }
    // A number out of its range, like a meeting's "Varighet": the hint says the range.
    if (
      issue.origin === 'number' &&
      (issue.code === 'too_small' || issue.code === 'too_big')
    ) {
      return m.form_error_invalid()
    }
    if (issue.code === 'too_small') return required
    // A rule that needs more than the field itself, like a moved due date's reason (AC-12), or
    // a choice left empty (spec 0018, AC-3).
    if (issue.message === 'required') return required
    if (issue.message === 'date_in_future') return m.case_error_date_in_future()
    if (issue.message === 'due_in_past') return m.case_error_due_in_past()
    // "Meld TEA-avvik" (spec 0021, AC-2, AC-14).
    if (issue.message === 'student_reference_invalid') {
      return m.case_error_student_reference_invalid()
    }
    if (issue.message === 'date_before_training') {
      return m.case_error_date_before_training()
    }
    if (issue.message === 'tsk_date_not_allowed') {
      return m.case_error_tsk_date_not_allowed()
    }
    // "Flytt møtet" to a date after today while the meeting is held (spec 0020, AC-7).
    if (issue.message === 'meeting_in_future') {
      return m.case_error_meeting_in_future()
    }
    // "Flytt hospiteringen" to a date after today once observed (spec 0026, AC-5).
    if (issue.message === 'hospitering_in_future') {
      return m.case_error_hospitering_in_future()
    }
    // "Ny hospitering" (spec 0026, AC-2, AC-11).
    if (issue.message === 'observer_required') {
      return m.case_error_observer_required()
    }
    if (issue.message === 'observed_required') {
      return m.case_error_observed_required()
    }
    if (issue.message === 'same_person') return m.case_error_same_person()
    if (issue.code === 'too_big' && typeof issue.maximum === 'number') {
      return m.form_error_too_long({ max: issue.maximum })
    }
    return m.form_error_invalid()
  }
  return undefined
}
