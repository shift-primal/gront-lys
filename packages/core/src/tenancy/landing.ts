import type { SchoolStatus } from './values.ts'

export type LandingTarget =
  | { readonly kind: 'school'; readonly slug: string }
  | { readonly kind: 'picker' }
  | { readonly kind: 'no_school' }

export function landingTarget(input: {
  readonly lastSchoolId: string | undefined
  readonly schools: readonly {
    readonly schoolId: string
    readonly slug: string
    readonly schoolStatus: SchoolStatus
  }[]
}): LandingTarget {
  const open = input.schools.filter((s) => s.schoolStatus === 'active')
  const last = open.find((s) => s.schoolId === input.lastSchoolId)
  if (last) return { kind: 'school', slug: last.slug }
  const [only, ...rest] = open
  if (only && rest.length === 0) return { kind: 'school', slug: only.slug }
  return open.length > 1 ? { kind: 'picker' } : { kind: 'no_school' }
}
