import { noticeTally } from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { err, ok } from '@gront-lys/core/result'
import type {
  SchoolAddressForm,
  SchoolContactForm,
  SchoolIdentityForm,
} from '@gront-lys/core/tenancy'
import {
  addableClasses,
  addOfferedClass,
  listOfferedClasses,
  readChangeNoticeFacts,
  readSchoolInfo,
  removeOfferedClass,
  savePostalAddress,
  saveSchoolContact,
  saveSchoolIdentity,
  saveVisitAddress,
  setClassTeaDate,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The school page's server function bodies (spec 0011), run by `schoolHandler` on the app role
// for the active faglig leder only. Kept apart from server.ts so integration tests drive them
// through `runSchoolAction`. `now` is read at the edge: the Oslo day for every "not after today".

type Ctx<D> = SchoolHandlerContext<D>

// "Skolen" (AC-1, AC-2, AC-10): the four sections' values, the classes (current and removed), the
// classes still to add, today in Oslo for the date fields, and the change notice's count (spec
// 0038, AC-7).
export async function getSchoolInfoAction(
  { tx, scope }: Ctx<unknown>,
  now = new Date(),
) {
  const info = await readSchoolInfo(tx, scope.schoolId)
  if (!info) return err('not_found')
  const classes = await listOfferedClasses(tx)
  const addable = await addableClasses(tx)
  const today = osloDay(now)
  const notice = await readChangeNoticeFacts(tx, {
    schoolId: scope.schoolId,
    today,
  })
  return ok({
    notice: notice.started
      ? { started: true, ...noticeTally(notice.pending, today) }
      : { started: false, count: 0, overdue: 0 },
    info,
    classes,
    addableClasses: addable,
    today,
    readOnly: scope.access === 'read_only',
  })
}

const actor = (scope: Ctx<unknown>['scope'], now: Date) => ({
  schoolId: scope.schoolId,
  actorMemberId: scope.memberId,
  now,
})

export function saveSchoolIdentityAction(
  { tx, scope, data }: Ctx<SchoolIdentityForm>,
  now = new Date(),
) {
  return saveSchoolIdentity(tx, { ...data, ...actor(scope, now) })
}

export function saveVisitAddressAction(
  { tx, scope, data }: Ctx<SchoolAddressForm>,
  now = new Date(),
) {
  return saveVisitAddress(tx, { ...data, ...actor(scope, now) })
}

export function savePostalAddressAction(
  { tx, scope, data }: Ctx<SchoolAddressForm>,
  now = new Date(),
) {
  return savePostalAddress(tx, { ...data, ...actor(scope, now) })
}

export function saveSchoolContactAction(
  { tx, scope, data }: Ctx<SchoolContactForm>,
  now = new Date(),
) {
  return saveSchoolContact(tx, { ...data, ...actor(scope, now) })
}

export function addOfferedClassAction(
  { tx, scope, data }: Ctx<{ classCode: string; offeredFrom: string }>,
  now = new Date(),
) {
  return addOfferedClass(tx, {
    ...actor(scope, now),
    classCode: data.classCode,
    offeredFrom: data.offeredFrom,
    today: osloDay(now),
  })
}

export function setClassTeaDateAction(
  {
    tx,
    scope,
    data,
  }: Ctx<{ id: string; version: number; confirmedOn?: string }>,
  now = new Date(),
) {
  return setClassTeaDate(tx, {
    ...actor(scope, now),
    id: data.id,
    version: data.version,
    confirmedOn: data.confirmedOn,
    today: osloDay(now),
  })
}

export function removeOfferedClassAction(
  {
    tx,
    scope,
    data,
  }: Ctx<{ id: string; version: number; removedOn: string; reason: string }>,
  now = new Date(),
) {
  return removeOfferedClass(tx, {
    ...actor(scope, now),
    id: data.id,
    version: data.version,
    removedOn: data.removedOn,
    reason: data.reason,
    today: osloDay(now),
  })
}
