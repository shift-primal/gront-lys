import { z } from 'zod'
import { addDays } from '../oslo.ts'
import { err, ok, type Result } from '../result.ts'
import type { MemberStatus } from '../tenancy/values.ts'
import {
  cardDaySchema,
  type EmploymentStatus,
  withinDateBounds,
} from './teacher.ts'

// Class authorisations (spec 0015): one row per teacher and licence class, current while it has
// no end date, and an append only log of checks. The state is always worked out here from those
// rows and today, never stored, so the card, the list, the filter and readiness (#18) agree.
// Pure: the edge reads the rows under the school lock. The schemas carry no words.

// These arrays also generate the database CHECK constraints.
export const authorisationShown = ['svv', 'teacher_document', 'other'] as const

// The 19 classes the `licence_class` seed holds (migration 0003), so the schemas can check a code.
// A test pins this list to the seed.
export const licenceClassCodes = [
  'AM146',
  'AM147',
  'A1',
  'A2',
  'A',
  'B',
  'B78',
  'B96',
  'BE',
  'C1',
  'C1E',
  'C',
  'CE',
  'D1',
  'D1E',
  'D',
  'DE',
  'S',
  'T',
] as const

export type LicenceClassCode = (typeof licenceClassCodes)[number]

// An automatic only B is covered by the B approval, so it is never authorised on its own (AC-3).
export const authorisableClassCodes = licenceClassCodes.filter(
  (code) => code !== 'B78',
)

export const authorisationShownSchema = z.enum(authorisationShown)
export const authorisableClassSchema = z.enum(authorisableClassCodes)
export type AuthorisableClassCode = z.infer<typeof authorisableClassSchema>

export type AuthorisationShown = z.infer<typeof authorisationShownSchema>

export function authorisableClasses<T extends { readonly code: string }>(
  classes: readonly T[],
): readonly T[] {
  return classes.filter((c) => c.code !== 'B78')
}

// "Beskriv dokumentasjonen" (AC-4): trimmed, 1 to 200, only kept for "Annen dokumentasjon".
const shownNote = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => value || undefined)

// The ticked "Jeg har kontrollert …" box. The issue is `attest_required`.
const attested = z
  .boolean()
  .refine((value) => value, { message: 'attest_required' })

const checkBase = {
  shown: authorisationShownSchema,
  shownNote,
  checkedOn: cardDaySchema,
  attested,
}

type CheckLike = {
  readonly shown?: AuthorisationShown | undefined
  readonly shownNote?: string | undefined
  readonly checkedOn?: string | undefined
}

// The rules a check needs beyond its fields (AC-4): a description for "Annen dokumentasjon", and
// an approval that holds on the day it was checked. Issues `note_required` and `before_check_date`.
function noteIsWhole(value: CheckLike, ctx: z.RefinementCtx, path: string[]) {
  if (value.shown === 'other' && value.shownNote === undefined) {
    ctx.addIssue({ code: 'custom', message: 'note_required', path })
  }
}

function validUntilHolds(
  checkedOn: string | undefined,
  validUntil: string | undefined,
  ctx: z.RefinementCtx,
  path: (string | number)[],
) {
  if (
    checkedOn !== undefined &&
    validUntil !== undefined &&
    validUntil < checkedOn
  ) {
    ctx.addIssue({ code: 'custom', message: 'before_check_date', path })
  }
}

// A check as the server takes it (AC-4).
export const authorisationCheckParts = z.object({
  ...checkBase,
  validUntil: cardDaySchema,
})

function checkIsWhole(
  value: z.infer<typeof authorisationCheckParts>,
  ctx: z.RefinementCtx,
) {
  noteIsWhole(value, ctx, ['shownNote'])
  validUntilHolds(value.checkedOn, value.validUntil, ctx, ['validUntil'])
}

const id = z.uuid()
const version = z.int().min(1)

// The server inputs stay plain objects (`schoolInput` extends them); the edge stores a note only
// for "Annen dokumentasjon".
export const confirmAuthorisationForm = authorisationCheckParts
  .extend({ id, version })
  .superRefine(checkIsWhole)

// "Legg til klasser" (AC-3): at least one class, each code once; with a check, each class has its
// own "Gyldig til" and the rest of the check is shared.
export const addAuthorisationsForm = z
  .object({
    memberId: id,
    classes: z
      .array(
        z.object({
          code: authorisableClassSchema,
          validUntil: cardDaySchema.optional(),
        }),
      )
      .min(1, { message: 'classes_required' })
      .max(authorisableClassCodes.length),
    check: z.object(checkBase).optional(),
    // Spec 0023, AC-21: one special education day for every class added.
    specialEducationOn: cardDaySchema.optional(),
  })
  .superRefine((value, ctx) => {
    const codes = value.classes.map((c) => c.code)
    if (new Set(codes).size !== codes.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'duplicate_class',
        path: ['classes'],
      })
    }
    const { check } = value
    if (!check) return
    noteIsWhole(check, ctx, ['check', 'shownNote'])
    value.classes.forEach((c, i) => {
      if (c.validUntil === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'required',
          path: ['classes', i, 'validUntil'],
        })
      }
      validUntilHolds(check.checkedOn, c.validUntil, ctx, [
        'classes',
        i,
        'validUntil',
      ])
    })
  })

