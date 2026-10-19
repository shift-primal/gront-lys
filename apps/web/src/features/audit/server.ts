import { auditFilterSchema, isFirstOpen } from '@gront-lys/core/audit'
import { createServerFn } from '@tanstack/react-start'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import { listAuditLogAction } from './actions'

// The school log (spec 0016). Only the active faglig leder reaches it; everyone else gets
// `not_found`, as for every leader only page (AC-7). A malformed filter or a cursor the app did
// not make is dropped (AC-4). Opening the log is recorded once per session, only on the first,
// unfiltered page, so paging and filtering record nothing more (AC-6).
export const listAuditLog = createServerFn({ method: 'GET' })
  .validator(schoolInput(auditFilterSchema))
  .handler(
    schoolHandler('auditLog.read', (ctx) => listAuditLogAction(ctx), {
      hideForbidden: true,
      audit: { kind: 'audit_log_viewed', when: (data) => isFirstOpen(data) },
    }),
  )
