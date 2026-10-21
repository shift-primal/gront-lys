import type { MemberRole } from '../tenancy/values.ts'

type SchoolRule = {
  readonly roles: readonly MemberRole[]
  // Roles also allowed when the target member is the actor.
  readonly self?: readonly MemberRole[]
  // Refused with `read_only` in a closed school.
  readonly write?: true
}

const everyRole = ['faglig_leder', 'deputy_lead', 'teacher', 'office'] as const
const leaderOnly = ['faglig_leder'] as const

// Every action outside a case (spec 0004, Security model). Keys whose code does not exist yet
// are declared now and called by the feature that builds them.
export const schoolActions = {
  // Opening the school layout: every member who may enter it (spec 0006, AC-13).
  'school.open': { roles: everyRole },
  // RLS filters the rows, so everyone may ask.
  'case.list': { roles: everyRole },
  'case.create': { roles: everyRole, write: true },
  'case.read': { roles: everyRole },
  'case.update': { roles: everyRole, write: true },
  'report.generate': { roles: ['faglig_leder', 'deputy_lead'] },
  'authorisation.confirm': { roles: leaderOnly, write: true },
  'deputyArea.assign': { roles: leaderOnly, write: true },
  // The people page (spec 0010, AC-2).
  'member.list': { roles: leaderOnly },
  'member.invite': { roles: leaderOnly, write: true },
  'member.resetAccess': { roles: leaderOnly, write: true },
  'member.changeRole': { roles: leaderOnly, write: true },
  'member.deactivate': { roles: leaderOnly, write: true },
  'member.reactivate': { roles: leaderOnly, write: true },
  'member.handover': { roles: leaderOnly, write: true },
  'member.withdrawInvite': { roles: leaderOnly, write: true },
  'teacher.viewCard': {
    roles: leaderOnly,
    self: ['teacher', 'deputy_lead'],
  },
  // The teacher list and card (spec 0013, AC-1): the leader lists and edits every card; a
  // teacher or deputy edits their own mobile, and core then checks the leader's switch.
  'teacher.list': { roles: leaderOnly },
  'teacher.editCard': { roles: leaderOnly, write: true },
  'teacher.editOwnContact': {
    roles: [],
    self: ['teacher', 'deputy_lead'],
    write: true,
  },
  // The school page (spec 0011, AC-1): the leader reads and writes it, nobody else.
  'school.viewInfo': { roles: leaderOnly },
  'school.editInfo': { roles: leaderOnly, write: true },
  // The readiness board and its Innboks summary (spec 0022, AC-1).
  'readiness.view': { roles: leaderOnly },
  // The annual plan (spec 0025, AC-17): the faglig leder plans and records, teachers and deputy
  // leads read their own lines and confirm what was recorded about them.
  'plan.read': { roles: ['faglig_leder', 'deputy_lead', 'teacher'] },
  // The leader's whole plan (AC-13): a read, so a closed school's faglig leder still opens it.
  'plan.view': { roles: leaderOnly },
  'plan.manage': { roles: leaderOnly, write: true },
  'plan.confirm': { roles: ['deputy_lead', 'teacher'], write: true },
  'personalData.manage': { roles: leaderOnly, write: true },
  'auditLog.read': { roles: leaderOnly },
  'feedback.read': { roles: leaderOnly },
  // "Meld fra om et problem" (spec 0031, AC-5): everyone, and not a write, so a closed school's
  // last faglig leder can still report.
  'support.report': { roles: everyRole },
} as const satisfies Readonly<Record<string, SchoolRule>>

export type SchoolActionKey = keyof typeof schoolActions

export const schoolActionKeys = Object.keys(
  schoolActions,
) as readonly SchoolActionKey[]

export function schoolRule(key: SchoolActionKey): SchoolRule {
  return schoolActions[key]
}