// "Avslutt" and "Fjern" (AC-5).
export const endAuthorisationForm = z.object({
  id,
  version,
  endedOn: cardDaySchema,
})
export const removeAuthorisationForm = z.object({ id, version })
// "Spesialutdanning" (spec 0023, AC-21): no day clears it.
export const specialEducationForm = z.object({
  id,
  version,
  specialEducationOn: cardDaySchema.optional(),
})

export type EndAuthorisationForm = z.infer<typeof endAuthorisationForm>
export type RemoveAuthorisationForm = z.infer<typeof removeAuthorisationForm>
export type SpecialEducationForm = z.infer<typeof specialEducationForm>

export type ConfirmAuthorisationForm = z.infer<typeof confirmAuthorisationForm>
export type AddAuthorisationsForm = z.infer<typeof addAuthorisationsForm>

// The dialogs as the browser holds them (AC-3, AC-4): plain strings, so an empty field is
// allowed until it is sent, checked against the server's today. The issues are codes the web app
// words: `required`, `too_long`, `note_required`, `invalid_date`, `in_future`,
// `before_check_date`, `attest_required` and `classes_required`.
const dialogCheck = {
  shown: z.string(),
  shownNote: z.string(),
  checkedOn: z.string(),
  attested: z.boolean(),
}

type DialogCheck = {
  readonly shown: string
  readonly shownNote: string
  readonly checkedOn: string
  readonly attested: boolean
}

function dialogCheckIssues(
  value: DialogCheck,
  validUntils: readonly {
    readonly path: readonly string[]
    readonly typed: string
  }[],
  today: string,
  ctx: z.RefinementCtx,
) {
  const issue = (message: string, path: readonly string[]) =>
    ctx.addIssue({ code: 'custom', message, path: [...path] })
  const shown = authorisationShownSchema.safeParse(value.shown)
  if (!shown.success) issue('required', ['shown'])
  const note = value.shownNote.trim()
  if (note.length > 200) issue('too_long', ['shownNote'])
  noteIsWhole({ shown: shown.data, shownNote: note || undefined }, ctx, [
    'shownNote',
  ])
  const day = (typed: string, path: readonly string[]) => {
    const parsed = cardDaySchema.safeParse(typed)
    if (!parsed.success) {
      issue(typed ? 'invalid_date' : 'required', path)
      return undefined
    }
    if (!withinDateBounds(parsed.data, today)) {
      issue('invalid_date', path)
      return undefined
    }
    return parsed.data
  }
  const checkedOn = day(value.checkedOn, ['checkedOn'])
  if (checkedOn !== undefined && checkedOn > today) {
    issue('in_future', ['checkedOn'])
  }
  for (const { path, typed } of validUntils) {
    const validUntil = day(typed, path)
    validUntilHolds(checkedOn, validUntil, ctx, [...path])
  }
  if (!value.attested) issue('attest_required', ['attested'])
}

// "Spesialutdanning fullført" (spec 0023, AC-21): empty, or a day in the card's bounds and not
// after today.
function specialEducationIssues(
  typed: string,
  today: string,
  ctx: z.RefinementCtx,
) {
  if (typed === '') return
  const issue = (message: string) =>
    ctx.addIssue({ code: 'custom', message, path: ['specialEducationOn'] })
  const parsed = cardDaySchema.safeParse(typed)
  if (!parsed.success || !withinDateBounds(parsed.data, today)) {
    issue('invalid_date')
  } else if (parsed.data > today) {
    issue('in_future')
  }
}

export function specialEducationFieldsOn(today: string) {
  return z
    .object({ specialEducationOn: z.string() })
    .superRefine((value, ctx) =>
      specialEducationIssues(value.specialEducationOn, today, ctx),
    )
}

// "Bekreft" and "Bekreft på nytt" (AC-4).
export function confirmAuthorisationFieldsOn(today: string) {
  return z
    .object({ ...dialogCheck, validUntil: z.string() })
    .superRefine((value, ctx) =>
      dialogCheckIssues(
        value,
        [{ path: ['validUntil'], typed: value.validUntil }],
        today,
        ctx,
      ),
    )
}

export type ConfirmAuthorisationFields = z.input<
  ReturnType<typeof confirmAuthorisationFieldsOn>
