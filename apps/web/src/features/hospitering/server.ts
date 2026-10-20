import { newHospiteringForm } from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { createHospiteringAction, hospiteringOptionsAction } from './actions'

// The hospitering server functions of spec 0026. The bodies live in `actions.ts`.

// "Ny hospitering" (AC-2). The form's id makes a repeat land on the first hospitering.
export const createHospitering = createServerFn({ method: 'POST' })
  .validator(schoolInput(newHospiteringForm))
  .handler(schoolHandler('case.create', createHospiteringAction))

// What "Ny hospitering" offers this creator (AC-2).
export const hospiteringOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', hospiteringOptionsAction))
