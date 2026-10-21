import { osloDay } from '@gront-lys/core/oslo'
import {
  type AuthorisationShown,
  canConfirm,
  canEnd,
  canRecordCheck,
  canRecordDoneOn,
  canRemove,
  latestCheck,
} from '@gront-lys/core/people'
import { err, ok, type Result } from '@gront-lys/core/result'
import type { DeputyArea, MemberRole } from '@gront-lys/core/tenancy'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { mapConstraintError } from './errors.ts'
import { recordMemberEvent } from './people-admin.ts'
import {
  classAuthorisation,
  classAuthorisationCheck,
  classOffered,
  deputyAreaAssignment,
  licenceClass,
  member,
  teacherProfile,
} from './schema/index.ts'
import { type CardWriteError, lockCard } from './teachers.ts'
import type { Tx } from './tenancy.ts'

// Class authorisations on the teacher card (spec 0015), on the app role inside `withSchool`: RLS
// keeps every read to the leader and the card's own person, and the policies refuse every write
// but the active faglig leder's. Each write takes the school lock, reads the card's person under
// it, checks every rule, then writes on the version the page loaded and records its
// `member_event` rows in the same transaction. The state of a row is worked out in core.

export type AuthorisationCheckRow = {
  readonly id: string
  readonly shown: AuthorisationShown
  readonly shownNote: string | undefined
  readonly checkedOn: string
  readonly validUntil: string
  readonly confirmedAt: Date
  // Undefined when the confirmer was anonymised ("Navn fjernet").
  readonly confirmedBy:
    | {
        readonly givenName: string | undefined
        readonly familyName: string | undefined
      }
    | undefined
}

export type AuthorisationRow = {
  readonly id: string
  readonly version: number
  readonly classCode: string
  readonly classLabel: string
  readonly sortOrder: number
  readonly endedOn: string | undefined
  // Spec 0023, AC-19: the day the class's special education was completed.
  readonly specialEducationOn: string | undefined
  readonly createdAt: Date
  readonly checks: readonly AuthorisationCheckRow[]
}

const checkColumns = {
  id: classAuthorisationCheck.id,
  authorisationId: classAuthorisationCheck.authorisationId,
  shown: classAuthorisationCheck.shown,
  shownNote: classAuthorisationCheck.shownNote,
  checkedOn: classAuthorisationCheck.checkedOn,
  validUntil: classAuthorisationCheck.validUntil,
  confirmedAt: classAuthorisationCheck.confirmedAt,
  givenName: member.givenName,
  familyName: member.familyName,
  anonymisedAt: member.anonymisedAt,
}

type CheckSelect = {
  readonly id: string
  readonly shown: AuthorisationShown
  readonly shownNote: string | null
  readonly checkedOn: string
  readonly validUntil: string
  readonly confirmedAt: Date
  readonly givenName: string | null
  readonly familyName: string | null
  readonly anonymisedAt: Date | null
}

function checkOf(row: CheckSelect): AuthorisationCheckRow {
  return {
    id: row.id,
    shown: row.shown,
    shownNote: row.shownNote ?? undefined,
    checkedOn: row.checkedOn,
    validUntil: row.validUntil,
    confirmedAt: row.confirmedAt,
    confirmedBy: row.anonymisedAt
      ? undefined
      : {
          givenName: row.givenName ?? undefined,
          familyName: row.familyName ?? undefined,
        },
  }
}

// Every authorisation of one member, current and ended, each with all its checks (AC-2, AC-7).
export async function readAuthorisations(
  tx: Tx,
  memberId: string,
): Promise<readonly AuthorisationRow[]> {
  return (await readAuthorisationsOf(tx, [memberId])).get(memberId) ?? []
}

