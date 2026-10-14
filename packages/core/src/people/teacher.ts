import { z } from 'zod'
import { addMonths } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import { normalisePhone } from '../tenancy/school-info.ts'
import type {
  MemberEventKind,
  MemberRole,
  MemberStatus,
} from '../tenancy/values.ts'

// The teacher card's rules (spec 0013): the schema of each section, the warnings, who edits
// what, the employment change (and leaving), and what each save records. Pure: the edge reads
// the rows under the school lock. The schemas carry no words; the web app maps each issue to a
// message.

// These arrays also generate the database CHECK constraints.
export const employmentStatuses = ['active', 'substitute', 'left'] as const
export const competenceKinds = [
  'teacher_training',
  'class_extension',
  'continuing_education',
  'faglig_leder_training',
  'safety_course_instructor',
  'first_aid_instructor',
  'be_b96',
  'load_securing',
  'other',
] as const
// The list filter (AC-3): "Nåværende" is the default.
export const teacherListStatuses = [
  'current',
  'active',
  'substitute',
  'left',
] as const

export const employmentStatusSchema = z.enum(employmentStatuses)
export const competenceKindSchema = z.enum(competenceKinds)
export const teacherListStatusSchema = z.enum(teacherListStatuses)

export type EmploymentStatus = z.infer<typeof employmentStatusSchema>
export type CompetenceKind = z.infer<typeof competenceKindSchema>
export type TeacherListStatus = z.infer<typeof teacherListStatusSchema>

// The earliest date any card field takes (AC-17); the latest is today plus 20 years, which needs
// today, so `withinDateBounds` checks it at save time.
export const earliestCardDay = '1950-01-01'

export function latestCardDay(today: string): string {
  return addMonths(today, 12 * 20)
}

export function withinDateBounds(day: string, today: string): boolean {
  return day >= earliestCardDay && day <= latestCardDay(today)
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined)

const version = z.int().min(1)

// A real calendar day from 1950 on: Date rolls 2026-02-31 over to March, so it must round trip.
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    )
  })
  .refine((value) => value >= earliestCardDay)

const optionalDay = day.optional().or(z.literal('').transform(() => undefined))

// "Kontakt" (AC-6). `mobile` is always sent, and empty clears it; `canEditContact` only by the
// leader.
export const teacherContactFields = z.object({
  mobile: z
    .string()
    .transform(normalisePhone)
    .pipe(z.string().regex(/^\+?\d{8,15}$/))
    .optional()
    .or(z.literal('').transform(() => undefined)),
  canEditContact: z.boolean().optional(),
})

// "Ansettelse" (AC-8). The issues on `employedTo` are `end_required` and `end_before_start`.
const employmentShape = {
  status: employmentStatusSchema,
  employedFrom: optionalDay,
  employedTo: optionalDay,
}

function employmentIsWhole(
  value: {
    readonly status: EmploymentStatus
    readonly employedFrom?: string | undefined
    readonly employedTo?: string | undefined
  },
  ctx: z.RefinementCtx,
) {
  if (value.status === 'left' && value.employedTo === undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'end_required',
      path: ['employedTo'],
    })
  }
  if (
    value.employedFrom !== undefined &&
    value.employedTo !== undefined &&
    value.employedTo < value.employedFrom
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'end_before_start',
      path: ['employedTo'],
    })
  }
}

export const teacherEmploymentParts = z.object(employmentShape)
export const teacherEmploymentFields =
  teacherEmploymentParts.superRefine(employmentIsWhole)

// "Helseattest" (AC-7): the form always holds a date; removing sends none.
export const teacherHealthFields = z.object({ validUntil: day })

// "Undervisning" (AC-10).
export const teacherTeachingFields = z.object({
  tgk: z.boolean(),
  tim: z.boolean(),
  firstAid: z.boolean(),
})

// The competence dialog (AC-11). The issue on `validTo` is `end_before_start`.
const competenceShape = {
  kind: competenceKindSchema,
  description: optionalText(200),
  issuer: optionalText(120),
  validFrom: day,
  validTo: optionalDay,
  note: optionalText(500),
}

function competenceIsWhole(
  value: {
    readonly validFrom: string
    readonly validTo?: string | undefined
  },
  ctx: z.RefinementCtx,
) {
  if (value.validTo !== undefined && value.validTo < value.validFrom) {
    ctx.addIssue({
      code: 'custom',
      message: 'end_before_start',
      path: ['validTo'],
    })
  }
}

export const teacherCompetenceParts = z.object(competenceShape)
export const teacherCompetenceFields =
  teacherCompetenceParts.superRefine(competenceIsWhole)

// The server inputs: the fields plus the card's member and the `version` the page loaded with
// them (none when the row does not exist yet, AC-13).
const memberId = z.uuid()

export const teacherContactForm = teacherContactFields.extend({
  memberId,
  version: version.optional(),
})
export const teacherEmploymentForm = z
  .object({ memberId, version: version.optional(), ...employmentShape })
  .superRefine(employmentIsWhole)
