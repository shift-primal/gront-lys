import { z } from 'zod'
import { osloDay } from '../oslo.ts'
import { orgNumberSchema, slugSchema } from '../tenancy/validate.ts'

// One Zod schema per admin form (spec 0008), shared by the browser form and the server
// validator. They carry no words: the web app maps each issue to a message.

const trimmed = (max: number) => z.string().trim().min(1).max(max)

export const displayNameSchema = trimmed(120)

// The data processing agreement (GDPR art. 28): all three fields together (AC-6).
export const dpaFields = z.object({
  signedOn: z.iso.date(),
  agreementVersion: trimmed(40),
  signedBy: trimmed(120),
})

export type DpaFields = z.infer<typeof dpaFields>

export const createSchoolForm = z.object({
  displayName: displayNameSchema,
  slug: slugSchema,
  orgNumber: orgNumberSchema,
  dpa: dpaFields.optional(),
})

export type CreateSchoolForm = z.infer<typeof createSchoolForm>

// AC-6: only the display name changes; the slug is fixed after insert.
export const renameSchoolForm = z.object({ displayName: displayNameSchema })

// Stored lower cased, so a re invite of the same address finds its old row (AC-7, AC-8).
export const inviteEmailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform((email) => email.toLowerCase())

export const inviteLeaderForm = z.object({
  givenName: trimmed(120),
  familyName: trimmed(120),
  email: inviteEmailSchema,
})

export type InviteLeaderForm = z.infer<typeof inviteLeaderForm>

// The agreement cannot be signed after today, counted in Europe/Oslo (AC-6).
export function dpaDateAllowed(signedOn: string, now: Date): boolean {
  return signedOn <= osloDay(now)
}
