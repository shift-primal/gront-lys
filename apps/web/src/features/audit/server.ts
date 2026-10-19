import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { listAuditLogAction } from './actions'

// The school log (spec 0016). Only the active faglig leder reaches it; everyone else gets
// `not_found`, as for every leader only page (AC-7). A cursor that is not one the app made shows
// the first page.
export const listAuditLog = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({ cursor: z.string().max(200).optional() })))
  .handler(
    schoolHandler('auditLog.read', (ctx) => listAuditLogAction(ctx), {
      hideForbidden: true,
    }),
  )
