import { m } from '@gront-lys/i18n/messages'

// The words for a field's first Zod issue. The schemas live in core (`cases/forms.ts`) and carry
// no words, so the message comes from the issue's code here (spec 0007, AC-2).
export function fieldMessage(errors: readonly unknown[]): string | undefined {
  for (const error of errors) {
    if (typeof error !== 'object' || error === null) continue
    const issue = error as { code?: unknown; maximum?: unknown }
    if (issue.code === 'too_small') return m.form_error_required()
    if (issue.code === 'too_big' && typeof issue.maximum === 'number') {
      return m.form_error_too_long({ max: issue.maximum })
    }
    return m.form_error_invalid()
  }
  return undefined
}
