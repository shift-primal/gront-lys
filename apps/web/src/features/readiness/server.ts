import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { getReadinessAction, readinessSummaryAction } from './actions'

// The readiness board's server functions (spec 0022). Both are the active faglig leder's
// (`readiness.view`); everyone else gets `not_found` (AC-1). They write nothing: every fix calls
// the server function that owns it.

const hide = { hideForbidden: true } as const

export const getReadiness = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('readiness.view', (ctx) => getReadinessAction(ctx), hide),
  )

export const readinessSummary = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('readiness.view', (ctx) => readinessSummaryAction(ctx), hide),
  )
