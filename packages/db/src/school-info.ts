import { err, ok, type Result } from '@gront-lys/core/result'
import {
  type AddClassError,
  canAddClass,
  canRemoveClass,
  canSetTeaDate,
  type RemoveClassError,
  reportableChanges,
  type SchoolAddressForm,
  type SchoolContactForm,
  type SchoolIdentityForm,
  type SchoolInfoValues,
} from '@gront-lys/core/tenancy'
import { and, asc, eq, isNull, notInArray } from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import { lockLeaderContext } from './member.ts'
import {
  classOffered,
  licenceClass,
  school,
  schoolEvent,
} from './schema/index.ts'
import type { Tx } from './tenancy.ts'

// The school page on the app role (spec 0011), inside `withSchool`: RLS keeps every read and
// write to the school in context, and the leader policies refuse anyone but the active faglig
// leder. Each write takes the school lock first and checks its rules before its first write.

export type SchoolInfo = {
  readonly version: number
  readonly status: 'active' | 'suspended' | 'closed'
  readonly displayName: string
  readonly legalName: string | undefined
  readonly orgNumber: string
  readonly approvalReference: string | undefined
  readonly visitStreet: string | undefined
  readonly visitPostcode: string | undefined
  readonly visitCity: string | undefined
  readonly postalStreet: string | undefined
  readonly postalPostcode: string | undefined
  readonly postalCity: string | undefined
  readonly contactName: string | undefined
  readonly contactPhone: string | undefined
  readonly contactEmail: string | undefined
}

export async function readSchoolInfo(
  tx: Tx,
  schoolId: string,
): Promise<SchoolInfo | undefined> {
  const [row] = await tx.select().from(school).where(eq(school.id, schoolId))
  if (!row) return undefined
  return {
    version: row.version,
    status: row.status,
    displayName: row.displayName,
    legalName: row.legalName ?? undefined,
    orgNumber: row.orgNumber,
    approvalReference: row.approvalReference ?? undefined,
    visitStreet: row.visitStreet ?? undefined,
    visitPostcode: row.visitPostcode ?? undefined,
    visitCity: row.visitCity ?? undefined,
    postalStreet: row.postalStreet ?? undefined,
    postalPostcode: row.postalPostcode ?? undefined,
    postalCity: row.postalCity ?? undefined,
    contactName: row.contactName ?? undefined,
    contactPhone: row.contactPhone ?? undefined,
    contactEmail: row.contactEmail ?? undefined,
  }
}

export type SaveSchoolError = 'not_found' | 'stale'

type Columns = Partial<typeof school.$inferInsert>

// The one write path of every section (AC-2, AC-8, AC-9): lock, read, compare, then one UPDATE
// on the version the page loaded and the `school_event` rows in the same transaction. Equal
// values write nothing. `columns` hold nulls, never undefined, which `.set()` would skip.
async function saveSection(
  tx: Tx,
  input: {
    readonly schoolId: string
    readonly actorMemberId: string
    readonly now: Date
    readonly version: number
    readonly columns: Columns
  },
): Promise<Result<{ readonly version: number }, SaveSchoolError>> {
  const locked = await lockLeaderContext(tx, input)
  if (!locked.ok) return err('not_found')
  const [before] = await tx
    .select()
    .from(school)
    .where(eq(school.id, input.schoolId))
  if (!before) return err('not_found')
  const changed = Object.entries(input.columns).some(
    ([key, value]) => before[key as keyof typeof before] !== value,
  )
  if (!changed) return ok({ version: before.version })
  if (before.version !== input.version) return err('stale')
  const after = { ...before, ...input.columns }
  const updated = await tx
    .update(school)
    .set(input.columns)
    .where(
      and(eq(school.id, input.schoolId), eq(school.version, input.version)),
    )
    .returning({ version: school.version })
  const [row] = updated
  if (!row) return err('stale')
  const kinds = reportableChanges(valuesOf(before), valuesOf(after))
  if (kinds.length > 0) {
    await tx.insert(schoolEvent).values(
      kinds.map((kind) => ({
        schoolId: input.schoolId,
        actorMemberId: input.actorMemberId,
        kind,
      })),
    )
  }
  return ok({ version: row.version })
}

