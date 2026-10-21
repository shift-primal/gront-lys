import { osloDay } from '@gront-lys/core/oslo'
import type {
  AddAuthorisationsForm,
  ConfirmAuthorisationForm,
  EndAuthorisationForm,
  RemoveAuthorisationForm,
  SpecialEducationForm,
} from '@gront-lys/core/people'
import { err } from '@gront-lys/core/result'
import {
  addAuthorisations,
  authorisationMemberId,
  confirmAuthorisation,
  endAuthorisation,
  removeAuthorisation,
  saveSpecialEducation,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The class authorisation writes (spec 0015), run by `schoolHandler` under
// `authorisation.confirm` (the active faglig leder only) on the app role. Kept apart from
// authorisations.ts so integration tests drive them through `runSchoolAction`. The reads come
// with the card (`getTeacherCardAction`).

type Ctx<D> = SchoolHandlerContext<D>

const writer = (scope: Ctx<unknown>['scope'], memberId: string, now: Date) => ({
  schoolId: scope.schoolId,
  actorMemberId: scope.memberId,
  actorRole: scope.role,
  memberId,
  now,
  today: osloDay(now),
})

// "Legg til klasser" (AC-3), checked now or later.
export function addAuthorisationsAction(
  { tx, scope, data }: Ctx<AddAuthorisationsForm>,
  now = new Date(),
) {
  return addAuthorisations(tx, {
    ...writer(scope, data.memberId, now),
    classes: data.classes.map((c) => ({
      code: c.code,
      validUntil: c.validUntil,
    })),
    check: data.check && {
      shown: data.check.shown,
      shownNote: data.check.shownNote,
      checkedOn: data.check.checkedOn,
    },
    specialEducationOn: data.specialEducationOn,
  })
}

// "Bekreft" and "Bekreft på nytt" (AC-4): the card is the row's member's.
export async function confirmAuthorisationAction(
  { tx, scope, data }: Ctx<ConfirmAuthorisationForm>,
  now = new Date(),
) {
  const memberId = await authorisationMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return confirmAuthorisation(tx, {
    ...writer(scope, memberId, now),
    id: data.id,
    version: data.version,
    shown: data.shown,
    shownNote: data.shownNote,
    checkedOn: data.checkedOn,
    validUntil: data.validUntil,
  })
}

// "Avslutt" (AC-5): the row moves to "Historikk".
export async function endAuthorisationAction(
  { tx, scope, data }: Ctx<EndAuthorisationForm>,
  now = new Date(),
) {
  const memberId = await authorisationMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return endAuthorisation(tx, {
    ...writer(scope, memberId, now),
    id: data.id,
    version: data.version,
    endedOn: data.endedOn,
  })
}

// "Fjern" (AC-5): only a waiting row with no check, registered by mistake.
export async function removeAuthorisationAction(
  { tx, scope, data }: Ctx<RemoveAuthorisationForm>,
  now = new Date(),
) {
  const memberId = await authorisationMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return removeAuthorisation(tx, {
    ...writer(scope, memberId, now),
    id: data.id,
    version: data.version,
  })
}

// "Spesialutdanning" (spec 0023, AC-21): the card is the row's member's.
export async function saveSpecialEducationAction(
  { tx, scope, data }: Ctx<SpecialEducationForm>,
  now = new Date(),
) {
  const memberId = await authorisationMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return saveSpecialEducation(tx, {
    ...writer(scope, memberId, now),
    id: data.id,
    version: data.version,
    specialEducationOn: data.specialEducationOn,
  })
}
