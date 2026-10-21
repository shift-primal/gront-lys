import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { getApprovalsMatrixAction } from './matrix-actions'

// The approvals matrix's server function (spec 0030): the active faglig leder's, like the teacher
// list (`teacher.list`); everyone else gets `not_found` (AC-1). It writes nothing: a cell's
// confirm calls `confirmAuthorisation` (spec 0015).
export const getApprovalsMatrix = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(
    schoolHandler('teacher.list', (ctx) => getApprovalsMatrixAction(ctx), {
      hideForbidden: true,
    }),
  )
