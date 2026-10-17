import { z } from 'zod'
import { err, ok, type Result } from '../result.ts'
import {
  type DeputyArea,
  deputyAreaSchema,
  type MemberRole,
  type MemberStatus,
} from '../tenancy/values.ts'
import type { EmploymentStatus } from './teacher.ts'

// Deputy areas (spec 0015): who may be faglig medansvarlig for MC, AM146 or Traktor, and how the
// role follows the areas. Pure: the edge reads the offered classes and the member's active
// authorisations (from `isActiveAuthorisation`) under the school lock.

// The area's classes the school offers today (AC-9).
export function areaClasses(
  area: DeputyArea,
  licenceClasses: readonly {
    readonly code: string
    readonly deputyArea: DeputyArea | undefined
  }[],
  offered: readonly string[],
): readonly string[] {
  return licenceClasses
    .filter((c) => c.deputyArea === area && offered.includes(c.code))
    .map((c) => c.code)
}

export type DeputyEligibilityError =
  | 'not_allowed'
  | 'no_offered_classes'
  | { readonly missing: readonly string[] }

// AC-9: an active teacher or deputy, still at the school, with an active authorisation in every
// class of the area the school offers today.
export function deputyEligibility(
  member: { readonly role: MemberRole; readonly status: MemberStatus },
  profile: { readonly employmentStatus: EmploymentStatus },
  activeClasses: readonly string[],
  offeredAreaClasses: readonly string[],
): Result<void, DeputyEligibilityError> {
  if (
    member.status !== 'active' ||
    (member.role !== 'teacher' && member.role !== 'deputy_lead') ||
    profile.employmentStatus === 'left'
  ) {
    return err('not_allowed')
  }
  if (offeredAreaClasses.length === 0) return err('no_offered_classes')
  const missing = offeredAreaClasses.filter((c) => !activeClasses.includes(c))
  return missing.length === 0 ? ok() : { ok: false, error: { missing } }
}

// AC-9: the leader holds an active authorisation in every offered class of the area, so the
// school needs no deputy there. False when the school offers none.
export function leaderCoversArea(
  leaderActiveClasses: readonly string[],
  offeredAreaClasses: readonly string[],
): boolean {
  return (
    offeredAreaClasses.length > 0 &&
    offeredAreaClasses.every((c) => leaderActiveClasses.includes(c))
  )
}

// AC-10, AC-11: the role follows the areas. A teacher with a current area becomes a deputy; a
// deputy with none left becomes a teacher. Any other role is never moved here.
export function roleAfterAreas(
  role: MemberRole,
  currentAreaCount: number,
): 'teacher' | 'deputy_lead' | 'unchanged' {
  if (role === 'teacher' && currentAreaCount > 0) return 'deputy_lead'
  if (role === 'deputy_lead' && currentAreaCount === 0) return 'teacher'
  return 'unchanged'
}

// AC-5: the areas a member holds that need this class, so ending its authorisation leaves the area
// without an approval in it (readiness, #18, shows it red). Allowed, with a warning.
export function areasNeedingClass(
  classCode: string,
  heldAreas: readonly {
    readonly area: DeputyArea
    readonly offeredClasses: readonly string[]
  }[],
): readonly DeputyArea[] {
  return heldAreas
    .filter((held) => held.offeredClasses.includes(classCode))
    .map((held) => held.area)
}

// "Tildel" (AC-10): the area, its holder as the page loaded it (none when free), and the leader's
// tick for the three years of practice. Shared by browser and server, no words.
export const assignDeputyAreaForm = z.object({
  memberId: z.uuid(),
  area: deputyAreaSchema,
  expectedHolderId: z.uuid().optional(),
  practiceConfirmed: z.literal(true, { error: 'practice_required' }),
})

// "Avslutt" on a held area (AC-11).
export const endDeputyAreaForm = z.object({ assignmentId: z.uuid() })

export type AssignDeputyAreaForm = z.infer<typeof assignDeputyAreaForm>
export type EndDeputyAreaForm = z.infer<typeof endDeputyAreaForm>