function valuesOf(row: typeof school.$inferSelect): SchoolInfoValues {
  return {
    legalName: row.legalName ?? undefined,
    orgNumber: row.orgNumber,
    visitStreet: row.visitStreet ?? undefined,
    visitPostcode: row.visitPostcode ?? undefined,
    visitCity: row.visitCity ?? undefined,
  }
}

type Actor = {
  readonly schoolId: string
  readonly actorMemberId: string
  readonly now: Date
}

// "Navn og godkjenning" (AC-3).
export function saveSchoolIdentity(tx: Tx, input: Actor & SchoolIdentityForm) {
  return saveSection(tx, {
    ...input,
    columns: {
      displayName: input.displayName,
      legalName: input.legalName ?? null,
      orgNumber: input.orgNumber,
      approvalReference: input.approvalReference ?? null,
    },
  })
}

// "Forretningssted" (AC-5); a change records `place_of_business_changed`.
export function saveVisitAddress(tx: Tx, input: Actor & SchoolAddressForm) {
  return saveSection(tx, {
    ...input,
    columns: {
      visitStreet: input.street ?? null,
      visitPostcode: input.postcode ?? null,
      visitCity: input.city ?? null,
    },
  })
}

// "Postadresse" (AC-5); records nothing.
export function savePostalAddress(tx: Tx, input: Actor & SchoolAddressForm) {
  return saveSection(tx, {
    ...input,
    columns: {
      postalStreet: input.street ?? null,
      postalPostcode: input.postcode ?? null,
      postalCity: input.city ?? null,
    },
  })
}

// "Kontakt" (AC-6); records nothing.
export function saveSchoolContact(tx: Tx, input: Actor & SchoolContactForm) {
  return saveSection(tx, {
    ...input,
    columns: {
      contactName: input.name ?? null,
      contactPhone: input.phone ?? null,
      contactEmail: input.email ?? null,
    },
  })
}

export type OfferedClass = {
  readonly id: string
  readonly version: number
  readonly code: string
  readonly label: string
  readonly offeredFrom: string
  readonly teaConfirmedOn: string | undefined
  readonly removedOn: string | undefined
  readonly removalReason: string | undefined
}

// Every period, current first within each class, in the class order (AC-10). The page shows the
// current rows, and the removed ones behind "Vis tidligere klasser".
export async function listOfferedClasses(tx: Tx): Promise<OfferedClass[]> {
  const rows = await tx
    .select({
      id: classOffered.id,
      version: classOffered.version,
      code: classOffered.classCode,
      label: licenceClass.label,
      offeredFrom: classOffered.offeredFrom,
      teaConfirmedOn: classOffered.teaConfirmedOn,
      removedOn: classOffered.removedOn,
      removalReason: classOffered.removalReason,
    })
    .from(classOffered)
    .innerJoin(licenceClass, eq(licenceClass.code, classOffered.classCode))
    .orderBy(
      asc(licenceClass.sortOrder),
      asc(classOffered.offeredFrom),
      asc(classOffered.id),
    )
  return rows.map((r) => ({
    ...r,
    teaConfirmedOn: r.teaConfirmedOn ?? undefined,
    removedOn: r.removedOn ?? undefined,
    removalReason: r.removalReason ?? undefined,
  }))
}

// The classes with no current row (AC-11), in the class order.
export async function addableClasses(
  tx: Tx,
): Promise<{ readonly code: string; readonly label: string }[]> {
  const current = tx
    .select({ code: classOffered.classCode })
    .from(classOffered)
    .where(isNull(classOffered.removedOn))
  return tx
    .select({ code: licenceClass.code, label: licenceClass.label })
    .from(licenceClass)
    .where(notInArray(licenceClass.code, current))
    .orderBy(asc(licenceClass.sortOrder))
}

export type AddOfferedClassError =
  | 'not_found'
  | 'already_offered'
  | 'unknown_class'
  | AddClassError

