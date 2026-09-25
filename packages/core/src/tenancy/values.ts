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
export const schoolStatuses = ['active', 'suspended', 'closed'] as const
export const deputyAreas = ['mc', 'am146', 'tractor'] as const

export const memberRoleSchema = z.enum(memberRoles)
export const memberStatusSchema = z.enum(memberStatuses)
export const schoolStatusSchema = z.enum(schoolStatuses)
export const deputyAreaSchema = z.enum(deputyAreas)

export type MemberRole = z.infer<typeof memberRoleSchema>
export type MemberStatus = z.infer<typeof memberStatusSchema>
export type SchoolStatus = z.infer<typeof schoolStatusSchema>
export type DeputyArea = z.infer<typeof deputyAreaSchema>
