import { printFileName } from '@gront-lys/core/print'
import { z } from 'zod'
import { getApprovalsMatrixAction } from '#/features/teachers/matrix-actions'
import { ApprovalsDocument } from './approvals-document'
import { approvalsPrint } from './approvals-print'
import type { PrintSpec } from './route'

// `/s/<slug>/utskrift/godkjenninger` (spec 0036, AC-14): the faglig leder's approvals matrix,
// read through the page's own action under `teacher.list`.
export const approvalsPrintSpec: PrintSpec<Record<string, never>> = {
  kind: 'approvals',
  action: 'teacher.list',
  form: z.object({}).strict(),
  page: (slug) => `/s/${slug}/laerere/godkjenninger`,
  build: async (ctx, frame, now) => {
    const view = await getApprovalsMatrixAction(ctx, now)
    if (!view.ok) return undefined
    return {
      fileName: printFileName({ kind: 'approvals', slug: ctx.data.slug }, now),
      document: (
        <ApprovalsDocument
          print={approvalsPrint(view.value)}
          facts={frame}
          now={now}
        />
      ),
      printed: { kind: 'approvals_printed' },
    }
  },
}
