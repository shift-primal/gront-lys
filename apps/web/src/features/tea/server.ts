import {
  caseListCursor,
  teaListFilters,
  teaReportForm,
} from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  addTeaEntryAction,
  createTeaDeviationAction,
  teaReportOptionsAction,
} from './actions'
import { listTeaDeviationsAction } from './list-actions'

// The TEA deviation server functions of spec 0021. The bodies live in `actions.ts`; the case page
// saves the step sections ("Meldingen" to "Kontroll i TEA") through `saveDeviationSection`, like
// every other document section, and shares a final report entry through `shareCaseEntry`.

// "Meld TEA-avvik" (AC-2). The form's id makes a repeat land on the first case.
export const createTeaDeviation = createServerFn({ method: 'POST' })
  .validator(schoolInput(teaReportForm))
  .handler(schoolHandler('case.create', createTeaDeviationAction))

// What "Meld TEA-avvik" offers (AC-2), with the teacher a teacher card opened it for. A malformed
// id reads as none.
export const teaReportOptions = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({ teacherMemberId: z.uuid().optional().catch(undefined) }),
    ),
  )
  .handler(schoolHandler('case.create', teaReportOptionsAction))

// One "Sluttrapport" entry (AC-9), by the faglig leder, also on the closed case.
export const addTeaEntry = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        id: z.uuid(),
        key: z.string().min(1).max(40),
        content: z.record(z.string(), z.unknown()),
        share: z.boolean().optional(),
        correctsEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', addTeaEntryAction))

// "TEA-avvik" (AC-10). A malformed `after` is page one and a bad filter value falls back to its
// default, so this never fails validation. Its query string holds filters only, never an
// elevnummer.
export const listTeaDeviations = createServerFn({ method: 'GET' })
  .validator(schoolInput(teaListFilters.extend({ after: caseListCursor })))
  .handler(schoolHandler('case.list', listTeaDeviationsAction))
