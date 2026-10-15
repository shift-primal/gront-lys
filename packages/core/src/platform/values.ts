import { z } from 'zod'

// The kinds a `platform_event` row records (spec 0008, AC-15). They also generate the CHECK.
export const platformEventKinds = [
  'admin_created',
  'school_created',
  'school_renamed',
  'dpa_recorded',
  'school_paused',
  'school_resumed',
  'school_closed',
  'leader_invited',
  'invite_resent',
  'invite_withdrawn',
  // Support turned off a leader's two factor (spec 0014, AC-12).
  'two_factor_reset',
] as const

export type PlatformEventKind = (typeof platformEventKinds)[number]

export const platformEventKindSchema = z.enum(platformEventKinds)

// What a `platformHandler` declares it does, for its refusal log line (spec 0008, AC-3).
// Every one needs a system admin; the reads (`school.list`) need nothing more.
export const platformActions = [
  'school.list',
  'school.create',
  'school.rename',
  'school.dpa',
  'school.pause',
  'school.resume',
  'school.close',
  'leader.invite',
  'leader.resend',
  'leader.withdraw',
  'leader.resetTwoFactor',
] as const

export type PlatformAction = (typeof platformActions)[number]
