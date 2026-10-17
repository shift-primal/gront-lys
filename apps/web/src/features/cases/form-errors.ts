import { m } from '@gront-lys/i18n/messages'

// The words for a field's first Zod issue. The schemas live in core (`cases/forms.ts`) and carry
// no words, so the message comes from the issue's code here (spec 0007, AC-2).
export function fieldMessage(errors: readonly unknown[]): string | undefined {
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
    if (issue.code === 'too_small') return m.form_error_required()
    // A rule that needs more than the field itself, like a moved due date's reason (AC-12), or
    // a choice left empty (spec 0018, AC-3).
    if (issue.message === 'required') return m.form_error_required()
    if (issue.message === 'date_in_future') return m.case_error_date_in_future()
    if (issue.message === 'due_in_past') return m.case_error_due_in_past()
    // "Flytt møtet" to a date after today while the meeting is held (spec 0020, AC-7).
    if (issue.message === 'meeting_in_future') {
      return m.case_error_meeting_in_future()
    }
    if (issue.code === 'too_big' && typeof issue.maximum === 'number') {
      return m.form_error_too_long({ max: issue.maximum })
    }
    return m.form_error_invalid()
  }
  return undefined
}