>

// "Legg til klasser" (AC-3): ticked classes, "Kontroller nå" or "senere", and one "Gyldig til" per
// class. Only the ticked classes count, and the check fields only when checking now.
export function addAuthorisationsFieldsOn(today: string) {
  return z
    .object({
      classes: z.array(authorisableClassSchema),
      when: z.enum(['now', 'later']),
      ...dialogCheck,
      validUntil: z.record(z.string(), z.string()),
      specialEducationOn: z.string(),
    })
    .superRefine((value, ctx) => {
      if (value.classes.length === 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'classes_required',
          path: ['classes'],
        })
      }
      specialEducationIssues(value.specialEducationOn, today, ctx)
      if (value.when === 'later') return
      dialogCheckIssues(
        value,
        value.classes.map((code) => ({
          path: ['validUntil', code],
          typed: value.validUntil[code] ?? '',
        })),
        today,
        ctx,
      )
    })
}

export type AddAuthorisationsFields = z.input<
  ReturnType<typeof addAuthorisationsFieldsOn>
>

// "Avslutt" (AC-5): the end day, checked in the browser against the server's today, the day
// the row was made and its latest check.
export function endAuthorisationFieldsOn(
  today: string,
  row: {
    readonly createdDay: string
    readonly latestCheckedOn: string | undefined
  },
) {
  return z.object({ endedOn: z.string() }).superRefine((value, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: 'custom', message, path: ['endedOn'] })
    const parsed = cardDaySchema.safeParse(value.endedOn)
    if (!parsed.success) {
      issue(value.endedOn ? 'invalid_date' : 'required')
      return
    }
    const allowed = canEnd({ endedOn: undefined, ...row }, parsed.data, today)
    if (!allowed.ok) issue(allowed.error)
  })
}

// The confirm dialog's values as the server's input.
export function toConfirmAuthorisation(
  row: { readonly id: string; readonly version: number },
  fields: ConfirmAuthorisationFields,
): z.input<typeof confirmAuthorisationForm> {
  return {
    id: row.id,
    version: row.version,
    shown: fields.shown as AuthorisationShown,
    shownNote: fields.shownNote,
    checkedOn: fields.checkedOn,
    validUntil: fields.validUntil,
    attested: fields.attested,
  }
}

export function toAddAuthorisations(
  memberId: string,
  fields: Omit<AddAuthorisationsFields, 'classes' | 'validUntil'> & {
    readonly classes: readonly AddAuthorisationsFields['classes'][number][]
    readonly validUntil: Readonly<Record<string, string>>
  },
): z.input<typeof addAuthorisationsForm> {
  const now = fields.when === 'now'
  return {
    memberId,
    classes: fields.classes.map((code) => ({
      code,
      validUntil: now ? fields.validUntil[code] : undefined,
    })),
    check: now
      ? {
          shown: fields.shown as AuthorisationShown,
          shownNote: fields.shownNote,
          checkedOn: fields.checkedOn,
          attested: fields.attested,
        }
      : undefined,
    specialEducationOn: fields.specialEducationOn || undefined,
  }
}

export type AuthorisationCheck = {
  readonly id: string
  readonly confirmedAt: Date
  readonly checkedOn: string
  readonly validUntil: string
}

// The check that counts (AC-6): the latest `confirmed_at`, then the highest id (a time ordered
// uuidv7), so two checks in one instant still have one winner.
export function latestCheck<
  T extends Pick<AuthorisationCheck, 'id' | 'confirmedAt'>,
>(checks: readonly T[]): T | undefined {
  return checks.reduce<T | undefined>((latest, check) => {
    if (!latest) return check
    const byTime = check.confirmedAt.getTime() - latest.confirmedAt.getTime()
    if (byTime !== 0) return byTime > 0 ? check : latest
    return check.id > latest.id ? check : latest
  }, undefined)
}

export const authorisationStates = [
  'ended',
  'waiting',
  'expired',
  'expiring',
  'valid',
] as const

export type AuthorisationState = (typeof authorisationStates)[number]

// How far ahead an approval counts as "Utløper snart" (AC-6).
export const expiringWithinDays = 90

// AC-6, with `today` the Oslo day: ended, waiting with no check, else from the latest check.
export function authorisationState(
  row: { readonly endedOn: string | undefined },
  checks: readonly Pick<
    AuthorisationCheck,
    'id' | 'confirmedAt' | 'validUntil'
  >[],
  today: string,
): AuthorisationState {
  if (row.endedOn !== undefined) return 'ended'
  const latest = latestCheck(checks)
  if (!latest) return 'waiting'
  if (latest.validUntil < today) return 'expired'
  if (latest.validUntil <= addDays(today, expiringWithinDays)) return 'expiring'
  return 'valid'
}