export const teacherHealthForm = z.object({
  memberId,
  version: version.optional(),
  validUntil: day.optional(),
})
export const teacherTeachingForm = teacherTeachingFields.extend({
  memberId,
  version: version.optional(),
})
export const addCompetenceForm = z
  .object({ memberId, ...competenceShape })
  .superRefine(competenceIsWhole)
export const saveCompetenceForm = z
  .object({ id: z.uuid(), version, ...competenceShape })
  .superRefine(competenceIsWhole)
export const removeCompetenceForm = z.object({ id: z.uuid(), version })

// The list's search params (AC-3): the URL holds them, so anything odd falls back to the default.
export const teacherListSearch = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: teacherListStatusSchema.optional().catch(undefined),
  page: z.int().min(1).optional().catch(undefined),
})

export type TeacherContactForm = z.infer<typeof teacherContactForm>
export type TeacherEmploymentFields = z.infer<typeof teacherEmploymentFields>
export type TeacherEmploymentForm = z.infer<typeof teacherEmploymentForm>
export type TeacherHealthForm = z.infer<typeof teacherHealthForm>
export type TeacherTeachingForm = z.infer<typeof teacherTeachingForm>
export type TeacherCompetenceFields = z.infer<typeof teacherCompetenceFields>
export type AddCompetenceForm = z.infer<typeof addCompetenceForm>
export type SaveCompetenceForm = z.infer<typeof saveCompetenceForm>
export type RemoveCompetenceForm = z.infer<typeof removeCompetenceForm>
export type TeacherListSearch = z.infer<typeof teacherListSearch>

// The `teacher_profile` values, `undefined` for null. No row reads as `noProfile` (AC-2).
export type TeacherProfile = {
  readonly mobile: string | undefined
  readonly employmentStatus: EmploymentStatus
  readonly employedFrom: string | undefined
  readonly employedTo: string | undefined
  readonly canEditContact: boolean
  readonly teachesTgk: boolean
  readonly teachesTim: boolean
  readonly teachesFirstAid: boolean
}

export const noProfile: TeacherProfile = {
  mobile: undefined,
  employmentStatus: 'active',
  employedFrom: undefined,
  employedTo: undefined,
  canEditContact: false,
  teachesTgk: false,
  teachesTim: false,
  teachesFirstAid: false,
}

export type CompetencePeriod = {
  readonly kind: CompetenceKind
  readonly validFrom: string
  readonly validTo: string | undefined
}

// The person a card is about, and who is looking at it.
export type CardMember = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
}

export type CardActor = {
  readonly memberId: string
  readonly role: MemberRole
}

// AC-7: "Utløpt" before today, "Utløper snart" on or before today plus 6 calendar months.
export function healthWarning(
  validUntil: string | undefined,
  today: string,
): 'expired' | 'expiring' | undefined {
  if (validUntil === undefined) return undefined
  if (validUntil < today) return 'expired'
  if (validUntil <= addMonths(today, 6)) return 'expiring'
  return undefined
}

// AC-10: started on or before today and not yet ended.
export function isCurrentCompetence(
  row: Pick<CompetencePeriod, 'validFrom' | 'validTo'>,
  today: string,
): boolean {
  return (
    row.validFrom <= today &&
    (row.validTo === undefined || row.validTo >= today)
  )
}

// AC-10: first aid is on, and no current Norsk Førstehjelpsråd instructor approval is recorded.
export function firstAidMissing(
  teachesFirstAid: boolean,
  competences: readonly CompetencePeriod[],
  today: string,
): boolean {
  return (
    teachesFirstAid &&
    !competences.some(
      (c) => c.kind === 'first_aid_instructor' && isCurrentCompetence(c, today),
    )
  )
}

// AC-11: current ones first by type order, then the latest start; expired ones apart.
export function sortCompetences<T extends CompetencePeriod>(
  rows: readonly T[],
  today: string,
): { readonly current: readonly T[]; readonly expired: readonly T[] } {
  const ordered = [...rows].sort(
    (a, b) =>
      competenceKinds.indexOf(a.kind) - competenceKinds.indexOf(b.kind) ||
      b.validFrom.localeCompare(a.validFrom),
  )
  const expired = (row: T) => row.validTo !== undefined && row.validTo < today
  return {
    current: ordered.filter((row) => !expired(row)),
    expired: ordered.filter(expired),
  }
}

// The list status (AC-2, AC-3): a deactivated member is always "Sluttet".
export function shownEmploymentStatus(
  member: Pick<CardMember, 'status'>,
  profile: Pick<TeacherProfile, 'employmentStatus'>,
): EmploymentStatus {
  return member.status === 'deactivated' ? 'left' : profile.employmentStatus
}

export type CardSection =
  | 'contact'
  | 'employment'
  | 'health'
  | 'teaching'
  | 'competences'

export type CardEditable = Readonly<Record<CardSection, boolean>>

const nothingEditable: CardEditable = {
  contact: false,
  employment: false,
  health: false,
  teaching: false,
  competences: false,
}