// The same for a page of members at once (the teacher list, AC-12), keyed by member.
export async function readAuthorisationsOf(
  tx: Tx,
  memberIds: readonly string[],
): Promise<ReadonlyMap<string, readonly AuthorisationRow[]>> {
  if (memberIds.length === 0) return new Map()
  const rows = await tx
    .select({
      authorisation: classAuthorisation,
      label: licenceClass.label,
      sortOrder: licenceClass.sortOrder,
    })
    .from(classAuthorisation)
    .innerJoin(
      licenceClass,
      eq(licenceClass.code, classAuthorisation.classCode),
    )
    .where(inArray(classAuthorisation.memberId, [...memberIds]))
    .orderBy(asc(licenceClass.sortOrder), asc(classAuthorisation.createdAt))
  const ids = rows.map((r) => r.authorisation.id)
  const checks =
    ids.length === 0
      ? []
      : await tx
          .select(checkColumns)
          .from(classAuthorisationCheck)
          .innerJoin(
            member,
            and(
              eq(member.schoolId, classAuthorisationCheck.schoolId),
              eq(member.id, classAuthorisationCheck.confirmedByMemberId),
            ),
          )
          .where(inArray(classAuthorisationCheck.authorisationId, ids))
  const byMember = new Map<string, AuthorisationRow[]>()
  for (const { authorisation: a, label, sortOrder } of rows) {
    const list = byMember.get(a.memberId) ?? []
    list.push({
      id: a.id,
      version: a.version,
      classCode: a.classCode,
      classLabel: label,
      sortOrder,
      endedOn: a.endedOn ?? undefined,
      specialEducationOn: a.specialEducationOn ?? undefined,
      createdAt: a.createdAt,
      checks: checks.filter((c) => c.authorisationId === a.id).map(checkOf),
    })
    byMember.set(a.memberId, list)
  }
  return byMember
}

// The member an authorisation belongs to, so a write locks and checks that member's card.
export async function authorisationMemberId(
  tx: Tx,
  id: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ memberId: classAuthorisation.memberId })
    .from(classAuthorisation)
    .where(eq(classAuthorisation.id, id))
  return row?.memberId
}

type AuthorisationWrite = {
  readonly schoolId: string
  readonly actorMemberId: string
  readonly actorRole: MemberRole
  readonly memberId: string
  readonly now: Date
  readonly today: string
}

type CheckInput = {
  readonly shown: AuthorisationShown
  readonly shownNote: string | undefined
  readonly checkedOn: string
}

function checkValues(
  input: AuthorisationWrite,
  authorisationId: string,
  check: CheckInput,
  validUntil: string,
) {
  return {
    schoolId: input.schoolId,
    authorisationId,
    shown: check.shown,
    shownNote: check.shown === 'other' ? (check.shownNote ?? null) : null,
    checkedOn: check.checkedOn,
    validUntil,
    confirmedByMemberId: input.actorMemberId,
    confirmedAt: input.now,
  }
}

export type AddAuthorisationsError =
  | CardWriteError
  | 'not_allowed'
  | 'in_future'
  | 'invalid_date'
  | 'before_check_date'

// "Legg til klasser" (AC-3): one row per class, and with "Kontroller nå" one check per class with
// its own "Gyldig til", in one transaction. Records `authorisation_added` once, and
// `authorisation_confirmed` once when checked now (AC-13). A class that got a current row
// meanwhile answers `stale` (AC-14). A member who has left gets none.
export async function addAuthorisations(
  tx: Tx,
  input: AuthorisationWrite & {
    readonly classes: readonly {
      readonly code: string
      readonly validUntil: string | undefined
    }[]
    readonly check: CheckInput | undefined
    readonly specialEducationOn?: string | undefined
  },
): Promise<
  Result<{ readonly ids: readonly string[] }, AddAuthorisationsError>
> {
  const { check, classes } = input
  if (input.specialEducationOn !== undefined) {
    const allowed = canRecordDoneOn(input.specialEducationOn, input.today)
    if (!allowed.ok) return allowed
  }
  if (check) {
    for (const c of classes) {
      if (c.validUntil === undefined) return err('invalid_date')
      const allowed = canRecordCheck(
        { checkedOn: check.checkedOn, validUntil: c.validUntil },
        input.today,
      )
      if (!allowed.ok) return allowed
    }
  }
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [profile] = await tx
    .select({ status: teacherProfile.employmentStatus })
    .from(teacherProfile)
    .where(eq(teacherProfile.memberId, input.memberId))
  if (profile?.status === 'left') return err('not_allowed')
  let ids: string[]
  try {
    ids = await tx.transaction(async (sp) => {
      const rows = await sp
        .insert(classAuthorisation)
        .values(
          classes.map((c) => ({
            schoolId: input.schoolId,
            memberId: input.memberId,
            classCode: c.code,
            specialEducationOn: input.specialEducationOn ?? null,
            createdAt: input.now,
          })),
        )
        .returning({
          id: classAuthorisation.id,
          classCode: classAuthorisation.classCode,
        })
      if (check) {
        await sp.insert(classAuthorisationCheck).values(
          rows.map((row) => {
            const validUntil = classes.find(
              (c) => c.code === row.classCode,
            )?.validUntil
            if (validUntil === undefined) {
              throw new Error('class_authorisation insert lost a class')
            }
            return checkValues(input, row.id, check, validUntil)
          }),
        )
      }
      return rows.map((row) => row.id)
    })
  } catch (error) {
    if (
      mapConstraintError(error).constraint === 'class_authorisation_one_current'
    ) {
      return err('stale')
    }
    throw error
  }
  await recordEvents(tx, input, [
    'authorisation_added',
    ...(check ? (['authorisation_confirmed'] as const) : []),
  ])
  return ok({ ids })
}

