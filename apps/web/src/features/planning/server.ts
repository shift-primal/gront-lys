import {
  addPlanExecutionForm,
  addPlanLineForm,
  changePlanLineForm,
  closePlanForm,
  confirmPlanExecutionForm,
  createPlanForm,
  movePlanLockForm,
  planYearSchema,
  redactPlanEventForm,
  removePlanLineForm,
  reopenPlanForm,
  savePlanMethodForm,
  withdrawPlanExecutionForm,
} from '@gront-lys/core/planning'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addPlanExecutionAction,
  addPlanLineAction,
  changePlanLineAction,
  closePlanAction,
  confirmPlanExecutionAction,
  createPlanAction,
  getMyPlanAction,
  getPlanAction,
  movePlanLockAction,
  planSuggestionsAction,
  planSummaryAction,
  redactPlanEventAction,
  removePlanLineAction,
  reopenPlanAction,
  savePlanMethodAction,
  withdrawPlanExecutionAction,
} from './actions'

// The annual plan's server functions (spec 0025). Every write is the active faglig leder's
// (`plan.manage`, a write action, so a closed school answers `read_only`) but the teacher's
// confirm (`plan.confirm`, also a write). The leader's page reads under `plan.view`, the leader's
// alone but no write, so a closed school's leader still reads the plan; "Min plan" and the
// Innboks line read under `plan.read`, never for office (AC-11, AC-17). Redacting a history line
// steps up first (spec 0014, AC-8).

const hide = { hideForbidden: true } as const

export const getPlan = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ year: planYearSchema.optional() })))
  .handler(schoolHandler('plan.view', (ctx) => getPlanAction(ctx), hide))

export const getMyPlan = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ year: planYearSchema.optional() })))
  .handler(schoolHandler('plan.read', (ctx) => getMyPlanAction(ctx), hide))

export const planSummary = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('plan.read', (ctx) => planSummaryAction(ctx), hide))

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

export const withdrawPlanExecution = createServerFn({ method: 'POST' })
  .validator(schoolInput(withdrawPlanExecutionForm))
  .handler(
    schoolHandler(
      'plan.manage',
      (ctx) => withdrawPlanExecutionAction(ctx),
      hide,
    ),
  )

export const confirmPlanExecution = createServerFn({ method: 'POST' })
  .validator(schoolInput(confirmPlanExecutionForm))
  .handler(
    schoolHandler(
      'plan.confirm',
      (ctx) => confirmPlanExecutionAction(ctx),
      hide,
    ),
  )

export const closePlan = createServerFn({ method: 'POST' })
  .validator(schoolInput(closePlanForm))
  .handler(schoolHandler('plan.manage', (ctx) => closePlanAction(ctx), hide))

export const reopenPlan = createServerFn({ method: 'POST' })
  .validator(schoolInput(reopenPlanForm))
  .handler(schoolHandler('plan.manage', (ctx) => reopenPlanAction(ctx), hide))
