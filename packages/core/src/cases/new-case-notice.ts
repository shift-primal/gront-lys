import type { AccessActor } from '../access/actor.ts'
import { type CaseTypeRegistry, caseTypeOf } from './registry.ts'

// What `newCaseNotice` needs to know about the case just made (spec 0037).
export type NewCaseNoticeInput = {
  readonly type: string
  readonly reporter: AccessActor
  // The school's active faglig leder with an account; none when there is no such member.
  readonly leaderMemberId: string | undefined
  // The form's id found an existing case: the first create already sent its email.
  readonly replayed: boolean
  // The case's due date, if it has one.
  readonly dueOn: string | undefined
}

// At most this many new case emails per school in 24 hours (spec 0037, AC-9). Mailjet's daily
// cap is shared by every school and also carries resets and invites, so one school's flood of
// reports must not starve the rest. Over it, the case still saves and shows in I dag.
export const newCaseEmailsPerDay = 20

export type NewCaseNotice = {
  readonly leaderMemberId: string
  // Only for a type whose `dueOn` is a deadline to meet, never a meeting's date (AC-5).
  readonly dueOn?: string
}

// Whether a new case emails the faglig leder (AC-1, AC-2): a type that `notifiesLeader`,
// reported by a member other than the active faglig leder, and not a replay. The leader sees
// every case (`app_case_visible`), so they can always open it (AC-4). Whether this deployment
// sends email at all is the edge's call.
export function newCaseNotice(
  input: NewCaseNoticeInput,
  types?: CaseTypeRegistry,
): NewCaseNotice | undefined {
  const def = caseTypeOf(input.type, types)
  if (def.notifiesLeader !== true || input.replayed) return undefined
  if (input.reporter.kind !== 'member') return undefined
  const leaderMemberId = input.leaderMemberId
  if (leaderMemberId === undefined) return undefined
  if (input.reporter.memberId === leaderMemberId) return undefined
  const deadline =
    input.dueOn !== undefined && (def.dateKind ?? 'deadline') === 'deadline'
  return deadline ? { leaderMemberId, dueOn: input.dueOn } : { leaderMemberId }
}