export type ConfirmAuthorisationError =
  | CardWriteError
  | 'ended'
  | 'in_future'
  | 'invalid_date'
  | 'before_check_date'

// "Bekreft" and "Bekreft på nytt" (AC-4): one more check; earlier checks never change. The row's
// `updated_at` is touched first on the version the page loaded, which bumps `version` and locks
// the row against a parallel "Avslutt", so a check never lands on an ended row (AC-14). Records
// `authorisation_confirmed`.
export async function confirmAuthorisation(
  tx: Tx,
  input: AuthorisationWrite &
    CheckInput & {
      readonly id: string
      readonly version: number
      readonly validUntil: string
    },
): Promise<Result<{ readonly version: number }, ConfirmAuthorisationError>> {
  const allowed = canRecordCheck(input, input.today)
  if (!allowed.ok) return allowed
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .select()
    .from(classAuthorisation)
    .where(
      and(
        eq(classAuthorisation.id, input.id),
        eq(classAuthorisation.memberId, input.memberId),
      ),
    )
  if (!row) return err('stale')
  const open = canConfirm({ endedOn: row.endedOn ?? undefined })
  if (!open.ok) return open
  if (row.version !== input.version) return err('stale')
  const [touched] = await tx
    .update(classAuthorisation)
    .set({ updatedAt: sql`now()` })
    .where(
      and(
        eq(classAuthorisation.id, row.id),
        eq(classAuthorisation.version, row.version),
        isNull(classAuthorisation.endedOn),
      ),
    )
    .returning({ version: classAuthorisation.version })
  if (!touched) return err('stale')
  await tx
    .insert(classAuthorisationCheck)
    .values(checkValues(input, row.id, input, input.validUntil))
  await recordEvents(tx, input, ['authorisation_confirmed'])
  return ok({ version: touched.version })
}

export type EndAuthorisationError =
  | CardWriteError
  | 'ended'
  | 'in_future'
  | 'invalid_date'
  | 'before_check'

// The row under the school lock, on the version the page loaded, with its checks.
async function lockedAuthorisation(
  tx: Tx,
  input: AuthorisationWrite & { readonly id: string; readonly version: number },
) {
  const locked = await lockCard(tx, input)
  if (!locked.ok) return locked
  const [row] = await tx
    .select()
    .from(classAuthorisation)
    .where(
      and(
        eq(classAuthorisation.id, input.id),
        eq(classAuthorisation.memberId, input.memberId),
      ),
    )
    .for('update')
  if (!row) return err('stale')
  const checks = await tx
    .select({
      id: classAuthorisationCheck.id,
      confirmedAt: classAuthorisationCheck.confirmedAt,
      checkedOn: classAuthorisationCheck.checkedOn,
    })
    .from(classAuthorisationCheck)
    .where(eq(classAuthorisationCheck.authorisationId, row.id))
  return ok({ row, checks })
}

// "Avslutt" (AC-5): sets the end day; the row moves to "Historikk" and the class can be added
// again as a new row. The day is on or before today, not before the day the row was made, and
// not before its latest check. Records `authorisation_ended`.
export async function endAuthorisation(
  tx: Tx,
  input: AuthorisationWrite & {
    readonly id: string
    readonly version: number
    readonly endedOn: string
  },
): Promise<Result<{ readonly version: number }, EndAuthorisationError>> {
  const found = await lockedAuthorisation(tx, input)
  if (!found.ok) return found
  const { row, checks } = found.value
  if (row.endedOn !== null) return err('ended')
  if (row.version !== input.version) return err('stale')
  const allowed = canEnd(
    {
      endedOn: undefined,
      createdDay: osloDay(row.createdAt),
      latestCheckedOn: latestCheck(checks)?.checkedOn,
    },
    input.endedOn,
    input.today,
  )
  if (!allowed.ok) return allowed
  const [written] = await tx
    .update(classAuthorisation)
    .set({ endedOn: input.endedOn })
    .where(
      and(
        eq(classAuthorisation.id, row.id),
        eq(classAuthorisation.version, row.version),
        isNull(classAuthorisation.endedOn),
      ),
    )
    .returning({ version: classAuthorisation.version })
  if (!written) return err('stale')
  await recordEvents(tx, input, ['authorisation_ended'])
  return ok({ version: written.version })
}

