import { moveCaseForm, reportDeviationForm } from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  caseByReferenceAction,
  moveCaseAction,
  reportDeviationAction,
  reportOptionsAction,
} from './actions'

// The case server functions of spec 0007. The bodies live in `actions.ts`.

export const reportDeviation = createServerFn({ method: 'POST' })
  .validator(schoolInput(reportDeviationForm))
  .handler(schoolHandler('case.create', reportDeviationAction))

// Anything that is not a short string reads as no reference, so it answers not found and
// never a failed validation (AC-9).
export const caseByReference = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(
      z.object({
        reference: z.string().max(40).catch(''),
        beforeEventId: z.uuid().optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.read', caseByReferenceAction))

export const moveCase = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid(),
        expectedVersion: z.number().int().nonnegative(),
        to: z.string().min(1).max(40),
        noteId: z.uuid().optional(),
        note: moveCaseForm.shape.note,
        reason: z.string().max(1000).optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', moveCaseAction))

export const reportOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', reportOptionsAction))
