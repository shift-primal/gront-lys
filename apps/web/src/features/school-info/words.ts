import { m } from '@gront-lys/i18n/messages'
import type { SectionSaveResult } from '@gront-lys/ui/section'
import {
  type RefusalOf,
  type RefusalWords,
  refusalWords,
} from '#/features/access/refusal-words'
import { fieldMessage } from '#/features/cases/form-errors'
import type * as server from './server'

// The words of the school page (spec 0011): the server's refusals, and a field's first Zod issue.
// The schemas live in core and carry no words, so the message comes from the issue here.

// Typed from the server functions, so a code without words fails to compile (issue 164).
const refusals: RefusalWords<RefusalOf<typeof server>> = {
  stale: m.schoolinfo_error_stale,
  read_only: m.schoolinfo_error_read_only,
  already_offered: m.schoolinfo_error_already_offered,
  overlaps_previous: m.schoolinfo_error_overlaps_previous,
  in_future: m.schoolinfo_error_in_future,
  before_start: m.schoolinfo_error_before_start,
  unknown_class: m.schoolinfo_error_unknown_class,
}

// A refusal the server answered, as words; anything unknown gets the plain retry line.
export function refusalText(error: string): string {
  return (refusalWords<() => string>(refusals, error) ?? m.admin_failed)()
}

const specific: Readonly<Record<string, () => string>> = {
  orgNumber: m.school_error_org_number,
  postcode: m.schoolinfo_error_postcode,
  phone: m.schoolinfo_error_phone,
  email: m.schoolinfo_error_email,
}

export function schoolFieldError(
  name: string,
  errors: readonly unknown[],
): string | undefined {
  const issue = errors.find(
    (e): e is { code?: unknown; message?: unknown } =>
      typeof e === 'object' && e !== null,
  )
  if (!issue) return undefined
  if (issue.code === 'too_big' || issue.code === 'too_small') {
    return fieldMessage(errors)
  }
  return specific[name]?.() ?? fieldMessage(errors)
}

type Answer =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

// A save's answer as the `Section` wants it: done, or the words of the refusal. A stale answer
// asks for a reload (AC-9); the section keeps what the person typed.
export function sectionResult(answer: Answer | undefined): SectionSaveResult {
  if (!answer) return { ok: false, kind: 'error', message: m.admin_failed() }
  return answer.ok
    ? { ok: true }
    : { ok: false, kind: 'error', message: refusalText(answer.error) }
}