// "Spesialutdanning" (spec 0023, AC-21): sets or clears the special education day on a current
// row, on the version the page loaded. An equal save writes nothing. Records
// `special_education_changed`.
export async function saveSpecialEducation(
  tx: Tx,
  input: AuthorisationWrite & {
    readonly id: string
    readonly version: number
    readonly specialEducationOn: string | undefined
  },
): Promise<
  Result<
    { readonly version: number },
    CardWriteError | 'ended' | 'in_future' | 'invalid_date'
  >
> {
  if (input.specialEducationOn !== undefined) {
    const allowed = canRecordDoneOn(input.specialEducationOn, input.today)
    if (!allowed.ok) return allowed
  }
  const found = await lockedAuthorisation(tx, input)
  if (!found.ok) return found
  const { row } = found.value
  if (row.endedOn !== null) return err('ended')
  if ((row.specialEducationOn ?? undefined) === input.specialEducationOn) {
    return ok({ version: row.version })
  }
  if (row.version !== input.version) return err('stale')
  const [written] = await tx
    .update(classAuthorisation)
    .set({ specialEducationOn: input.specialEducationOn ?? null })
    .where(
      and(
        eq(classAuthorisation.id, row.id),
        eq(classAuthorisation.version, row.version),
        isNull(classAuthorisation.endedOn),
      ),
    )
    .returning({ version: classAuthorisation.version })
  if (!written) return err('stale')
  await recordEvents(tx, input, ['special_education_changed'])
  return ok({ version: written.version })
}

// "Fjern" (AC-5): deletes a row still waiting for its first check, typed by mistake. A row with a
// check is never deleted (the check's foreign key is the backstop). Records
// `authorisation_removed`.
export async function removeAuthorisation(
  tx: Tx,
  input: AuthorisationWrite & { readonly id: string; readonly version: number },
): Promise<Result<void, CardWriteError | 'has_checks'>> {
  const found = await lockedAuthorisation(tx, input)
  if (!found.ok) return found
  const { row, checks } = found.value
  const allowed = canRemove(checks.length)
  if (!allowed.ok) return allowed
  if (row.version !== input.version) return err('stale')
  const removed = await tx
    .delete(classAuthorisation)
    .where(
      and(
        eq(classAuthorisation.id, row.id),
        eq(classAuthorisation.version, row.version),
      ),
    )
    .returning({ id: classAuthorisation.id })
  if (removed.length === 0) return err('stale')
  await recordEvents(tx, input, ['authorisation_removed'])
  return ok()
}

// The member's current deputy areas, each with the area's classes the school offers today, for
// the warning on "Avslutt" (AC-5) and the deputy section.
export async function readHeldAreas(
  tx: Tx,
  memberId: string,
): Promise<
  readonly {
    readonly area: DeputyArea
    readonly offeredClasses: readonly string[]
  }[]
> {
  const held = await tx
    .select({ area: deputyAreaAssignment.area })
    .from(deputyAreaAssignment)
    .where(
      and(
        eq(deputyAreaAssignment.memberId, memberId),
        isNull(deputyAreaAssignment.endedOn),
      ),
    )
  if (held.length === 0) return []
  const offered = await tx
    .select({ code: licenceClass.code, area: licenceClass.deputyArea })
    .from(classOffered)
    .innerJoin(licenceClass, eq(licenceClass.code, classOffered.classCode))
    .where(isNull(classOffered.removedOn))
  return held.map(({ area }) => ({
    area,
    offeredClasses: offered.filter((o) => o.area === area).map((o) => o.code),
  }))
}

async function recordEvents(
  tx: Tx,
  input: AuthorisationWrite,
  kinds: readonly (
    | 'authorisation_added'
    | 'authorisation_confirmed'
    | 'authorisation_ended'
    | 'authorisation_removed'
    | 'special_education_changed'
  )[],
): Promise<void> {
  for (const kind of kinds) {
    await recordMemberEvent(tx, {
      schoolId: input.schoolId,
      actorMemberId: input.actorMemberId,
      memberId: input.memberId,
      kind,
    })
  }
}