// "Legg til klasse" (AC-11). `today` is the Oslo day the edge worked out.
export async function addOfferedClass(
  tx: Tx,
  input: Actor & {
    readonly classCode: string
    readonly offeredFrom: string
    readonly today: string
  },
): Promise<Result<{ readonly id: string }, AddOfferedClassError>> {
  const locked = await lockLeaderContext(tx, input)
  if (!locked.ok) return err('not_found')
  const periods = await tx
    .select({ removedOn: classOffered.removedOn })
    .from(classOffered)
    .where(eq(classOffered.classCode, input.classCode))
  if (periods.some((p) => p.removedOn === null)) return err('already_offered')
  const allowed = canAddClass(
    periods.map((p) => ({ removedOn: p.removedOn ?? undefined })),
    input.offeredFrom,
    input.today,
  )
  if (!allowed.ok) return allowed
  try {
    const [row] = await tx
      .insert(classOffered)
      .values({
        schoolId: input.schoolId,
        classCode: input.classCode,
        offeredFrom: input.offeredFrom,
      })
      .returning({ id: classOffered.id })
    if (!row) throw new Error('class_offered insert returned no row')
    return ok({ id: row.id })
  } catch (error) {
    const found = mapConstraintError(error)
    if (found.constraint === 'class_offered_current_unique') {
      return err('already_offered')
    }
    if (found.constraint === 'class_offered_class_fk') {
      return err('unknown_class')
    }
    throw error
  }
}

export type ClassWriteError = 'not_found' | 'stale'

// The current row a write names, under the school lock. A row that is gone, removed, or on
// another version is `stale` (AC-14).
async function currentClass(
  tx: Tx,
  input: { readonly id: string; readonly version: number },
) {
  const [row] = await tx
    .select({
      id: classOffered.id,
      version: classOffered.version,
      offeredFrom: classOffered.offeredFrom,
      teaConfirmedOn: classOffered.teaConfirmedOn,
      removedOn: classOffered.removedOn,
    })
    .from(classOffered)
    .where(eq(classOffered.id, input.id))
  return row && row.removedOn === null && row.version === input.version
    ? row
    : undefined
}

// "Sett i TEA" and "Fjern datoen" (AC-12): `confirmedOn` undefined clears the date.
export async function setClassTeaDate(
  tx: Tx,
  input: Actor & {
    readonly id: string
    readonly version: number
    readonly confirmedOn: string | undefined
    readonly today: string
  },
): Promise<
  Result<{ readonly version: number }, ClassWriteError | 'in_future'>
> {
  const locked = await lockLeaderContext(tx, input)
  if (!locked.ok) return err('not_found')
  const row = await currentClass(tx, input)
  if (!row) return err('stale')
  const allowed = canSetTeaDate(input.confirmedOn, input.today)
  if (!allowed.ok) return allowed
  if ((row.teaConfirmedOn ?? undefined) === input.confirmedOn) {
    return ok({ version: row.version })
  }
  const [updated] = await tx
    .update(classOffered)
    .set({ teaConfirmedOn: input.confirmedOn ?? null })
    .where(
      and(
        eq(classOffered.id, input.id),
        eq(classOffered.version, input.version),
        isNull(classOffered.removedOn),
      ),
    )
    .returning({ version: classOffered.version })
  return updated ? ok({ version: updated.version }) : err('stale')
}

// "Fjern" (AC-13): the row ends here and never changes again.
export async function removeOfferedClass(
  tx: Tx,
  input: Actor & {
    readonly id: string
    readonly version: number
    readonly removedOn: string
    readonly reason: string
    readonly today: string
  },
): Promise<Result<void, ClassWriteError | RemoveClassError>> {
  const locked = await lockLeaderContext(tx, input)
  if (!locked.ok) return err('not_found')
  const row = await currentClass(tx, input)
  if (!row) return err('stale')
  const allowed = canRemoveClass(row, input.removedOn, input.today)
  if (!allowed.ok) return allowed
  const updated = await tx
    .update(classOffered)
    .set({ removedOn: input.removedOn, removalReason: input.reason })
    .where(
      and(
        eq(classOffered.id, input.id),
        eq(classOffered.version, input.version),
        isNull(classOffered.removedOn),
      ),
    )
    .returning({ id: classOffered.id })
  return updated.length > 0 ? ok() : err('stale')
}
