import {
  addPlanExecutionForm,
  addPlanLineForm,
  changePlanLineForm,
  createPlanForm,
  movePlanLockForm,
  planYearSchema,
  redactPlanEventForm,
  removePlanLineForm,
  savePlanMethodForm,
} from '@gront-lys/core/planning'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addPlanExecutionAction,
  addPlanLineAction,
  changePlanLineAction,
  createPlanAction,
  getPlanAction,
  movePlanLockAction,
  planSuggestionsAction,
  redactPlanEventAction,
  removePlanLineAction,
  savePlanMethodAction,
} from './actions'

// The annual plan's server functions (spec 0025). Every write is the active faglig leder's
// (`plan.manage`, a write action, so a closed school answers `read_only`). The leader's page
// reads under `plan.view`, the leader's alone but no write, so a closed school's leader still
// reads the plan; everyone else gets `not_found` until "Min plan" (AC-11). Redacting a history
// line steps up first (spec 0014, AC-8).

const hide = { hideForbidden: true } as const

export const getPlan = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ year: planYearSchema.optional() })))
  .handler(schoolHandler('plan.view', (ctx) => getPlanAction(ctx), hide))

export const planSuggestions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ year: planYearSchema })))
  .handler(
    schoolHandler('plan.manage', (ctx) => planSuggestionsAction(ctx), hide),
  )

export const createPlan = createServerFn({ method: 'POST' })
  .validator(schoolInput(createPlanForm))
  .handler(schoolHandler('plan.manage', (ctx) => createPlanAction(ctx), hide))

export const movePlanLock = createServerFn({ method: 'POST' })
  .validator(schoolInput(movePlanLockForm))
  .handler(schoolHandler('plan.manage', (ctx) => movePlanLockAction(ctx), hide))

export const savePlanMethod = createServerFn({ method: 'POST' })
  .validator(schoolInput(savePlanMethodForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => savePlanMethodAction(ctx), hide),
  )

export const addPlanLine = createServerFn({ method: 'POST' })
  .validator(schoolInput(addPlanLineForm))
  .handler(schoolHandler('plan.manage', (ctx) => addPlanLineAction(ctx), hide))

export const changePlanLine = createServerFn({ method: 'POST' })
  .validator(schoolInput(changePlanLineForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => changePlanLineAction(ctx), hide),
  )

export const removePlanLine = createServerFn({ method: 'POST' })
  .validator(schoolInput(removePlanLineForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => removePlanLineAction(ctx), hide),
  )

export const addPlanExecution = createServerFn({ method: 'POST' })
  .validator(schoolInput(addPlanExecutionForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => addPlanExecutionAction(ctx), hide),
  )

export const redactPlanEvent = createServerFn({ method: 'POST' })
  .validator(schoolInput(redactPlanEventForm))
  .handler(
    schoolHandler('plan.manage', (ctx) => redactPlanEventAction(ctx), {
      ...hide,
      stepUp: true,
    }),
  )
