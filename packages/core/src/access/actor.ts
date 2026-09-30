import type { Actor } from '../cases/case.ts'
import type { SchoolAccess } from '../tenancy/access.ts'
import type { DeputyArea, MemberRole } from '../tenancy/values.ts'

// Who asks, as every permission check sees it: built from the `withSchool` scope for a
// signed in member, or the system itself for a worker job (`withSchoolJob`).
export type MemberActor = {
  readonly kind: 'member'
  readonly memberId: string
  readonly role: MemberRole
  readonly access: SchoolAccess
  // The areas the member currently holds; always empty unless the role is `deputy_lead`.
  readonly deputyAreas: readonly DeputyArea[]
}

export type AccessActor = MemberActor | { readonly kind: 'system' }

// The actor as the timeline records it.
export function timelineActor(actor: AccessActor): Actor {
  return actor.kind === 'member'
    ? { kind: 'member', memberId: actor.memberId }
    : { kind: 'system' }
}
