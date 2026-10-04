import { err, ok, type Result } from '../result.ts'
import type { SchoolStatus } from './values.ts'

export type SchoolStatusError = 'school_closed' | 'invalid_transition'

// "Sett på pause" and "Gjenoppta" (spec 0008, AC-14): `active` ↔ `suspended` only. A closed
// school is final (spec 0002 `school_closed_is_final`).
export function schoolStatusChange(
  current: SchoolStatus,
  to: 'active' | 'suspended',
): Result<SchoolStatus, SchoolStatusError> {
  if (current === 'closed') return err('school_closed')
  if (current === to) return err('invalid_transition')
  return ok(to)
}

export type CloseSchoolError = 'school_closed' | 'confirm_mismatch'

// "Avslutt skolen" asks for the slug typed in full; anything else does nothing (AC-14).
export function canCloseSchool(
  school: { readonly status: SchoolStatus; readonly slug: string },
  confirmSlug: string,
): Result<void, CloseSchoolError> {
  if (school.status === 'closed') return err('school_closed')
  if (confirmSlug.trim() !== school.slug) return err('confirm_mismatch')
  return ok()
}