// AC-6: it counts only while valid or expiring, and only for a member still at the school.
// Derived, so reactivating a member restores it.
export function isActiveAuthorisation(
  state: AuthorisationState,
  member: { readonly status: MemberStatus },
  profile: { readonly employmentStatus: EmploymentStatus },
): boolean {
  return (
    (state === 'valid' || state === 'expiring') &&
    member.status !== 'deactivated' &&
    profile.employmentStatus !== 'left'
  )
}

// The teacher list's "Klasser" cell (AC-12): the codes of the member's active authorisations in
// class order, and whether any current row still waits for its first check.
export function classesCell(
  rows: readonly {
    readonly classCode: string
    readonly sortOrder: number
    readonly endedOn: string | undefined
    readonly checks: readonly Pick<
      AuthorisationCheck,
      'id' | 'confirmedAt' | 'validUntil'
    >[]
  }[],
  member: { readonly status: MemberStatus },
  profile: { readonly employmentStatus: EmploymentStatus },
  today: string,
): { readonly codes: readonly string[]; readonly waiting: readonly string[] } {
  const states = rows.map((row) => ({
    row,
    state: authorisationState(row, row.checks, today),
  }))
  const codes = (keep: (state: AuthorisationState) => boolean) =>
    states
      .filter(({ state }) => keep(state))
      .map(({ row }) => row)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((row) => row.classCode)
  return {
    codes: codes((state) => isActiveAuthorisation(state, member, profile)),
    // The waiting classes by name, so the list says which one waits ("BE venter").
    waiting: codes((state) => state === 'waiting'),
  }
}

// The order AC-2 lists current rows in: waiting, expired, expiring, valid, each by class order.
const currentOrder: readonly AuthorisationState[] = [
  'waiting',
  'expired',
  'expiring',
  'valid',
]

export function sortAuthorisations<
  T extends { readonly state: AuthorisationState; readonly sortOrder: number },
>(
  rows: readonly T[],
  endedOn: (row: T) => string | undefined,
): { readonly current: readonly T[]; readonly history: readonly T[] } {
  const current = rows
    .filter((row) => row.state !== 'ended')
    .sort(
      (a, b) =>
        currentOrder.indexOf(a.state) - currentOrder.indexOf(b.state) ||
        a.sortOrder - b.sortOrder,
    )
  const history = rows
    .filter((row) => row.state === 'ended')
    .sort(
      (a, b) =>
        (endedOn(b) ?? '').localeCompare(endedOn(a) ?? '') ||
        a.sortOrder - b.sortOrder,
    )
  return { current, history }
}

export type CheckDateError = 'in_future' | 'invalid_date' | 'before_check_date'

// AC-4 and AC-17 at save time, when today is known: checked on or before today, every date
// within the card's bounds, and the approval holding on the day it was checked.
export function canRecordCheck(
  check: { readonly checkedOn: string; readonly validUntil: string },
  today: string,
): Result<void, CheckDateError> {
  if (
    !withinDateBounds(check.checkedOn, today) ||
    !withinDateBounds(check.validUntil, today)
  ) {
    return err('invalid_date')
  }
  if (check.checkedOn > today) return err('in_future')
  if (check.validUntil < check.checkedOn) return err('before_check_date')
  return ok()
}

// AC-4: approval periods end on 31 December, so any other day gets a gentle hint.
export function periodEndHint(validUntil: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(validUntil) && !validUntil.endsWith('-12-31')
  )
}

// AC-4: "Bekreft" or "Bekreft på nytt" on any row that has not ended.
export function canConfirm(row: {
  readonly endedOn: string | undefined
}): Result<void, 'ended'> {
  return row.endedOn === undefined ? ok() : err('ended')
}

// AC-5: "Avslutt" on a current row, dated on or before today, not before the day the row was
// made, and not before its latest check.
export function canEnd(
  row: {
    readonly endedOn: string | undefined
    readonly createdDay: string
    readonly latestCheckedOn: string | undefined
  },
  endedOn: string,
  today: string,
): Result<void, 'ended' | 'in_future' | 'invalid_date' | 'before_check'> {
  if (row.endedOn !== undefined) return err('ended')
  if (!withinDateBounds(endedOn, today)) return err('invalid_date')
  if (endedOn > today) return err('in_future')
  if (endedOn < row.createdDay) return err('invalid_date')
  if (row.latestCheckedOn !== undefined && endedOn < row.latestCheckedOn) {
    return err('before_check')
  }
  return ok()
}

// AC-5: "Fjern" only on a row with no check, which is a row typed by mistake.
export function canRemove(checkCount: number): Result<void, 'has_checks'> {
  return checkCount === 0 ? ok() : err('has_checks')
}
