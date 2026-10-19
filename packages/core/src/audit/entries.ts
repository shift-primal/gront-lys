import type { MemberRole } from '../tenancy/values.ts'

// A `role_changed` event of the member, the role they left (`from_role`) and when.
export type LaterRoleChange = {
  readonly at: string
  readonly fromRole: MemberRole
}

// The member's role when the entry was written (spec 0016, AC-3): the role they left at their
// first role change after it, else their current role. `at` texts share one fixed UTC format, so
// they compare as strings.
export function roleAt(
  currentRole: MemberRole,
  changes: readonly LaterRoleChange[],
  at: string,
): MemberRole {
  const first = changes
    .filter((c) => c.at > at)
    .reduce<LaterRoleChange | undefined>(
      (earliest, c) => (!earliest || c.at < earliest.at ? c : earliest),
      undefined,
    )
  return first?.fromRole ?? currentRole
}

// Opening your own teacher card is not a sensitive read (AC-6); every other read is.
export function isRecordedRead(
  actorMemberId: string,
  subjectMemberId: string | undefined,
): boolean {
  return subjectMemberId !== actorMemberId
}
