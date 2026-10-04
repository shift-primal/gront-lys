import {
  caseFieldsChange,
  descriptionForm,
  moveCaseForm,
  reportDeviationForm,
} from '@gront-lys/core/cases'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { schoolHandler, schoolInput } from '#/features/access/school-fn'
import {
  caseByReferenceAction,
  moveCaseAction,
  olderCaseLinesAction,
  reportDeviationAction,
  reportOptionsAction,
  updateCaseFieldsAction,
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
      }),
    ),
  )
  .handler(schoolHandler('case.read', caseByReferenceAction))

// "Vis eldre" (AC-9), from the ids the page already holds.
export const olderCaseLines = createServerFn({ method: 'GET' })
  .validator(
    schoolInput(z.object({ caseId: z.uuid(), beforeEventId: z.uuid() })),
  )
  .handler(schoolHandler('case.read', olderCaseLinesAction))

export const moveCase = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        to: z.string().min(1).max(40),
        noteId: z.uuid().optional(),
        note: moveCaseForm.shape.note,
        reason: z.string().max(1000).optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', moveCaseAction))

// "Ansvar og frist" or the description (AC-12): exactly one of `fields` and `description`.
export const updateCaseFields = createServerFn({ method: 'POST' })
  .validator(
    schoolInput(
      z.object({
        caseId: z.uuid(),
        seenEventId: z.uuid().optional(),
        expectedVersion: z.number().int().nonnegative(),
        fields: caseFieldsChange.optional(),
        description: z
          .object({
            text: descriptionForm.shape.text,
            expectedSectionVersion: z.number().int().nonnegative().optional(),
          })
          .optional(),
      }),
    ),
  )
  .handler(schoolHandler('case.update', updateCaseFieldsAction))

export const reportOptions = createServerFn({ method: 'GET' })
  .validator(schoolInput(z.object({})))
  .handler(schoolHandler('case.create', reportOptionsAction))
