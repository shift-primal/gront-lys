import { teaReportForm } from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  createTeaDeviationAction,
  startTeaCorrectionAction,
  teaReportOptionsAction,
} from './actions'

// The TEA deviation server functions of spec 0021. The bodies live in `actions.ts`; the case page
// saves the step sections ("Meldingen" to "Kontroll i TEA") through `saveCaseSection`, like
// every other document section, and shares a final report entry through `shareCaseEntry`.

// "Meld TEA-avvik" (AC-2). The form's id makes a repeat land on the first case.
export const createTeaDeviation = createServerFn({ method: 'POST' })
  .validator(schoolInput(teaReportForm))
  .handler(
    schoolHandler('case.create', async (ctx) =>
      createTeaDeviationAction(
        ctx,
        (await import('#/features/cases/new-case-notice')).newCaseNoticeDeps(),
      ),
    ),
  )

// What "Meld TEA-avvik" offers (AC-2), with the teacher a teacher card opened it for. A malformed
// id reads as none.
export const teaReportOptions = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({ teacherMemberId: z.uuid().optional().catch(undefined) }),
    ),
  )
  .handler(schoolHandler('case.create', teaReportOptionsAction))

// "Start retting" and "Send tilbake" (spec 0035, AC-2): the one way into `correcting`, naming who
// fixes it in TSK. The reason is required back from "Til faglig leder"; the core checks it.
export const startTeaCorrection = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        correctorMemberId: z.uuid(),
        reason: z.string().max(1000).optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', startTeaCorrectionAction))
