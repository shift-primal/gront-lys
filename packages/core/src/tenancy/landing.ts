import type { SchoolAccess } from './access.ts'

export type LandingTarget =
  | { readonly kind: 'school'; readonly slug: string }
  | { readonly kind: 'picker' }
  | { readonly kind: 'no_school' }
  // A system admin with no school to open lands in the admin area (spec 0008, AC-16).
  | { readonly kind: 'admin' }

type Candidate = {
  readonly schoolId: string
  readonly slug: string
  readonly access: SchoolAccess | 'paused'
}

function pick(
  lastSchoolId: string | undefined,
  schools: readonly Candidate[],
): LandingTarget | undefined {
  const last = schools.find((s) => s.schoolId === lastSchoolId)
  if (last) return { kind: 'school', slug: last.slug }
  const [only, ...rest] = schools
  if (only && rest.length === 0) return { kind: 'school', slug: only.slug }
  return schools.length > 1 ? { kind: 'picker' } : undefined
}

// Schools with full access come first. Only when there are none does the same order run over
// the ones that can still be opened: paused (suspended) or read only (closed).
// With no school at all, a system admin gets the admin area instead of "no school".
export function landingTarget(input: {
  readonly lastSchoolId: string | undefined
  readonly schools: readonly Candidate[]
  readonly isSystemAdmin?: boolean
}): LandingTarget {
  const full = input.schools.filter((s) => s.access === 'full')
  const limited = input.schools.filter((s) => s.access !== 'full')
  return (
    pick(input.lastSchoolId, full) ??
    pick(input.lastSchoolId, limited) ??
    (input.isSystemAdmin ? { kind: 'admin' } : { kind: 'no_school' })
  )
}
