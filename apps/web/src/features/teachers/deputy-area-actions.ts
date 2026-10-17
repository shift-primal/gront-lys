import { osloDay } from '@gront-lys/core/oslo'
import type {
  AssignDeputyAreaForm,
  EndDeputyAreaForm,
} from '@gront-lys/core/people'
import { err } from '@gront-lys/core/result'
import {
  assignDeputyArea,
  deputyAreaMemberId,
  endDeputyArea,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The deputy area writes (spec 0015, AC-10, AC-11), run by `schoolHandler` under
// `deputyArea.assign` (the active faglig leder only) with step up, on the app role. Kept apart
// from deputy-areas.ts so integration tests drive them through `runSchoolAction`. The reads come
// with the card (`getTeacherCardAction`).

type Ctx<D> = SchoolHandlerContext<D>

const writer = (scope: Ctx<unknown>['scope'], now: Date) => ({
  schoolId: scope.schoolId,
  actorMemberId: scope.memberId,
  now,
  today: osloDay(now),
})

// "Tildel" and "Ta over området" (AC-10).
export function assignDeputyAreaAction(
  { tx, scope, data }: Ctx<AssignDeputyAreaForm>,
  now = new Date(),
) {
  return assignDeputyArea(tx, {
    ...writer(scope, now),
    memberId: data.memberId,
    area: data.area,
    expectedHolderId: data.expectedHolderId,
  })
}

// "Avslutt" on a held area (AC-11): the card is the assignment's member's.
export async function endDeputyAreaAction(
  { tx, scope, data }: Ctx<EndDeputyAreaForm>,
  now = new Date(),
) {
  const memberId = await deputyAreaMemberId(tx, data.assignmentId)
  if (!memberId) return err('stale')
  return endDeputyArea(tx, {
    ...writer(scope, now),
    assignmentId: data.assignmentId,
  })
}
