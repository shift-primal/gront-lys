import { assignDeputyAreaForm, endDeputyAreaForm } from '@gront-lys/core/people'
import { createServerFn } from '@tanstack/react-start'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  assignDeputyAreaAction,
  endDeputyAreaAction,
} from './deputy-area-actions'

// The deputy area server functions (spec 0015, AC-10, AC-11). The active faglig leder only
// (`deputyArea.assign`), everyone else gets `not_found`; a deputy area changes who leads cases,
// so both ask for step up (spec 0014, AC-7).

export const assignDeputyArea = createServerFn({ method: 'POST' })
  .validator(schoolInput(assignDeputyAreaForm))
  .handler(
    schoolHandler('deputyArea.assign', (ctx) => assignDeputyAreaAction(ctx), {
      hideForbidden: true,
      stepUp: true,
      target: (data) => data.memberId,
    }),
  )

export const endDeputyArea = createServerFn({ method: 'POST' })
  .validator(schoolInput(endDeputyAreaForm))
  .handler(
    schoolHandler('deputyArea.assign', (ctx) => endDeputyAreaAction(ctx), {
      hideForbidden: true,
      stepUp: true,
    }),
  )
