import { displayNameSchema, dpaFields } from '@gront-lys/core/platform'
import { isValidOrgNumber, isValidSlug } from '@gront-lys/core/tenancy'
import { m } from '@gront-lys/i18n/messages'
import type { z } from 'zod'
import { fieldMessage } from '#/features/cases/form-errors'

// Field checks for the admin forms, as words. The schemas live in core and carry no words; the
// server runs the same schemas again (spec 0008, AC-5, AC-6, AC-7).

export function checkWith(
  schema: z.ZodType,
  value: unknown,
): string | undefined {
  const parsed = schema.safeParse(value)
  return parsed.success ? undefined : fieldMessage(parsed.error.issues)
}

export function checkDisplayName(value: string): string | undefined {
  return checkWith(displayNameSchema, value)
}

export function checkSlug(value: string): string | undefined {
  return isValidSlug(value) ? undefined : m.school_error_slug()
}

export function checkOrgNumber(value: string): string | undefined {
  return isValidOrgNumber(value.trim())
    ? undefined
    : m.school_error_org_number()
}

export type DpaValues = {
  readonly signedOn: string
  readonly agreementVersion: string
  readonly signedBy: string
}

// The three agreement fields go together (AC-6). `optional` lets all three stay empty, as on
// the new school form.
export function dpaErrors(
  values: DpaValues,
  options: { readonly optional: boolean },
): Partial<Record<keyof DpaValues, string>> {
  const filled = [values.signedOn, values.agreementVersion, values.signedBy]
  if (options.optional && filled.every((v) => v.trim() === '')) return {}
  const shape = dpaFields.shape
  return {
    signedOn: checkWith(shape.signedOn, values.signedOn),
    agreementVersion: checkWith(
      shape.agreementVersion,
      values.agreementVersion,
    ),
    signedBy: checkWith(shape.signedBy, values.signedBy),
  }
}