// Who may press "Endre" on which section (AC-4 to AC-11). A closed school or a deactivated
// member edits nothing; the leader edits every section; the card's own teacher or deputy edits
// "Kontakt" only while the leader's switch is on.
export function editableSections(
  actor: CardActor,
  target: CardMember,
  profile: Pick<TeacherProfile, 'canEditContact'>,
  readOnly: boolean,
): CardEditable {
  if (readOnly || target.status === 'deactivated') return nothingEditable
  if (actor.role === 'faglig_leder') {
    return {
      contact: true,
      employment: true,
      health: true,
      teaching: true,
      competences: true,
    }
  }
  const self =
    actor.memberId === target.id &&
    (actor.role === 'teacher' || actor.role === 'deputy_lead')
  return { ...nothingEditable, contact: self && profile.canEditContact }
}

// A self save of "Kontakt" (AC-6): only the mobile, and only while the switch is on.
export function canSaveOwnContact(
  profile: Pick<TeacherProfile, 'canEditContact'>,
  input: Pick<TeacherContactForm, 'canEditContact'>,
): Result<void, 'not_allowed'> {
  return profile.canEditContact && input.canEditContact === undefined
    ? ok()
    : err('not_allowed')
}

export type EmploymentError =
  | 'not_allowed'
  | 'member_deactivated'
  | 'end_required'
  | 'end_before_start'
  | 'invalid_date'

// "Ansettelse" (AC-8, AC-9). Returns the new profile and whether the save is a leaving, which
// the edge writes in the same transaction: the health row deleted and the member deactivated
// (an invited member withdrawn first). The edge refuses `deputy_areas_open` before this.
export function employmentChange(
  actor: CardActor,
  target: CardMember,
  before: TeacherProfile,
  input: TeacherEmploymentFields,
  today: string,
): Result<
  { readonly profile: TeacherProfile; readonly leaving: boolean },
  EmploymentError
> {
  if (target.status === 'deactivated') return err('member_deactivated')
  const leaving = input.status === 'left'
  // The leader leaves only by the handover feature, and nobody ends their own card.
  if (
    leaving &&
    (target.role === 'faglig_leder' || target.id === actor.memberId)
  ) {
    return err('not_allowed')
  }
  // Moving out of `left` clears the end date.
  const employedTo =
    before.employmentStatus === 'left' && !leaving
      ? undefined
      : input.employedTo
  if (leaving && employedTo === undefined) return err('end_required')
  const { employedFrom } = input
  if (
    [employedFrom, employedTo].some(
      (d) => d !== undefined && !withinDateBounds(d, today),
    )
  ) {
    return err('invalid_date')
  }
  if (
    employedFrom !== undefined &&
    employedTo !== undefined &&
    employedTo < employedFrom
  ) {
    return err('end_before_start')
  }
  return ok({
    profile: {
      ...before,
      employmentStatus: input.status,
      employedFrom,
      employedTo,
    },
    leaving,
  })
}

// AC-7 and AC-17: a health date within the card's bounds.
export function canSetHealthDate(
  validUntil: string,
  today: string,
): Result<void, 'invalid_date'> {
  return withinDateBounds(validUntil, today) ? ok() : err('invalid_date')
}

// AC-11 and AC-17: a competence starts on or before today, and every date is within bounds.
export function canSaveCompetence(
  input: Pick<TeacherCompetenceFields, 'validFrom' | 'validTo'>,
  today: string,
): Result<void, 'in_future' | 'invalid_date'> {
  if (
    !withinDateBounds(input.validFrom, today) ||
    (input.validTo !== undefined && !withinDateBounds(input.validTo, today))
  ) {
    return err('invalid_date')
  }
  return input.validFrom > today ? err('in_future') : ok()
}

// What a profile save records (AC-12): at most one kind per changed group, none when nothing
// differs.
export function profileChanges(
  before: TeacherProfile,
  after: TeacherProfile,
): readonly MemberEventKind[] {
  return [
    before.mobile !== after.mobile && 'contact_changed',
    before.canEditContact !== after.canEditContact &&
      'contact_permission_changed',
    (before.employmentStatus !== after.employmentStatus ||
      before.employedFrom !== after.employedFrom ||
      before.employedTo !== after.employedTo) &&
      'employment_changed',
    (before.teachesTgk !== after.teachesTgk ||
      before.teachesTim !== after.teachesTim ||
      before.teachesFirstAid !== after.teachesFirstAid) &&
      'teaching_changed',
  ].filter((kind): kind is MemberEventKind => kind !== false)
}

export type CompetenceValues = CompetencePeriod & {
  readonly description: string | undefined
  readonly issuer: string | undefined
  readonly note: string | undefined
}

// Whether a competence save changes anything (AC-5): an equal save writes nothing.
export function competenceChanged(
  before: CompetenceValues,
  after: CompetenceValues,
): boolean {
  return (
    before.kind !== after.kind ||
    before.description !== after.description ||
    before.issuer !== after.issuer ||
    before.validFrom !== after.validFrom ||
    before.validTo !== after.validTo ||
    before.note !== after.note
  )
}
