import { z } from 'zod'
import { err, ok, type Result } from '../result.ts'
import { orgNumberSchema } from './validate.ts'

// The school page's rules (spec 0011): the schema of each section, what the Statens vegvesen
// must hear about, and when a class may be added or removed. Pure: the edge reads the rows under
// the school lock. The schemas carry no words; the web app maps each issue to a message.

// What `school_event` records (AC-8). The list also generates the table's CHECK.
export const schoolEventKinds = [
  'legal_name_changed',
  'org_number_changed',
  'place_of_business_changed',
] as const
export const schoolEventKindSchema = z.enum(schoolEventKinds)
export type SchoolEventKind = z.infer<typeof schoolEventKindSchema>
// The change notice's own steps (spec 0038, AC-16), in the same log but never reportable.
export const changeNoticeEventKinds = [
  'change_notice_started',
  'change_notice_sent',
  'change_line_dismissed',
  'change_line_restored',
  'change_entry_added',
  'change_entry_removed',
] as const
export type ChangeNoticeEventKind = (typeof changeNoticeEventKinds)[number]
// Every kind `school_event` holds; the list generates the CHECK.
export const schoolLogKinds = [
  ...schoolEventKinds,
  ...changeNoticeEventKinds,
] as const
export type SchoolLogKind = (typeof schoolLogKinds)[number]

// An optional text field: trimmed, and an empty one is stored as nothing (AC-3).
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined)

const requiredText = (max: number) => z.string().trim().min(1).max(max)

const version = z.int().min(1)

// The browser forms hold the fields only; the page sends the `version` it loaded with them.

// "Navn og godkjenning" (AC-3). The org number loses its spaces before the mod 11 check.
export const schoolIdentityFields = z.object({
  displayName: requiredText(120),
  legalName: optionalText(200),
  orgNumber: z
    .string()
    .transform((value) => value.replace(/\s/g, ''))
    .pipe(orgNumberSchema),
  approvalReference: optionalText(100),
})

export const schoolIdentityForm = schoolIdentityFields.extend({ version })

export type SchoolIdentityForm = z.infer<typeof schoolIdentityForm>

const addressFields = {
  street: optionalText(200),
  postcode: z
    .string()
    .trim()
    .regex(/^\d{4}$/)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  city: optionalText(100),
}

// All three parts or none (AC-5). The issue has no path: it belongs to the address as a whole.
function addressIsWhole(
  value: {
    readonly street?: string | undefined
    readonly postcode?: string | undefined
    readonly city?: string | undefined
  },
  ctx: z.RefinementCtx,
) {
  const filled = [value.street, value.postcode, value.city].filter(Boolean)
  if (filled.length !== 0 && filled.length !== 3) {
    ctx.addIssue({
      code: 'custom',
      message: 'address_incomplete',
      path: [],
    })
  }
}

// "Forretningssted" and "Postadresse" (AC-5). The parts alone are what the browser form checks
// field by field; `schoolAddressFields` adds the rule over all three, which the form runs on save.
export const schoolAddressParts = z.object(addressFields)

export const schoolAddressFields =
  schoolAddressParts.superRefine(addressIsWhole)

export const schoolAddressForm = z
  .object({ version, ...addressFields })
  .superRefine(addressIsWhole)

export type SchoolAddressForm = z.infer<typeof schoolAddressForm>

// Spaces go first, then the number: an optional plus and 8 to 15 digits (AC-6).
export function normalisePhone(value: string): string {
  return value.replace(/\s/g, '')
}

export const schoolContactFields = z.object({
  name: optionalText(120),
  phone: z
    .string()
    .transform(normalisePhone)
    .pipe(z.string().regex(/^\+?\d{8,15}$/))
    .optional()
    .or(z.literal('').transform(() => undefined)),
  email: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email())
    .transform((value) => value.toLowerCase())
    .optional()
    .or(z.literal('').transform(() => undefined)),
})

export const schoolContactForm = schoolContactFields.extend({ version })

export type SchoolContactForm = z.infer<typeof schoolContactForm>

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  // A real calendar day: Date rolls 2026-02-31 over to March, so it must round trip.
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    )
  })

export const addClassForm = z.object({
  classCode: z.string().min(1).max(20),
  offeredFrom: day,
})

export const teaDateForm = z.object({
  id: z.uuid(),
  version,
  confirmedOn: day.optional(),
})

export const removeClassForm = z.object({
  id: z.uuid(),
  version,
  removedOn: day,
  reason: requiredText(500),
})

// The values a section shows and the log compares: the stored columns, `undefined` for null.
export type SchoolInfoValues = {
  readonly legalName: string | undefined
  readonly orgNumber: string
  readonly visitStreet: string | undefined
  readonly visitPostcode: string | undefined
  readonly visitCity: string | undefined
}

// The notices Statens vegvesen must hear about at once (AC-8): one kind per changed group, so
// three address columns changed together are one `place_of_business_changed`.
export function reportableChanges(
  before: SchoolInfoValues,
  after: SchoolInfoValues,
): readonly SchoolEventKind[] {
  return [
    before.legalName !== after.legalName && 'legal_name_changed',
    before.orgNumber !== after.orgNumber && 'org_number_changed',
    (before.visitStreet !== after.visitStreet ||
      before.visitPostcode !== after.visitPostcode ||
      before.visitCity !== after.visitCity) &&
      'place_of_business_changed',
  ].filter((kind): kind is SchoolEventKind => kind !== false)
}

export type AddClassError = 'overlaps_previous' | 'in_future'

// AC-11: not after today, and never inside an earlier period of the same class. `periods` are
// the class's earlier rows; a period still open ends the question with the unique index.
export function canAddClass(
  periods: readonly { readonly removedOn: string | undefined }[],
  offeredFrom: string,
  today: string,
): Result<void, AddClassError> {
  if (offeredFrom > today) return err('in_future')
  if (
    periods.some((p) => p.removedOn !== undefined && p.removedOn > offeredFrom)
  ) {
    return err('overlaps_previous')
  }
  return ok()
}

export type RemoveClassError = 'before_start' | 'in_future'

// AC-13: from the row's start to today.
export function canRemoveClass(
  row: { readonly offeredFrom: string },
  removedOn: string,
  today: string,
): Result<void, RemoveClassError> {
  if (removedOn > today) return err('in_future')
  if (removedOn < row.offeredFrom) return err('before_start')
  return ok()
}

// AC-12: a TEA date is a day the leader saw the class, so never in the future.
export function canSetTeaDate(
  confirmedOn: string | undefined,
  today: string,
): Result<void, 'in_future'> {
  return confirmedOn !== undefined && confirmedOn > today
    ? err('in_future')
    : ok()
}
