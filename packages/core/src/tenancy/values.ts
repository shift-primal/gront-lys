import { z } from 'zod'

// These arrays also generate the database CHECK constraints, so both sides stay in step.
export const memberRoles = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
  'office',
] as const
export const memberStatuses = [
  'no_login',
  'invited',
  'active',
  'deactivated',
] as const
// The roles the faglig leder may give on the people page (spec 0010). The leader role moves only
// by handover (#16).
export const schoolRoles = ['teacher', 'deputy_lead', 'office'] as const
// The roles a leader picks on the people page (spec 0015, AC-11): `deputy_lead` follows the
// deputy areas instead, so it is never invited or changed to by hand.
export const assignableRoles = ['teacher', 'office'] as const
// The roles that teach (spec 0018, AC-6): who a deviation may concern. Generates no CHECK.
export const teachingRoles = ['teacher', 'deputy_lead', 'faglig_leder'] as const
// What `member_event` records (spec 0010, AC-15).
export const memberEventKinds = [
  'member_invited',
  'invite_resent',
  'invite_withdrawn',
  'invite_accepted',
  'member_deactivated',
  'member_reactivated',
  'role_changed',
  'password_reset_sent',
  // The teacher card (spec 0013, AC-12): ids and kinds only, never the values.
  'contact_changed',
  'contact_permission_changed',
  'health_changed',
  'health_removed',
  'employment_changed',
  'teaching_changed',
  'competence_added',
  'competence_changed',
  'competence_removed',
  // A leader turned off a member's two factor (spec 0014, AC-11).
  'two_factor_reset',
  // Class authorisations and deputy areas (spec 0015, AC-13): no class or area, ids only.
  'authorisation_added',
  'authorisation_confirmed',
  'authorisation_ended',
  'authorisation_removed',
  'deputy_area_assigned',
  'deputy_area_ended',
  // The approval period and etterutdanning (spec 0023, AC-16): ids and kinds only.
  'approval_period_changed',
  'approval_period_removed',
  'continuing_education_added',
  'continuing_education_removed',
  // A class's special education day (spec 0023, AC-16, AC-21).
  'special_education_changed',
] as const
export const schoolStatuses = ['active', 'suspended', 'closed'] as const
export const deputyAreas = ['mc', 'am146', 'tractor'] as const

export const memberRoleSchema = z.enum(memberRoles)
export const memberStatusSchema = z.enum(memberStatuses)
export const schoolRoleSchema = z.enum(schoolRoles)
export const assignableRoleSchema = z.enum(assignableRoles)
export const memberEventKindSchema = z.enum(memberEventKinds)
export const schoolStatusSchema = z.enum(schoolStatuses)
export const deputyAreaSchema = z.enum(deputyAreas)

export type MemberRole = z.infer<typeof memberRoleSchema>
export type MemberStatus = z.infer<typeof memberStatusSchema>
export type SchoolRole = z.infer<typeof schoolRoleSchema>
export type AssignableRole = z.infer<typeof assignableRoleSchema>
export type MemberEventKind = z.infer<typeof memberEventKindSchema>
export type SchoolStatus = z.infer<typeof schoolStatusSchema>
export type DeputyArea = z.infer<typeof deputyAreaSchema>
