import {
  addPlanExecutionForm,
  addPlanLineForm,
  createPlanForm,
  planYearSchema,
} from '@gront-lys/core/planning'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addPlanExecutionAction,
  addPlanLineAction,
  createPlanAction,
  getPlanAction,
} from './actions'

// The annual plan's server functions (spec 0025). Every write is the active faglig leder's
// (`plan.manage`, a write action, so a closed school answers `read_only`). The leader's page
// reads under `plan.view`, the leader's alone but no write, so a closed school's leader still
// reads the plan; everyone else gets `not_found` until "Min plan" (AC-11).

const hide = { hideForbidden: true } as const

export const getPlan = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ year: planYearSchema.optional() })))
  .handler(schoolHandler('plan.view', (ctx) => getPlanAction(ctx), hide))

export const createPlan = createServerFn({ method: 'POST' })
  .validator(schoolInput(createPlanForm))
  .handler(schoolHandler('plan.manage', (ctx) => createPlanAction(ctx), hide))

export const addPlanLine = createServerFn({ method: 'POST' })
  .validator(schoolInput(addPlanLineForm))
  .handler(schoolHandler('plan.manage', (ctx) => addPlanLineAction(ctx), hide))

export const addPlanExecution = createServerFn({ method: 'POST' })
  .validator(schoolInput(addPlanExecutionForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => addPlanExecutionAction(ctx), hide),
  )
