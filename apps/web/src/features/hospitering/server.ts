import {
  hospiteringListFilters,
  hospiteringPeopleForm,
  meetingListCursor,
  moveHospiteringForm,
  newHospiteringForm,
} from '@gront-lys/core/cases'
import { countHospiteringForm } from '@gront-lys/core/planning'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  changeHospiteringPeopleAction,
  countHospiteringForPlanAction,
  createHospiteringAction,
  hospiteringOptionsAction,
  listHospiteringAction,
  moveHospiteringAction,
} from './actions'

// The hospitering server functions of spec 0026. The bodies live in `actions.ts`.

// "Ny hospitering" (AC-2). The form's id makes a repeat land on the first hospitering.
export const createHospitering = createServerFn({ method: 'POST' })
  .validator(schoolInput(newHospiteringForm))
  .handler(schoolHandler('case.create', createHospiteringAction))

// What "Ny hospitering" offers this creator (AC-2).
export const hospiteringOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', hospiteringOptionsAction))

// "Flytt hospiteringen" (AC-5): a new date needs a reason, which core checks.
export const moveHospitering = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      moveHospiteringForm.extend({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', moveHospiteringAction))

// "Endre deltakere" (AC-4).
export const changeHospiteringPeople = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      hospiteringPeopleForm.extend({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', changeHospiteringPeopleAction))

// "Tell for årsplanen" (AC-7; spec 0025 AC-9): the active faglig leder's alone (`plan.manage`).
export const countHospiteringForPlan = createServerFn({ method: 'POST' })
  .validator(schoolInput(countHospiteringForm))
  .handler(
    schoolHandler('plan.manage', countHospiteringForPlanAction, {
      hideForbidden: true,
    }),
  )

// "Hospitering" (AC-8): the list, 50 a page.
export const listHospitering = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(hospiteringListFilters.extend({ after: meetingListCursor })),
  )
  .handler(schoolHandler('case.list', listHospiteringAction))
